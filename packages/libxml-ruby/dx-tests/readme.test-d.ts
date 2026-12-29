import { XML } from "@blazetrails/libxml-ruby";
import { describe, expectTypeOf, it } from "vitest";

describe("XML", () => {
  it("parses a document", () => {
    const doc = XML.Parser.string("<a/>").parse();
    expectTypeOf(doc).toEqualTypeOf<InstanceType<typeof XML.Document>>();
    expectTypeOf(doc.root).toEqualTypeOf<InstanceType<typeof XML.Node> | null>();
    // @ts-expect-error Ruby raises TypeError: wrong argument type Integer (expected String)
    XML.Parser.string(1);
  });
});
