import { describe, expect, it } from "vitest";

import { HTML5, XML } from "../lib/index.js";

describe("Nokogiri::ClassResolver", () => {
  describe("Nokogiri::XML::Node", () => {
    it("finds the right things", () => {
      expect(new XML.Document().relatedClass("DocumentFragment")).toBe(XML.DocumentFragment);
      expect(new HTML5.Document().relatedClass("DocumentFragment")).toBe(HTML5.DocumentFragment);
    });
  });

  describe("Nokogiri::XML::Builder", () => {
    it("finds the right things", () => {
      expect(new XML.Builder().relatedClass("Document")).toBe(XML.Document);
    });
  });
});
