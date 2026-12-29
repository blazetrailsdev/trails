import "@blazetrails/vitest-matchers/setup";
import { describe, expect, expectTypeOf, it } from "vitest";

describe("matchers", () => {
  it("extend expect", () => {
    const assertion = expect([1, 2]);
    expectTypeOf(assertion.toContainExactly(2, 1)).toEqualTypeOf<void>();
    expectTypeOf(assertion.toBeNil()).toEqualTypeOf<void>();
    expectTypeOf(expect(() => 1).toYieldControl()).toEqualTypeOf<Promise<void>>();
    // @ts-expect-error Ruby raises TypeError: no implicit conversion of Integer into Array
    assertion.toBeWithinDelta([1, 2]);
  });
});
