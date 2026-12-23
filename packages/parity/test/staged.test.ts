import { readFile } from "fs/promises";
import * as path from "path";
import { describe, expect, it } from "vitest";
import { SOURCES } from "../../../vendor/sources.js";
import { sourceRoot } from "../lib/vendored.js";
import { activeVersion } from "../lib/vendored-sources.js";
import { missingClones, PAPERS_RE, plan, toStage, type StagedFile } from "../lib/staged.js";

const COMPARED = new Set(["rake", "thor"]);

function edited(file: string, before = "", after = before): StagedFile {
  return { path: file, before: `const x = 1;\n${before}`, after: `const x = 2;\n${after}` };
}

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
    ).toEqual({ conventions: false, papers: false, tables: [], records: [], staleTables: false });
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
      conventions: true,
      papers: true,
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
      papers: false,
      tables: [],
      records: [],
    });
    const license = { ...bump[0], after: manifest("0.1.1").replace("MIT", "ISC") };
    expect(plan([license], COMPARED).papers).toBe(true);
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
  const none = { conventions: false, papers: false, tables: [], records: [], staleTables: false };
  const after = new Map([
    ["LICENSES.md", "1"],
    ["packages/rake/lib/constants.generated.ts", "2"],
    ["packages/rake/lib/task.ts", "3"],
    ["packages/thor/lib/thor.ts", "4"],
  ]);

  it("stages only what the generators that ran write", () => {
    expect(toStage(none, new Map(), after)).toEqual([]);
    expect(toStage({ ...none, papers: true }, after, after)).toEqual(["LICENSES.md"]);
    expect(toStage({ ...none, tables: ["rake"] }, new Map(), after)).toEqual([
      "packages/rake/lib/constants.generated.ts",
      "packages/rake/lib/task.ts",
    ]);
  });

  it("leaves a module's unstaged edits alone, and throws when its block was rewritten", () => {
    const todo = { ...none, tables: ["rake"] };
    const file = "packages/rake/lib/task.ts";
    expect(toStage(todo, new Map([[file, "3"]]), after)).not.toContain(file);
    expect(() => toStage(todo, new Map([[file, "0"]]), after)).toThrow(/stage it yourself/);
  });
});
