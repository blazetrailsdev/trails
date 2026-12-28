import { readFile } from "fs/promises";
import * as path from "path";
import { describe, expect, it } from "vitest";
import { SOURCES } from "../../../vendor/sources.js";
import { sourceRoot } from "../lib/vendored.js";
import { activeVersion } from "../lib/vendored-sources.js";
import { HOOKS, PAPERS_RE } from "../../../parity/hooks.js";
import * as staged from "../lib/staged.js";
import { missingClones, toStage, type StagedFile } from "../lib/staged.js";

const COMPARED = new Set(["rake", "thor"]);
const GENERATORS = HOOKS.generators!;
const [CONVENTIONS, PAPERS] = GENERATORS;
const GEM = { name: "gem", tsRoot: "lib" };

const plan = (files: readonly StagedFile[], compared: ReadonlySet<string>) =>
  staged.plan(files, compared, GENERATORS);

function edited(file: string, before = "", after = before): StagedFile {
  return { path: file, before: `const x = 1;\n${before}`, after: `const x = 2;\n${after}` };
}

describe("staged classPathsRuns", () => {
  it("pairs every record in one run, so one package's seats do not stale the next", () => {
    expect(
      staged.classPathsRuns({ records: ["activejob", "activesupport"], tables: ["rake", "thor"] }),
    ).toEqual([
      ["--package", "activejob", "--package", "activesupport"],
      ["--walk", "--package", "rake", "--package", "thor"],
    ]);
    expect(staged.classPathsRuns({ records: [], tables: [] })).toEqual([]);
  });
});

describe("staged plan", () => {
  it("regenerates nothing for a change no generated file reads", () => {
    const lib = "packages/rake/lib/task.ts";
    expect(
      plan(
        [
          edited(lib, "export class A {}", "export class A extends B {}"),
          edited(lib, "", "export function run(): void {}\nexport type { Task };"),
          edited("packages/rake/test/task.test.ts", "", "export class A {}"),
          edited("packages/website/lib/a.ts", "", "export class A {}"),
          edited("packages/rake/lib/constants.generated.ts", "", "export const a = 1;"),
        ],
        COMPARED,
      ),
    ).toEqual({ generators: [], tables: [], records: [], staleTables: false });
  });

  it("rewrites the record for a class, constant or file that comes or goes", () => {
    for (const [before, after] of [
      ["", "export class A {}"],
      ["export default abstract class A {}", ""],
      ["", "  export namespace B {"],
      ["export {\n  A,\n};", "export {\n  A,\n  B,\n};"],
      ["", "export * from './a.js';"],
    ])
      expect(plan([edited("packages/rake/lib/task.ts", before, after)], COMPARED).records).toEqual([
        "rake",
      ]);
    const added = { path: "packages/thor/lib/new.ts", before: "", after: "const a = 1;" };
    expect(plan([added], COMPARED).records).toEqual(["thor"]);
  });

  it("rewrites only the tables for an edited import", () => {
    const todo = plan([edited("packages/rake/lib/a.ts", "", 'import "./b.js";')], COMPARED);
    expect(todo).toMatchObject({ tables: ["rake"], records: [] });
  });

  it("reads the conventions and papers inputs by path", () => {
    expect(plan([edited("packages/rake/parity.config.ts")], COMPARED)).toMatchObject({
      generators: [CONVENTIONS, PAPERS],
    });
  });

  it.each([
    "packages/parity/lib/conventions.ts",
    "parity/conventions.ts",
    "parity.config.ts",
    "packages/rake/parity.config.ts",
    "vendor/sources.ts",
  ])("says %s may stale every package's tables, and rewrites none", (file) => {
    expect(plan([edited(file)], COMPARED)).toMatchObject({
      tables: [],
      records: [],
      staleTables: true,
    });
  });

  it("regenerates nothing for the version bump release:version writes", () => {
    const manifest = (v: string) =>
      `{\n  "name": "@blazetrails/rake",\n  "version": "${v}",\n  "license": "MIT"\n}\n`;
    const gem = (pre: string) =>
      `const MAJOR = 0;\nconst PRE: string | null = ${pre};\nexport const V = PRE;\n`;
    const bump = [
      { path: "packages/rake/package.json", before: manifest("0.1.0"), after: manifest("0.1.1") },
      {
        path: "packages/trailties/lib/gem-version.ts",
        before: gem("null"),
        after: gem('"alpha1"'),
      },
    ];
    expect(plan(bump, new Set(["rake", "trailties"]))).toMatchObject({
      generators: [],
      tables: [],
      records: [],
    });
    const license = { ...bump[0], after: manifest("0.1.1").replace("MIT", "ISC") };
    expect(plan([license], COMPARED).generators).toEqual([PAPERS]);
  });

  it("reads the modules of one gem in its root tree, and runs no generator it names none of", () => {
    const files = [edited("parity.config.ts"), edited("lib/a.ts", "", "export class A {}")];
    const todo = staged.plan(files, new Set(["gem"]), [], GEM);
    expect(todo).toMatchObject({ generators: [], records: ["gem"], tables: [] });
    const written = new Map([
      ["lib/constants.generated.ts", "1"],
      ["parity/constant-residue.json", "2"],
      ["test/a.test.ts", "3"],
    ]);
    expect(toStage(todo, new Map(), written, GEM)).toEqual([
      "lib/constants.generated.ts",
      "parity/constant-residue.json",
    ]);
  });

  it("reads the papers inputs ci.yml gates", async () => {
    const root = path.resolve(import.meta.dirname, "../../..");
    const yml = await readFile(path.join(root, ".github/workflows/ci.yml"), "utf8");
    expect(yml).toContain(PAPERS_RE.source.replaceAll("\\/", "/"));
  });
});

describe("missingClones", () => {
  it("names a version directory a bump added and this worktree lacks", () => {
    const [bumped, linked] = SOURCES;
    expect(missingClones([bumped, linked], (file) => file === sourceRoot(linked))).toEqual([
      `${bumped.name}/${activeVersion(bumped)}`,
    ]);
    expect(missingClones([bumped, linked], () => true)).toEqual([]);
  });
});

describe("toStage", () => {
  const none = { generators: [], tables: [], records: [], staleTables: false };
  const after = new Map([
    ["LICENSES.md", "1"],
    ["packages/rake/lib/constants.generated.ts", "2"],
    ["packages/rake/lib/task.ts", "3"],
    ["packages/thor/lib/thor.ts", "4"],
    ["packages/thor/parity/constant-residue.json", "5"],
  ]);

  it("stages only what the generators that ran write", () => {
    expect(toStage(none, new Map(), after)).toEqual([]);
    expect(toStage({ ...none, generators: [PAPERS] }, after, after)).toEqual(["LICENSES.md"]);
    expect(toStage({ ...none, tables: ["rake"] }, new Map(), after)).toEqual([
      "packages/rake/lib/constants.generated.ts",
      "packages/rake/lib/task.ts",
    ]);
  });

  it("stages the record of each package whose record is rewritten, one it adds or deletes included", () => {
    const before = new Map([["packages/thor/parity/constant-residue.json", "5"]]);
    for (const gem of [undefined, GEM])
      expect(toStage({ ...none, records: ["thor"] }, before, after, gem)).toEqual([
        "packages/thor/lib/thor.ts",
        "packages/thor/parity/constant-residue.json",
      ]);
    expect(toStage({ ...none, records: ["rake"] }, new Map(), after)).not.toContain(
      "packages/thor/parity/constant-residue.json",
    );
  });

  it("leaves a module's unstaged edits alone, and throws when its block was rewritten", () => {
    const todo = { ...none, tables: ["rake"] };
    const file = "packages/rake/lib/task.ts";
    expect(toStage(todo, new Map([[file, "3"]]), after)).not.toContain(file);
    expect(() => toStage(todo, new Map([[file, "0"]]), after)).toThrow(/stage it yourself/);
  });
});
