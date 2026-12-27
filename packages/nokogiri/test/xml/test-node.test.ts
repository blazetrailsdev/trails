import { describe, expect, it } from "vitest";
import type {} from "@blazetrails/vitest-matchers";
import { File, StringIO } from "@blazetrails/ruby-compat";
import { HTML4, Nokogiri, XML } from "../../lib/index.js";

const { Document, DocumentFragment, ParseOptions, Text } = XML;

const XML_FILE = "vendor/nokogiri/v1.19.7/test/files/staff.xml";

const pattern = (nodeset: InstanceType<typeof XML.NodeSet>) =>
  nodeset.deconstruct().map(({ name, attributeNodes }) => ({ name, attributes: attributeNodes }));
const malformedDiv = [
  { name: "div", attributes: ["<", "div"].map((name) => ({ name, value: "" })) },
];

describe("TestNode", () => {
  describe("Nokogiri::XML::Node", () => {
    const xml = () => Document.parse(File.read(XML_FILE), XML_FILE);

    it("parse needs doc", () => {
      const list = xml().root!.parse("fooooooo <hello />");
      expect(list.css("hello").length).toBe(1);
    });

    it("parse", () => {
      const list = xml().root!.parse("fooooooo <hello />");
      expect(list.length).toBe(2);
    });

    it("parse with block", () => {
      let called = false;
      const list = xml().root!.parse("<hello />", null, (cfg) => {
        called = true;
        expect(cfg).toBeExactInstanceOf(ParseOptions);
      });
      expect(called).toBeTruthy();
      expect(list.length).toBe(1);
    });

    it("parse with io", () => {
      const list = xml().root!.parse(new StringIO("<hello />"));
      expect(list.length).toBe(1);
      expect(list.first()!.name).toBe("hello");
    });

    it("parse with empty string", () => {
      const list = xml().root!.parse("");
      expect(list.length).toBe(0);
    });

    it("parse config option", () => {
      const node = xml().root!;
      let options: InstanceType<typeof ParseOptions> | undefined;
      node.parse("<item></item>", null, (config) => {
        options = config;
      });
      expect(options!.toI()).toBe(ParseOptions.DEFAULT_XML);
    });

    it("node context parsing of malformed html fragment", () => {
      const doc = HTML4.parse("<html><body><div></div></body></html>");
      const contextNode = doc.atCss("div")!;
      const nodeset = contextNode.parse("<div </div>");

      expect(doc.errors).toBeEmpty();
      expect(pattern(nodeset)).toMatchObject(malformedDiv);

      expect(nodeset.document).toBeExactInstanceOf(HTML4.Document);
      expect(nodeset.first()!.document).toBeExactInstanceOf(HTML4.Document);
    });

    it("node context parsing of malformed html fragment with recover is corrected", () => {
      const doc = HTML4.parse("<html><body><div></div></body></html>");
      const contextNode = doc.atCss("div")!;
      const nodeset = contextNode.parse("<div </div>", null, (options) => options.recover());

      expect(doc.errors).toBeEmpty();
      expect(pattern(nodeset)).toMatchObject(malformedDiv);

      expect(nodeset.document).toBeExactInstanceOf(HTML4.Document);
      expect(nodeset.first()!.document).toBeExactInstanceOf(HTML4.Document);
    });

    // PERMANENT-SKIP: upstream (vendor/nokogiri/v1.19.7/test/xml/test_node.rb:150), "libxml2 2.14.0 no longer raises this error"
    it.skip("node context parsing of malformed html fragment without recover is not corrected", () => {});

    it("node context parsing of malformed xml fragment uses the right class to recover", () => {
      const doc = Document.parse("<root><body><div></div></body></root>");
      const contextNode = doc.atCss("div")!;
      const nodeset = contextNode.parse("<div </div");
      expect(nodeset.document).toBeExactInstanceOf(Document);
      expect(nodeset.first()!.document).toBeExactInstanceOf(Document);
    });

    it("parse error list", () => {
      const doc = xml();
      const errorCount = doc.errors.length;
      doc.root!.parse("<hello>");
      expect(errorCount).toBeLessThan(doc.errors.length);
    });

    it("parse error on fragment with empty document", () => {
      const doc = new Document();
      const fragment = new DocumentFragment(doc, "<foo><bar/></foo>");
      const node = fragment.atCss("bar")!;

      expect(doc.errors).toBeEmpty();

      node.parse("<baz><</baz>");

      expect(doc.errors).not.toBeEmpty();
    });

    it("parse with unparented text context node", () => {
      const doc = new Document();
      const elem = new Text("foo", doc);
      const x = elem.parse("<bar/>");
      expect(x.first()!.name).toBe("bar");
    });

    it("parse with unparented html text context node", () => {
      const doc = new HTML4.Document();
      const elem = new Text("div", doc);
      const x = elem.parse("<div/>");
      expect(x.first()!.name).toBe("div");
    });

    it("parse with unparented fragment text context node", () => {
      const doc = DocumentFragment.parse("<div><span>foo</span></div>");
      const elem = doc.atCss("span")!;
      const x = elem.parse("<span/>");
      expect(x.first()!.name).toBe("span");
    });

    it("parse with unparented html fragment text context node", () => {
      const doc = HTML4.DocumentFragment.parse("<div><span>foo</span></div>");
      const elem = doc.atCss("span")!;
      const x = elem.parse("<span/>");
      expect(x.first()!.name).toBe("span");
    });

    it("spaceship", () => {
      const nodes = xml().xpath("//employee");
      expect(nodes.first()!.compareTo(nodes.last())).toBe(-1);
      const list = [nodes.first()!, nodes.last()!].sort((a, b) => a.compareTo(b)!);
      expect(list[0]).toEqualRuby(nodes.first());
      expect(list.at(-1)).toEqualRuby(nodes.last());
    });

    it("incorrect spaceship", () => {
      const nodes = xml().xpath("//employee");
      expect(nodes.first()!.compareTo("asdf")).toBeNull();
    });

    it("document compare", () => {
      const doc = xml();
      const nodes = doc.xpath("//employee");
      expect(nodes.first()!.compareTo(doc)).toBe(1);
    });

    it("different document compare", () => {
      const nodes = xml().xpath("//employee");
      const doc = Nokogiri.XML("<a><b/></a>");
      const b = doc.at("b");
      expect(nodes.first()!.compareTo(b)).toBeNull();
    });

    it("add namespace", () => {
      const node = xml().at("address")!;
      node.addNamespace("foo", "http://tenderlovemaking.com");
      expect(node.namespaces["xmlns:foo"]).toBe("http://tenderlovemaking.com");
    });

    it("name=", () => {
      const node = xml().root!;
      expect(node).toBeTruthy();
      node.name = "awesome";
      expect(node.name).toBe("awesome");
    });

    it("add namespace twice", () => {
      const node = xml().at("address")!;
      const ns = node.addNamespace("foo", "http://tenderlovemaking.com");
      const ns2 = node.addNamespace("foo", "http://tenderlovemaking.com");
      expect(ns2).toEqual(ns);
    });

    it("add default namespace", () => {
      const node = xml().at("address")!;
      node.addNamespace(null, "http://tenderlovemaking.com");
      expect(node.namespaces["xmlns"]).toBe("http://tenderlovemaking.com");
    });

    it("add default namespace twice", () => {
      const node = xml().at("address")!;
      const ns = node.addNamespace(null, "http://tenderlovemaking.com");
      const ns2 = node.addNamespace(null, "http://tenderlovemaking.com");
      expect(ns2).toBe(ns);
    });

    it("add multiple namespaces", () => {
      const node = xml().at("address")!;

      node.addNamespace(null, "http://tenderlovemaking.com");
      expect(node.namespaces["xmlns"]).toBe("http://tenderlovemaking.com");

      node.addNamespace("foo", "http://tenderlovemaking.com");
      expect(node.namespaces["xmlns:foo"]).toBe("http://tenderlovemaking.com");
    });

    it("default namespace=", () => {
      const node = xml().at("address")!;
      node.defaultNamespace = "http://tenderlovemaking.com";
      expect(node.namespaces["xmlns"]).toBe("http://tenderlovemaking.com");
    });
  });
});
