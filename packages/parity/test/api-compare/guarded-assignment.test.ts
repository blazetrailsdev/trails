import * as ts from "typescript-5";
import { describe, expect, it } from "vitest";

import { guardedAssignment, isGuardedExport } from "../../lib/api-compare/guarded-assignment.js";

const parse = (source: string) => ts.createSourceFile("s.ts", source, ts.ScriptTarget.Latest);

const guarded = [
  "export let ForkTracker: { _fork(): number } | undefined;",
  "if (canFork) {",
  "  ForkTracker = { _fork() { return 0; } };",
  "}",
].join("\n");

describe("guardedAssignment", () => {
  it("answers the object literal a top-level if arm assigns", () => {
    expect(guardedAssignment(parse(guarded), "ForkTracker")).toBeDefined();
  });

  it("answers nothing for an assignment inside a function", () => {
    const source =
      "export let X: object | undefined;\nfunction f() {\n  if (a) {\n    X = {};\n  }\n}";
    expect(guardedAssignment(parse(source), "X")).toBeUndefined();
  });

  it("answers nothing for an unguarded top-level assignment", () => {
    expect(guardedAssignment(parse("export let X: object;\nX = {};"), "X")).toBeUndefined();
  });

  it("answers nothing when two arms assign", () => {
    const source = "export let X: object;\nif (a) {\n  X = {};\n} else {\n  X = {};\n}";
    expect(guardedAssignment(parse(source), "X")).toBeUndefined();
  });
});

describe("isGuardedExport", () => {
  it("accepts an uninitialized export let assigned under a guard", () => {
    expect(isGuardedExport(guarded, "ForkTracker")).toBe(true);
  });

  it("rejects an export let that is never assigned", () => {
    expect(isGuardedExport("export let X: object | undefined;", "X")).toBe(false);
  });

  it("rejects an export default class", () => {
    expect(isGuardedExport("export default class X {}", "X")).toBe(false);
  });

  it("rejects an initialized export", () => {
    expect(isGuardedExport("export let X = {};\nif (a) {\n  X = {};\n}", "X")).toBe(false);
  });
});
