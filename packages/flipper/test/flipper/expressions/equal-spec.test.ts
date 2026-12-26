import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { describe, expect, it } from "vitest";
import { Flipper } from "../../../lib/flipper.js";

const describedClass = Flipper.Expressions.Equal;
const call = describedClass.call.bind(describedClass) as (...args: unknown[]) => unknown;

describe("Flipper::Expressions::Equal", () => {
  describe("#call", () => {
    it("returns true when equal", () => {
      expect(describedClass.call("basic", "basic")).toBe(true);
    });

    it("returns false when not equal", () => {
      expect(describedClass.call("basic", "plus")).toBe(false);
    });

    it("returns false when value evaluates to nil", () => {
      expect(describedClass.call(null, 1)).toBe(false);
      expect(describedClass.call(1, null)).toBe(false);
    });

    it("raises ArgumentError with no arguments", () => {
      expect(() => call()).toThrow(ArgumentError);
    });

    it("raises ArgumentError with one argument", () => {
      expect(() => call(10)).toThrow(ArgumentError);
    });
  });
});
