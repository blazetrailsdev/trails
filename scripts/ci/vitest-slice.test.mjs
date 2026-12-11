import { describe, it, expect } from "vitest";
import { pattern, slice } from "./vitest-slice.mjs";

describe("vitest-slice", () => {
  const names = ["T > a", "T > b", "T > c", "T > d", "T > e"];

  it("deals every test into exactly one slice", () => {
    const slices = [1, 2, 3].map((k) => slice(names, k, 3));
    expect(slices).toEqual([["T > a", "T > d"], ["T > b", "T > e"], ["T > c"]]);
    expect(slices.flat().sort()).toEqual(names);
  });

  it("anchors and escapes the full names", () => {
    const re = new RegExp(pattern(["T > sql (structure)", "T > sql"]));
    expect(re.test("T sql (structure)")).toBe(true);
    expect(re.test("T sql")).toBe(true);
    expect(re.test("T sql structure migrations when adding column")).toBe(false);
  });
});
