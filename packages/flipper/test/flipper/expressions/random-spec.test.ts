import { describe, expect, it } from "vitest";
import { Flipper } from "../../../lib/flipper.js";

const describedClass = Flipper.Expressions.Random;

describe("Flipper::Expressions::Random", () => {
  describe("#call", () => {
    it("returns random number based on max", () => {
      for (let i = 0; i < 100; i++) {
        expect(describedClass.call(10)).toBeBetween(0, 10);
      }
    });

    it("returns nil for values that can't be a max", () => {
      for (const value of ["abc", {}, [], Infinity, NaN]) {
        expect(describedClass.call(value)).toBeNull();
      }
    });
  });
});
