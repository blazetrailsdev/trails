import { describe, it, expect } from "vitest";

import { Nokogiri } from "../../lib/namespaces.js";
import { Document } from "../../lib/xml/document.js";
import type { Node } from "../../lib/xml/node.js";
import { DocumentFragment } from "../../lib/xml/document-fragment.js";

describe("Nokogiri::XML::DocumentFragment (trails)", () => {
  it("Node#fragment parses tags into the fragment's children", () => {
    const doc = Document.parse("<root><a1/></root>");
    const fragment = doc.atXpath("/root/a1")!.fragment("<b1>foo</b1><b2/>");
    expect(fragment).toBeInstanceOf(DocumentFragment);
    expect(fragment.children.map((n) => n.name)).toEqual(["b1", "b2"]);
  });

  it("is a document fragment node owned by its document", () => {
    const doc = Document.parse("<root/>");
    const fragment = new DocumentFragment(doc, "<b1/>");
    const { XmlTreeCommonStruct } = Nokogiri.LibXml2!;
    expect(fragment.isFragment()).toBe(true);
    expect(XmlTreeCommonStruct.doc(fragment.pointerId)).toBe(doc.pointerId);
    expect(fragment.children.first()!.parent).toBe(fragment);
  });

  it("evaluates XPath from a fragment as libxml2 does", () => {
    const doc = Document.parse("<root><z/></root>");
    const fragment = doc.fragment("<b/><a><b/></a>");
    expect(fragment.xpath(".//a | .//b").map((n) => n.name)).toEqual(["b", "a", "b"]);
    const names = (node: Node, path: string) => node.xpath(path).map((n) => n.name);
    const a = fragment.atXpath("./a")!;
    const b = fragment.atXpath("./a/b")!;
    expect(names(a, "..")).toEqual([]);
    expect(names(a, "parent::node()")).toEqual([]);
    expect(names(b, "ancestor::node()")).toEqual(["a"]);
    expect(names(b, "../..")).toEqual([]);
    expect(names(b, "/")).toEqual(["document"]);
    expect(names(fragment, ". | //z")).toEqual(["#document-fragment", "z"]);
    expect(names(fragment, ". | /*")).toEqual(["#document-fragment", "root"]);
  });

  it("an empty fragment has no children", () => {
    expect(new DocumentFragment(Document.parse("<root/>")).children).toHaveLength(0);
  });

  it("children= given a DocumentFragment inserts its children", () => {
    const doc = Document.parse("<root><a1/></root>");
    const a1 = doc.atXpath("/root/a1")!;
    a1.children = a1.fragment("<b1/><b2/>");
    expect(doc.xpath("/root/a1/node()").map((n) => n.name)).toEqual(["b1", "b2"]);
  });
});

describe("Nokogiri::XML::Node#inner_html (trails)", () => {
  it("serializes the children of a node in an XML document", () => {
    const doc = Document.parse("<root><a1><b1>foo</b1><b2/></a1></root>");
    expect(doc.atXpath("/root/a1")!.innerHtml()).toBe("<b1>foo</b1><b2></b2>");
  });
});
