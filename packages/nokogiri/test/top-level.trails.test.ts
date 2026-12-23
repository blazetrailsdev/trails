import { describe, expect, it } from "vitest";

import { CSS, HTML5, Nokogiri, SAX, XML } from "../lib/index.js";

describe("Nokogiri top-level conveniences", () => {
  it("Nokogiri::XML() is Document.parse", () => {
    const doc = Nokogiri.XML("<root><a/></root>");
    expect(doc).toBeInstanceOf(XML.Document);
    expect(doc.root!.name).toBe("root");
    expect(Nokogiri.XML.name).toBe("Nokogiri::XML");
  });

  it("XML.parse is Document.parse", () => {
    expect(XML.parse("<root/>").root!.name).toBe("root");
  });

  it("CSS.parse answers the selector's AST", () => {
    expect(CSS.parse("a, b")).toHaveLength(2);
  });

  it("ClassResolver#related_class finds the sibling class in the receiver's namespace", () => {
    expect(new XML.Document().relatedClass("DocumentFragment")).toBe(XML.DocumentFragment);
    expect(new HTML5.Document().relatedClass("DocumentFragment")).toBe(HTML5.DocumentFragment);
    expect(new XML.Builder().relatedClass("Document")).toBe(XML.Document);
    const parser = new SAX.Parser(new SAX.Document()) as unknown as {
      relatedClass(className: string): unknown;
    };
    expect(parser.relatedClass("Document")).toBe(SAX.Document);
    expect(parser.relatedClass("ParserContext")).toBe(SAX.ParserContext);
    expect(parser.relatedClass("NoSuchClass")).toBeNull();
  });

  it("DTD#keys and Document#inspect_attributes are the class's own", () => {
    expect(Object.hasOwn(XML.DTD.prototype, "keys")).toBe(true);
    expect(Object.hasOwn(XML.DTD.prototype, "each")).toBe(true);
    expect(
      (new XML.Document() as unknown as { inspectAttributes(): string[] }).inspectAttributes(),
    ).toEqual(["name", "children"]);
  });

  it("DocumentFragment#deconstruct is its children", () => {
    const frag = XML.fragment("<a/>text<b/>");
    expect(frag.deconstruct()).toEqual(frag.children.toA());
    expect(frag.deconstruct()).toHaveLength(3);
  });
});
