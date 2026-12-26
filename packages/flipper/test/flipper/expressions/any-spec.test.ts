import { describe, expect, it } from "vitest";
import { Flipper } from "../../../lib/flipper.js";

const describedClass = Flipper.Expressions.Any;

describe("Flipper::Expressions::Any", () => {
  describe("#call", () => {
    it("returns true if any args evaluate as true", () => {
      expect(describedClass.call(true, false)).toBe(true);
    });

    it("returns false if all args evaluate as false", () => {
      expect(describedClass.call(false, false)).toBe(false);
    });

    it("returns false with empty args", () => {
      expect(describedClass.call()).toBe(false);
    });
  });
});
