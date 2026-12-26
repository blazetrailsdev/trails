import { rbDbl2num } from "@blazetrails/ruby-compat/numeric";
import { describe, expect, it } from "vitest";
import { Flipper } from "../../../lib/flipper.js";

const describedClass = Flipper.Expressions.Number;

describe("Flipper::Expressions::Number", () => {
  describe("#call", () => {
    it("returns Integer for Integer", () => {
      expect(describedClass.call(10)).toBe(10);
    });

    it("returns Float for Float", () => {
      expect(describedClass.call(10.1)).toBe(10.1);
      expect(describedClass.call(rbDbl2num(10))).toStrictEqual(rbDbl2num(10));
    });

    it("returns Integer for String", () => {
      expect(describedClass.call("10")).toBe(10);
    });

    it("returns Float for String", () => {
      expect(describedClass.call("10.0")).toStrictEqual(rbDbl2num(10));
      expect(describedClass.call("10.1")).toBe(10.1);
    });

    it("returns nil for values that can't be numbers", () => {
      for (const value of [{}, [], { a: 1 }, [1]]) {
        expect(describedClass.call(value)).toBeNull();
      }
    });
  });
});
