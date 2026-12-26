import { describe, expect, it } from "vitest";
import { Flipper } from "../../../lib/flipper.js";

const describedClass = Flipper.Types.Boolean;

describe("Flipper::Types::Boolean", () => {
  it("defaults value to true", () => {
    const boolean = new describedClass();
    expect(boolean.value).toBe(true);
  });

  it("allows overriding default value", () => {
    const boolean = new describedClass(false);
    expect(boolean.value).toBe(false);
  });

  it("returns true for nil value", () => {
    const boolean = new describedClass(null);
    expect(boolean.value).toBe(true);
  });

  it("typecasts value", () => {
    const boolean = new describedClass(1);
    expect(boolean.value).toBe(true);
  });
});
