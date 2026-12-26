import { describe, expect, it } from "vitest";
import { Flipper } from "../../../lib/flipper.js";

const describedClass = Flipper.Expressions.All;

describe("Flipper::Expressions::All", () => {
  describe("#call", () => {
    it("returns true if all args evaluate as true", () => {
      expect(describedClass.call(true, true)).toBe(true);
    });

    it("returns false if any args evaluate as false", () => {
      expect(describedClass.call(false, true)).toBe(false);
    });

    it("returns true with empty args", () => {
      expect(describedClass.call()).toBe(true);
    });
  });
});
