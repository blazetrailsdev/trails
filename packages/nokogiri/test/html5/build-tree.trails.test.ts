import "../support/setup-extension.js";
import { describe, expect, it } from "vitest";

import { HTML5, XML } from "../../lib/index.js";

const fragment = (html: string) =>
  new HTML5.DocumentFragment(new HTML5.Document(), html, "div", { maxErrors: -1 });
const firsts = (errors: unknown[]) => errors.map((e) => String(e).split("\n")[0]);

describe("an empty string passed to libxml2", () => {
  it.each([
    [
      "set",
      () => {
        const node = new XML.Document().createElement("a");
        node.set("z", "");
        return node.attribute("z")!;
      },
    ],
    ["an HTML5 parse", () => HTML5.fragment("<a z=''></a>").children.first()!.attribute("z")!],
  ])("gives an attribute one empty text child: %s", (_name, attribute) => {
    const { children } = attribute();
    expect(children.length).toBe(1);
    expect(children.first()!.type).toBe(XML.Node.TEXT_NODE);
    expect(children.first()!.content).toBe("");
  });

  it("is a namespace prefix and not a missing one", () => {
    const node = new XML.Document().createElement("a");
    expect(node.addNamespaceDefinition("", "urn:x")!.prefix).toBe("");
    expect(node.addNamespaceDefinition(null, "urn:y")!.prefix).toBeNull();
  });
});

describe("Gumbo build_tree", () => {
  it("links the attributes in order and registers an id", () => {
    const doc = HTML5.parse("<!DOCTYPE html><p id=q class='' title=t>x");
    const p = doc.atXpath("id('q')")!;
    expect(p.attributeNodes.map((a) => [a.name, a.value])).toEqual([
      ["id", "q"],
      ["class", ""],
      ["title", "t"],
    ]);
    p.attribute("class")!.unlink();
    expect(p.toHtml()).toBe('<p id="q" title="t">x</p>');
  });

  it.each([
    ["<svg><foreignObject><![CDATA[x]]>"],
    ["<svg><title><![CDATA[x]]>"],
    ["<math><mi><![CDATA[x]]>"],
  ])("keeps a CDATA section at an integration point: %s", (html) => {
    const parsed = fragment(html);
    const node = parsed.children.first()!.children.first()!.children.first()!;
    expect([node.name, node.content]).toEqual(["#cdata-section", "x"]);
    expect(firsts(parsed.errors)).toEqual([expect.stringContaining("Premature end of file")]);
  });

  it("replaces each NUL of a run in foreign content", () => {
    expect(fragment("<svg>\u0000\u0000").children.first()!.content).toBe("\ufffd\ufffd");
  });

  it("drops a NUL before a comment at an integration point", () => {
    const parsed = new HTML5.DocumentFragment(
      new HTML5.Document(),
      "\u0000<!--c-->",
      "svg:foreignObject",
    );
    expect(parsed.children.toA().map((n) => n.name)).toEqual(["comment"]);
  });

  it("keeps the carriage return after a reference it could not read, in an attribute", () => {
    for (const maxErrors of [0, 10]) {
      const a = (value: string) =>
        HTML5.fragment(`<b a=${value}>`, null, { maxErrors }).at("b")!.get("a");
      expect(a("&\r\nx")).toBe("&\r");
      expect(a('"&\r\nx"')).toBe("&\r\nx");
      expect(a("&\rx")).toBe("&");
      expect(a('"&\r\n\r\nx"')).toBe("&\r\n\nx");
      for (const [reference, read] of [
        ["&#", "&#\r"],
        ["&#x", "&#x\r"],
        ["&#X", "&#X\r"],
        ["&amp", "&"],
        ["&amp;", "&"],
        ["&foo", "&foo"],
        ["&#65", "A"],
        ["&#x41;", "A"],
      ]) {
        expect(a(`"${reference}\r\nx"`)).toBe(`${read}\nx`);
        expect(a(`'${reference}\r\nx'`)).toBe(`${read}\nx`);
        expect(a(`${reference}\r\nx`)).toBe(read);
      }
    }
  });

  it("numbers lines from the input, whether or not errors are recorded", () => {
    const html = "<!DOCTYPE html>\r\n<b\n>a\r<p>\n<pre>\n\nx</pre><table>\ny<tr></table><!--c-->";
    for (const maxErrors of [0, 10]) {
      const doc = HTML5.parse(html, null, null, { maxErrors });
      const lines = doc
        .xpath("//body//node()")
        .toA()
        .map((n) => [n.name, n.line]);
      expect(lines).toEqual([
        ["b", 2],
        ["text", 3],
        ["p", 4],
        ["text", 4],
        ["pre", 5],
        ["text", 6],
        ["text", 7],
        ["table", 7],
        ["tbody", 8],
        ["tr", 8],
        ["comment", 8],
      ]);
    }
  });
});
