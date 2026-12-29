import { Jbuilder } from "@blazetrails/jbuilder";
import { describe, expectTypeOf, it } from "vitest";

describe("Jbuilder", () => {
  it("encodes to a string", () => {
    const json = Jbuilder.encode(async (json) => {
      await json.name("Rails");
      await json.setBang("version", 8);
      json.extractBang({ a: 1 }, "a");
    });
    expectTypeOf(json).toEqualTypeOf<Promise<string>>();
    expectTypeOf(Jbuilder.new()).toEqualTypeOf<Promise<Jbuilder>>();
  });

  it("rejects an option it does not take", () => {
    // @ts-expect-error Ruby raises ArgumentError: unknown keyword: :indent
    Jbuilder.encode({ indent: 2 }, () => {});
  });
});
