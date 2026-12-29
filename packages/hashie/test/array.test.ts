import type {} from "@blazetrails/vitest-matchers";
import { beforeEach, describe, expect, it } from "vitest";
import { Hashie } from "../lib/hashie.js";

describe("Array", () => {
  describe("#inspect", () => {
    it("pretty prints as a Hashie::Array", () => {
      const array = new Hashie.Array([Symbol.for("a"), Symbol.for("b"), Symbol.for("c")]);
      expect(array.inspect()).toBe("#<Hashie::Array [:a, :b, :c]>");
    });
  });

  describe("#dig", () => {
    let array: InstanceType<typeof Hashie.Array>;

    beforeEach(() => {
      array = new Hashie.Array([Symbol.for("a"), Symbol.for("b"), Symbol.for("c")]);
    });

    it("works with a string index", () => {
      expect(array.dig("0")).toBe(Symbol.for("a"));
    });

    it("works with a numeric index", () => {
      expect(array.dig(1)).toBe(Symbol.for("b"));
    });

    describe("when array is empty", () => {
      beforeEach(() => {
        array = new Hashie.Array([]);
      });

      it("works with a first numeric and next string index", () => {
        expect(array.dig(0, "hello")).toBeNil();
      });

      it("throws an error with first string and next numeric index", () => {
        expect(() => array.dig("hello", 0)).toThrow(TypeError);
      });
    });
  });
});
