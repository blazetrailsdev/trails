import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { describe, expect, it } from "vitest";
import { Flipper } from "../../../lib/flipper.js";

const describedClass = Flipper.Expressions.NotEqual;
const call = describedClass.call.bind(describedClass) as (...args: unknown[]) => unknown;

describe("Flipper::Expressions::NotEqual", () => {
  describe("#call", () => {
    it("returns true when not equal", () => {
      expect(describedClass.call("basic", "plus")).toBe(true);
    });

    it("returns false when equal", () => {
      expect(describedClass.call("basic", "basic")).toBe(false);
    });

    it("raises ArgumentError for more arguments", () => {
      expect(() => call(20, 10, 20)).toThrow(ArgumentError);
    });
  });
});
