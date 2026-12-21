import { describe, expect, it } from "vitest";
import { RuntimeError } from "@blazetrails/ruby-compat";
import { HTML5, Nokogiri } from "../../lib/index.js";
import { Document } from "../../lib/xml/document.js";
import { EntityDecl } from "../../lib/xml/entity-decl.js";
import { ProcessingInstruction } from "../../lib/xml/processing-instruction.js";

describe("Nokogiri::XML::Document#create_entity (trails)", () => {
  it("passes each identifier through, and keeps an empty content apart from a nil one", () => {
    const doc = Document.parse("<!DOCTYPE a []><a/>");
    const external = doc.createEntity("e", EntityDecl.EXTERNAL_GENERAL_PARSED, "pub", "sys");
    expect([external.externalId, external.systemId, external.content]).toEqual([
      "pub",
      "sys",
      null,
    ]);
    expect(doc.createEntity("empty", null, null, null, "").content).toBe("");
    doc.dispose();
  });

  it("raises when libxml2 does not create the entity", () => {
    const doc = Document.parse("<a/>");
    expect(() => doc.createEntity("foo")).toThrow(new RuntimeError("Could not create entity"));
    doc.dispose();
  });

  it("raises instead of handing libxml2 a parse5 document", () => {
    const doc = HTML5.Document.parse("<p>");
    expect(() => doc.createEntity("foo")).toThrow("xmlAddDocEntity");
    expect(() => new ProcessingInstruction(doc, "foo", "bar")).toThrow("xmlNewDocPI");
  });
});

describe("Nokogiri::XML::ProcessingInstruction.new (trails)", () => {
  it("serializes its name and content, and yields itself", () => {
    const doc = Document.parse("<a/>");
    let yielded: unknown;
    const node = new ProcessingInstruction(doc, "foo", "bar", (n) => (yielded = n));
    expect(yielded).toBe(node);
    doc.root!.addChild(node);
    expect(doc.root!.toXml()).toBe("<a>\n  <?foo bar?>\n</a>");
    doc.dispose();
  });
});

describe("dealloc_node_i2 (trails)", () => {
  it("clears the sibling pointers of an unparented node before adding it to the document", () => {
    const doc = Document.parse("<a/>");
    const libxml = Nokogiri.LibXml2!;
    const [first, second] = ["b", "c"].map((name) => new ProcessingInstruction(doc, name, ""));
    libxml.XmlTreeCommonStruct.setNext(first.pointerId, second.pointerId);
    libxml.XmlTreeCommonStruct.setPrev(second.pointerId, first.pointerId);
    expect(libxml.XmlTreeCommonStruct.next(first.pointerId)).toBe(second.pointerId);
    expect(libxml.XmlTreeCommonStruct.prev(second.pointerId)).toBe(first.pointerId);
    expect(() => doc.dispose()).not.toThrow();
  });
});
