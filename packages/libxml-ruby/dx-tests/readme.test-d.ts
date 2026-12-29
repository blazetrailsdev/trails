import { XML } from "@blazetrails/libxml-ruby";
import { describe, expectTypeOf, it } from "vitest";

describe("XML", () => {
  it("parses a document", () => {
    const doc = XML.Parser.string("<a/>").parse();
    expectTypeOf(doc).toEqualTypeOf<InstanceType<typeof XML.Document>>();
    expectTypeOf(doc.root).not.toBeAny();
    // @ts-expect-error Ruby raises TypeError: You must supply a string or an IO
    XML.Parser.string(1);
  });
});
