import { describe, expect, it } from "vitest";
import { Flipper } from "../../../lib/flipper.js";

const describedClass = Flipper.Expressions.PercentageOfActors;

describe("Flipper::Expressions::PercentageOfActors", () => {
  describe("#call", () => {
    it("returns true when string in percentage enabled", () => {
      expect(describedClass.call("User;1", 42)).toBe(true);
    });

    it("returns true when string in fractional percentage enabled", () => {
      expect(describedClass.call("User;1", 41.687)).toBe(true);
    });

    it("returns false when string in percentage enabled", () => {
      expect(describedClass.call("User;1", 0)).toBe(false);
    });

    it("changes value based on feature_name so not all actors get all features first", () => {
      expect(describedClass.call("User;1", 70, { context: { featureName: "a" } })).toBe(true);
      expect(describedClass.call("User;1", 70, { context: { featureName: "b" } })).toBe(false);
    });

    it("returns false for percentages that aren't numbers", () => {
      for (const value of [null, "50", {}, []]) {
        expect(describedClass.call("User;1", value)).toBe(false);
      }
    });
  });
});
