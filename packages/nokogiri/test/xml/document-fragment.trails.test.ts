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
    expect(fragment.isFragment()).toBe(true);
    expect(Nokogiri.LibXml2!.XmlTreeCommonStruct.doc(fragment.pointerId)).toBe(doc.pointerId);
    expect(fragment.children.first()!.parent).toBe(fragment);
  });

  it("evaluates XPath from a fragment as libxml2 does", () => {
    const doc = Document.parse("<root><z/></root>");
    const fragment = doc.fragment("<b/><a><b/></a>");
    const names = (node: Node, path: string) => node.xpath(path).map((n) => n.name);
    const b = fragment.atXpath("./a/b")!;
    expect(names(fragment.atXpath("./a")!, "..")).toEqual([]);
    expect(names(b, "ancestor::node()")).toEqual(["a"]);
    expect(names(b, "../..")).toEqual([]);
    expect(names(fragment, ". | .//a | .//b | //z").join(" ")).toBe("#document-fragment b a b z");
    expect(names(fragment, ". | /*")).toEqual(["#document-fragment", "root"]);
  });

  it("orders a union of two trees as libxml2's timsort does", () => {
    const doc = Document.parse(`<root k="1"><z/>t<z k="2">u<q/></z></root>`);
    const fragment = doc.fragment(`<b/>x<a k="3"><b>y</b><c/></a>`);
    const names = (path: string) => fragment.xpath(path).map((n) => n.name);
    expect(names("/* | ./a/preceding::node()")).toEqual(["b", "root", "text"]);
    expect(names("//@k | . | /root/z")).toEqual(["k", "k", "#document-fragment", "z", "z"]);
  });

  it("merges the runs of a union of 160 nodes as libxml2's timsort does", () => {
    const seq = Array.from({ length: 80 }, (_, i) => i + 1);
    const doc = Document.parse(`<root>${seq.map((i) => `<z>z${i}</z>`).join("")}</root>`);
    const fragment = doc.fragment(seq.map((i) => `<a><b>b${i}</b></a>`).join(""));
    const third = (rest: number) => `./a[position() mod 3 = ${rest}]/b`;
    const union = `${third(0)} | ${third(1)} | ./a/b | /root/z[position() mod 2 = 0] | /root/z`;
    expect(fragment.xpath(union).map((n) => n.content)).toEqual(
      ["b", "z"].flatMap((name) => seq.map((i) => `${name}${i}`)),
    );
  });

  it("Node#parse recovers from bytes that yield no nodes", () => {
    const root = Document.parse("<root/>").root!;
    expect(root.parse(new TextEncoder().encode("</foo>"))).toHaveLength(0);
    expect(DocumentFragment.parse(new TextEncoder().encode("<b>é</b>")).text()).toBe("é");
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
