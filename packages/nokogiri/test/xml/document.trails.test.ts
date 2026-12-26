import { describe, it, expect, vi } from "vitest";
import { Nokogiri } from "../../lib/namespaces.js";
import { Document } from "../../lib/xml/document.js";

describe("Nokogiri::XML::Document (trails)", () => {
  it("dispose frees an unlinked node once, with the document", () => {
    const libxml = Nokogiri.LibXml2!;
    const xmlAddChild = vi.spyOn(libxml, "xmlAddChild");
    const xmlUnlinkNode = vi.spyOn(libxml, "xmlUnlinkNode");
    try {
      const doc = Document.parse("<root><a/><b/></root>");
      const [ptr, a] = [doc.pointerId, doc.atXpath("/root/a")!];
      const aPtr = a.pointerId;
      a.unlink();
      doc.dispose();
      doc.dispose();
      expect(xmlUnlinkNode).toHaveBeenCalledTimes(1);
      expect(xmlAddChild.mock.calls).toEqual([[ptr, aPtr]]);
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("dispose returns the memory of unlinked nodes to the heap", () => {
    const text = "x".repeat(1_000_000);
    const churn = () => {
      const doc = Document.parse(`<root><a>${text}</a></root>`);
      doc.atXpath("/root/a")!.unlink();
      doc.dispose();
    };
    churn();
    const { length } = Nokogiri.LibXml2!.heapU8();
    for (let i = 0; i < 50; i++) churn();
    expect(Nokogiri.LibXml2!.heapU8().length).toBe(length);
  });

  it("records a non-fatal libxml2 warning in errors at its own level", () => {
    const doc = Document.parse('<a xmlns="rel"/>');

    expect(doc.root!.name).toBe("a");
    expect(doc.errors).toHaveLength(1);
    expect(doc.errors[0].level).toBe(1);
    expect(doc.errors[0].isWarning()).toBe(true);
    expect(doc.errors[0].isFatal()).toBe(false);
    expect(doc.errors[0].message).toContain("xmlns: URI rel is not absolute");
  });

  it("canonicalize with a block calls it for the children of a node it hid", () => {
    const doc = Document.parse(`<a xmlns:x="urn:x"><b><c/></b></a>`);
    const c14n = doc.canonicalize(
      null,
      null,
      null,
      (node) => (node as { name?: string }).name !== "b",
    );
    expect(c14n).toBe(`<a xmlns:x="urn:x"><c></c></a>`);
    doc.dispose();
  });

  it("append is add_child, returning the added node", () => {
    const doc = new Document();
    const node = doc.createElement("a");
    expect(doc.append(node)).toBe(node);
    expect(doc.root).toBe(node);
    expect(() => doc.append("<b/>")).toThrow("A document may not have multiple root nodes.");
  });
});
