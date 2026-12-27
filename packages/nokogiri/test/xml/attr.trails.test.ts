import "../support/setup-extension.js";
import { describe, expect, it } from "vitest";
import { NoMethodError, rbFSend } from "@blazetrails/ruby-compat";

import { HTML4, HTML5, XML } from "../../lib/index.js";

describe("Nokogiri::XML::Attr#value=", () => {
  const attribute = (html: string, name: string) =>
    HTML4.Document.parse(html)
      .atCss("div")!
      .attributeNodes.find((attr) => attr.name === name)!;

  it("keeps an ampersand that starts no entity", () => {
    const foo = attribute("<html><body><div foo='asdf'>", "foo");
    foo.value = "Y&ent1;&b=2";

    expect(foo.value).toBe("Y&ent1;&b=2");
    expect(foo.toHtml().trim()).toBe('foo="Y&amp;ent1;&amp;b=2"');
  });

  it("does not decode an entity in the assigned string", () => {
    const foo = attribute("<html><body><div foo='asdf'>", "foo");
    foo.value = "a&amp;b";

    expect(foo.value).toBe("a&amp;b");
  });

  it("serializes a blank string and nil differently", () => {
    const foo = attribute("<html><body><div foo='asdf'>", "foo");
    foo.value = "";

    expect(foo.value).toBe("");
    expect(foo.toHtml().trim()).toBe('foo=""');

    foo.value = null;

    expect(foo.value).toBe("");
    expect(foo.toHtml().trim()).toBe("foo");
  });

  it("reads nil back as a blank string in an HTML5 document", () => {
    const div = HTML5.DocumentFragment.parse("<div foo='asdf'></div>").atCss("div")!;
    const foo = div.attributeNodes[0];
    foo.value = null;

    expect(foo.value).toBe("");
    expect(div.toHtml()).toBe('<div foo=""></div>');
  });

  it("does not free wrapped children", () => {
    const attr = XML.Document.parse("<root foo='bar'/>").root!.attributeNodes[0];
    const child = attr.children.first()!;
    attr.value = "new value";

    expect(attr.value).toBe("new value");
    expect(child.parent).toBeNull();
    expect(child.toString()).toBe("bar");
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

describe("Nokogiri::XML::Attr#line", () => {
  it("answers the line of the element", () => {
    const xml = XML.Document.parse('<root>\n  <child foo="bar"/>\n</root>\n');
    expect(xml.atCss("child")!.attributeNodes[0].line).toBe(2);
  });

  it("undefines line=", () => {
    const attr = XML.Document.parse("<root foo='bar'/>").root!.attributeNodes[0];
    expect(() => rbFSend(attr, "line=", 1)).toThrow(NoMethodError);
  });
});
