import { RuleTester } from "eslint";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { fileURLToPath } from "url";
import { describe, it, expect, beforeAll, afterAll } from "vitest";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../../..");

// Point the rule at tmp files via env overrides so the committed
// expected-fixtures-exclude.json (and the gitignored deps artifact) are
// never touched — a hard SIGKILL between beforeAll and afterAll can no
// longer leave a synthetic baseline staged in the worktree.
const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "expected-fixtures-"));
const TMP_DEPS = path.join(TMP_DIR, "deps.json");
const TMP_EXCLUDE = path.join(TMP_DIR, "exclude.json");
process.env.EXPECTED_FIXTURES_DEPS_PATH = TMP_DEPS;
process.env.EXPECTED_FIXTURES_EXCLUDE_PATH = TMP_EXCLUDE;

// Imported AFTER env vars are set so the rule's module-level path
// constants pick them up.
const mod = await import("./expected-fixtures.mjs");
const { default: rule, trailsToRailsRel, collectUseFixturesKeys, requiredFixtureSets } = mod;

beforeAll(() => {
  fs.writeFileSync(
    TMP_DEPS,
    JSON.stringify({
      "aggregations_test.rb": {
        requires: ["customer"],
        fixtures: ["customers", "warehouse-things"],
        setFixtureClass: {},
        // Both sets are referenced by at least one Rails test → enforced.
        tests: {
          test_find: {
            fixtures: { customers: ["david"], "warehouse-things": ["one"] },
          },
        },
      },
      "associations/eager_test.rb": {
        requires: [],
        fixtures: ["posts", "authors"],
        setFixtureClass: {},
        tests: { test_eager: { fixtures: { posts: ["a"], authors: ["b"] } } },
      },
      "excluded_test.rb": {
        requires: [],
        fixtures: ["topics"],
        setFixtureClass: {},
        tests: { test_t: { fixtures: { topics: ["first"] } } },
      },
      "no_fixtures_test.rb": {
        requires: [],
        fixtures: [],
        setFixtureClass: {},
        tests: {},
      },
      "declared_but_unreferenced_test.rb": {
        requires: [],
        // fixtures declared but no test references a record — scaffolding-only;
        // rule should not fire.
        fixtures: ["topics"],
        setFixtureClass: {},
        tests: {},
      },
      "partial_reference_test.rb": {
        requires: [],
        // Only `posts` is dereferenced; `authors` is scaffolding only. Rule
        // should require `posts` and ignore `authors`.
        fixtures: ["posts", "authors"],
        setFixtureClass: {},
        tests: { test_p: { fixtures: { posts: ["a"] } } },
      },
    }),
  );
  fs.writeFileSync(
    TMP_EXCLUDE,
    JSON.stringify(["packages/activerecord/test/cases/excluded.test.ts"]),
  );
});
afterAll(() => {
  fs.rmSync(TMP_DIR, { recursive: true, force: true });
});

describe("trailsToRailsRel", () => {
  it("maps kebab-case basenames to snake_case rails paths", () => {
    expect(trailsToRailsRel("/x/packages/activerecord/test/cases/aggregations.test.ts")).toBe(
      "aggregations_test.rb",
    );
    expect(
      trailsToRailsRel(
        "/x/packages/activerecord/test/cases/associations/has-many-associations.test.ts",
      ),
    ).toBe("associations/has_many_associations_test.rb");
  });
  it("returns null for non-activerecord paths", () => {
    expect(trailsToRailsRel("/x/packages/arel/lib/foo.test.ts")).toBeNull();
    expect(trailsToRailsRel("/x/random/file.ts")).toBeNull();
  });
});

describe("requiredFixtureSets", () => {
  it("camelizes multi-word Rails fixture-set names to match trails declarations", () => {
    const entry = {
      fixtures: ["encrypted_books", "posts", "author_addresses"],
      tests: { a: { fixtures: { encrypted_books: 1, posts: 1 } } },
    };
    expect(requiredFixtureSets(entry)).toEqual(["encryptedBooks", "posts"]);
  });

  // Namespaced sets (`fixtures :"admin/accounts"`) keep the slash and camelize
  // each segment, matching the fixtures-registry keys verbatim — see
  // test-helpers/fixtures-registry.ts "admin/randomlyNamedA9".
  it("camelizes namespaced fixture-set names segment-wise, preserving the slash", () => {
    const entry = {
      fixtures: ["admin/accounts", "admin/randomly_named_a9", "reserved_words/node"],
      tests: {
        a: {
          fixtures: {
            "admin/accounts": 1,
            "admin/randomly_named_a9": 1,
            "reserved_words/node": 1,
          },
        },
      },
    };
    expect(requiredFixtureSets(entry)).toEqual([
      "admin/accounts",
      "admin/randomlyNamedA9",
      "reservedWords/node",
    ]);
  });
});

describe("collectUseFixturesKeys", () => {
  // The rule uses ESLint's CallExpression visitor and never invokes this
  // helper directly. The baseline builder (scripts/test-deps/build-fixture-
  // baseline.ts) parses source outside an ESLint run and depends entirely
  // on this walker, so it needs its own coverage.
  it("walks the program, unions keys across multiple calls, and ignores non-useFixtures calls", async () => {
    const { parser } = await import("typescript-eslint");
    const parse = (s) => parser.parseForESLint(s, { loc: true, range: true }).ast;
    const src = [
      'describe("A", () => { useFixtures({ customers: x, "warehouse-things": y }); });',
      'describe("B", () => { useFixtures({ posts: z }); });',
      "unrelated({ ignored: 1 });",
      "useFixtures();", // call with no arg — still counts as `found`
    ].join("\n");
    const ast = parse(src);
    const { found, keys } = collectUseFixturesKeys(ast);
    expect(found).toBe(true);
    expect([...keys].sort()).toEqual(["customers", "posts", "warehouse-things"]);
  });

  it("recognizes useHandlerFixtures array form and unions keys with useFixtures calls", async () => {
    const { parser } = await import("typescript-eslint");
    const parse = (s) => parser.parseForESLint(s, { loc: true, range: true }).ast;
    const src = [
      'useHandlerFixtures(["owners", "pets"]);',
      'describe("B", () => { useFixtures({ posts: z }); });',
      "unrelated({ ignored: 1 });",
    ].join("\n");
    const ast = parse(src);
    const { found, keys } = collectUseFixturesKeys(ast);
    expect(found).toBe(true);
    expect([...keys].sort()).toEqual(["owners", "pets", "posts"]);
  });

  it("returns found=false when there are no useFixtures calls", async () => {
    const { parser } = await import("typescript-eslint");
    const parse = (s) => parser.parseForESLint(s, { loc: true, range: true }).ast;
    const ast = parse("const x = other({ customers: 1 });");
    const { found, keys } = collectUseFixturesKeys(ast);
    expect(found).toBe(false);
    expect(keys.size).toBe(0);
  });
});

describe("expected-fixtures rule", () => {
  describe("runs RuleTester cases", async () => {
    const tester = new RuleTester({
      languageOptions: {
        ecmaVersion: 2022,
        sourceType: "module",
        parser: (await import("typescript-eslint")).parser,
      },
    });
    runCases(tester);
  });
});

function runCases(tester) {
  tester.run("expected-fixtures", rule, {
    valid: [
      {
        name: "matching useFixtures call (string + identifier keys)",
        filename: path.join(ROOT, "packages/activerecord/test/cases/aggregations.test.ts"),
        code: `const fx = useFixtures({ customers: [C, {}], "warehouse-things": [W, {}] });\n`,
      },
      {
        name: "extra keys allowed",
        filename: path.join(ROOT, "packages/activerecord/test/cases/aggregations.test.ts"),
        code: `const fx = useFixtures({ customers: [C, {}], "warehouse-things": [W, {}], extras: [E, {}] });\n`,
      },
      {
        name: "useFixtures inside describe block",
        filename: path.join(ROOT, "packages/activerecord/test/cases/aggregations.test.ts"),
        code: `describe("X", () => { const fx = useFixtures({ customers: [C, {}], "warehouse-things": [W, {}] }); });\n`,
      },
      {
        name: "multiple useFixtures calls union their keys",
        filename: path.join(ROOT, "packages/activerecord/test/cases/aggregations.test.ts"),
        code: `describe("A", () => { useFixtures({ customers: [C, {}] }); });\ndescribe("B", () => { useFixtures({ "warehouse-things": [W, {}] }); });\n`,
      },
      {
        name: "rails file with no fixtures → no-op",
        filename: path.join(ROOT, "packages/activerecord/test/cases/no-fixtures.test.ts"),
        code: `// nothing\n`,
      },
      {
        name: "rails declares fixtures but no test references records → no-op",
        filename: path.join(
          ROOT,
          "packages/activerecord/test/cases/declared-but-unreferenced.test.ts",
        ),
        code: `// nothing — Rails scaffolding-only, no enforcement\n`,
      },
      {
        name: "partial-reference: only the dereferenced set is required",
        filename: path.join(ROOT, "packages/activerecord/test/cases/partial-reference.test.ts"),
        code: `const fx = useFixtures({ posts: [P, {}] });\n`,
      },
      {
        name: "excluded files are skipped",
        filename: path.join(ROOT, "packages/activerecord/test/cases/excluded.test.ts"),
        code: `// no useFixtures call but excluded\n`,
      },
      {
        name: "non-activerecord paths ignored",
        filename: path.join(ROOT, "packages/arel/lib/foo.test.ts"),
        code: `// nothing\n`,
      },
      {
        name: "useHandlerFixtures object form satisfies required keys",
        filename: path.join(ROOT, "packages/activerecord/test/cases/aggregations.test.ts"),
        code: `useHandlerFixtures({ customers: [C, {}], "warehouse-things": [W, {}] });\n`,
      },
      {
        name: "useHandlerFixtures array form satisfies required keys",
        filename: path.join(ROOT, "packages/activerecord/test/cases/aggregations.test.ts"),
        code: `useHandlerFixtures(["customers", "warehouse-things"]);\n`,
      },
      {
        name: "useHandlerFixtures array form with extra keys allowed",
        filename: path.join(ROOT, "packages/activerecord/test/cases/aggregations.test.ts"),
        code: `useHandlerFixtures(["customers", "warehouse-things", "extras"]);\n`,
      },
      {
        name: "useHandlerFixtures mixed with useFixtures unions keys",
        filename: path.join(ROOT, "packages/activerecord/test/cases/aggregations.test.ts"),
        code: `useHandlerFixtures(["customers"]); useFixtures({ "warehouse-things": [W, {}] });\n`,
      },
      {
        name: "fixtures array form under `as const` satisfies required keys",
        filename: path.join(ROOT, "packages/activerecord/test/cases/partial-reference.test.ts"),
        code: `fixtures(["posts"] as const);\n`,
      },
      {
        name: "fixtures argument under `satisfies` and `!` satisfies required keys",
        filename: path.join(ROOT, "packages/activerecord/test/cases/partial-reference.test.ts"),
        code: `fixtures((["posts"] satisfies string[])!);\n`,
      },
    ],
    invalid: [
      {
        name: "missing useFixtures entirely",
        filename: path.join(ROOT, "packages/activerecord/test/cases/aggregations.test.ts"),
        code: `// no fixtures here\n`,
        errors: [{ messageId: "missing" }],
      },
      {
        name: "useFixtures present but missing a key",
        filename: path.join(ROOT, "packages/activerecord/test/cases/associations/eager.test.ts"),
        code: `const fx = useFixtures({ posts: [P, {}] });\n`,
        errors: [{ messageId: "incomplete" }],
      },
      {
        name: "useHandlerFixtures array form missing a key",
        filename: path.join(ROOT, "packages/activerecord/test/cases/associations/eager.test.ts"),
        code: `useHandlerFixtures(["posts"]);\n`,
        errors: [{ messageId: "incomplete" }],
      },
    ],
  });
}

describe("expected-fixtures.d.mts", () => {
  it("declares exactly the exports the module provides", () => {
    const source = fs.readFileSync(path.join(__dirname, "expected-fixtures.d.mts"), "utf8");
    const declared = [...source.matchAll(/^export function (\w+)/gm)].map((m) => m[1]).sort();
    const actual = Object.keys(mod)
      .filter((k) => k !== "default")
      .sort();
    expect(declared).toEqual(actual);
    expect(source).toMatch(/^export default rule;$/m);
  });
});
