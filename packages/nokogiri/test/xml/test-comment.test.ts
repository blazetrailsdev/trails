import { beforeEach, describe, expect, it } from "vitest";
import { ArgumentError, File, rbInspect, TypeError } from "@blazetrails/ruby-compat";
import { HTML5, XML } from "../../lib/index.js";
import type { Document } from "../../lib/xml/document.js";

const XML_FILE = "vendor/nokogiri/v1.19.7/test/files/staff.xml";

describe("TestComment", () => {
  let xml: Document;

  beforeEach(() => {
    xml = XML.Document.parse(File.read(XML_FILE), XML_FILE);
  });

  it("new", () => {
    const comment = new XML.Comment(xml, "hello world");
    expect(comment.toString()).toBe("<!--hello world-->");
  });

  it("comment?", () => {
    const comment = new XML.Comment(xml, "hello world");
    expect(comment.isComment()).toBe(true);
    expect(xml.root!.isComment()).toBe(false);
  });

  it("passing a node uses the node document", () => {
    const comment = new XML.Comment(xml.atCss("employee")!, "hello world");
    expect(comment.document).toBe(xml);
  });

  it("passing anything else", () => {
    expect(() => new XML.Comment("NOT A NOKOGIRI CLASS" as never, "hello world")).toThrow(
      new ArgumentError("first argument must be a XML::Document or XML::Node"),
    );
  });
});

describe("Nokogiri::XML::Comment.new (trails)", () => {
  it("checks the content, yields the node, and answers the subclass", () => {
    const doc = XML.Document.parse("<a/>");
    for (const [content, type] of [
      [1, "Integer"],
      [null, "nil"],
    ]) {
      expect(() => new XML.Comment(doc, content as never), rbInspect(content)).toThrow(
        new TypeError(`wrong argument type ${type} (expected String)`),
      );
    }
    expect(() => new XML.Comment(doc, "a\0b")).toThrow("string contains null byte");
    let yielded: unknown;
    class Subclass extends XML.Comment {}
    const node = new Subclass(doc, "q", (n) => (yielded = n));
    expect(yielded).toBe(node);
    expect(node).toBeInstanceOf(Subclass);
    expect(doc.root!.addChild(node)).toBe(node);
    expect(doc.root!.children.first()).toBeInstanceOf(XML.Comment);
    expect(doc.createComment(null).content).toBe("");
  });

  it("builds a comment and a CDATA section on an HTML5 document", () => {
    const doc = HTML5.Document.parse("<p>");
    const p = doc.at("p")!;
    p.addChild(new XML.Comment(p, "c"));
    p.addChild(new XML.CDATA(doc, "d"));
    expect(p.innerHtml()).toBe("<!--c--><![CDATA[d]]>");
  });
});
