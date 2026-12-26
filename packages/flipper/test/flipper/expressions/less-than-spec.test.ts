import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { describe, expect, it } from "vitest";
import { Flipper } from "../../../lib/flipper.js";

const describedClass = Flipper.Expressions.LessThan;
const call = describedClass.call.bind(describedClass) as (...args: unknown[]) => unknown;

describe("Flipper::Expressions::LessThan", () => {
  describe("#call", () => {
    it("returns false when equal", () => {
      expect(describedClass.call(2, 2)).toBe(false);
    });

    it("returns true when less", () => {
      expect(describedClass.call(1, 2)).toBe(true);
    });

    it("returns true when less with args that need evaluation", () => {
      expect(describedClass.call(1, 2)).toBe(true);
    });

    it("returns false when greater", () => {
      expect(describedClass.call(2, 1)).toBe(false);
    });

    it("returns false when value evaluates to nil", () => {
      expect(describedClass.call(null, 1)).toBe(false);
      expect(describedClass.call(1, null)).toBe(false);
    });

    it("returns false when operands are not type-compatible", () => {
      expect(describedClass.call("25", 21)).toBe(false);
      expect(describedClass.call(21, "25")).toBe(false);
    });

    it("raises ArgumentError with no arguments", () => {
      expect(() => call()).toThrow(ArgumentError);
    });

    it("raises ArgumentError with one argument", () => {
      expect(() => call(10)).toThrow(ArgumentError);
    });
  });
});
