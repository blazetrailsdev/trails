import * as DidYouMean from "@blazetrails/did-you-mean";
import { describe, expectTypeOf, it } from "vitest";

describe("SpellChecker", () => {
  it("answers the corrections", () => {
    const checker = new DidYouMean.SpellChecker({ dictionary: ["email", "fail"] });
    expectTypeOf(checker.correct("meail")).toEqualTypeOf<string[]>();
  });

  it("needs a dictionary", () => {
    // @ts-expect-error Ruby raises ArgumentError: missing keyword: :dictionary
    new DidYouMean.SpellChecker({});
  });
});

describe("distances", () => {
  it("are numbers", () => {
    expectTypeOf(DidYouMean.Levenshtein.distance("a", "b")).toEqualTypeOf<number>();
    expectTypeOf(DidYouMean.JaroWinkler.distance("a", "b")).toEqualTypeOf<number>();
  });
});
