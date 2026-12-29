import { describe, expect, it } from "vitest";
import type {} from "@blazetrails/vitest-matchers";
import {
  ArgumentError,
  File,
  NoMethodError,
  rbFSend,
  RuntimeError,
} from "@blazetrails/ruby-compat";
import { rbClassAllocM } from "@blazetrails/ruby-compat/include";
import { HTML4, XML } from "../../lib/index.js";
import type { Node } from "../../lib/xml/node.js";

const XML_FILE = "vendor/nokogiri/v1.19.7/test/files/staff.xml";

describe("TestAttr", () => {
  it("new raises argerror on nondocument", () => {
    const document = XML.Document.parse("<root><foo/></root>");

    expect(() => new XML.Attr(document.atCss("foo") as never, "bar")).toThrow(ArgumentError);
  });

  it("value set on uninitialized attr raises without crashing", () => {
    const attr = rbClassAllocM(XML.Attr);

    expect(() => {
      attr.value = "x";
    }).toThrow(RuntimeError);
  });

  it("content=", () => {
    const xml = XML.Document.parse(File.read(XML_FILE), XML_FILE);
    const address = xml.xpath("//address").at(3) as Node;
    const street = address.attributes["street"];
    street.content = "Y&ent1;";

    expect(street.value).toBe("Y&ent1;");
  });

  it("set value with entity string in xml file", () => {
    const xml = XML.Document.parse(File.read(XML_FILE), XML_FILE);
    const address = xml.xpath("//address").at(3) as Node;
    const street = address.attributes["street"];
    street.value = "Y&ent1;";

    expect(street.value).toBe("Y&ent1;");
    expect(street.toXml().trim()).toBe('street="Y&amp;ent1;"');
  });

  it("set value returns assigned value", () => {
    const attr = XML.Document.parse("<root foo='bar'/>").root!.attribute("foo")!;

    expect((attr.value = "new value")).toBe("new value");
    expect((attr.value = null)).toBeNull();
  });

  it("set value with entity string in html file", () => {
    const html = HTML4.Document.parse("<html><body><div foo='asdf'>");
    const foo = html.atCss("div")!.attributes["foo"];
    foo.value = "Y&ent1;";

    expect(foo.value).toBe("Y&ent1;");
    expect(foo.toHtml().trim()).toBe('foo="Y&amp;ent1;"');
  });

  it("set value with blank string in html file", () => {
    const html = HTML4.Document.parse("<html><body><div foo='asdf'>");
    const foo = html.atCss("div")!.attributes["foo"];
    foo.value = "";

    expect(foo.value).toBe("");
    expect(foo.toHtml().trim()).toBe('foo=""');
  });

  it("set value with nil in html file", () => {
    const html = HTML4.Document.parse("<html><body><div foo='asdf'>");
    const foo = html.atCss("div")!.attributes["foo"];
    foo.value = null;

    expect(foo.value).toBe("");
    expect(foo.toHtml().trim()).toBe("foo");
  });

  it("set value of boolean attr with blank string in html file", () => {
    const html = HTML4.Document.parse("<html><body><div disabled='disabled'>");
    const disabled = html.atCss("div")!.attributes["disabled"];
    disabled.value = "";

    expect(disabled.value).toBe("");
    expect(disabled.toHtml().trim()).toBe("disabled");
  });

  it("set value of boolean attr with nil in html file", () => {
    const html = HTML4.Document.parse("<html><body><div disabled='disabled'>");
    const disabled = html.atCss("div")!.attributes["disabled"];
    disabled.value = null;

    expect(disabled.value).toBe("");
    expect(disabled.toHtml().trim()).toBe("disabled");
  });

  it("set value does not pin unwrapped children", () => {
    const doc = XML.Document.parse("<root foo='bar'/>");
    const attr = doc.root!.attribute("foo")!;
    const nodeCache = doc.nodeCache;
    const nodeCacheSize = nodeCache.size;

    for (let i = 0; i < 10; i++) {
      attr.value = String(i);
    }

    expect(nodeCache.size).toBe(nodeCacheSize);
    expect(attr.value).toBe("9");
  });

  it("set value does not free wrapped children", () => {
    const attr = XML.Document.parse("<root foo='bar'/>").root!.attribute("foo")!;
    const child = attr.child!;

    attr.value = "new value";

    expect(child.toString()).toBe("bar");
  });

  it("set value preserves all wrapped children", () => {
    const doc = XML.Document.parse('<!DOCTYPE root [<!ENTITY e "E">]>\n<root foo="a&e;b"/>\n');
    const attr = doc.root!.attribute("foo")!;
    const oldChildren = attr.children.toA();

    expect(oldChildren.map((child) => child.toString())).toEqual(["a", "&e;", "b"]);

    attr.value = "new value";

    expect(oldChildren.map((child) => child.toString())).toEqual(["a", "&e;", "b"]);
    expect(oldChildren.every((child) => child.parent === null)).toBeTruthy();
    expect(attr.value).toBe("new value");
  });

  it("line", () => {
    const xml = XML.Document.parse('<root>\n  <child foo="bar"/>\n</root>\n');
    const attr = xml.atCss("child")!.attributeNodes[0];

    expect(attr.line).toBe(2);
  });

  it("line=", () => {
    const attr = XML.Document.parse("<root foo='bar'/>").root!.attributeNodes[0];

    expect(() => rbFSend(attr, "line=", 1)).toThrow(NoMethodError);
  });

  it("unlink", () => {
    const xml = XML.Document.parse(File.read(XML_FILE), XML_FILE);
    const address = xml.xpath("/staff/employee/address").first() as Node;

    expect(address.get("domestic")).toBe("Yes");

    const attr = address.attributeNodes[0];
    const returnVal = attr.unlink();

    expect(address.get("domestic")).toBeNull();
    expect(returnVal).toEqualRuby(attr);
  });

  it("parsing attribute namespace", () => {
    const doc = XML.Document.parse(
      "<root xmlns='http://google.com/' xmlns:f='http://flavorjon.es/'>\n  <div f:myattr='foo'></div>\n</root>\n",
    );
    const node = doc.atCss("div")!;
    const attr = node.attributes["myattr"];

    expect(attr.namespace!.href).toBe("http://flavorjon.es/");
  });

  it("setting attribute namespace", () => {
    const doc = XML.Document.parse(
      "<root xmlns='http://google.com/' xmlns:f='http://flavorjon.es/'>\n  <div f:myattr='foo'></div>\n</root>\n",
    );
    const node = doc.atCss("div")!;
    const attr = node.attributes["myattr"];
    attr.addNamespace("fizzle", "http://fizzle.com/");

    expect(attr.namespace!.href).toBe("http://fizzle.com/");
  });
});
