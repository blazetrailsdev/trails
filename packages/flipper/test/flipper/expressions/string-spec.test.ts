import { describe, expect, it } from "vitest";
import { Flipper } from "../../../lib/flipper.js";

const describedClass = Flipper.Expressions.String;

describe("Flipper::Expressions::String", () => {
  describe("#call", () => {
    it("returns String for Numeric", () => {
      expect(describedClass.call(10)).toEqual("10");
    });

    it("returns String", () => {
      expect(describedClass.call("test")).toEqual("test");
    });
  });
});
