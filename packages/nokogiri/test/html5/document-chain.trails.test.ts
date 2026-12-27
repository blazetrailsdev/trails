import { describe, expect, it, vi } from "vitest";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";

import { HTML4, HTML5, XML } from "../../lib/index.js";

vi.mock("@blazetrails/ruby-compat/kernel-warn", () => ({ warn: vi.fn() }));

describe("Nokogiri::HTML5::Document < Nokogiri::HTML4::Document", () => {
  it("inherits from HTML4::Document", () => {
    const doc = HTML5.Document.parse("<p>a</p>");

    expect(Object.getPrototypeOf(HTML5.Document)).toBe(HTML4.Document);
    expect(doc).toBeInstanceOf(XML.Document);
    expect(Object.hasOwn(XML.Document, Symbol.hasInstance)).toBe(false);
    expect(new XML.Document()).not.toBeInstanceOf(HTML5.Document);
    expect(doc.name).toBe("document");
    expect(doc.version).toBeNull();
    expect(doc.canonicalize()).toBe("<html><head></head><body><p>a</p></body></html>");
  });

  it("wraps each node once, in the class for its type", () => {
    const doc = HTML5.Document.parse("<p>a<!--b--></p>");
    const p = doc.atCss("p")!;

    expect(p).toBeInstanceOf(XML.Element);
    expect(p.children.toA()[0]).toBeInstanceOf(XML.Text);
    expect(p.children.toA()[1]).toBeInstanceOf(XML.Comment);
    expect(p.children.toA()[0].parent).toBe(p);
    expect(doc.root!.parent).toBe(doc);
  });

  it("creates nodes in the document's own tree", () => {
    const doc = HTML5.Document.parse("<p></p>");
    const p = doc.atCss("p")!;
    p.addChild(doc.createTextNode("a<"));
    p.addChild(doc.createComment("b"));
    p.addChild(new XML.Text("c", doc));
    p.addChild(new XML.Node("i", doc));

    expect(p.toHtml()).toBe("<p>a&lt;<!--b-->c<i></i></p>");
  });

  it("sets the root", () => {
    const doc = HTML5.Document.parse("<p>a</p>");
    const other = HTML5.Document.parse("<b>c</b>");
    expect(() => doc.addChild(doc.createElement("main"))).toThrow(RuntimeError);

    doc.root = other.root;
    expect(doc.toHtml()).toBe("<html><head></head><body><b>c</b></body></html>");
    expect(other.atCss("b")).not.toBeNull();

    doc.root = null;
    expect(doc.root).toBeNull();
  });

  it("dups into a separate tree", () => {
    const doc = HTML5.Document.parse("<p>a</p>");
    const copy = doc.dup();
    copy.atCss("p")!.remove();

    expect(copy).toBeInstanceOf(HTML5.Document);
    expect(copy.encoding).toBe("UTF-8");
    expect(doc.atCss("p")!.toHtml()).toBe("<p>a</p>");
  });

  it("carries the instance variables through dup", () => {
    const doc = HTML5.Document.parse("<noscript><b>&</b></noscript>", null, null, {
      parseNoscriptContentAsText: true,
    });
    const copy = doc.dup();

    expect(copy.quirksMode).toBe(doc.quirksMode);
    expect(copy.toHtml()).toBe(doc.toHtml());
    expect(copy.root!.document).toBe(copy);
  });

  it("dups an XML::Document into a separate libxml2 tree", () => {
    const doc = XML.Document.parse("<a><b/></a>");
    const copy = doc.dup();
    copy.atXpath("//b")!.unlink();

    expect(copy.atXpath("//b")).toBeNull();
    expect(doc.atXpath("//b")).not.toBeNull();
    expect(doc.dup(0).root).toBeNull();
  });

  it("copies a root between an HTML5 and an XML document", () => {
    const html = HTML5.Document.parse("<p>a</p>");
    const xml = XML.Document.parse("<a/>");

    xml.root = html.root;
    expect(xml.root!.name).toBe("html");
    html.root = XML.Document.parse("<b/>").root;
    expect(html.toHtml()).toBe("<b></b>");
  });

  it("processes xincludes", () => {
    const doc = HTML5.Document.parse("<p id=x>a</p>");
    const include = new XML.Node("include", doc);
    doc.atCss("body")!.addChild(include);
    include.namespace = include.addNamespaceDefinition("xi", "http://www.w3.org/2001/XInclude");
    include.set("href", "missing.xml");
    const fallback = new XML.Node("xi:fallback", doc);
    include.addChild(fallback);
    fallback.addChild(new XML.Node("i", doc));

    doc.doXinclude();
    expect(doc.atCss("i")).not.toBeNull();
    expect(doc.atXpath("//*[local-name()='include']")).toBeNull();
  });

  it("parses an XML fragment's tags into the document", () => {
    const doc = HTML5.Document.parse("<div></div>");

    expect(new XML.DocumentFragment(doc, "<p>a</p>").toHtml()).toBe("<p>a</p>");
    const div = doc.atCss("div")!;
    expect(new XML.DocumentFragment(doc, "<b>c</b>", div).toHtml()).toBe("<b>c</b>");
  });

  it("orders nodes by position", () => {
    const [a, b] = HTML5.Document.parse("<a></a><b></b>").css("a, b").toA();

    expect(a.compareTo(b)).toBe(-1);
    expect(b.compareTo(a)).toBe(1);
  });

  it.each([
    ["<svg><![CDATA[x<y]]>", [["#cdata-section", "x<y"]]],
    ["<svg><![CDATA[ ]]>", [["#cdata-section", " "]]],
    ["<svg><![CDATA[x]]> ", [["#cdata-section", "x "]]],
    ["<svg>a<![CDATA[x]]>", [["#cdata-section", "ax"]]],
    ["<svg><![CDATA[x]]>z", [["text", "xz"]]],
    ["<svg><![CDATA[x\u0000]]>", [["#cdata-section", "x\ufffd"]]],
    [
      "<svg><![CDATA[x]]><g/>y",
      [
        ["#cdata-section", "x"],
        ["g", ""],
        ["text", "y"],
      ],
    ],
  ])("types a run of text by its last CDATA or character token: %j", (html, nodes) => {
    const svg = HTML5.Document.parse(html).atCss("svg")!;

    expect(svg.children.toA().map((node) => [node.name, node.content])).toEqual(nodes);
  });

  it("sets nil as a blank attribute value", () => {
    const p = HTML5.Document.parse("<p>").atCss("p")!;
    p.set("a", null);

    expect(p.get("a")).toBe("");
    expect(p.toHtml()).toBe('<p a=""></p>');
    p.set(":a", ":b");
    expect(p.get(":a")).toBe(":b");
  });

  it("keeps the prefix of a namespace whose href is blank", () => {
    const p = HTML5.Document.parse("<p>").atCss("p")!;
    p.namespace = p.addNamespaceDefinition("x", "");

    expect(p.toHtml()).toBe("<x:p></x:p>");
  });

  it("keeps an empty comment and an empty attribute value in XML", () => {
    const p = HTML5.Document.parse('<p a="">b<!----></p>').atCss("p")!;

    expect(p.toXml()).toBe('<p a="">b<!----></p>');
  });

  it("warns when Text.new is given a Node", () => {
    const p = HTML5.Document.parse("<p></p>").atCss("p")!;
    const text = new XML.Text("c", p);

    expect(warn).toHaveBeenCalledWith(expect.stringContaining("Text.new is deprecated"), {
      category: ":deprecated",
    });
    expect(text.document).toBe(p.document);
  });

  it("gives an XML::DocumentFragment the document's own tree", () => {
    const doc = new HTML5.Document();
    const fragment = new XML.DocumentFragment(doc);
    fragment.addChild(doc.createElement("p"));

    expect(fragment.toHtml()).toBe("<p></p>");
    expect(fragment.children.first()!.parent).toBe(fragment);
  });

  it("wraps a parsed fragment's children under the fragment itself", () => {
    const fragment = HTML5.DocumentFragment.parse("<p>a</p><b>c</b>");

    expect(fragment.children.first()!.parent).toBe(fragment);
    expect(fragment.toHtml()).toBe("<p>a</p><b>c</b>");
  });
});
