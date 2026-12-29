import { describe, expect, it, vi } from "vitest";
import { RuntimeError, TypeError } from "@blazetrails/ruby-compat";
import { HTML5, Nokogiri } from "../../lib/index.js";
import { Document } from "../../lib/xml/document.js";
import { EntityDecl } from "../../lib/xml/entity-decl.js";
import { EntityReference } from "../../lib/xml/entity-reference.js";
import { ProcessingInstruction } from "../../lib/xml/processing-instruction.js";

describe("Nokogiri::XML::Document#create_entity (trails)", () => {
  it("passes each identifier through, and bounds content by its length, and keeps an empty one apart from nil", () => {
    const doc = Document.parse("<!DOCTYPE a []><a/>");
    const external = doc.createEntity("e", EntityDecl.EXTERNAL_GENERAL_PARSED, "pub", "sys");
    expect([external.externalId, external.systemId, external.content]).toEqual([
      "pub",
      "sys",
      null,
    ]);
    const bounded = doc.createEntity("bounded", null, null, null, "abc\u00e9def");
    expect(bounded.content).toBe("abc\u00e9def");
    Nokogiri.LibXml2!.setValue(bounded.pointerId + 44, 5, "i32");
    expect(bounded.content).toBe("abc\u00e9");
    expect(doc.createEntity("empty", null, null, null, "").content).toBe("");
    doc.dispose();
  });

  it("raises when libxml2 does not create the entity, and restores the error handler", () => {
    const doc = Document.parse("<a/>");
    const set = vi.spyOn(Nokogiri.LibXml2!, "xmlSetStructuredErrorFunc");
    expect(() => doc.createEntity("foo")).toThrow(new RuntimeError("Could not create entity"));
    expect(set.mock.calls).toEqual([
      [expect.any(Number), expect.any(Number)],
      [0, 0],
    ]);
    set.mockRestore();
    doc.dispose();
  });

  it("raises TypeError for a document that is not one", () => {
    const doc = Document.parse("<a/>");
    expect(() => new EntityReference("x" as never, "amp")).toThrow(
      new TypeError("wrong argument type String (expected xmlDoc)"),
    );
    expect(() => new EntityReference(doc.root as never, "amp")).toThrow(
      new TypeError("wrong argument type xmlNode (expected xmlDoc)"),
    );
    doc.dispose();
  });

  it("creates an entity and a processing instruction on an HTML5 document", () => {
    const doc = HTML5.Document.parse("<!DOCTYPE html><p>");
    expect(doc.createEntity("foo").name).toBe("foo");
    expect(new ProcessingInstruction(doc, "foo", "bar").content).toBe("bar");
  });

  it("creates an entity reference an HTML5 document can hold", () => {
    const doc = HTML5.Document.parse("<!DOCTYPE html><p>x");
    const reference = new EntityReference(doc, "amp");
    expect(reference.document).toBe(doc);
    const p = doc.atCss("p")!;
    expect(p.addChild(reference)).toBe(reference);
    expect(reference.parent).toBe(p);
    expect(p.toXml()).toBe("<p>x&amp;</p>");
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
    const { xmlAddChild } = libxml;
    const added: number[][] = [];
    const spy = vi.spyOn(libxml, "xmlAddChild").mockImplementation((parent, node) => {
      const { next, prev } = libxml.XmlTreeCommonStruct;
      added.push([node, next(node), prev(node)]);
      return xmlAddChild(parent, node);
    });
    try {
      doc.dispose();
    } finally {
      spy.mockRestore();
    }
    expect(added).toEqual([
      [first.pointerId, 0, 0],
      [second.pointerId, 0, 0],
    ]);
  });
});

describe("Nokogiri::XML::EntityDecl#text (trails)", () => {
  it("is an alias of Node#content, which EntityDecl#content does not replace", () => {
    const doc = Document.parse('<!DOCTYPE a [<!ENTITY e "E&#38;x">]><a/>');
    const entity = doc.internalSubset!.entities!["e"];
    expect([entity.content, entity.text(), entity.innerText()]).toEqual(["E&x", "", ""]);
    doc.dispose();
  });
});
