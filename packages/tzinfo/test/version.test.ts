import { describe, expect, it } from "vitest";
import { TZInfo } from "../lib/index.js";

describe("TCVersion", () => {
  it("version", () => {
    expect(/^\d+(\.\d+){2}(\.[a-z]+\d*)?$/.test(TZInfo.VERSION)).toBeTruthy();
  });
});
