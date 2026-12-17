import type {} from "@blazetrails/vitest-matchers";
import { describe, expect, it } from "vitest";
import { Hashie } from "../lib/hashie.js";
import { Complex } from "@blazetrails/ruby-compat/complex";
import { extend, Kernel } from "@blazetrails/ruby-compat/include";
import { iseqLocationSetup, rbObjMethod } from "@blazetrails/ruby-compat/method";
import { Rational } from "@blazetrails/ruby-compat/rational";

const main = extend(
  {
    aMethodToMatchAgainst() {
      return "Hello world!";
    },
  },
  Kernel,
);
iseqLocationSetup(main.aMethodToMatchAgainst, "packages/hashie/test/utils.test.ts", 10);

describe("Hashie::Utils", () => {
  describe(".method_information", () => {
    it("states the module or class that a native method was defined in", () => {
      const boundMethod = rbObjMethod(main, ":dup");

      const message = Hashie.Utils.methodInformation(boundMethod);

      expect(message).toMatch("Kernel");
    });

    it("states the line a Ruby method was defined at", () => {
      const boundMethod = rbObjMethod(main, ":aMethodToMatchAgainst");

      const message = Hashie.Utils.methodInformation(boundMethod);

      expect(message).toMatch("packages/hashie/test/utils.test.ts");
    });
  });

  describe(".safe_dup", () => {
    it("returns the same object for values that cannot be duplicated", () => {
      const method = rbObjMethod(main, ":dup");
      const rational = new Rational(1, 1);
      const complex = new Complex(0, 1);
      expect(Hashie.Utils.safeDup(1)).toBe(1);
      expect(Hashie.Utils.safeDup(true)).toBe(true);
      expect(Hashie.Utils.safeDup(false)).toBe(false);
      expect(Hashie.Utils.safeDup(null)).toBeNil();
      expect(Hashie.Utils.safeDup(":sym")).toBe(":sym");
      expect(Hashie.Utils.safeDup(rational)).toBe(rational);
      expect(Hashie.Utils.safeDup(complex)).toBe(complex);
      expect(Hashie.Utils.safeDup(method)).toBe(method);
    });

    it("duplicates other values", () => {
      const value = ["hello"];

      expect(Hashie.Utils.safeDup(value)).toEqual(value);
      expect(Hashie.Utils.safeDup(value)).not.toBe(value);
    });
  });

  describe("a_method_to_match_against", () => {
    it("returns a greeting", () => {
      expect(main.aMethodToMatchAgainst()).toBe("Hello world!");
    });
  });
});
