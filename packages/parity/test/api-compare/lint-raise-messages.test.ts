import { describe, expect, it } from "vitest";
import { compareRaises } from "../../lib/api-compare/lint-raise-messages.js";

const row = (ruby: string[], ts: string[], tsHelpers?: Record<string, string[]>) => ({
  package: "activerecord",
  rubyFile: "core.rb",
  rubyName: "find",
  tsFile: "core.ts",
  tsName: "find",
  ruby,
  ts,
  tsHelpers,
});
const raise = (name: string, ...message: string[]) => [
  `throw:${name}`,
  `msg:${name}:${JSON.stringify(message)}`,
];
const shapes = (...args: Parameters<typeof row>) =>
  compareRaises(row(...args)).findings.map((f) => f.shape);

describe("compareRaises", () => {
  it("tells a class the port does not throw from one it throws with other text", () => {
    const ruby = raise("ArgumentError", "no", "given");
    expect(shapes(ruby, raise("ArgumentError", "no", "given"))).toEqual([]);
    expect(shapes(ruby, raise("TypeError", "no", "given"))).toEqual(["class"]);
    expect(shapes(ruby, raise("ArgumentError", "none", "given"))).toEqual(["text"]);
    expect(shapes(ruby, ["throw:ArgumentError"])).toEqual(["text"]);
    expect(shapes(ruby, ["ref:check"])).toEqual(["class"]);
  });

  it("reads a same-file helper's throw, and folds identifier casing, the rails rename and inspect", () => {
    const ruby = raise("ArgumentError", "Rails has no query_constraints", "in");
    const ts = raise("ArgumentError", "Trails has no queryConstraints :", "] in");
    expect(shapes(ruby, ["ref:check"], { check: ts })).toEqual([]);
    expect(shapes(raise("A", "Unknown key"), raise("A", "unknown key"))).toEqual(["text"]);
    expect(shapes(raise("A", "", "is a_b: c"), raise("A", "is aB: c"))).toEqual(["text"]);
  });

  it("leaves out a class named Error unless the port throws one", () => {
    expect(compareRaises(row(raise("Error", "a"), raise("PgError", "b"))).compared).toBe(0);
    expect(shapes(raise("Error", "a"), raise("Error", "b"))).toEqual(["text"]);
  });
});
