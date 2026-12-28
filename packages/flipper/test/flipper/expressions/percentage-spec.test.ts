import { rbDbl2num } from "@blazetrails/ruby-compat/numeric";
import { describe, expect, it } from "vitest";
import { Flipper } from "../../../lib/flipper.js";

const describedClass = Flipper.Expressions.Percentage;

describe("Flipper::Expressions::Percentage", () => {
  describe("#call", () => {
    it("returns numeric", () => {
      expect(describedClass.call(10)).toStrictEqual(rbDbl2num(10));
    });

    it("returns 0 if less than 0", () => {
      expect(describedClass.call(-1)).toBe(0);
    });

    it("returns 100 if greater than 100", () => {
      expect(describedClass.call(101)).toBe(100);
    });

    it("returns nil for values that can't be numbers", () => {
      for (const value of [{}, [], true, NaN]) {
        expect(describedClass.call(value)).toBeNull();
      }
    });
  });
});
