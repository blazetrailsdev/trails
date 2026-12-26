import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { execFileSync } from "child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import * as path from "path";
import { isCurrent, passedUnits, plan, steps } from "../lib/changed.js";
import { changesBetween, isInert } from "../lib/inert.js";
import { comparedPackages } from "../lib/pre-push.js";

const FILE = "packages/thor/lib/thor.ts";
const inert = (before: string, after: string, file = FILE) => isInert(file, before, after);

const cite = (file: string, heading: string) => `${file} § "${heading}"`;
const WAS = cite("CLAUDE.md", "One heading");

describe("isInert", () => {
  it.each([
    [
      "a rewritten citation in a tagged comment",
      `/** @internal ${WAS} */\nexport const a = 1;\n`,
      `/** @internal ${cite("docs/a/b.md", "Another (`x`)")} */\nexport const a = 1;\n`,
    ],
    [
      "a citation that wraps differently under a directive",
      `it("a", () => {\n  // PERMANENT-SKIP: no carrier (${WAS}) so\n  // it stays out\n  it.skip("b", () => {});\n});\n`,
      `it("a", () => {\n  // PERMANENT-SKIP: no carrier\n  // (${cite("docs/a/b.md", "Another\n  // one")}) so it stays out\n  it.skip("b", () => {});\n});\n`,
    ],
    ["an edited untagged comment", `// one\nconst a = 1;\n`, `// two\n// three\nconst a = 1;\n`],
    ["an added untagged comment", `f();\ng();\n`, `f();\n\n/** g\n * it */\ng();\n`],
    [
      "a removed comment at the end of a class body",
      `class A {\n  b = 1;\n  // last\n}\n`,
      `class A {\n  b = 1;\n}\n`,
    ],
  ])("is true of %s", (_, before, after) => {
    expect(inert(before, after)).toBe(true);
    expect(inert(after, before)).toBe(true);
  });

  const INLINED = "/** @inlinedFrom Thor::Base#initialize thor/v1.5.0/lib/thor/base.rb:1-2 */\n";
  const RECEIPT = "/** @noRailsEquivalent PERMANENT */\n";

  it.each([
    ["an added @inlinedFrom", `f();\n`, `${INLINED}f();\n`],
    [
      "a reworded @inlinedFrom",
      `${INLINED}f();\n`,
      `${INLINED.replace("initialize", "start")}f();\n`,
    ],
    ["an added @noRailsEquivalent", `f();\n`, `${RECEIPT}f();\n`],
    [
      "a reworded @noRailsEquivalent",
      `${RECEIPT}f();\n`,
      `${RECEIPT.replace("PERMANENT", "CONVERGEABLE some-story-id")}f();\n`,
    ],
    [
      "a tagged comment on another declaration",
      `${RECEIPT}export const a = 1;\nexport const b = 2;\n`,
      `export const a = 1;\n${RECEIPT}export const b = 2;\n`,
    ],
    ["a string literal", `f("a"); // x\n`, `f("b"); // x\n`],
    ["a citation in a string literal", `f('${WAS}');\n`, `f('${cite("a.md", "B")}');\n`],
    [
      "an untagged comment between a tag and its declaration",
      `/** @internal */\nexport const a = 1;\n`,
      `/** @internal */\n// why\nexport const a = 1;\n`,
    ],
    [
      "a heading that holds a tag",
      `/** @internal ${WAS} */\nf();\n`,
      `/** @internal ${cite("CLAUDE.md", "B (@inlinedFrom)")} */\nf();\n`,
    ],
    [
      "a comment in an export list",
      `export {\n  a,\n  b,\n};\n`,
      `export {\n  a,\n  // c\n  b,\n};\n`,
    ],
    [
      "a comment that trails a statement",
      `it.skip("a", () => {});\n`,
      `it.skip("a", () => {}); // b\n`,
    ],
    ["an added semicolon", `return_: {\n  a\n}\n`, `return_: {\n  a;\n}\n`],
    [
      "a reference directive",
      `/// <reference types="a" />\nf();\n`,
      `/// <reference types="b" />\nf();\n`,
    ],
    ["a commented-out import", `f();\ng();\n`, `f();\n// import a from "./a.js";\ng();\n`],
    ["a file that does not parse", `f(;\n`, `// a\nf(;\n`],
  ])("is false of %s", (_, before, after) => {
    expect(inert(before, after)).toBe(false);
    expect(inert(after, before)).toBe(false);
  });

  it("keeps every comment of a file class-paths writes again", () => {
    expect(inert("// a\nf();\n", "// b\nf();\n", "packages/thor/lib/constants.generated.ts")).toBe(
      false,
    );
    const seat = 'import { defineConstants } from "@blazetrails/ruby-compat/classpath";\n';
    expect(inert(`// a\n${seat}`, `// b\n${seat}`)).toBe(false);
  });

  it("is true of any Markdown change, and false of an added, deleted or other file", () => {
    expect(isInert("packages/pagy/CLAUDE.md", null, "a")).toBe(true);
    expect(isInert(FILE, null, "// a\n")).toBe(false);
    expect(isInert(FILE, "// a\n", null)).toBe(false);
    expect(isInert("packages/thor/package.json", "{}", "{}")).toBe(false);
  });
});

describe("changesBetween", () => {
  let repo: string;
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: repo, encoding: "utf8" }).trim();

  function tree(files: Record<string, string | null>): string {
    for (const [file, text] of Object.entries(files)) {
      const at = path.join(repo, file);
      mkdirSync(path.dirname(at), { recursive: true });
      if (text === null) rmSync(at);
      else writeFileSync(at, text);
    }
    git("add", "-A");
    return git("write-tree");
  }

  const objects = (at: string, files: string[]) =>
    Object.fromEntries(files.map((f) => [f, git("ls-tree", "--format=%(objectname)", at, f)]));

  beforeEach(() => {
    repo = mkdtempSync(path.join(tmpdir(), "parity-inert-test-"));
    git("init", "-q");
  });

  afterEach(() => {
    rmSync(repo, { recursive: true, force: true });
  });

  const AS = "packages/activesupport/lib/a.ts";
  const enrolled = new Set(["activesupport", "thor"]);

  it("runs a unit with an inert and a code change, and not one with inert changes only", () => {
    const base = tree({ [FILE]: "// a\nf();\n", [AS]: "// a\nf();\n" });
    const now = tree({
      [FILE]: "// b\nf();\n",
      "packages/thor/lib/b.ts": "g();\n",
      "packages/thor/CLAUDE.md": "# a\n",
      [AS]: "// b\nf();\n",
    });
    const changes = changesBetween(base, now, repo);
    expect([...changes.inert].sort()).toEqual([AS, "packages/thor/CLAUDE.md", FILE]);
    const p = plan(changes.files, enrolled, changes.inert);
    const inert = ["activesupport"];
    expect(p).toEqual({ run: ["thor"], skipped: [], shared: [], inert, live: true });
  });

  it("runs only the reasons and legacy gates when every change is inert", () => {
    const base = tree({ [FILE]: "// a\nf();\n" });
    const { files, inert } = changesBetween(base, tree({ [FILE]: "// b\nf();\n" }), repo);
    const schedule = steps(plan(files, enrolled, inert), false);
    expect(schedule.first.map((s) => s.label)).toEqual(["reasons", "legacy"]);
    expect([...schedule.units, ...schedule.last]).toEqual([]);
    const seen = files.filter((f) => !inert.has(f));
    expect(comparedPackages(seen, enrolled)).toEqual([]);
  });

  it("holds a recorded pass over an inert edit to a shared package, and drops it on a code edit", () => {
    const base = tree({ [FILE]: "f();\n", [AS]: "// a\nf();\n" });
    const inputs = ["packages/thor/lib", "packages/activesupport"];
    const ran = changesBetween(base, tree({ [FILE]: "g();\n" }), repo);
    const entry = { dirs: [], inputs: objects(ran.tree, inputs), passed: true };
    const p = plan(ran.files, enrolled, ran.inert);
    const result = { failed: [], units: { thor: entry } };

    const inertEdit = changesBetween(base, tree({ [AS]: "// b\nf();\n" }), repo);
    expect([...passedUnits(p, result, inertEdit.tree, false, objects)]).toEqual(["thor"]);
    const codeEdit = changesBetween(base, tree({ [AS]: "// b\ng();\n" }), repo);
    expect(isCurrent(entry, codeEdit.tree, objects)).toBe(false);
  });

  it("holds a recorded pass over a comment edit to a file with a code change, and drops it on a code edit", () => {
    const base = tree({ [FILE]: "f();\n", [AS]: "f();\n" });
    const inputs = ["packages/thor/lib", "packages/activesupport"];
    const ran = changesBetween(base, tree({ [FILE]: "// a\ng();\n", [AS]: "// a\ng();\n" }), repo);
    expect(ran.inert.size).toBe(0);
    const entry = { dirs: [], inputs: objects(ran.tree, inputs), passed: true };
    const p = plan(ran.files, enrolled, ran.inert);
    const result = { failed: [], units: { thor: entry } };

    const commentEdit = changesBetween(
      base,
      tree({ [FILE]: "// b\ng();\n", [AS]: "// b\n// c\ng();\n" }),
      repo,
    );
    expect([...passedUnits(p, result, commentEdit.tree, false, objects)]).toEqual(["thor"]);
    const thorEdit = changesBetween(base, tree({ [FILE]: "// b\nh();\n" }), repo);
    expect(isCurrent(entry, thorEdit.tree, objects)).toBe(false);
    const sharedEdit = changesBetween(base, tree({ [FILE]: "// a\ng();\n", [AS]: "h();\n" }), repo);
    expect(isCurrent(entry, sharedEdit.tree, objects)).toBe(false);
  });

  it("holds a recorded pass over a comment edit to an added file, and drops it on a code edit", () => {
    const ADDED = "packages/thor/lib/added.ts";
    const base = tree({ [FILE]: "f();\n" });
    const inputs = ["packages/thor/lib"];
    const ran = changesBetween(base, tree({ [ADDED]: "// a\ng();\n" }), repo);
    const entry = { dirs: [], inputs: objects(ran.tree, inputs), passed: true };
    const commentEdit = changesBetween(base, tree({ [ADDED]: "// b\ng();\n" }), repo);
    expect(isCurrent(entry, commentEdit.tree, objects)).toBe(true);
    const codeEdit = changesBetween(base, tree({ [ADDED]: "// b\nh();\n" }), repo);
    expect(isCurrent(entry, codeEdit.tree, objects)).toBe(false);
  });

  it("counts the version bump release:version writes as no change to a compared package", () => {
    const GEM = "packages/trailties/lib/gem-version.ts";
    const PKG = "packages/trailties/package.json";
    const gem = (tiny: number, pre: string) =>
      `const MAJOR = 0;\nconst TINY = ${tiny};\nconst PRE: string | null = ${pre};\n`;
    const base = tree({
      [GEM]: gem(0, '"alpha0.13"'),
      [PKG]: '{\n  "version": "0.1.0-alpha0.13"\n}\n',
    });
    const now = tree({ [GEM]: gem(1, "null"), [PKG]: '{\n  "version": "0.1.1"\n}\n' });
    const bump = changesBetween(base, now, repo);
    expect([...bump.inert].sort()).toEqual([GEM, PKG]);
    expect(
      comparedPackages(
        bump.files.filter((f) => !bump.inert.has(f)),
        new Set(["trailties"]),
      ),
    ).toEqual([]);
    const edit = changesBetween(base, tree({ [GEM]: gem(1, "null") + "f();\n" }), repo);
    expect(edit.inert.has(GEM)).toBe(false);
  });

  it("throws on a blob the repository does not hold", () => {
    const base = tree({ [FILE]: "// a\nf();\n" });
    const now = tree({ [FILE]: "// b\nf();\n" });
    const sha = git("rev-parse", `${base}:${FILE}`);
    rmSync(path.join(repo, ".git/objects", sha.slice(0, 2), sha.slice(2)), { force: true });
    expect(() => changesBetween(base, now, repo)).toThrow(`got "${sha} missing"`);
  });

  it("names both paths of a rename, neither inert, and undoes an added or deleted Markdown file", () => {
    const base = tree({ [FILE]: "// a\nf();\n", "packages/thor/a.md": "a" });
    const now = tree({
      [FILE]: null,
      "packages/rake/lib/b.ts": "// a\nf();\n",
      "packages/thor/a.md": null,
      "packages/thor/b.md": "b",
    });
    const changes = changesBetween(base, now, repo);
    expect(changes.files).toEqual([
      "packages/rake/lib/b.ts",
      "packages/thor/a.md",
      "packages/thor/b.md",
      FILE,
    ]);
    expect([...changes.inert]).toEqual(["packages/thor/a.md", "packages/thor/b.md"]);
    expect(git("ls-tree", "-r", "--name-only", changes.tree).split("\n")).toEqual([
      "packages/rake/lib/b.ts",
      "packages/thor/a.md",
    ]);
  });
});
