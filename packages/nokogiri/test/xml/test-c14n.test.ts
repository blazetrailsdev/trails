import { describe, it, expect } from "vitest";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import "../../lib/index.js";
import { XML } from "../../lib/namespaces.js";
import { Document } from "../../lib/xml/document.js";
import { isJruby } from "../../lib/version/info.js";
import type { Node } from "../../lib/xml/node.js";
import type { Namespace } from "../../lib/xml/namespace.js";

describe("TestC14N", () => {
  it("3 1", () => {
    const doc = Document.parse(`<?xml version="1.0"?>

<?xml-stylesheet   href="doc.xsl"
   type="text/xsl"   ?>

<!DOCTYPE doc SYSTEM "doc.dtd">

<doc>Hello, world!<!-- Comment 1 --></doc>

<?pi-without-data     ?>

<!-- Comment 2 -->

<!-- Comment 3 -->
`);

    let c14n = doc.canonicalize();
    expect(c14n).not.toMatch(/version=/);
    expect(c14n).toMatch(/Hello, world/);
    expect(c14n).not.toMatch(/Comment/);
    c14n = doc.canonicalize(null, null, true);
    expect(c14n).toMatch(/Comment/);
    c14n = doc.canonicalize(null, null, false);
    expect(c14n).not.toMatch(/Comment/);
  });

  it("exclude block params", () => {
    const xml = "<a><b></b></a>";
    const doc = Document.parse(xml);

    const list: [Node | Namespace, Node | null][] = [];
    doc.canonicalize(null, null, null, (node, parent) => {
      list.push([node, parent]);
      return true;
    });
    // eslint-disable-next-line vitest/no-conditional-in-test -- mirrors test_c14n.rb:46
    if (isJruby() != null) {
      // eslint-disable-next-line vitest/no-conditional-expect -- mirrors test_c14n.rb:47
      expect(list.flat().map((x) => (x ? (x as Node).name : x))).toEqual([
        "a",
        "document",
        "document",
        null,
        "b",
        "a",
      ]);
    } else {
      // eslint-disable-next-line vitest/no-conditional-expect -- mirrors test_c14n.rb:52
      expect(list.flat().map((x) => (x ? (x as Node).name : x))).toEqual([
        "a",
        "document",
        "document",
        null,
        "b",
        "a",
        "a",
        "document",
      ]);
    }
  });

  it("exclude block true", () => {
    const xml = "<a><b></b></a>";
    const doc = Document.parse(xml);

    const c14n = doc.canonicalize(null, null, null, (_node, _parent) => true);
    expect(c14n).toBe(xml);
  });

  it("exclude block false", () => {
    const xml = "<a><b></b></a>";
    const doc = Document.parse(xml);

    const c14n = doc.canonicalize(null, null, null, (_node, _parent) => false);
    expect(c14n).toBe("");
  });

  it("exclude block nil", () => {
    const xml = "<a><b></b></a>";
    const doc = Document.parse(xml);

    const c14n = doc.canonicalize(null, null, null, (_node, _parent) => null);
    expect(c14n).toBe("");
  });

  it("exclude block object", () => {
    const xml = "<a><b></b></a>";
    const doc = Document.parse(xml);

    const c14n = doc.canonicalize(null, null, null, (_node, _parent) => ({}));
    expect(c14n).toBe(xml);
  });

  it("c14n node", () => {
    const xml = "<a><b><c></c></b></a>";
    const doc = Document.parse(xml);
    const c14n = doc.atXpath("//b")!.canonicalize();
    expect(c14n).toBe("<b><c></c></b>");
  });

  it("c14n modes", () => {
    const doc1 =
      Document.parse(`<n0:local xmlns:n0="http://foobar.org" xmlns:n3="ftp://example.org">
  <n1:elem2 xmlns:n1="http://example.net" xml:lang="en">
    <n3:stuff xmlns:n3="ftp://example.org"/>
  </n1:elem2>
</n0:local>
`);
    const node1 = doc1.atXpath("//n1:elem2", { n1: "http://example.net" })!;

    const doc2 = Document.parse(`<n2:pdu xmlns:n1="http://example.com"
           xmlns:n2="http://foo.example"
           xmlns:n4="http://foo.example"
           xml:lang="fr"
           xml:space="retain">
  <n1:elem2 xmlns:n1="http://example.net" xml:lang="en">
    <n3:stuff xmlns:n3="ftp://example.org"/>
    <n4:stuff />
  </n1:elem2>
</n2:pdu>
`);
    const node2 = doc2.atXpath("//n1:elem2", { n1: "http://example.net" })!;

    let expected = `<n1:elem2 xmlns:n0="http://foobar.org" xmlns:n1="http://example.net" xmlns:n3="ftp://example.org" xml:lang="en">
    <n3:stuff></n3:stuff>
  </n1:elem2>`;
    let c14n = node1.canonicalize();
    expect(c14n).toBe(expected);

    expected = `<n1:elem2 xmlns:n1="http://example.net" xmlns:n2="http://foo.example" xmlns:n4="http://foo.example" xml:lang="en" xml:space="retain">
    <n3:stuff xmlns:n3="ftp://example.org"></n3:stuff>
    <n4:stuff></n4:stuff>
  </n1:elem2>`;
    c14n = node2.canonicalize();
    expect(c14n).toBe(expected);
    c14n = node2.canonicalize(XML.XML_C14N_1_0);
    expect(c14n).toBe(expected);
    expect(() => node2.canonicalize(XML.XML_C14N_1_0, ["n2"])).toThrow(RuntimeError);

    expected = `<n1:elem2 xmlns:n1="http://example.net" xml:lang="en">
    <n3:stuff xmlns:n3="ftp://example.org"></n3:stuff>
  </n1:elem2>`;
    c14n = node1.canonicalize(XML.XML_C14N_EXCLUSIVE_1_0);
    expect(c14n).toBe(expected);

    expected = `<n1:elem2 xmlns:n1="http://example.net" xml:lang="en">
    <n3:stuff xmlns:n3="ftp://example.org"></n3:stuff>
    <n4:stuff xmlns:n4="http://foo.example"></n4:stuff>
  </n1:elem2>`;
    c14n = node2.canonicalize(XML.XML_C14N_EXCLUSIVE_1_0);
    expect(c14n).toBe(expected);

    expected = `<n1:elem2 xmlns:n1="http://example.net" xmlns:n2="http://foo.example" xml:lang="en">
    <n3:stuff xmlns:n3="ftp://example.org"></n3:stuff>
    <n4:stuff xmlns:n4="http://foo.example"></n4:stuff>
  </n1:elem2>`;
    c14n = node2.canonicalize(XML.XML_C14N_EXCLUSIVE_1_0, ["n2"]);
    expect(c14n).toBe(expected);

    expected = `<n1:elem2 xmlns:n1="http://example.net" xmlns:n2="http://foo.example" xmlns:n4="http://foo.example" xml:lang="en">
    <n3:stuff xmlns:n3="ftp://example.org"></n3:stuff>
    <n4:stuff></n4:stuff>
  </n1:elem2>`;
    c14n = node2.canonicalize(XML.XML_C14N_EXCLUSIVE_1_0, ["n2", "n4"]);
    expect(c14n).toBe(expected);

    expected = `<n1:elem2 xmlns:n1="http://example.net" xmlns:n2="http://foo.example" xmlns:n4="http://foo.example" xml:lang="en" xml:space="retain">
    <n3:stuff xmlns:n3="ftp://example.org"></n3:stuff>
    <n4:stuff></n4:stuff>
  </n1:elem2>`;
    c14n = node2.canonicalize(XML.XML_C14N_1_1);
    expect(c14n).toBe(expected);
    expect(() => node2.canonicalize(XML.XML_C14N_1_1, ["n2"])).toThrow(RuntimeError);
  });

  it("raise on canonicalization failure", () => {
    const doc = Document.parse('<root xmlns:a="1"></root>');
    expect(() => doc.canonicalize()).toThrow(RuntimeError);
  });

  it("wrong params", () => {
    const xml = "<a><b></b></a>";
    const doc = Document.parse(xml);

    expect(() => doc.canonicalize(":wrong_type" as never)).toThrow(TypeError);
    expect(() => doc.canonicalize(null, ":wrong_type" as never)).toThrow(TypeError);
    doc.canonicalize(null, null, ":wrong_type" as never);
  });

  it("inclusive namespaces converted with to str", () => {
    const toStrClass = class {
      private str: string;
      constructor(str: string) {
        this.str = str;
      }

      toStr(): string {
        return "" + this.str;
      }
    };

    const prefixes = Array.from({ length: 20 }, (_, i) => `p${i}` + "p".repeat(2000));
    const doc = Document.parse(
      `<root ${prefixes.map((p) => `xmlns:${p}="urn:${p.slice(0, 4)}"`).join(" ")}><a/></root>`,
    );
    const expected = doc.root!.canonicalize(XML.XML_C14N_EXCLUSIVE_1_0, prefixes);
    const params = prefixes.map((p) => new toStrClass(p));

    expect(doc.root!.canonicalize(XML.XML_C14N_EXCLUSIVE_1_0, params as never)).toBe(expected);
  });
});
