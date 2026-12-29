import "../support/setup-extension.js";
import { describe, expect, it } from "vitest";
import { RuntimeError } from "@blazetrails/ruby-compat";
import { rbClassAllocM } from "@blazetrails/ruby-compat/include";

import { HTML4, HTML5, XML } from "../../lib/index.js";

describe("Nokogiri::XML::Attr#value=", () => {
  const attribute = (html: string, name: string) =>
    HTML4.Document.parse(html)
      .atCss("div")!
      .attributeNodes.find((attr) => attr.name === name)!;

  it("does not decode an entity in the assigned string", () => {
    const foo = attribute("<html><body><div foo='asdf'>", "foo");
    foo.value = "a&amp;b";

    expect(foo.value).toBe("a&amp;b");
  });

  it("reads nil back as a blank string in an HTML5 document", () => {
    const div = HTML5.DocumentFragment.parse("<div foo='asdf'></div>").atCss("div")!;
    const foo = div.attributeNodes[0];
    foo.value = null;

    expect(foo.value).toBe("");
    expect(div.toHtml()).toBe('<div foo=""></div>');
  });
});

describe("Nokogiri::XML::Attr.new", () => {
  it("creates an attribute on the document and yields it", () => {
    const document = XML.Document.parse("<root/>");
    let yielded: unknown;
    const attr = new XML.Attr(document, "foo", (node) => {
      yielded = node;
    });
    attr.value = "bar";

    expect(yielded).toBe(attr);
    expect(attr.document).toBe(document);
    expect(attr.parent).toBeNull();
    expect(attr.toXml().trim()).toBe('foo="bar"');
  });
});

describe("an uninitialized Nokogiri::XML::Attr", () => {
  it.each(["name", "nodeName", "content", "value"] as const)("raises from %s", (reader) => {
    const attr = rbClassAllocM(XML.Attr);

    expect(() => attr[reader]).toThrow(
      new RuntimeError("Uninitialized Nokogiri::XML::Attr struct (null data pointer)"),
    );
  });
});

describe("Nokogiri::XML::Node#[]=", () => {
  it("keeps a wrapped child of the attribute it replaces", () => {
    const div = HTML5.Document.parse("<div foo='asdf'>").atCss("div")!;
    const text = div.attributeNodes[0].children.first()!;
    div.set("foo", "b");

    expect(text.parent).toBeNull();
    expect(text.content).toBe("asdf");
    expect(div.get("foo")).toBe("b");
  });
});
