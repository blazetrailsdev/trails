import { Crass, type Node } from "@blazetrails/crass";
import { describe, expectTypeOf, it } from "vitest";

describe("Crass", () => {
  it("parses to nodes", () => {
    const tree = Crass.parse("a { color: red }", { preserveComments: true });
    expectTypeOf(tree).toEqualTypeOf<Node[]>();
    expectTypeOf(Crass.parseProperties("color: red")).toEqualTypeOf<Node[]>();
    expectTypeOf(Crass.Parser.stringify(tree)).toEqualTypeOf<string>();
  });

  it("rejects CSS that is not a string", () => {
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'encode' for an Integer
    Crass.parse(1);
  });
});
