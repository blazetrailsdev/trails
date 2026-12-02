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

  it("root= leaves the root in place when the new root is from another document", () => {
    const doc = XmlDocument.parse("<a/>");
    const other = XmlDocument.parse("<b/>");
    expect(() => {
      doc.root = other.root;
    }).toThrow("Could not reparent node (xmlDocCopyNode)");
    expect(doc.root!.name).toBe("a");
    doc.dispose();
    other.dispose();
  });

  it("canonicalize with a block calls it for the children of a node it hid", () => {
    const doc = XmlDocument.parse(`<a xmlns:x="urn:x"><b><c/></b></a>`);
    const c14n = doc.canonicalize(
      null,
      null,
      null,
      (node) => (node as { name?: string }).name !== "b",
    );
    expect(c14n).toBe(`<a xmlns:x="urn:x"><c></c></a>`);
    doc.dispose();
  });
});
