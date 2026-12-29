import { describe, expect, it } from "vitest";
import { Document } from "../../lib/xml/document.js";
import { ElementDecl } from "../../lib/xml/element-decl.js";

describe("Nokogiri::XML::ElementDecl#content (trails)", () => {
  it("is nil where xmlNodeGetContent returns NULL, and an empty String where it does not", () => {
    const doc = Document.parse("<!DOCTYPE a [<!ELEMENT a EMPTY>]><a/>");
    const decl = doc.internalSubset!.children.first() as ElementDecl;
    expect(decl).toBeInstanceOf(ElementDecl);
    expect([decl.content, decl.text(), decl.innerText()]).toEqual([null, null, null]);
    expect([doc.root!.content, doc.root!.text(), doc.root!.innerText()]).toEqual(["", "", ""]);
    doc.dispose();
  });
});
