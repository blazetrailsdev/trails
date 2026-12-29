import { describe, expect, it } from "vitest";

import { Document } from "../../lib/html5/document.js";
import { Document as XmlDocument } from "../../lib/xml/document.js";
import type { NodeSet } from "../../lib/xml/node-set.js";
import type { Attr } from "../../lib/xml/attr.js";
import type { Namespace } from "../../lib/xml/namespace.js";
import { XPathContext } from "../../lib/xml/xpath-context.js";
import { SyntaxError } from "../../lib/xml/xpath/syntax-error.js";
import { Text } from "../../lib/xml/text.js";

const html = `<html><body>
  <ul><li class="a b">one</li><li class="b">two</li><li id="x">three</li></ul>
  <p data-n="4">para</p>
</body></html>`;

function names(set: NodeSet): string[] {
  return set.map((n) => n.text()!);
}

describe("XPathContext", () => {
  it("answers the document as the parent of an unlinked node only from that node", () => {
    const xml = XmlDocument.parse("<r><a k='1'><b/></a><z/></r>");
    const html5 = Document.parse("<div><a><b>x</b></a></div>", null, null, {});
    const paths = {
      "ancestor::node()": [["document"], ["a"]],
      "ancestor-or-self::node()": [["a"], ["a", "b"]],
      "..": [["document"], ["a"]],
      "../..": [[], ["document"]],
      "../../..": [[], []],
      "following::node()": [[], []],
      "following-sibling::node()": [[], []],
      "preceding::node()": [[], []],
    };
    for (const doc of [xml, html5]) {
      const [a, b] = [doc.at("a")!, doc.at("b")!];
      a.unlink();
      for (const [path, expected] of Object.entries(paths)) {
        const names = [a, b].map((node) => node.xpath(path).map((n) => n.name));
        expect(names, path).toEqual(expected);
      }
    }
  });

  it("evaluates from an attribute with the attribute as the context node", () => {
    const xml = XmlDocument.parse(`<r><a k="v"/></r>`);
    const html5 = Document.parse(`<a k="v">x</a>`);
    for (const [doc, ancestors] of [
      [xml, ["document", "r", "a"]],
      [html5, ["document", "html", "body", "a"]],
    ] as const) {
      const attr = doc.at("a")!.attribute("k")!;
      const paths = {
        ".": ["k"],
        "..": ["a"],
        "ancestor::node()": ancestors,
        "ancestor-or-self::node()": [...ancestors, "k"],
        "./node()": [],
        "following::node()": [],
        "//a": ["a"],
        "/": ["document"],
      };
      const set = new XPathContext(doc);
      set.node = attr;
      for (const [path, expected] of Object.entries(paths)) {
        const results = [
          attr.xpath(path),
          new XPathContext(attr).evaluate(path),
          set.evaluate(path),
        ];
        for (const result of results) {
          expect(
            (result as NodeSet).map((n) => n.name),
            path,
          ).toEqual(expected);
        }
      }
      expect(attr.xpath("string(.)")).toBe("v");
      expect(attr.xpath("count(. | ../@k)")).toBe(1);
      expect(
        attr
          .remove()
          .xpath("..")
          .map((n) => n.name),
      ).toEqual([]);
    }
  });

  it("evaluates from a removed attribute with the attribute as the context node", () => {
    for (const doc of [XmlDocument.parse('<r><a k="v"/></r>'), Document.parse('<a k="v">')]) {
      const attr = doc.at("a")!.attribute("k")!;
      attr.remove();
      const xpath = (path: string) => [...(attr.xpath(path) as NodeSet)].map((n) => n.name);
      expect(xpath(".")).toEqual(["k"]);
      expect(xpath("..")).toEqual([]);
      expect(xpath("ancestor::node()")).toEqual([]);
      expect(xpath("/")).toEqual(["document"]);
      expect(attr.xpath("string(.)")).toBe("v");
      expect(attr.xpath("name(.)")).toBe("k");
    }
  });

  it("evaluates location paths over an HTML5 tree in document order", () => {
    const doc = Document.parse(html, null, null, {});
    const context = new XPathContext(doc);
    expect(names(context.evaluate("//li[position()>1]") as NodeSet)).toEqual(["two", "three"]);
    expect(names(context.evaluate("//li[last()]") as NodeSet)).toEqual(["three"]);
    expect(names(context.evaluate("//li[@id='x']/preceding-sibling::*[1]") as NodeSet)).toEqual([
      "two",
    ]);
  });

  it("matches a descendant step from one context node and from several", () => {
    const doc = Document.parse("<div><p><b>1</b></p><p><i><b>2</b></i><b>3</b></p></div>");
    const context = new XPathContext(doc);
    expect(names(context.evaluate("//b") as NodeSet)).toEqual(["1", "2", "3"]);
    expect(names(context.evaluate("//p//b") as NodeSet)).toEqual(["1", "2", "3"]);
    expect(names(context.evaluate("//*[.//b]//b") as NodeSet)).toEqual(["1", "2", "3"]);
    expect(names(context.evaluate("//b[text()='3'] | //b") as NodeSet)).toEqual(["1", "2", "3"]);
    expect(names(context.evaluate("//b[local-name()='b'][2]") as NodeSet)).toEqual([]);
    expect(names(context.evaluate("//p/*[local-name()='b']") as NodeSet)).toEqual(["1", "3"]);
    expect(context.evaluate("count(//text()[local-name()=''])")).toBe(3);
  });

  it("reads a self step in a boolean context as the whole step, predicates included", () => {
    const doc = Document.parse("<div><p><b>1</b></p><p><i>2</i></p></div>");
    const context = new XPathContext(doc);
    expect(names(context.evaluate("//p/*[not(self::b)]") as NodeSet)).toEqual(["2"]);
    expect(names(context.evaluate("//p/*[self::b or self::i]") as NodeSet)).toEqual(["1", "2"]);
    expect(names(context.evaluate("//p/*[not(self::*[1])]") as NodeSet)).toEqual([]);
    expect(names(context.evaluate("//p/*[not(self::*[2])]") as NodeSet)).toEqual(["1", "2"]);
    expect(
      names(
        context.evaluate("//p/*[not(self::*[nokogiri-builtin:local-name-is('b')])]") as NodeSet,
      ),
    ).toEqual(["2"]);
  });

  it("binds and tighter than or, and stops at the first operand that decides", () => {
    const doc = Document.parse("<p>1</p>");
    const context = new XPathContext(doc);
    expect(context.evaluate("true() or false() and false()")).toBe(true);
    expect(context.evaluate("(true() or false()) and false() and true()")).toBe(false);
    expect(context.evaluate("0 or '' or //missing")).toBe(false);
    expect(context.evaluate("1 and 'a' and //p")).toBe(true);
    const calls: string[] = [];
    const handler = {
      yes: () => (calls.push("yes"), true),
      no: () => (calls.push("no"), false),
    };
    expect(context.evaluate("nokogiri:yes() and nokogiri:no() and nokogiri:yes()", handler)).toBe(
      false,
    );
    expect(context.evaluate("nokogiri:no() or nokogiri:yes() or nokogiri:no()", handler)).toBe(
      true,
    );
    expect(calls).toEqual(["yes", "no", "no", "yes"]);
  });

  it("answers local-name-is only while its prefix names the builtin namespace", () => {
    const doc = Document.parse("<p>1</p>");
    const context = new XPathContext(doc);
    expect(context.evaluate("count(//*[nokogiri-builtin:local-name-is('p')])")).toBe(1);
    context.registerNs("nokogiri-builtin", "urn:other");
    expect(() => context.evaluate("//*[nokogiri-builtin:local-name-is('p')]")).toThrow(SyntaxError);
  });

  it("asks the handler for a function before the builtins", () => {
    const doc = Document.parse("<p>1</p>");
    const handler = { "local-name-is": () => false };
    const expression = "count(//*[nokogiri-builtin:local-name-is('p')])";
    expect(new XPathContext(doc).evaluate(expression)).toBe(1);
    expect(new XPathContext(doc).evaluate(expression, handler)).toBe(0);
  });

  it("answers numbers, strings and booleans", () => {
    const doc = Document.parse(html, null, null, {});
    const context = new XPathContext(doc);
    expect(context.evaluate("count(//li)")).toBe(3);
    expect(context.evaluate("string(//p/@data-n) + 1")).toBe(5);
    expect(context.evaluate("concat('a', normalize-space('  b  c '))")).toBe("ab c");
    expect(context.evaluate("//li = 'two'")).toBe(true);
    expect(context.evaluate("substring('12345', 2, 3)")).toBe("234");
  });

  it("registers the nokogiri-builtin functions", () => {
    const doc = Document.parse(html, null, null, {});
    const context = new XPathContext(doc);
    expect(
      names(context.evaluate("//*[nokogiri-builtin:css-class(@class,'b')]") as NodeSet),
    ).toEqual(["one", "two"]);
    expect(names(context.evaluate("//*[nokogiri-builtin:local-name-is('p')]") as NodeSet)).toEqual([
      "para",
    ]);
  });

  it("dispatches nokogiri: functions to the handler and marshals node sets", () => {
    const doc = Document.parse(html, null, null, {});
    const context = new XPathContext(doc);
    const handler = {
      second(set: NodeSet) {
        return [...set].slice(1, 2);
      },
    };
    expect(names(context.evaluate("nokogiri:second(//li)", handler) as NodeSet)).toEqual(["two"]);
  });

  it("evaluates a descendant step's handler predicate only inside the context subtree", () => {
    const doc = Document.parse(html, null, null, {});
    const seen: string[] = [];
    const handler = {
      mark(set: NodeSet) {
        for (const n of set) seen.push(n.text()!);
        return true;
      },
    };
    const ul = (doc.css("ul") as NodeSet).first()!;
    const context = new XPathContext(ul);
    expect(names(context.evaluate(".//*[nokogiri:mark(.) = true()]", handler) as NodeSet)).toEqual([
      "one",
      "two",
      "three",
    ]);
    expect(seen).toEqual(["one", "two", "three"]);
  });

  it("evaluates a second descendant step's handler predicate only under the first step's nodes", () => {
    const doc = Document.parse(
      "<html><body><div><span>in</span></div><span>out</span></body></html>",
      null,
      null,
      {},
    );
    const seen: string[] = [];
    const handler = {
      mark(set: NodeSet) {
        for (const n of set) seen.push(n.text()!);
        return true;
      },
    };
    const context = new XPathContext(doc);
    expect(
      names(context.evaluate(".//div//span[nokogiri:mark(.) = true()]", handler) as NodeSet),
    ).toEqual(["in"]);
    expect(seen).toEqual(["in"]);
  });

  it("raises XPath::SyntaxError for an unregistered function", () => {
    const doc = Document.parse(html, null, null, {});
    expect(() => new XPathContext(doc).evaluate("//li[nokogiri:nope(.)]")).toThrow(SyntaxError);
  });

  it("an XPath error carries the expression in str1, and to_s renders it", () => {
    const doc = XmlDocument.parse("<a/>");
    let error!: SyntaxError;
    try {
      doc.xpath("//foo(");
    } catch (e) {
      error = e as SyntaxError;
    }
    expect(error.str1).toBe("//foo(");
    expect(error.toString()).toBe("ERROR: Invalid expression: //foo(");
    expect(() => doc.xpath("//x:foo")).toThrow("ERROR: Undefined namespace prefix: //x:foo");
    doc.dispose();
  });

  it("searches the top-level children of a document with no root", () => {
    const doc = new XmlDocument();
    doc.addChild(doc.createComment("hi"));
    expect(doc.xpath("/comment()").length).toBe(1);
    expect(doc.xpath("//foo").length).toBe(0);
    doc.dispose();
  });

  it("evaluates over a libxml2 document", () => {
    const doc = XmlDocument.parse(`<r><a k="1"/><a k="2"><b/></a></r>`);
    const context = new XPathContext(doc);
    expect((context.evaluate("/r/a[b]") as NodeSet).size).toBe(1);
    expect(context.evaluate("sum(//a/@k)")).toBe(3);
    doc.dispose();
  });

  it("answers an attribute that unlink detaches from its element", () => {
    for (const doc of [XmlDocument.parse('<a k="v"/>'), Document.parse('<a k="v">')]) {
      const attr = doc.xpath("//a/@k").first()!;
      attr.unlink();
      expect(doc.at("a")!.attribute("k")).toBeNull();
      doc.at("a")!.set("j", "w");
      const attrs = [...(doc.xpath("//a/@*") as NodeSet)].map((n) => [n.name, n.content]);
      expect(attrs).toEqual([["j", "w"]]);
      expect([...(attr.xpath("..") as NodeSet)]).toEqual([]);
      expect(attr.xpath("string(.)")).toBe("v");
    }
  });

  it("answers attribute nodes as Attr", () => {
    const doc = Document.parse(html, null, null, {});
    const attrs = new XPathContext(doc).evaluate("//li/@class") as NodeSet;
    expect(attrs.map((a) => (a as unknown as Attr).value)).toEqual(["a b", "b"]);
    expect(attrs.map((a) => (a as unknown as Attr).name)).toEqual(["class", "class"]);
  });

  it("matches a multi-word css-class needle at a word start", () => {
    const doc = Document.parse(html, null, null, {});
    const context = new XPathContext(doc);
    expect(
      names(context.evaluate("//*[nokogiri-builtin:css-class(@class,'a b')]") as NodeSet),
    ).toEqual(["one"]);
    expect(
      names(context.evaluate("//*[nokogiri-builtin:css-class(@class,'b c')]") as NodeSet),
    ).toEqual([]);
  });

  it("raises when a handler answers nil, as libxml2's stack check does", () => {
    const doc = Document.parse(html, null, null, {});
    expect(() =>
      new XPathContext(doc).evaluate("nokogiri:nothing()", { nothing: () => null }),
    ).toThrow(SyntaxError);
  });

  it("raises TypeError for a non-String variable", () => {
    const doc = Document.parse(html, null, null, {});
    expect(() => new XPathContext(doc).registerVariable("n", 1)).toThrow(
      "no implicit conversion of Integer into String",
    );
  });
  it("answers the namespace axis as XML::Namespace over the libxml2 tree", () => {
    const doc = XmlDocument.parse('<root xmlns="urn:d" xmlns:a="urn:a"><a:c b="1"/></root>');
    const c = doc.root!.children.toA()[0];
    const context = new XPathContext(c);
    const set = context.evaluate("namespace::*") as NodeSet;
    const pairs = set.map((n) => {
      const ns = n as unknown as Namespace;
      return [ns.prefix, ns.href];
    });
    expect(pairs).toContainEqual(["xml", "http://www.w3.org/XML/1998/namespace"]);
    expect(pairs).toContainEqual([null, "urn:d"]);
    expect(pairs).toContainEqual(["a", "urn:a"]);
    expect(pairs).toHaveLength(3);
    expect(context.evaluate("string(namespace::a)")).toBe("urn:a");
    expect(context.evaluate("count(namespace::* | @*)")).toBe(4);
    expect(set.plus(context.evaluate("namespace::*") as NodeSet).length).toBe(3);
    (
      c._node as unknown as { addNsDeclaration(uri: string, prefix: string): void }
    ).addNsDeclaration("urn:e", "e");
    expect(context.evaluate("string(namespace::e)")).toBe("urn:e");
    doc.dispose();
  });

  it("answers the namespace axis over the HTML5 tree", () => {
    const doc = Document.parse(html, null, null, {});
    const context = new XPathContext(doc);
    const set = context.evaluate("//p/namespace::*") as NodeSet;
    expect(set.map((n) => (n as unknown as Namespace).prefix)).toEqual(["xml"]);
    expect(context.evaluate("name(//p/namespace::xml)")).toBe("xml");
  });

  it("unions namespace nodes by owning element and prefix", () => {
    const doc = XmlDocument.parse('<root xmlns:a="urn:a"><b/><c/></root>');
    const [b, c] = doc.root!.children;
    const fromB = new XPathContext(b).evaluate("namespace::*") as NodeSet;
    const fromC = new XPathContext(c).evaluate("namespace::*") as NodeSet;
    const again = new XPathContext(b).evaluate("namespace::*") as NodeSet;
    expect(fromB.plus(again).length).toBe(fromB.length);
    expect(fromB.plus(fromC).length).toBe(fromB.length + fromC.length);
    doc.dispose();
  });

  it("unions HTML5 node sets by integer pointer id", () => {
    const doc = Document.parse(html, null, null, {});
    const context = new XPathContext(doc);
    const lis = context.evaluate("//li") as NodeSet;
    const tail = context.evaluate("//li[position()>1] | //p | //p/@data-n") as NodeSet;
    expect(Number.isInteger(lis.first()!.pointerId)).toBe(true);
    expect(lis.first()!.pointerId).toBe((context.evaluate("//li") as NodeSet).first()!.pointerId);
    const union = lis.plus(tail);
    expect(union.length).toBe(5);
    expect(names(union).slice(0, 4)).toEqual(["one", "two", "three", "para"]);
    expect(([...union].at(-1) as unknown as Attr).value).toBe("4");
  });

  it("wraps a libxml2 result through its nokogiri class and the node cache", () => {
    const doc = XmlDocument.parse("<r>hi</r>");
    const text = doc.root!.atXpath("text()");
    expect(text).toBeInstanceOf(Text);
    expect(text).toBe(doc.root!.children.first());
  });
});
