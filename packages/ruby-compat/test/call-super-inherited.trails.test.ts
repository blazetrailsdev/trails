import { describe, expect, it } from "vitest";
import { inherited, rbCallSuper } from "../lib/include.js";
import { NoMethodError } from "../lib/no-method-error.js";

describe("rbCallSuper from an inherited hook", () => {
  it("answers nil where no ancestor defines inherited, as Class#inherited does", () => {
    class Parent {
      static [inherited](base: object): unknown {
        return rbCallSuper(this, Parent[inherited], base);
      }
    }
    expect(Parent[inherited](class extends Parent {})).toBeNull();
  });

  it("still raises for any other method with no super", () => {
    class Parent {
      static extended(base: object): unknown {
        return rbCallSuper(this, Parent.extended, base);
      }
    }
    expect(() => Parent.extended({})).toThrow(NoMethodError);
  });
});
