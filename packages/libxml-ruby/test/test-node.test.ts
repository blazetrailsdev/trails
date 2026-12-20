import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Encoding, File, TypeError, rbCTrueClass, rbObjEncoding } from "@blazetrails/ruby-compat";
import { LibXML } from "../lib/libxml-ruby.js";
import type { Document } from "../lib/document.js";
import type { Node } from "../lib/node.js";

describe("TestNode", () => {
  let fileName: string;
  let doc: Document | null;

  beforeEach(async () => {
    fileName = "model/bands.utf-8.xml";

    const file = File.join(import.meta.dirname, fileName);
    doc = await LibXML.XML.Document.file(file, {
      options: LibXML.XML.Parser.Options.NOBLANKS,
    });
  });

  afterEach(() => {
    doc = null;
  });

  function nodes() {
    return doc!.find("*[@country]");
  }

  function createDocumentChild(): Node {
    const doc = LibXML.XML.Document.string("<root><child/></root>");
    return doc.root!.children()[0];
  }

  it("doc class", () => {
    expect(doc).toBeInstanceOf(LibXML.XML.Document);
  });

  it("doc node type", () => {
    expect(doc!.nodeType).toBe(LibXML.XML.Node.DOCUMENT_NODE);
  });

  it("root class", () => {
    expect(doc!.root).toBeInstanceOf(LibXML.XML.Node);
  });

  it("root node type", () => {
    expect(doc!.root!.nodeType).toBe(LibXML.XML.Node.ELEMENT_NODE);
  });

  it("node class", () => {
    nodes().each((n) => {
      expect(n).toBeInstanceOf(LibXML.XML.Node);
    });
  });

  it("context", () => {
    const node = doc!.root!;
    const context = node.context();
    expect(context).toBeInstanceOf(LibXML.XML.XPath.Context);
  });

  it("find", () => {
    expect(nodes()).toBeInstanceOf(LibXML.XML.XPath.Object);
  });

  it("node child get", () => {
    expect(doc!.root!.isChild()).toBeExactInstanceOf(rbCTrueClass);
    expect(doc!.root!.child).toBeInstanceOf(LibXML.XML.Node);

    expect(rbObjEncoding(doc!.root!.child!.name!)).toBe(Encoding.UTF_8);
    expect(doc!.root!.child!.name).toBe("m\u00F6tley_cr\u00FCe");
  });

  it("node doc", () => {
    nodes().each((n) => {
      // eslint-disable-next-line vitest/no-conditional-expect
      if (n.isDocument()) expect(n.doc).toBeInstanceOf(LibXML.XML.Document);
    });
  });

  it("name", () => {
    const node = doc!.root!.children().at(-1)!;
    expect(node.name).toBe("iron_maiden");
  });

  it("node find", () => {
    const nodes = doc!.root!.find("./fixnum");
    nodes.each((node) => {
      expect(node).toBeInstanceOf(LibXML.XML.Node);
    });
  });

  it("equality", async () => {
    const nodeA = doc!.findFirst("*[@country]")!;
    const nodeB = doc!.root!.child!;

    expect(nodeA === nodeB).toBeFalsy();

    expect(nodeA.equals(nodeB)).toBeTruthy();
    expect(nodeA.eql(nodeB)).toBeTruthy();

    const file = File.join(import.meta.dirname, fileName);
    const doc2 = await LibXML.XML.Document.file(file);

    const nodeA2 = doc2.findFirst("*[@country]")!;

    expect(nodeA.equals(nodeA2)).toBeFalsy();
    expect(nodeA.eql(nodeA2)).toBeFalsy();
    expect(nodeA2.toString()).toBe(nodeA.toString());
    expect(nodeA === nodeA2).toBeFalsy();
  });

  it("equality 2", () => {
    const parent = LibXML.XML.Node.new("parent");
    const child = LibXML.XML.Node.new("child");
    parent.append(child);

    const nodeA = child.parent;
    const nodeB = child.parent;
    expect(nodeA === nodeB).toBeTruthy();
    expect(nodeA!.equals(nodeB)).toBeTruthy();
    expect(nodeA!.eql(nodeB)).toBeTruthy();
  });

  it("equality nil", () => {
    const node = doc!.root!;
    expect(!node.equals(null)).toBeTruthy();
  });

  it("equality wrong type", () => {
    const node = doc!.root!;

    expect(() => {
      expect(!node.equals("abc")).toBeTruthy();
    }).toThrow(TypeError);
  });

  it("content", () => {
    const node = doc!.root!.last!;
    expect(node.content).toBe("Iron Maiden is a British heavy metal band formed in 1975.");
  });

  it("base", () => {
    const doc = LibXML.XML.Parser.string("<person />").parse();
    expect(doc.root!.baseUri).toBeNull();
  });

  // PERMANENT-SKIP: libxml2-wasm 0.7.2 exports no xmlStringTextNoenc (libxml2-wasm/lib/libxml2raw.d.mts), the name rxml_node_output_escaping_set (ruby_xml_node.c) swaps a text node to, so output_escaping= has no port (test_node.rb:139-163).
  it.skip("output escaping", () => {});

  // PERMANENT-SKIP: libxml2-wasm 0.7.2 exports no xmlStringTextNoenc (libxml2-wasm/lib/libxml2raw.d.mts), the name rxml_node_output_escaping_set (ruby_xml_node.c) swaps a text node to, so output_escaping= has no port (test_node.rb:166-196).
  it.skip("output escaping sanity", () => {});

  it("space preserve", () => {
    const node = doc!.root!;

    node.spacePreserve = false;
    expect(node.spacePreserve).toBe(LibXML.XML.Node.SPACE_DEFAULT);

    node.spacePreserve = true;
    expect(node.spacePreserve).toBe(LibXML.XML.Node.SPACE_PRESERVE);
  });

  it("empty", () => {
    const text = "<name> </name>";
    const doc = LibXML.XML.Parser.string(text).parse();

    const node = doc.root!;
    expect(!node.isEmpty()).toBeTruthy();

    const textNode = node.first!;
    expect(textNode.isEmpty()).toBeTruthy();
  });

  it("save no empty tags", () => {
    const node = LibXML.XML.Node.new("test");
    expect(node.toString()).toBe("<test/>");

    LibXML.XML.defaultSaveNoEmptyTags = true;
    expect(node.toString()).toBe("<test></test>");

    LibXML.XML.defaultSaveNoEmptyTags = false;
  });

  it("set content", () => {
    const node = LibXML.XML.Node.new("test");
    node.content = "unescaped & string";
    expect(node.content).toBe("unescaped & string");
    expect(node.toString()).toBe("<test>unescaped &amp; string</test>");
  });

  it("document node marks document", () => {
    const node = createDocumentChild();
    expect(node.name).toBe("child");
    expect(node.doc).not.toBeNull();
  });
});
