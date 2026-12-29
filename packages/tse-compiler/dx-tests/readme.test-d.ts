import {
  parseLocalsSignature,
  tokenize,
  type LocalEntry,
  type Token,
} from "@blazetrails/tse-compiler";
import { describe, expectTypeOf, it } from "vitest";

describe("tse-compiler", () => {
  it("reads a template", () => {
    expectTypeOf(tokenize("<%= a %>")).toEqualTypeOf<Token[]>();
    expectTypeOf(parseLocalsSignature("(title: string)")).not.toBeAny();
    expectTypeOf<LocalEntry>().toHaveProperty("name");
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'encode' for an Integer
    tokenize(1);
  });
});
