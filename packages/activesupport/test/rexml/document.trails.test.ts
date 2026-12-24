import { describe, it, expect } from "vitest";
import { Document, Element, ParseException, RuntimeError, Text } from "../../lib/rexml/document.js";

describe("REXML::Document", () => {
  it("exposes the root element", () => {
    const doc = new Document("<?xml version='1.0'?><root/>");
    expect(doc.root?.name).toBe("root");
    expect(doc.root?.hasElements()).toBe(false);
  });

  it("has no root for an XML declaration only", () => {
    expect(new Document("<?xml version='1.0'?>").root).toBeUndefined();
  });

  it("reads attributes and unescapes entities", () => {
    const doc = new Document(`<root a="1" b='&lt;&amp;&#65;'/>`);
    const attrs: Array<[string, string]> = [];
    doc.root!.attributes.each((n, v) => attrs.push([n, v]));
    expect(attrs).toEqual([
      ["a", "1"],
      ["b", "<&A"],
    ]);
  });

  it("nests child elements and text", () => {
    const doc = new Document("<products><book>Ruby</book><!-- c --><book/></products>");
    const root = doc.root!;
    expect(root.hasElements()).toBe(true);
    const names: string[] = [];
    root.eachElement((child) => names.push(child.name));
    expect(names).toEqual(["book", "book"]);
    const book = root.children[0] as Element;
    expect(book.hasText()).toBe(true);
    expect(book.texts.map((t: Text) => t.value)).toEqual(["Ruby"]);
  });

  it("reads CDATA as text", () => {
    const doc = new Document("<root><![CDATA[<b>hi</b>]]></root>");
    expect(doc.root!.texts.map((t) => t.value)).toEqual(["<b>hi</b>"]);
  });

  it("expands the internal DTD subset entities", () => {
    const doc = new Document(`<!DOCTYPE root [<!ENTITY a "aaa">]><root>&a;</root>`);
    expect(doc.root!.texts.map((t) => t.value)).toEqual(["aaa"]);
  });

  it("expands the internal DTD subset entities in attribute values", () => {
    const doc = new Document(`<!DOCTYPE root [<!ENTITY a "aaa">]><root attr="&a;"/>`);
    const attrs: Array<[string, string]> = [];
    doc.root!.attributes.each((n, v) => attrs.push([n, v]));
    expect(attrs).toEqual([["attr", "aaa"]]);
  });

  it("raises RuntimeError when an entity expands past REXML's text limit", () => {
    const doc = new Document(`<?xml version="1.0" encoding="UTF-8"?>
      <!DOCTYPE member [
        <!ENTITY a "&b;&b;&b;&b;&b;&b;&b;&b;&b;&b;">
        <!ENTITY b "&c;&c;&c;&c;&c;&c;&c;&c;&c;&c;">
        <!ENTITY c "&d;&d;&d;&d;&d;&d;&d;&d;&d;&d;">
        <!ENTITY d "&e;&e;&e;&e;&e;&e;&e;&e;&e;&e;">
        <!ENTITY e "&f;&f;&f;&f;&f;&f;&f;&f;&f;&f;">
        <!ENTITY f "&g;&g;&g;&g;&g;&g;&g;&g;&g;&g;">
        <!ENTITY g "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxx">
      ]>
      <member>&a;</member>`);
    expect(() => doc.root!.texts.map((t) => t.value)).toThrow(RuntimeError);
  });

  it("raises ParseException on an unclosed tag", () => {
    expect(() => new Document("<root><a></root>")).toThrow(ParseException);
  });

  it("serializes back to XML", () => {
    expect(new Document(`<root a="1"><b>x</b></root>`).toString()).toBe(
      "<root a='1'><b>x</b></root>",
    );
  });

  it("writes text, attribute values, comments, CDATA and instructions as they were read", () => {
    const source = "<a href='x?a=1&amp;b=2'>A&nbsp;c<!-- c --><![CDATA[ <z> ]]><?pi q?></a>";
    expect(new Document(source).toString()).toBe(source);
  });

  it("writes attributes sorted by name, in single quotes", () => {
    expect(new Document(`<a href="x" class="b" title="it's"/>`).toString()).toBe(
      "<a class='b' href='x' title='it&apos;s'/>",
    );
  });

  it("assigns an attribute and appends text, normalizing both", () => {
    const root = new Document(`<a href="x"/>`).root!;
    root.attributes.set("title", "a & 'b'");
    expect(root.attributes.get("title")).toBe("a & 'b'");
    expect(root.attributes.get("missing")).toBeNull();
    expect(root.text).toBeNull();
    root.addText("");
    expect(root.toString()).toBe("<a href='x' title='a &amp; &apos;b&apos;'></a>");
  });

  it("finds the next element and deletes elements", () => {
    const root = new Document("<dl><dt>A:</dt> <dd>x</dd> </dl>").root!;
    const label = root.elements.find((e) => e.getText()?.value === "A:")!;
    expect(root.deleteElement(label.nextElement())!.name).toBe("dd");
    expect(label.nextElement()).toBeNull();
    root.deleteElement(label);
    expect(root.toString()).toBe("<dl>  </dl>");
  });

  it("raises ParseException on an illegal character in raw text or an attribute", () => {
    for (const source of ["<a>A & B</a>", "<a>A &nbsp B</a>", "<a b='x&c=1'/>", "<a b='x<y'/>"]) {
      expect(() => new Document(source)).toThrow(ParseException);
    }
    expect(() => new Document("<a>A & B</a>")).toThrow(
      '#<RuntimeError: Illegal character "&" in raw string "A & B">',
    );
  });

  it("raises ParseException on a duplicate attribute", () => {
    expect(() => new Document("<a b='1' b='2'/>")).toThrow('Duplicate attribute "b"');
  });
});
