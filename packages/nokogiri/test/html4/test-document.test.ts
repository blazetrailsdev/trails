import { describe, expect, it } from "vitest";
import type {} from "@blazetrails/vitest-matchers";
import { File, NoMethodError, StringIO, rbFSend } from "@blazetrails/ruby-compat";
import { HTML4, Nokogiri, SaveOptions, XML } from "../../lib/index.js";

const strict = new XML.ParseOptions(XML.ParseOptions.DEFAULT_HTML).norecover();

const HTML_FILE = "vendor/nokogiri/v1.19.7/test/files/tlm.html";

type Node = InstanceType<typeof XML.Node>;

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
      expect(doc.children.first()).toBeInstanceOf(XML.DTD);
      expect(compare(doc.at("title")!, doc.at("p")!)).toBe(-1);

      doc = Nokogiri.HTML4("");
      doc.title = "new";
      expect(doc.title).toBe("new");
      expect(doc.at("/html/head/title/text()")!.toString()).toBe("new");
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
      describe.each([
        ["read memory", () => "<html><body><div></foo>", null],
        ["read io", () => new StringIO("<html><body><div></foo>"), "UTF-8"],
      ])("%s", (_, input, encoding) => {
        it("raises exception on parse error", () => {
          expect(() => HTML4.parse(input(), null, encoding, strict)).toThrow(
            /Parser without recover option encountered error or warning/,
          );
        });

        it("does not raise exception on parse error", () => {
          expect(HTML4.parse(input(), null, encoding).errors.length).toBeGreaterThan(0);
        });
      });
    });
  });
});
