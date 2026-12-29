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
    expectTypeOf(parseLocalsSignature("(title: string)")).toEqualTypeOf<LocalEntry[]>();
    expectTypeOf<LocalEntry>().toHaveProperty("name");
    // @ts-expect-error ERB::Util.tokenize raises NoMethodError in Ruby: undefined method 'chomp' for an Integer
    tokenize(1);
  });
});
