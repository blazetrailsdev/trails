import { rbInspect } from "@blazetrails/ruby-compat/object";
import { describe, expect, it } from "vitest";
import { Flipper } from "../../../lib/flipper.js";

const describedClass = Flipper.Expressions.Boolean;

describe("Flipper::Expressions::Boolean", () => {
  describe("#call", () => {
    for (const value of [true, "true", 1, "1"]) {
      it(`returns a true for ${rbInspect(value)}`, () => {
        expect(describedClass.call(value)).toBe(true);
      });
    }

    it("returns a true for false", () => {
      expect(describedClass.call(false)).toBe(false);
    });

    it('returns a true for "false"', () => {
      expect(describedClass.call("false")).toBe(false);
    });

    it("returns a true for 0", () => {
      expect(describedClass.call(0)).toBe(false);
    });

    it('returns a true for "0"', () => {
      expect(describedClass.call("0")).toBe(false);
    });

    it("returns a true for nil", () => {
      expect(describedClass.call(null)).toBe(false);
    });
  });
});
