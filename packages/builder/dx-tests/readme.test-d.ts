import * as Builder from "@blazetrails/builder";
import { describe, expectTypeOf, it } from "vitest";

describe("XmlMarkup", () => {
  it("answers any tag, and what it has built", () => {
    const xml = new Builder.XmlMarkup({ indent: 2 });
    xml.person((x: typeof xml) => x.name("Jim"));
    expectTypeOf(xml.isNil()).toEqualTypeOf<boolean>();
    // @ts-expect-error a nested tag raises TypeError in Ruby: String can't be coerced into Integer
    new Builder.XmlMarkup({ indent: "2" });
  });
});
