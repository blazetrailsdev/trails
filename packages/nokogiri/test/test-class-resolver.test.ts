import { describe, expect, it } from "vitest";

import { HTML5, SAX, XML } from "../lib/index.js";
import { Nokogiri } from "../lib/namespaces.js";

type Related = { relatedClass(className: string): unknown };
type Namespace = Record<string, new () => Related>;
const HTML4 = (Nokogiri as unknown as { HTML4: Namespace & { SAX: Namespace } }).HTML4;

describe("Nokogiri::ClassResolver", () => {
  describe("Nokogiri::XML::Node", () => {
    // BLOCKED: nokogiri-html4-document-and-fragment
    it.skip("finds the right things", () => {
      expect(new XML.Document().relatedClass("DocumentFragment")).toBe(XML.DocumentFragment);
      expect(new HTML4.Document().relatedClass("DocumentFragment")).toBe(HTML4.DocumentFragment);
      expect(new HTML5.Document().relatedClass("DocumentFragment")).toBe(HTML5.DocumentFragment);
    });
  });

  describe("Nokogiri::XML::Builder", () => {
    // BLOCKED: nokogiri-html4-builder-and-node-description
    it.skip("finds the right things", () => {
      expect(new XML.Builder().relatedClass("Document")).toBe(XML.Document);
      expect(new HTML4.Builder().relatedClass("Document")).toBe(HTML4.Document);
      expect(new (HTML5 as unknown as Namespace).Builder().relatedClass("Document")).toBe(
        HTML5.Document,
      );
    });
  });

  describe("Nokogiri::XML::SAX::Parser", () => {
    // BLOCKED: nokogiri-xml-sax-parser-and-context
    it.skip("finds the right things", () => {
      const xmlSax = SAX as unknown as Namespace;
      expect(new xmlSax.Parser().relatedClass("ParserContext")).toBe(xmlSax.ParserContext);
      expect(new HTML4.SAX.Parser().relatedClass("ParserContext")).toBe(HTML4.SAX.ParserContext);
    });
  });
});
