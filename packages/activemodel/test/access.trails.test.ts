import { describe, expect, it } from "vitest";
import { Access } from "../lib/access.js";

describe("Access", () => {
  it("flattens nested arrays and sends String names as well as Symbols", () => {
    const point = Object.assign(new Access(), { x: 1, y: 2, z: 3 });
    expect(point.valuesAt("x", [":y", ["z"]])).toEqual([1, 2, 3]);
    expect([...point.slice(["x", { toAry: () => ["z"] }]).keys()]).toEqual(["x", "z"]);
    expect(() => point.valuesAt(null)).toThrow("nil is not a symbol nor a string");
  });
});

describe("Access#slice with a code-only Symbol", () => {
  it("keys the result by its name", () => {
    const point = Object.assign(new Access(), { x: 1 });
    expect([...point.slice(":x").keys()]).toEqual(["x"]);
  });
});
