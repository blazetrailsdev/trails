import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { describe, it, expect, vi } from "vitest";
import { Nokogiri } from "../../lib/namespaces.js";
import { Document } from "../../lib/xml/document.js";
import { unlinkedNodes } from "../../lib/xml/node.js";

describe("Nokogiri::XML::Document (trails)", () => {
  it("dispose frees an unlinked node once, with the document", () => {
    const libxml = Nokogiri.LibXml2!;
    using xmlAddChild = vi.spyOn(libxml, "xmlAddChild");
    using xmlUnlinkNode = vi.spyOn(libxml, "xmlUnlinkNode");
    const doc = Document.parse("<root><a/><b/></root>");
    const a = doc.atXpath("/root/a")!;
    const freed = [[doc.pointerId, a.pointerId]];
    a.unlink();
    doc.dispose();
    doc.dispose();
    expect(xmlUnlinkNode).toHaveBeenCalledTimes(1);
    expect(xmlAddChild.mock.calls).toEqual(freed);
  });

  it("collecting a document frees its unlinked nodes, then the document, once", async () => {
    const libxml = Nokogiri.LibXml2!;
    using xmlAddChild = vi.spyOn(libxml, "xmlAddChild");
    using xmlFreeDoc = vi.spyOn(libxml, "xmlFreeDoc");
    const unlinked = (dispose: boolean) => {
      const doc = Document.parse("<root><a/></root>");
      const a = doc.atXpath("/root/a")!.unlink();
      const pointers = [doc.pointerId, a.pointerId];
      if (dispose) doc.dispose();
      return pointers;
    };
    const disposed = unlinked(true);
    const collected = [unlinked(false), unlinked(false)];

    setFlagsFromString("--expose-gc");
    const gc = runInNewContext("gc") as () => void;
    for (let i = 0; i < 50 && xmlFreeDoc.mock.calls.length < 3; i++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      gc();
    }

    expect(xmlAddChild.mock.calls[0]).toEqual(disposed);
    const byDocument = (a: number[], b: number[]) => a[0] - b[0];
    expect(xmlAddChild.mock.calls.slice(1).sort(byDocument)).toEqual(collected.sort(byDocument));
    expect(xmlFreeDoc.mock.calls.slice(1).sort(byDocument)).toEqual(
      collected.map(([doc]) => [doc]),
    );
  });

  it("pins a node to its libxml2 document", () => {
    const doc = Document.parse("<root><a/></root>");
    const other = Document.parse("<other/>");
    const a = doc.atXpath("/root/a")!;
    Object.assign(a, { document: other });
    a.unlink();
    expect(unlinkedNodes.get(doc.pointerId)).toEqual(new Set([a.pointerId]));
    expect(unlinkedNodes.has(other.pointerId)).toBe(false);
  });

  it("frees a document through libxml2-wasm, disposing its DTD wrapper", () => {
    const xdoc = Nokogiri.LibXml2!.XmlDocument.fromString("<!DOCTYPE a [<!ELEMENT a ANY>]><a/>");
    const dtd = xdoc.dtd! as unknown as { _ptr: number };
    xdoc.dispose();
    expect(dtd._ptr).toBe(0);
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

  it("does not create an external subset on an HTML5 document", () => {
    const doc = Nokogiri.HTML5.parse("<p>x</p>") as unknown as Document;
    expect(() => doc.createExternalSubset("a", null, null)).toThrow("xmlNewDtd");
  });
});
