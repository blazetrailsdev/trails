import { readFile } from "fs/promises";
import * as path from "path";
import { describe, expect, it } from "vitest";
import { PAPERS_RE, plan, type StagedFile } from "../lib/staged.js";

const RECORDED = new Set(["rake", "thor"]);

function edited(file: string, ...lines: string[]): StagedFile {
  return { path: file, moved: false, diff: ["@@ -1 +1 @@", ...lines].join("\n") };
}

describe("staged plan", () => {
  it("regenerates nothing for a change no generated file reads", () => {
    expect(
      plan(
        [
          edited("packages/rake/lib/task.ts", "-    return 1;", "+    return 2;"),
          edited("packages/rake/lib/task.ts", "+export function run(): void {}"),
          edited("packages/rake/lib/task.ts", "+export type { Task };", "+export interface A {}"),
          edited("packages/rake/test/task.test.ts", "+export class A {}"),
          edited("packages/website/lib/a.ts", "+export class A {}"),
          edited("packages/rake/lib/constants.generated.ts", "+export const a = 1;"),
        ],
        RECORDED,
      ),
    ).toEqual({ conventions: false, papers: false, tables: [], records: [] });
  });

  it("rewrites the record for a class, constant or file that comes or goes", () => {
    for (const line of [
      "+export class A {}",
      "-export default abstract class A {}",
      "+export const A = {",
      "+  export namespace B {",
      "+export { A } from './a.js';",
      "+export * from './a.js';",
    ])
      expect(plan([edited("packages/rake/lib/task.ts", line)], RECORDED).records).toEqual(["rake"]);
    const added = { path: "packages/thor/lib/new.ts", moved: true, diff: "" };
    expect(plan([added], RECORDED).records).toEqual(["thor"]);
  });

  it("rewrites only the tables for an edited import", () => {
    const todo = plan([edited("packages/rake/lib/a.ts", '+import "./b.js";')], RECORDED);
    expect(todo).toMatchObject({ tables: ["rake"], records: [] });
  });

  it("reads the conventions and papers inputs by path", () => {
    expect(plan([edited("parity/conventions.ts")], RECORDED)).toMatchObject({
      conventions: true,
      papers: false,
    });
    expect(plan([edited("packages/rake/package.json")], RECORDED)).toMatchObject({
      conventions: false,
      papers: true,
    });
    expect(plan([edited("packages/rake/parity.config.ts")], RECORDED)).toMatchObject({
      conventions: true,
      papers: true,
    });
  });

  it("reads the papers inputs ci.yml gates", async () => {
    const root = path.resolve(import.meta.dirname, "../../..");
    const yml = await readFile(path.join(root, ".github/workflows/ci.yml"), "utf8");
    expect(yml).toContain(PAPERS_RE.source.replaceAll("\\/", "/"));
  });
});
