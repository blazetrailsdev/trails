import { describe, expect, it } from "vitest";
import type {} from "@blazetrails/vitest-matchers";
import {
  Exception,
  File,
  NoMethodError,
  Pathname,
  StringIO,
  Tempfile,
  chomp,
  rbFSend,
  rbObjDup,
} from "@blazetrails/ruby-compat";
import { HTML4, Nokogiri, SaveOptions, XML } from "../../lib/index.js";

const HTML_FILE = "vendor/nokogiri/v1.19.7/test/files/tlm.html";

type Node = InstanceType<typeof XML.Node>;
type Html4Document = InstanceType<typeof HTML4.Document>;
type ParseOptions = InstanceType<typeof XML.ParseOptions>;

const compare = (node: Node, other: Node) => {
  const nodes = (node.document as Node).xpath("//node()").toA();
  const [i, j] = [node, other].map((n) => nodes.findIndex((x) => x.equals(n)));
  return Math.sign(i - j);
};

const assertIndent = (amount: number, doc: Node) => {
  const nodes: Node[] = [];
  doc.traverse((node) => {
    if (node.isText() && node.isBlank()) nodes.push(node);
  });
  expect(nodes).not.toHaveLength(0);
  for (const node of nodes) {
    const len = node.content.replace(/[\r\n]/g, "").length;
    expect(len % amount).toBe(0);
  }
};

describe("TestDocument", () => {
  describe("Nokogiri::HTML4::Document", () => {
    const parseHtml = () => HTML4.parse(File.read(HTML_FILE));

    it("nil css", () => {
      const html = parseHtml();
      expect(html.css(null)).toBeTruthy();
      expect(html.xpath(null)).toBeTruthy();
    });

    it("does not fail with illformatted html", () => {
      const doc = Nokogiri.HTML4(new TextEncoder().encode('"</html>";'));
      expect(doc).not.toBeNull();
    });

    it("exceptions remove newlines", () => {
      const errors = parseHtml().errors;
      expect(errors, "has errors").not.toHaveLength(0);
      for (const error of errors) {
        expect(error.toString()).toBe(chomp(error.toString()));
      }
    });

    it("fragment", () => {
      const fragment = parseHtml().fragment();
      expect(fragment.children.length).toBe(0);
    });

    it("document takes config block", () => {
      let options!: ParseOptions;
      Nokogiri.HTML4(File.read(HTML_FILE), HTML_FILE, undefined, undefined, (cfg) => {
        options = cfg;
        options.nonet().nowarning().dtdattr();
      });
      expect(options.isNonet()).toBeTruthy();
      expect(options.isNowarning()).toBeTruthy();
      expect(options.isDtdattr()).toBeTruthy();
    });

    it("parse takes config block", () => {
      let options!: ParseOptions;
      HTML4.parse(File.read(HTML_FILE), HTML_FILE, undefined, undefined, (cfg) => {
        options = cfg;
        options.nonet().nowarning().dtdattr();
      });
      expect(options.isNonet()).toBeTruthy();
      expect(options.isNowarning()).toBeTruthy();
      expect(options.isDtdattr()).toBeTruthy();
    });

    it("document parse method", () => {
      const html = HTML4.Document.parse(File.read(HTML_FILE));
      expect(html.toString()).toBe(html.toString());
    });

    it("document parse method with url", () => {
      const doc = Nokogiri.HTML4("<html></html>", "http://foobar.example.com/", "UTF-8");
      expect(doc.toString(), "Document should not be empty").not.toHaveLength(0);
      expect(doc.url).toBe("http://foobar.example.com/");
    });

    it("document parse method with url kwarg", () => {
      const doc = Nokogiri.HTML4("<html></html>", {
        url: "http://foobar.example.com/",
        encoding: "UTF-8",
      });
      expect(doc.toString(), "Document should not be empty").not.toHaveLength(0);
      expect(doc.url).toBe("http://foobar.example.com/");
    });

    it("empty string returns empty doc", () => {
      const doc = Nokogiri.HTML4("");
      expect(doc).toBeExactInstanceOf(HTML4.Document);
      expect(doc.root).toBeNull();
    });

    it("to xhtml with indent", () => {
      let doc = Nokogiri.HTML4("<html><body><a>foo</a></body></html>");
      doc = Nokogiri.HTML4(doc.toXhtml({ indent: 2 }));
      assertIndent(2, doc);
    });

    it("write to xhtml with indent", () => {
      const io = new StringIO<string | Uint8Array>("");
      let doc = Nokogiri.HTML4("<html><body><a>foo</a></body></html>");
      doc.writeXhtmlTo(io, { indent: 5 });
      io.rewind();
      doc = Nokogiri.HTML4(io.read());
      assertIndent(5, doc);
    });

    it("swap should not exist", () => {
      expect(() => rbFSend(parseHtml(), "swap")).toThrow(NoMethodError);
    });

    it("namespace should not exist", () => {
      expect(() => rbFSend(parseHtml(), "namespace")).toThrow(NoMethodError);
    });

    it("meta encoding", () => {
      expect(parseHtml().metaEncoding).toBe("UTF-8");
    });

    it("meta encoding is strict about http equiv", () => {
      const doc = Nokogiri.HTML4(
        '<html>\n  <head>\n    <meta http-equiv="X-Content-Type" content="text/html; charset=Shift_JIS">\n  </head>\n  <body>\n    foo\n  </body>\n</html>\n',
      );
      expect(doc.metaEncoding).toBeNull();
    });

    it("meta encoding handles malformed content charset", () => {
      const doc = Nokogiri.HTML4(
        '<html>\n  <head>\n    <meta http-equiv="Content-type" content="text/html; utf-8" />\n  </head>\n  <body>\n    foo\n  </body>\n</html>\n',
      );
      expect(doc.metaEncoding).toBeNull();
    });

    it("meta encoding checks charset", () => {
      const doc = Nokogiri.HTML4(
        '<html>\n  <head>\n    <meta charset="UTF-8">\n  </head>\n  <body>\n    foo\n  </body>\n</html>\n',
      );
      expect(doc.metaEncoding).toBe("UTF-8");
    });

    it("meta encoding=", () => {
      const html = parseHtml();
      html.metaEncoding = "EUC-JP";
      expect(html.metaEncoding).toBe("EUC-JP");
    });

    it("title", () => {
      expect(parseHtml().title).toBe("Tender Lovemaking  ");
      const doc = Nokogiri.HTML4("<html><body>foo</body></html>");
      expect(doc.title).toBeNull();
    });

    it("title=", () => {
      let doc = Nokogiri.HTML4(
        "<html>\n  <head>\n    <title>old</title>\n  </head>\n  <body>\n    foo\n  </body>\n</html>\n",
      );
      doc.title = "new";
      expect(doc.css("title").size).toBe(1);
      expect(doc.title).toBe("new");

      doc = Nokogiri.HTML4(
        '<html>\n  <head>\n    <meta http-equiv="Content-Type" content="text/html; charset=UTF-8">\n  </head>\n  <body>\n    foo\n  </body>\n</html>\n',
      );
      doc.title = "new";
      expect(doc.title).toBe("new");
      let title = doc.at("/html/head/title");
      expect(title).not.toBeNull();
      expect(title!.text()).toBe("new");
      expect(compare(doc.at("meta[@http-equiv]")!, title!)).toBe(-1);

      doc = Nokogiri.HTML4("<html>\n  <body>\n    foo\n  </body>\n</html>\n");
      doc.title = "new";
      expect(doc.title).toBe("new");
      title = doc.at("/html//title");
      expect(title).not.toBeNull();
      expect(title!.text()).toBe("new");
      expect(compare(title!, doc.at("body")!)).toBe(-1);

      doc = Nokogiri.HTML4(
        '<html>\n  <meta charset="UTF-8">\n  <body>\n    foo\n  </body>\n</html>\n',
      );
      doc.title = "new";
      expect(doc.title).toBe("new");
      expect(compare(doc.at("meta[@charset]")!, doc.at("title")!)).toBe(-1);
      expect(compare(doc.at("title")!, doc.at("body")!)).toBe(-1);

      doc = Nokogiri.HTML4("<!DOCTYPE html><p>hello");
      doc.title = "new";
      expect(doc.title).toBe("new");
      expect(doc.children.first()).toBeExactInstanceOf(XML.DTD);
      expect(compare(doc.at("title")!, doc.at("p")!)).toBe(-1);

      doc = Nokogiri.HTML4("");
      doc.title = "new";
      expect(doc.title).toBe("new");
      expect(doc.at("/html/head/title/text()")!.toString()).toBe("new");
    });

    it("meta encoding without head", () => {
      const encoding = "EUC-JP";
      const html = Nokogiri.HTML4("<html><body>foo</body></html>", { encoding });

      expect(html.metaEncoding).toBeNull();

      html.metaEncoding = encoding;
      expect(html.metaEncoding).toBe(encoding);

      const meta = html.at("/html/head/meta[@http-equiv and boolean(@content)]")!;
      expect(meta, "meta is in head").toBeTruthy();

      expect(meta.at("./parent::head/following-sibling::body"), "meta is before body").toBeTruthy();
    });

    it("html5 meta encoding without head", () => {
      const encoding = "EUC-JP";
      const html = Nokogiri.HTML4("<!DOCTYPE html><html><body>foo</body></html>", { encoding });

      expect(html.metaEncoding).toBeNull();

      html.metaEncoding = encoding;
      expect(html.metaEncoding).toBe(encoding);

      const meta = html.at("/html/head/meta[@charset]")!;
      expect(meta, "meta is in head").toBeTruthy();

      expect(meta.at("./parent::head/following-sibling::body"), "meta is before body").toBeTruthy();
    });

    it("meta encoding with empty content type", () => {
      let html = Nokogiri.HTML4(
        '<html>\n  <head>\n    <meta http-equiv="Content-Type" content="">\n  </head>\n  <body>\n    foo\n  </body>\n</html>\n',
      );
      expect(html.metaEncoding).toBeNull();

      html = Nokogiri.HTML4(
        '<html>\n  <head>\n    <meta http-equiv="Content-Type">\n  </head>\n  <body>\n    foo\n  </body>\n</html>\n',
      );
      expect(html.metaEncoding).toBeNull();
    });

    it("root node parent is document", () => {
      const html = parseHtml();
      const parent = html.root!.parent;
      expect(parent).toEqualRuby(html);
      expect(parent).toBeExactInstanceOf(HTML4.Document);
    });

    it("parse handles nil gracefully", () => {
      const doc = HTML4.Document.parse(null);
      expect(doc).toBeExactInstanceOf(HTML4.Document);
    });

    it("parse empty document", () => {
      const doc = Nokogiri.HTML4("\n");
      expect(doc.css("a").length).toBe(0);
      expect(doc.xpath("//a").length).toBe(0);
      expect(doc.search("//a").length).toBe(0);
    });

    it("html predicate", () => {
      const html = Nokogiri.HTML4(File.read(HTML_FILE));
      expect(html.isHtml()).toBeTruthy();
    });

    it("parse works with an object that responds to read", () => {
      class Klass {
        contents = new StringIO("<div>foo</div>");

        read(...args: [number]) {
          return this.contents.read(...args);
        }
      }

      const doc = HTML4.parse(new Klass());
      expect(doc.atCss("div")!.content).toBe("foo");
    });

    it("parse io raising a non standard error raises it", () => {
      class Interrupt extends Exception {}
      const io = {
        read(): string {
          throw new Interrupt();
        },
      };

      expect(() => HTML4.parse(io)).toThrow(Interrupt);
      expect(() => HTML4.parse(io, null, "UTF-8")).toThrow(Interrupt);
    });

    it("parse temp file", () => {
      const tempHtmlFile = Tempfile.new("TEMP_HTML_FILE");
      File.open(HTML_FILE, "rb", (f) => tempHtmlFile.write(f.read()));
      tempHtmlFile.close();
      tempHtmlFile.open();
      expect(HTML4.parse(tempHtmlFile).xpath("//div/a").length).toBe(
        HTML4.parse(File.read(HTML_FILE)).xpath("//div/a").length,
      );
    });

    it("to xhtml", () => {
      const html = parseHtml();
      expect(html.toXhtml()).toMatch("XHTML");
      expect(html.toXhtml({ encoding: "UTF-8" })).toMatch("XHTML");
      expect(html.toXhtml({ encoding: "UTF-8" })).toMatch("UTF-8");
    });

    it("to xhtml self closing tags", () => {
      const html = "<html><body><br><table><colgroup><col>";
      const doc = HTML4.Document.parse(html);
      const xhtml = doc.toXhtml();
      expect(xhtml).toMatch(/<br ?\/>/);
      expect(xhtml).toMatch(/<col ?\/>/);
    });

    it("no xml header", () => {
      const html = Nokogiri.HTML4("<html>\n</html>\n");
      expect(html.toHtml(), "html length is too short").not.toHaveLength(0);
      expect(html.toHtml()).not.toMatch(/^<\?xml/m);
    });

    it("document has error", () => {
      const html = Nokogiri.HTML4("<html>\n  <body>\n    <div>\n    </foo>\n  </body>\n</html>\n");
      expect(html.errors).not.toHaveLength(0);
    });

    it("relative css", () => {
      const html = Nokogiri.HTML4(
        "<html>\n  <body>\n    <div>\n      <p>inside div tag</p>\n    </div>\n    <p>outside div tag</p>\n  </body>\n</html>\n",
      );
      const set = html.search("div").search("p");
      expect(set.length).toBe(1);
      expect(set.first()!.innerText()).toBe("inside div tag");
    });

    it("multi css", () => {
      const html = Nokogiri.HTML4(
        "<html>\n  <body>\n    <div>\n      <p>p tag</p>\n      <a>a tag</a>\n    </div>\n  </body>\n</html>\n",
      );
      const set = html.css("p, a");
      expect(set.length).toBe(2);
      expect(set.map((x) => x.content).sort()).toEqual(["a tag", "p tag"].sort());
    });

    it("inner text", () => {
      const html = Nokogiri.HTML4(
        "<html>\n  <body>\n    <div>\n      <p>\n        Hello world!\n      </p>\n    </div>\n  </body>\n</html>\n",
      );
      const node = html.xpath("//div").first()!;
      expect(node.innerText().trim()).toBe("Hello world!");
    });

    it("doc type", () => {
      const html = Nokogiri.HTML4(
        '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.1//EN" "http://www.w3.org/TR/xhtml11/DTD/xhtml11.dtd">\n<html xmlns="http://www.w3.org/1999/xhtml">\n  <body>\n    <p>Rainbow Dash</p>\n  </body>\n</html>\n',
      );
      expect(html.internalSubset!.name).toBe("html");
      expect(html.internalSubset!.externalId).toBe("-//W3C//DTD XHTML 1.1//EN");
      expect(html.internalSubset!.systemId).toBe("http://www.w3.org/TR/xhtml11/DTD/xhtml11.dtd");
      expect(html.toString().slice(0, 97)).toBe(
        '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.1//EN" "http://www.w3.org/TR/xhtml11/DTD/xhtml11.dtd">',
      );
    });

    it("content size", () => {
      const html = Nokogiri.HTML4("<div>\n</div>");
      expect(html.content.length).toBe(1);
      expect(html.content.split("").length).toBe(1);
      expect(html.content).toBe("\n");
    });

    it("find by xpath", () => {
      const found = parseHtml().xpath("//div/a");
      expect(found.length).toBe(3);
    });

    it("find by css", () => {
      const found = parseHtml().css("div > a");
      expect(found.length).toBe(3);
    });

    it("find by css with square brackets", () => {
      const html = parseHtml();
      let found = html.css("div[@id='header'] > h1");
      expect(found).not.toBeNull();
      expect(found.length).toBe(1);

      found = html.css("div[@id='header'] h1");
      expect(found).not.toBeNull();
      expect(found.length).toBe(1);
    });

    it("find by css with escaped characters", () => {
      const html = parseHtml();
      const foundWithoutEscape = html.css("div[@id='abc.123']");
      const foundById = html.css("#abc\\.123");
      const foundByClass = html.css(".special\\.character");
      expect(foundWithoutEscape.length).toBe(1);
      expect(foundWithoutEscape).toEqualRuby(foundById);
      expect(foundWithoutEscape).toEqualRuby(foundByClass);
    });

    it("find with function", () => {
      class Klass {
        awesome(divs: { first(): Node }) {
          return [divs.first()];
        }
      }
      expect(parseHtml().css("div:awesome() h1", new Klass())).toBeTruthy();
    });

    it("dup shallow", () => {
      const found = parseHtml().search("//div/a").first()!;
      const dup = found.dup(0);
      expect(dup).toBeTruthy();
      expect(dup.content).toBe("");
    });

    it("search can handle xpath and css", () => {
      const html = parseHtml();
      const found = html.search("//div/a", "div > p");
      const length = html.xpath("//div/a").length + html.css("div > p").length;
      expect(found.length).toBe(length);
    });

    it("dup document", () => {
      const html = parseHtml();
      const dup = html.dup();
      expect(dup).toBeTruthy();
      expect(dup).not.toEqualRuby(html);
      expect(html.isHtml()).toBeTruthy();
      expect(dup).toBeExactInstanceOf(HTML4.Document);
      expect(dup.isHtml(), "duplicate should be html").toBeTruthy();
      expect(dup.toString()).toBe(html.toString());
    });

    it("dup document shallow", () => {
      const html = parseHtml();
      const dup = html.dup(0);
      expect(dup).toBeTruthy();
      expect(dup).not.toEqualRuby(html);
    });

    it("dup", () => {
      const found = parseHtml().search("//div/a").first()!;
      const dup = found.dup();
      expect(dup).toBeTruthy();
      expect(dup.content).toBe(found.content);
      expect(dup.document).toEqualRuby(found.document);
    });

    // BLOCKED: nokogiri-xml-node-parse-in-context
    it.skip("node ownership after dup", () => {
      const html = "<html><head></head><body><div>replace me</div></body></html>";
      const doc = HTML4.Document.parse(html);
      const dup = doc.dup();
      const div = dup.atCss("div") as Node & { parse(input: string): unknown };
      expect(div.document).toBe(dup);

      div.parse("<div>replaced</div>");
    });

    it("inner html", () => {
      const html = Nokogiri.HTML4(
        "<html>\n  <body>\n    <div>\n      <p>\n        Hello world!\n      </p>\n    </div>\n  </body>\n</html>\n",
      );
      const node = html.xpath("//div").first()!;
      expect(node.innerHtml().replace(/\s/g, "")).toBe("<p>Helloworld!</p>");
    });

    it("round trip", () => {
      const html = parseHtml();
      const doc = Nokogiri.HTML4(html.innerHtml());
      expect(doc.root!.toHtml()).toBe(html.root!.toHtml());
    });

    it("fragment contains text node", () => {
      const fragment = HTML4.fragment("fooo");
      expect(fragment.children.length).toBe(1);
      expect(fragment.innerText()).toBe("fooo");
    });

    it("fragment includes two tags", () => {
      expect(HTML4.fragment("<br/><hr/>").children.length).toBe(2);
    });

    it("relative css finder", () => {
      const doc = Nokogiri.HTML4(
        '<html>\n  <body>\n    <div class="red">\n      <p>\n        inside red\n      </p>\n    </div>\n    <div class="green">\n      <p>\n        inside green\n      </p>\n    </div>\n  </body>\n</html>\n',
      );
      const redDivs = doc.css("div.red");
      expect(redDivs.length).toBe(1);
      const pTags = redDivs.first()!.css("p");
      expect(pTags.length).toBe(1);
      expect(pTags.first()!.text().trim()).toBe("inside red");
    });

    it("find classes", () => {
      const doc = Nokogiri.HTML4(
        '<html>\n  <body>\n    <p class="red">RED</p>\n    <p class="awesome red">RED</p>\n    <p class="notred">GREEN</p>\n    <p class="green notred">GREEN</p>\n  </body>\n</html>\n',
      );
      const list = doc.css(".red");
      expect(list.length).toBe(2);
      expect(list.map((x) => x.text())).toEqual(["RED", "RED"]);
    });

    it("parse can take io", () => {
      let html!: Html4Document;
      File.open(HTML_FILE, "rb", (f) => {
        html = Nokogiri.HTML4(f);
      });
      expect(html.isHtml()).toBeTruthy();
      expect(html.url).toBe(HTML_FILE);
    });

    it("parse works with an object that responds to path", () => {
      const html = Object.assign(new TextEncoder().encode("<html><body>hello</body></html>"), {
        path: () => "/i/should/be/the/document/url",
      });

      const doc = HTML4.parse(html);

      expect(doc.url).toBe("/i/should/be/the/document/url");
    });

    it("parse can take pathnames", () => {
      expect(File.size(HTML_FILE)).toBeGreaterThan(4096);

      const doc = HTML4.parse(new Pathname(HTML_FILE));

      expect(doc.css("a").length).toBe(166);
      expect(doc.url).toBe(File.expandPath(HTML_FILE));
    });

    it("html?", () => {
      const html = parseHtml();
      expect(html.isXml()).toBeFalsy();
      expect(html.isHtml()).toBeTruthy();
    });

    it("serialize", () => {
      const html = parseHtml();
      expect(html.serialize()).toBeTruthy();
      expect(html.toHtml()).toBeTruthy();
    });

    it("empty document", () => {
      expect(HTML4.parse(null).text()).toBe("");
      expect(HTML4.parse("").text()).toBe("");
    });

    it("capturing nonparse errors during document clone", () => {
      const original = HTML4.parse("<div id='unique'></div><div id='unique'></div>");
      const originalErrors = rbObjDup(original.errors);

      const copy = original.dup();
      expect(copy.errors).toEqual(originalErrors);
    });

    it("capturing nonparse errors during node copy between docs", () => {
      const doc1 = Nokogiri.HTML4("<html><body><div id='unique'>one</foo1></body></html>");
      const doc2 = Nokogiri.HTML4("<html><body><div id='unique'>two</foo2></body></html>");
      const node1 = doc1.atCss("#unique")!;
      const node2 = doc2.atCss("#unique")!;
      const originalErrors1 = rbObjDup(doc1.errors);
      const originalErrors2 = rbObjDup(doc2.errors);

      expect(originalErrors1).not.toHaveLength(0);
      expect(originalErrors2).not.toHaveLength(0);

      node1.addChild(node2);

      expect(doc1.errors).toEqual(originalErrors1);
      expect(doc2.errors).toEqual(originalErrors2);
    });

    it("silencing nonparse errors during attribute insertion 1262", () => {
      const doc = new HTML4.Document();
      new XML.Element("div", doc).setAttribute("id", "unique-issue-1262");
      new XML.Element("div", doc).setAttribute("id", "unique-issue-1262");
      expect(doc.errors.length).toBe(0);
    });

    it("skips encoding for script tags", () => {
      const html = Nokogiri.HTML4(
        "<html>\n  <head>\n    <script>var isGreater = 4 > 5;</script>\n  </head>\n  <body></body>\n</html>\n",
      );
      const node = html.xpath("//script").first()!;
      expect(node.innerHtml()).toBe("var isGreater = 4 > 5;");
    });

    it("skips encoding for style tags", () => {
      const html = Nokogiri.HTML4(
        "<html>\n  <head>\n    <style>tr > div { display:block; }</style>\n  </head>\n  <body></body>\n</html>\n",
      );
      const node = html.xpath("//style").first()!;
      expect(node.innerHtml()).toBe("tr > div { display:block; }");
    });

    it("does not fail when converting to_html using explicit encoding", () => {
      const htmlFragment =
        '<img width="16" height="16" src="images/icon.gif" border="0" alt="Inactive hide details for &quot;User&quot; ---19/05/2015 12:55:29---Provvediamo subito nell&#8217;integrare">\n';
      const doc = Nokogiri.HTML4(htmlFragment, { encoding: "ISO-8859-1" });
      const html = doc.toHtml();
      expect(html.includes('src="images/icon.gif"')).toBeTruthy();
    });

    it("handles ill-formed processing instructions", () => {
      const doc = HTML4.Document.parse("<html><body><!--><?a/");
      const expected = [XML.Node.COMMENT_NODE, XML.Node.COMMENT_NODE];
      expect(doc.atCss("body")!.children.map((x) => x.type)).toEqual(expected);
    });

    it("emits HTML even when no save options are specified", () => {
      const doc = HTML4.Document.parse("<html><body><div>hello</div></body></html>");
      const expected = doc.toHtml();
      const read = (io: StringIO<string | Uint8Array>) => {
        io.rewind();
        return io.read();
      };

      expect(read(doc.writeTo(new StringIO(""), { saveWith: SaveOptions.DEFAULT_HTML }))).toBe(
        expected,
      );
      expect(read(doc.writeTo(new StringIO("")))).toBe(expected);

      const asXml = read(doc.writeTo(new StringIO(""), { saveWith: SaveOptions.AS_XML })) as string;
      expect(asXml).not.toBe(expected);
      expect(asXml.startsWith("<?xml")).toBeTruthy();

      const asXhtml = read(
        doc.writeTo(new StringIO(""), { saveWith: SaveOptions.AS_XHTML }),
      ) as string;
      expect(asXhtml).not.toBe(expected);
      expect(asXhtml.startsWith("<?xml")).toBeTruthy();
    });

    describe(".parse", () => {
      const htmlStrict = new XML.ParseOptions(XML.ParseOptions.DEFAULT_HTML).norecover();
      let exception!: InstanceType<typeof XML.SyntaxError>;
      const reraise = (parse: () => unknown) => () => {
        try {
          parse();
        } catch (e) {
          throw (exception = e as typeof exception);
        }
      };

      it("sets the test up correctly", () => {
        expect(htmlStrict.isStrict()).toBeTruthy();
      });

      describe("ill-formed < character", () => {
        const input = "<html><body><div>this < that</div><div>second element</div></body></html>";

        it("skips to the next start tag", () => {
          const doc = HTML4.parse(input);
          const body = doc.atXpath("//body")!;

          expect(body.children.length).toBe(2);
          expect(
            body.children.map((x) => x.name),
            body.toHtml(),
          ).toEqual(["div", "div"]);
          expect(body.children.toA()[0].text(), body.toHtml()).toBe("this < that");
          expect(body.children.toA()[1].text(), body.toHtml()).toBe("second element");
        });
      });

      describe("read memory", () => {
        const input = "<html><body><div></foo>";

        describe("strict parsing", () => {
          const parseOptions = htmlStrict;

          it("raises exception on parse error", () => {
            expect(reraise(() => HTML4.parse(input, null, null, parseOptions))).toThrow(
              Nokogiri.SyntaxError,
            );
            expect(exception.toString()).toMatch(
              /Parser without recover option encountered error or warning/,
            );
            expect(exception.path).toBeNull();
          });

          it("raises exception on parse error using kwarg", () => {
            expect(reraise(() => HTML4.parse(input, { options: parseOptions }))).toThrow(
              Nokogiri.SyntaxError,
            );
            expect(exception.toString()).toMatch(
              /Parser without recover option encountered error or warning/,
            );
            expect(exception.path).toBeNull();
          });
        });

        describe("default options", () => {
          it("does not raise exception on parse error", () => {
            const doc = HTML4.parse(input);
            expect(doc.errors.length).toBeGreaterThan(0);
          });
        });
      });

      describe("read io", () => {
        const input = () => new StringIO("<html><body><div></foo>");

        describe("strict parsing", () => {
          const parseOptions = htmlStrict;

          it("raises exception on parse error", () => {
            expect(reraise(() => HTML4.parse(input(), null, "UTF-8", parseOptions))).toThrow(
              Nokogiri.SyntaxError,
            );
            expect(exception.toString()).toMatch(
              /Parser without recover option encountered error or warning/,
            );
            expect(exception.path).toBeNull();
          });

          it("raises exception on parse error using kwargs", () => {
            expect(
              reraise(() => HTML4.parse(input(), { encoding: "UTF-8", options: parseOptions })),
            ).toThrow(Nokogiri.SyntaxError);
            expect(exception.toString()).toMatch(
              /Parser without recover option encountered error or warning/,
            );
            expect(exception.path).toBeNull();
          });
        });

        describe("default options", () => {
          it("does not raise exception on parse error", () => {
            const doc = HTML4.parse(input(), null, "UTF-8");
            expect(doc.errors.length).toBeGreaterThan(0);
          });

          it("does not raise exception on parse error using kwarg", () => {
            const doc = HTML4.parse(input(), { encoding: "UTF-8" });
            expect(doc.errors.length).toBeGreaterThan(0);
          });
        });
      });
    });

    describe("subclassing", () => {
      class Klass extends HTML4.Document {
        initializedWith: unknown[];
        initializedCount = 0;

        constructor(...args: ConstructorParameters<typeof HTML4.Document>) {
          super(...args);
          this.initializedWith = args;
          this.initializedCount += 1;
        }
      }

      describe(".new", () => {
        it("returns an instance of the expected class", () => {
          const doc = new Klass();
          expect(doc).toBeExactInstanceOf(Klass);
        });

        it("calls #initialize exactly once", () => {
          const doc = new Klass();
          expect(doc.initializedCount).toBe(1);
        });

        it("passes arguments to #initialize", () => {
          const args = [
            "http://www.w3.org/TR/REC-html40/loose.dtd",
            "-//W3C//DTD HTML 4.0 Transitional//EN",
          ];
          const doc = new Klass(...args);
          expect(doc.initializedWith).toEqual(args);
        });
      });

      it("#dup returns the expected class", () => {
        const doc = new Klass().dup();
        expect(doc).toBeExactInstanceOf(Klass);
      });

      describe(".parse", () => {
        it("returns an instance of the expected class", () => {
          const doc = Klass.parse(File.read(HTML_FILE));
          expect(doc).toBeExactInstanceOf(Klass);
        });

        it("calls #initialize exactly once", () => {
          const doc = Klass.parse(File.read(HTML_FILE)) as Klass;
          expect(doc.initializedCount).toBe(1);
        });

        it("parses the doc", () => {
          const doc = Klass.parse(File.read(HTML_FILE));
          expect(doc.root!.toString()).toBe(parseHtml().root!.toString());
        });
      });
    });
  });
});
