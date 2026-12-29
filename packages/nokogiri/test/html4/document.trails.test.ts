import { describe, expect, it } from "vitest";
import { ArgumentError, encode } from "@blazetrails/ruby-compat";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { HTML4, HTML5, SaveOptions, XML } from "../../lib/index.js";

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
  it.each([
    [`<a href='  <!--" x>-->y'>f</a>`, `<a href='&lt;!--"%20x&gt;--&gt;y'>f</a>`],
    [`<a name="q u'&quot;">f</a>`, `<a name="q%20u'&quot;">f</a>`],
    [`<div name='a"b&amp;c<d>'>f</div>`, `<div name='a"b&amp;c&lt;d&gt;'>f</div>`],
    [`<div name="a'b&quot;c">f</div>`, `<div name="a'b&quot;c">f</div>`],
  ])("serializes the attribute in %s as libxml2 2.13 does", (html, expected) => {
    expect(HTML4.fragment(html).toHtml()).toBe(expected);
  });

  it("writes a non-ASCII attribute of an XML document by the document's encoding", () => {
    const doc = XML.Document.parse("<a href='é' title='é'/>");
    expect(doc.root!.toHtml()).toBe('<a href="&#xE9;" title="&#xE9;"></a>');
    expect(doc.root!.toHtml({ encoding: "UTF-8" })).toBe('<a href="%C3%A9" title="é"></a>');
    expect(doc.root!.attribute("title")!.toHtml()).toBe(' title="&#xE9;"');

    const io = new StringIO<string | Uint8Array>("");
    doc.root!.writeTo(io, { encoding: "HTML", saveWith: SaveOptions.DEFAULT_HTML });
    expect(io.string()).toBe('<a href="%C3%A9" title="&eacute;"></a>');
  });

  it("is an HTML document between XML::Document and HTML5::Document", () => {
    const doc = new HTML4.Document("http://example.com/x.dtd", "-//X//DTD X//EN");
    expect(doc).toBeInstanceOf(XML.Document);
    expect(doc.isHtml()).toBe(true);
    expect(doc.internalSubset!.systemId).toBe("http://example.com/x.dtd");
    expect(doc.internalSubset!.externalId).toBe("-//X//DTD X//EN");
    expect(new HTML5.Document()).toBeInstanceOf(HTML4.Document);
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
