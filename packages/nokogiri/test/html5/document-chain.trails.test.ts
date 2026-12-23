import { describe, expect, it, vi } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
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
    expect(() => doc.canonicalize()).toThrow(NotImplementedError);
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

  it("rejects a root from the other backing tree", () => {
    const html = HTML5.Document.parse("<p>a</p>");
    const xml = XML.Document.parse("<a/>");

    expect(() => (xml.root = html.root)).toThrow(/parse5 tree and a libxml2 tree/);
    expect(() => (html.root = xml.root)).toThrow(ArgumentError);
    expect(xml.root!.name).toBe("a");
    expect(html.root!.name).toBe("html");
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
