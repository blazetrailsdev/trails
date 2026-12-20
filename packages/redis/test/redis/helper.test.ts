import { describe, expect, it } from "vitest";
import { Version } from "../helper.js";

describe("TestHelper", () => {
  it("version comparison", () => {
    const v = new Version("2.0.1");

    expect(v.greaterThan("1")).toBe(true);
    expect(v.greaterThan("2")).toBe(true);
    expect(v.lessThan("3")).toBe(true);
    expect(v.lessThan("10")).toBe(true);

    expect(v.lessThan("2.1")).toBe(true);
    expect(v.lessThan("2.0.2")).toBe(true);
    expect(v.lessThan("2.0.1.1")).toBe(true);
    expect(v.lessThan("2.0.10")).toBe(true);

    expect(v.equals("2.0.1")).toBe(true);
  });
});
