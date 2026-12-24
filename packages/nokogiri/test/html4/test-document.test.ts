import { describe, expect, it } from "vitest";
import { File, StringIO } from "@blazetrails/ruby-compat";
import { HTML4, Nokogiri, XML } from "../../lib/index.js";

const strict = new XML.ParseOptions(XML.ParseOptions.DEFAULT_HTML).norecover();

const HTML_FILE = "vendor/nokogiri/v1.19.7/test/files/tlm.html";

type Node = InstanceType<typeof XML.Node>;

const compare = (node: Node, other: Node) => {
  const nodes = (node.document as Node).xpath("//node()").toA();
  const [i, j] = [node, other].map((n) => nodes.findIndex((x) => x.equals(n)));
  return Math.sign(i - j);
};

describe("Nokogiri::HTML4::Document", () => {
  it("empty_string_returns_empty_doc", () => {
    const doc = Nokogiri.HTML4("");
    expect(doc).toBeInstanceOf(HTML4.Document);
    expect(doc.root).toBeNull();
  });

  it("title", () => {
    const html = HTML4.parse(File.read(HTML_FILE));
    expect(html.title).toBe("Tender Lovemaking  ");
    const doc = Nokogiri.HTML4("<html><body>foo</body></html>");
    expect(doc.title).toBeNull();
  });

  it("title=", () => {
    let doc = Nokogiri.HTML4(`<html>
  <head>
    <title>old</title>
  </head>
  <body>
    foo
  </body>
</html>
`);
    doc.title = "new";
    expect(doc.css("title").size).toBe(1);
    expect(doc.title).toBe("new");

    doc = Nokogiri.HTML4(`<html>
  <head>
    <meta http-equiv="Content-Type" content="text/html; charset=UTF-8">
  </head>
  <body>
    foo
  </body>
</html>
`);
    doc.title = "new";
    expect(doc.title).toBe("new");
    let title = doc.at("/html/head/title");
    expect(title).not.toBeNull();
    expect(title!.text()).toBe("new");
    expect(compare(doc.at("meta[@http-equiv]")!, title!)).toBe(-1);

    doc = Nokogiri.HTML4(`<html>
  <body>
    foo
  </body>
</html>
`);
    doc.title = "new";
    expect(doc.title).toBe("new");
    title = doc.at("/html//title");
    expect(title).not.toBeNull();
    expect(title!.text()).toBe("new");
    expect(compare(title!, doc.at("body")!)).toBe(-1);

    doc = Nokogiri.HTML4(`<html>
  <meta charset="UTF-8">
  <body>
    foo
  </body>
</html>
`);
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
