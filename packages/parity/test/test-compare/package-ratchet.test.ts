import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  check,
  main,
  uncitedSkips,
  unreceiptedExclusions,
  unreceiptedSkips,
} from "../../lib/test-compare/package-ratchet.js";
import { parityConfig } from "../../lib/root.js";
import { outputDir } from "../../lib/output-dir.js";

const open = (id: string) => id === "open-story";
const lines = (text: string) => unreceiptedSkips(text, open).map((s) => s.line);

describe("unreceiptedSkips", () => {
  it("reports a skip with no receipt above it", () => {
    expect(lines(`describe("A", () => {\n  it.skip("a", () => {});\n});`)).toEqual([2]);
  });

  it("accepts PERMANENT-SKIP, and BLOCKED naming an open story", () => {
    const text = [
      `// PERMANENT-SKIP: docs/porting/runtime-facts.md, "Runtime facts Node does not expose"`,
      `it.skip("a", () => {});`,
      ``,
      `function f() {}`,
      `// BLOCKED: open-story`,
      `test.skip("b", () => {});`,
    ].join("\n");
    expect(lines(text)).toEqual([]);
  });

  it("rejects BLOCKED naming no story, or one that is not open", () => {
    const text = [
      `// BLOCKED: waiting`,
      `it.skip("a", () => {});`,
      `function f() {}`,
      `// BLOCKED:`,
      `it.skip("b", () => {});`,
    ].join("\n");
    expect(unreceiptedSkips(text, open)).toEqual([
      { line: 2, blocked: "waiting" },
      { line: 5, blocked: "" },
    ]);
  });

  it("accepts a run of one-line skips under one receipt", () => {
    const text = [`// BLOCKED: open-story`, `it.skip("a", () => {});`, `it.skip("b", () => {});`];
    expect(lines(text.join("\n"))).toEqual([]);
  });

  it("reads every pending form the extractor counts, wrapped or not", () => {
    const text = [
      `function f() {}`,
      `it.todo("a");`,
      `function g() {}`,
      `it.skip.each([1])("b %s", () => {});`,
      `function h() {}`,
      `describe.skip.each([1])("c %s", () => {});`,
      `function i() {}`,
      `xit("d", () => {});`,
      `function j() {}`,
      `describe.skip(`,
      `  "e",`,
      `  () => {},`,
      `);`,
      `it.skip = (name) => {`,
      `  test.skip(name, () => {});`,
      `};`,
    ].join("\n");
    expect(lines(text)).toEqual([2, 4, 6, 8, 10]);
  });
});

describe("unreceiptedSkips on a skip under another spelling", () => {
  it("reads ctx.skip, fails and a literal condition, and passes a runtime one", () => {
    const text = [
      `it("a", (ctx) => { ctx.skip(); });`,
      `it.fails("b", () => {});`,
      `it.skipIf(true)("c", () => {});`,
      `it.runIf(false)("d", () => {});`,
      `it.skipIf(false)("e", () => {});`,
      `it.skipIf(!pgLane)("f", () => {});`,
    ];
    expect(lines(text.join("\n"))).toEqual([1, 2, 3, 4]);
  });

  it("reads the test's own context, destructured or not, and no other object's skip", () => {
    const text = [
      `it("a", ({ skip }) => { skip(); });`,
      `it("b", async ({ skip: park }) => { park("later"); });`,
      `it.skipIf(!pgLane)("c", function (ctx) { if (x) ctx.skip(true, "later"); });`,
      `it("d", (ctx) => { ctx.skip(!pg); });`,
      `it("e", (ctx) => { scanner.skip(/x/); list.skip(2); skip(); });`,
      `scanner.skip(/x/);`,
      `it("f", () => { skip(); });`,
      `beforeEach(({ skip }) => skip());`,
      `it.for(rows)("g", (row, { skip }) => skip());`,
      `it.for(rows)("h", (row) => { row.skip(); });`,
      `it.skipIf(x).for(rows)("i", (row, { skip }) => skip());`,
      `it.each(rows)("j", (row) => row.skip());`,
    ];
    expect(lines(text.join("\n"))).toEqual([1, 2, 3, 8, 9, 11]);
  });
});

describe("uncitedSkips", () => {
  it("accepts a section cited by name, wrapped or not, and nothing less", () => {
    const text = [
      `// PERMANENT-SKIP: docs/porting/runtime-facts.md, "Runtime facts Node does not expose"`,
      `// PERMANENT-SKIP: CLAUDE.md §`,
      `// "Workflow"`,
      `it.skip("a", () => {});`,
      `// PERMANENT-SKIP: no JS form`,
      `it.skip("b", () => {});`,
      `// PERMANENT-SKIP: docs/porting/runtime-facts.md`,
      `it.skip("c", () => {});`,
    ];
    expect(uncitedSkips(text.join("\n"))).toEqual([5, 7]);
  });

  it("reads every comment form skipReceipt accepts", () => {
    const text = [
      `/* PERMANENT-SKIP: nope */`,
      `it.skip("a", () => {});`,
      `//PERMANENT-SKIP: nope`,
      `it.skip("b", () => {});`,
      `/**`,
      ` * PERMANENT-SKIP: nope`,
      ` */`,
      `it.skip("c", () => {});`,
      `/* PERMANENT-SKIP: CLAUDE.md,`,
      ` * "Workflow" */`,
      `it.skip("d", () => {});`,
    ];
    expect(uncitedSkips(text.join("\n"))).toEqual([1, 3, 6]);
  });
});

describe("check", () => {
  let root: string;

  async function write(file: string, value: unknown): Promise<void> {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, typeof value === "string" ? value : JSON.stringify(value));
  }

  async function fixture({
    missing = 3,
    apiMissing = 1,
    wrongDescribe = 0,
    misplaced = 0,
    testFile = `it("a", () => {});\n`,
    ratchet = { testMissing: 3, apiMissing: 1 } as object,
    testFileExists = true,
    api = {},
  } = {}): Promise<void> {
    const test = {
      rubyFile: "a_test.rb",
      tsFileExists: testFileExists,
      missing,
      wrongDescribe,
      misplaced,
    };
    await write(path.join(root, "packages/pkg/parity/parity-ratchet.json"), ratchet);
    await write(path.join(outputDir("test-compare", root), "convention-comparison.json"), {
      results: [{ package: "pkg", files: [test] }],
    });
    await write(path.join(outputDir("api-compare", root), "api-comparison.json"), {
      results: [
        {
          package: "pkg",
          missing: apiMissing,
          misplacedFiles: 0,
          inheritance: { checked: 2, matched: 2 },
          arity: { mismatched: 0 },
          files: [{ rubyFile: "a.rb", tsFileExists: true }],
          ...api,
        },
      ],
    });
    const entity = { file: "a.rb", instanceMethods: [{ name: "a" }], classMethods: [] };
    await write(path.join(outputDir("api-compare", root), "rails-api.json"), {
      packages: { pkg: { classes: { A: entity }, modules: {} } },
    });
    await write(path.join(outputDir("test-compare", root), "rails-tests.json"), {
      packages: { pkg: { files: [{ file: "a_test.rb", testCases: [{ description: "a" }] }] } },
    });
    await write(path.join(root, "packages/pkg/test/a.test.ts"), testFile);
    await write(
      path.join(root, "tasks/rfcs/0001-x/stories/open-story.md"),
      "---\nstatus: ready\n---\n",
    );
    await write(
      path.join(root, "tasks/rfcs/0001-x/stories/done-story.md"),
      "---\nstatus: done\n---\n",
    );
  }

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), "package-ratchet-"));
  });

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it("passes at the baseline", async () => {
    await fixture();
    expect(await check("pkg", root)).toEqual([]);
    expect(await main(["--package", "pkg"], root)).toBe(0);
  });

  it("fails when Miss rises", async () => {
    await fixture({ missing: 4, apiMissing: 2 });
    expect(await check("pkg", root)).toEqual([
      "pkg: testMissing rose to 4 (baseline 3).",
      "pkg: apiMissing rose to 2 (baseline 1).",
    ]);
    expect(await main(["--package", "pkg"], root)).toBe(1);
  });

  it("passes when Miss falls", async () => {
    await fixture({ missing: 2 });
    expect(await check("pkg", root)).toEqual([]);
  });

  it("fails on Desc or Move", async () => {
    await fixture({ wrongDescribe: 1, misplaced: 2 });
    expect(await check("pkg", root)).toEqual([
      "pkg: 1 test(s) under the wrong describe and 2 in the wrong file; `pnpm parity:test --package pkg --missing` names each.",
    ]);
  });

  it("fails on an unreceipted skip and on a BLOCKED naming a done story", async () => {
    await fixture({
      testFile: `it.skip("a", () => {});\nfunction f() {}\n// BLOCKED: done-story\nit.skip("b", () => {});\n`,
    });
    expect(await check("pkg", root)).toEqual([
      "packages/pkg/test/a.test.ts:1: skip with no `PERMANENT-SKIP:` or `BLOCKED: <story-id>` line above it",
      "packages/pkg/test/a.test.ts:4: `BLOCKED: done-story` names no open story (it is done)",
    ]);
  });

  describe("on a complete package", () => {
    const complete = { ratchet: { complete: true }, missing: 0, apiMissing: 0 };

    it("passes at 100%, with permanent skips and no tasks checkout", async () => {
      await fixture({
        ...complete,
        testFile: `// PERMANENT-SKIP: CLAUDE.md, "Workflow"\nit.skip("a", () => {});\n`,
      });
      await fs.rm(path.join(root, "tasks"), { recursive: true });
      expect(await check("pkg", root)).toEqual([]);
    });

    it("fails on any Miss", async () => {
      await fixture({ ...complete, missing: 1, apiMissing: 1 });
      expect(await check("pkg", root)).toEqual([
        "pkg: testMissing rose to 1 (baseline 0).",
        "pkg: apiMissing rose to 1 (baseline 0).",
      ]);
    });

    it("refuses a BLOCKED skip even when its story is open", async () => {
      const testFile = `// BLOCKED: open-story\nit.skip("a", () => {});\n`;
      await fixture({ ...complete, testFile });
      expect(await check("pkg", root)).toEqual([
        "packages/pkg/test/a.test.ts:2: skip with no `PERMANENT-SKIP:` line above it",
      ]);
    });

    it("fails on a missing file, a misplaced one, inheritance and arity", async () => {
      const api = {
        misplacedFiles: 1,
        inheritance: { checked: 2, matched: 1 },
        arity: { mismatched: 3 },
        files: [{ rubyFile: "a.rb", tsFileExists: false }],
      };
      await fixture({ ...complete, testFileExists: false, api });
      expect(await check("pkg", root)).toEqual([
        "pkg: a_test.rb has no TS test file.",
        "pkg: a.rb has no TS file.",
        "pkg: 1 file(s) misplaced.",
        "pkg: inheritance matches 1 of 2.",
        "pkg: 3 method(s) with the wrong arity.",
      ]);
    });
  });
});

describe("unreceiptedExclusions", () => {
  const ruby = {
    methods: new Set(["a.rb#own", "skipped.rb#anywhere"]),
    files: new Set(["a.rb", "skipped.rb"]),
    classes: new Set(["A", "B"]),
    tests: new Map([["a_test.rb", new Set(["runs"])]]),
  };
  const none = {
    unportedFiles: [],
    packages: [{ name: "pkg", tsRoot: "packages/pkg/lib" }],
    exempt: {},
    conventions: {
      ...parityConfig.conventions,
      scopedSkipGroups: [],
      arityOverrideGroups: [],
      inheritanceSkipClasses: [],
      rubyOnlyClasses: [],
    },
  };
  const row = (what: string) => `pkg: ${what} has no \`PERMANENT:\` receipt in its reason.`;
  const later = { reason: "Later." };
  const permanent = { reason: "No JS form. PERMANENT: docs." };

  it("reads the unported rows that name the package or match its Ruby", () => {
    const unportedFiles = [
      { pattern: "x.rb", package: "pkg", ...later },
      { testFile: "y_test.rb", package: "pkg", ...permanent },
      { pattern: "a.rb", package: "other", ...later },
      { pattern: "/skipped.rb", ...later },
      { pattern: "elsewhere.rb", ...later },
      { testFile: "a_test.rb", tests: ["runs"], ...later },
      { testFile: "a_test.rb", tests: ["walks"], ...later },
    ];
    expect(unreceiptedExclusions("pkg", ruby, { ...none, unportedFiles })).toEqual([
      row("unported file x.rb"),
      row("unported file /skipped.rb"),
      row("unported file a_test.rb"),
    ]);
  });

  it("reads scoped skips, one that empties a file included, arity overrides and skipped classes", () => {
    const group = (name: string, file: string, reason = later) => ({
      names: [name],
      rubyFiles: [file],
      ...reason,
    });
    const conventions = {
      ...none.conventions,
      scopedSkipGroups: [
        { ...group("own", "a.rb"), packages: ["pkg"] },
        { ...group("own", "a.rb"), packages: ["other"] },
        group("anywhere", "skipped.rb"),
        group("own", "a.rb", permanent),
        group("absent", "a.rb"),
      ],
      arityOverrideGroups: [group("own", "a.rb"), group("own", "b.rb")],
      inheritanceSkipClasses: [
        { fqn: "A", ...later },
        { fqn: "Elsewhere", ...later },
      ],
      rubyOnlyClasses: [{ fqn: "B", ...later }],
    };
    expect(unreceiptedExclusions("pkg", ruby, { ...none, conventions })).toEqual([
      row("scoped skip own"),
      row("scoped skip anywhere"),
      row("arity override own"),
      row("skipped class A"),
      row("skipped class B"),
    ]);
  });

  it("reads a global skip of a name the package defines and does not score", () => {
    const hooks = {
      ...ruby,
      methods: new Set(["a.rb#method_missing", "a.rb#to_i", "a.rb#send", "a.rb#included"]),
    };
    const exempt = { hookDefinition: { pkg: "CONVERGEABLE join-pkg" as const } };
    const toI = row("global skip to_i");
    expect(unreceiptedExclusions("pkg", hooks, none)).toEqual([toI]);
    expect(unreceiptedExclusions("pkg", hooks, { ...none, exempt })).toEqual([
      toI,
      row("global skip method_missing"),
      row("global skip included"),
    ]);
  });
});
