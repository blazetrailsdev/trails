import { Sanitize } from "@blazetrails/sanitize";
import { describe, expectTypeOf, it } from "vitest";

describe("Sanitize", () => {
  it("answers the cleaned HTML", () => {
    expectTypeOf(Sanitize.fragment("<b>a</b>", Sanitize.Config.RELAXED)).toEqualTypeOf<string>();
    expectTypeOf(Sanitize.document("<html></html>")).toEqualTypeOf<string>();
    expectTypeOf(new Sanitize({ elements: ["b"] }).fragment("<b>a</b>")).toEqualTypeOf<string>();
  });

  it("cleans CSS", () => {
    expectTypeOf(Sanitize.CSS.properties("color: red")).toEqualTypeOf<string>();
    expectTypeOf(Sanitize.CSS.stylesheet("a { color: red }")).toEqualTypeOf<string>();
  });

  it("rejects a config that is not a hash", () => {
    // @ts-expect-error Ruby raises TypeError: no implicit conversion of String into Hash
    Sanitize.fragment("<b>a</b>", "relaxed");
  });
});
