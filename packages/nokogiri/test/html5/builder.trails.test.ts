import { describe, expect, it } from "vitest";
import "../../lib/index.js";
import { HTML5 } from "../../lib/namespaces.js";

describe("Nokogiri::HTML5::Builder", () => {
  it("builds an HTML5::Document, found through ClassResolver#related_class", () => {
    expect(new HTML5.Builder().relatedClass("Document")).toBe(HTML5.Document);
    expect(new HTML5.Builder().doc).toBeInstanceOf(HTML5.Document);
  });
});
