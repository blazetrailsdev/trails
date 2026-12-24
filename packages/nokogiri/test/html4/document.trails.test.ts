import { describe, expect, it } from "vitest";
import { ArgumentError, encode } from "@blazetrails/ruby-compat";
import { HTML4, HTML5, XML } from "../../lib/index.js";
import { Doc } from "../support/doc.js";

describe("HTML4::Document", () => {
  it.each([null, "ISO-8859-1"])("parses a fragment in the document's encoding, %s", (encoding) => {
    const doc = HTML4.parse(new TextEncoder().encode("<p>s</p>"), null, encoding);
    expect(doc.fragment(encode("<b>é</b>", "ISO-8859-1")).content).toBe("é");
    expect(doc.fragment("<b>é</b>").content).toBe("Ã©");
  });

  it("keeps an explicit saveWith of 0", () => {
    const doc = HTML4.parse("<p>a</p><div><p>c</p></div>");
    const unformatted = "<html><body><p>a</p><div><p>c</p></div></body></html>";
    expect(doc.serialize()).not.toContain(unformatted);
    expect(doc.serialize({ saveWith: 0 })).toContain(unformatted);
    expect(doc.toHtml({ saveWith: 0 })).toContain(unformatted);
  });
});

describe("Nokogiri::HTML4::Document (trails)", () => {
  it("is an HTML document between XML::Document and HTML5::Document", () => {
    const doc = new HTML4.Document("http://example.com/x.dtd", "-//X//DTD X//EN");
    expect(doc).toBeInstanceOf(XML.Document);
    expect(doc.isHtml()).toBe(true);
    expect(doc.internalSubset!.systemId).toBe("http://example.com/x.dtd");
    expect(doc.internalSubset!.externalId).toBe("-//X//DTD X//EN");
    expect(new HTML5.Document()).toBeInstanceOf(HTML4.Document);
  });

  it("sets meta_encoding, supplying html and head", () => {
    const html = new HTML4.Document();
    expect(html.metaEncoding).toBeNull();

    html.metaEncoding = "EUC-JP";
    expect(html.metaEncoding).toBe("EUC-JP");
    const meta = html.atXpath("/html/head/meta[@http-equiv and boolean(@content)]")!;
    expect(meta.get("content")).toBe("text/html; charset=EUC-JP");

    html.metaEncoding = "UTF-8";
    expect(html.metaEncoding).toBe("UTF-8");
    expect(html.xpath("//meta").length).toBe(1);
  });

  it("sets meta_encoding before the body, by charset in an HTML5 doctype", () => {
    const html = new HTML4.Document();
    html.internalSubset!.unlink();
    html.createInternalSubset("html", null, null);
    const root = html.addChild(new XML.Node("html", html)) as InstanceType<typeof XML.Node>;
    root.addChild(new XML.Node("body", html));

    html.metaEncoding = "EUC-JP";
    expect(html.atXpath("/html/head/meta")!.get("charset")).toBe("EUC-JP");
    expect(root.children.toA().map((node) => node.name)).toEqual(["head", "body"]);

    html.metaEncoding = "UTF-8";
    expect(html.metaEncoding).toBe("UTF-8");
  });

  it("sets meta_encoding ahead of a root that is not html", () => {
    const html = new HTML4.Document();
    html.addChild(new XML.Node("p", html));
    expect(() => (html.metaEncoding = "UTF-8")).toThrow("multiple root nodes");
  });

  it("sets the meta_encoding an HTML5 document already declares", () => {
    const doc = HTML5.Document.parse('<meta charset="ISO-8859-1"><p>x');
    doc.metaEncoding = "UTF-8";
    expect(doc.toHtml()).toContain('<meta charset="UTF-8">');
  });

  it("reads no meta_encoding from a content without a charset", () => {
    const html = new HTML4.Document();
    html.metaEncoding = "EUC-JP";
    html.atXpath("//meta")!.set("content", "text/html; utf-8");
    expect(html.metaEncoding).toBeNull();
  });
});

describe("HTML4::SAX::Parser", () => {
  it("parses a string and a file as HTML", async () => {
    const doc = new Doc();
    const parser = new HTML4.SAX.Parser(doc);
    parser.parse("<p>x");
    expect(doc.startElements).toEqual([
      ["html", []],
      ["body", []],
      ["p", []],
    ]);

    doc.endDocumentCalled = false;
    await parser.parseFile("vendor/nokogiri/v1.19.7/test/files/tlm.html", "UTF-8");
    expect(doc.startElements!.map(([name]) => name)).toContain("title");
    expect(doc.endDocumentCalled).toBe(true);
  });

  it("raises on empty input", () => {
    expect(() => HTML4.SAX.ParserContext.memory("")).toThrow("input string cannot be empty");
  });
});

describe("HTML4::SAX::PushParser", () => {
  it("raises on an unknown encoding", () => {
    expect(() => new HTML4.SAX.PushParser(undefined, null, "nope")).toThrow(
      new ArgumentError("Unsupported Encoding"),
    );
  });
});

it("Node#description is the element's HTML4 description, and null in an XML document", () => {
  expect(HTML4.parse("<a></a>").at("a")!.description!.name).toBe("a");
  expect(HTML4.parse("<foo></foo>").at("foo")!.description).toBeNull();
  expect(XML.Document.parse("<a/>").root!.description).toBeNull();
});
