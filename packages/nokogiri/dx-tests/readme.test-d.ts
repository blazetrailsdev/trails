import { Nokogiri, type Document } from "@blazetrails/nokogiri";
import { describe, expectTypeOf, it } from "vitest";

describe("Nokogiri", () => {
  it("parses a document, and searches it", () => {
    const doc = Nokogiri.XML("<a><b>1</b></a>");
    expectTypeOf(doc).toMatchTypeOf<Document>();
    expectTypeOf(doc.atCss("b")?.content).toEqualTypeOf<string | null | undefined>();
    expectTypeOf(doc.css("b").length).toEqualTypeOf<number>();
    expectTypeOf(doc.toXml()).toEqualTypeOf<string>();
    // @ts-expect-error Ruby raises TypeError: no implicit conversion of Integer into String
    Nokogiri.XML(1);
  });
});
