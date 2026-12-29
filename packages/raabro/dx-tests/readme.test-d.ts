import { Raabro, type Input, type Tree } from "@blazetrails/raabro";
import { describe, expectTypeOf, it } from "vitest";

declare const input: Input;

describe("Raabro", () => {
  it("matches a string or an expression against the input", () => {
    expectTypeOf(Raabro.str("plus", input, "+")).toEqualTypeOf<Tree>();
    expectTypeOf(Raabro.rex("int", input, /-?[0-9]+/)).toEqualTypeOf<Tree>();
    // @ts-expect-error Ruby raises ArgumentError: wrong number of arguments (given 2, expected 3)
    Raabro.str("plus", input);
  });
});
