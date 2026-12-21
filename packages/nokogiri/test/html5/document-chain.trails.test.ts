import { describe, expect, it } from "vitest";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";

import { HTML5, XML } from "../../lib/index.js";

describe("Nokogiri::HTML5::Document < Nokogiri::XML::Document", () => {
  it("inherits from XML::Document", () => {
    const doc = HTML5.Document.parse("<p>a</p>");

    expect(Object.getPrototypeOf(HTML5.Document)).toBe(XML.Document);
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
