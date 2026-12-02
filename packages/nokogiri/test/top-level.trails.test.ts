import { describe, expect, it } from "vitest";

import { CSS, Nokogiri, XML } from "../lib/index.js";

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

  it("DocumentFragment#deconstruct is its children", () => {
    const frag = XML.fragment("<a/>text<b/>");
    expect(frag.deconstruct()).toEqual(frag.children.toA());
    expect(frag.deconstruct()).toHaveLength(3);
  });
});
