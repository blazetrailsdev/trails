import { describe, expect, it } from "vitest";
import { Version } from "../helper.js";

describe("TestHelper", () => {
  it("version comparison", () => {
    const v = new Version("2.0.1");

    expect(v.greaterThan("1")).toBeTruthy();
    expect(v.greaterThan("2")).toBeTruthy();
    expect(v.lessThan("3")).toBeTruthy();
    expect(v.lessThan("10")).toBeTruthy();

    expect(v.lessThan("2.1")).toBeTruthy();
    expect(v.lessThan("2.0.2")).toBeTruthy();
    expect(v.lessThan("2.0.1.1")).toBeTruthy();
    expect(v.lessThan("2.0.10")).toBeTruthy();

    expect(v.equals("2.0.1")).toBeTruthy();
  });
});
