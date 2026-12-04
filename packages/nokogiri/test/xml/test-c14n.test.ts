import { describe, it, expect } from "vitest";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import "../../lib/index.js";
import { XML } from "../../lib/namespaces.js";
import { XmlDocument } from "../../lib/xml/document.js";
import { isJruby } from "../../lib/version/info.js";
import type { XmlNode } from "../../lib/xml/node.js";
import type { Namespace } from "../../lib/xml/namespace.js";

describe("TestC14N", () => {
  it("exclude block params", () => {
    const xml = "<a><b></b></a>";
    const doc = XmlDocument.parse(xml);

    const list: [XmlNode | Namespace, XmlNode | null][] = [];
    doc.canonicalize(null, null, null, (node, parent) => {
      list.push([node, parent]);
      return true;
    });
    // eslint-disable-next-line vitest/no-conditional-in-test -- mirrors test_c14n.rb:46
    if (isJruby() != null) {
      // eslint-disable-next-line vitest/no-conditional-expect -- mirrors test_c14n.rb:47
      expect(list.flat().map((x) => (x ? (x as XmlNode).name : x))).toEqual([
        "a",
        "document",
        "document",
        null,
        "b",
        "a",
      ]);
    } else {
      // eslint-disable-next-line vitest/no-conditional-expect -- mirrors test_c14n.rb:52
      expect(list.flat().map((x) => (x ? (x as XmlNode).name : x))).toEqual([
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
    const doc = XmlDocument.parse(xml);

    const c14n = doc.canonicalize(null, null, null, (_node, _parent) => true);
    expect(c14n).toBe(xml);
  });

  it("exclude block false", () => {
    const xml = "<a><b></b></a>";
    const doc = XmlDocument.parse(xml);

    const c14n = doc.canonicalize(null, null, null, (_node, _parent) => false);
    expect(c14n).toBe("");
  });

  it("exclude block nil", () => {
    const xml = "<a><b></b></a>";
    const doc = XmlDocument.parse(xml);

    const c14n = doc.canonicalize(null, null, null, (_node, _parent) => null);
    expect(c14n).toBe("");
  });

  it("exclude block object", () => {
    const xml = "<a><b></b></a>";
    const doc = XmlDocument.parse(xml);

    const c14n = doc.canonicalize(null, null, null, (_node, _parent) => ({}));
    expect(c14n).toBe(xml);
  });

  it("c14n node", () => {
    const xml = "<a><b><c></c></b></a>";
    const doc = XmlDocument.parse(xml);
    const c14n = doc.atXpath("//b")!.canonicalize();
    expect(c14n).toBe("<b><c></c></b>");
  });

  it("c14n modes", () => {
    const doc1 =
      XmlDocument.parse(`<n0:local xmlns:n0="http://foobar.org" xmlns:n3="ftp://example.org">
  <n1:elem2 xmlns:n1="http://example.net" xml:lang="en">
    <n3:stuff xmlns:n3="ftp://example.org"/>
  </n1:elem2>
</n0:local>
`);
    const node1 = doc1.atXpath("//n1:elem2", { n1: "http://example.net" })!;

    const doc2 = XmlDocument.parse(`<n2:pdu xmlns:n1="http://example.com"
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
});
