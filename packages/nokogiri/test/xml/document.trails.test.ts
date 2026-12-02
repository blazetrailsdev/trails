import { describe, it, expect } from "vitest";
import { XmlDocument } from "../../lib/xml/document.js";

describe("Nokogiri::XML::Document (trails)", () => {
  it("records a non-fatal libxml2 warning in errors at its own level", () => {
    const doc = XmlDocument.parse('<a xmlns="rel"/>');

    expect(doc.root!.name).toBe("a");
    expect(doc.errors).toHaveLength(1);
    expect(doc.errors[0].level).toBe(1);
    expect(doc.errors[0].isWarning()).toBe(true);
    expect(doc.errors[0].isFatal()).toBe(false);
    expect(doc.errors[0].message).toContain("xmlns: URI rel is not absolute");
  });
});
