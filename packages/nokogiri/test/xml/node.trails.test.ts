import { RuntimeError } from "@blazetrails/ruby-compat";
import { extend, rbClassAllocM } from "@blazetrails/ruby-compat/include";
import { rbInspect, rbObjId, rbObjSingletonClass } from "@blazetrails/ruby-compat/object";
import { PP } from "@blazetrails/ruby-compat/pp";
import { encode } from "@blazetrails/ruby-compat/string/encode";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { describe, it, expect, vi } from "vitest";
import { Document } from "../../lib/xml/document.js";
import { HTML5 } from "../../lib/index.js";
import { Nokogiri, XML } from "../../lib/namespaces.js";
import { Node, nokoXmlNamespaceWrap, nokoXmlNodeWrap } from "../../lib/xml/node.js";
import { Text } from "../../lib/xml/text.js";

describe("Nokogiri::XML::Node attribute values", () => {
  it("values lists the attribute values, and value? asks whether one is among them", () => {
    const doc = Document.parse('<root lang="en" version="1"/>');
    try {
      expect(doc.root!.values().sort()).toEqual(["1", "en"]);
      expect(doc.root!.isValue("en")).toBe(true);
      expect(doc.root!.isValue("lang")).toBe(false);
    } finally {
      doc.dispose();
    }
  });
});

describe("Nokogiri::XML::Node#name=", () => {
  it("renames an element and an attribute of an XML document", () => {
    const doc = Document.parse('<root a="1"/>');
    try {
      doc.root!.name = "renamed";
      doc.root!.attribute("a")!.name = "b";
      expect(doc.root!.toXml()).toBe('<renamed b="1"/>');
    } finally {
      doc.dispose();
    }
  });

  it("renames an element and an attribute of an HTML5 document", () => {
    const div = HTML5.fragment('<div a="1">x</div>').children.first()!;
    div.name = "p";
    div.attribute("a")!.name = "b";
    expect(div.name).toBe("p");
    expect(div.toHtml()).toBe('<p b="1">x</p>');
  });

  it("raises on a name that holds a NUL", () => {
    const p = HTML5.fragment('<p a="1"></p>').children.first()!;
    expect(() => (p.name = "a\0b")).toThrow("string contains null byte");
    expect(() => (p.attribute("a")!.name = "a\0b")).toThrow("string contains null byte");
    expect(p.toHtml()).toBe('<p a="1"></p>');
  });

  it("ignores a node that has no name of its own, as xmlNodeSetName does", () => {
    const frag = HTML5.fragment("<p>x<!--c--></p>");
    for (const child of frag.children.first()!.children.toA()) child.name = "zzz";
    frag.name = "zzz";
    frag.document.name = "zzz";
    expect(frag.name).toBe("#document-fragment");
    expect(frag.document.name).toBe("document");
    expect(frag.toHtml()).toBe("<p>x<!--c--></p>");

    const doc = Document.parse("<a>x<![CDATA[y]]><!--c--></a>");
    try {
      for (const child of doc.root!.children.toA()) child.name = "zzz";
      doc.name = "zzz";
      expect(doc.name).toBe("document");
      expect(doc.root!.toXml()).toBe("<a>x<![CDATA[y]]><!--c--></a>");
    } finally {
      doc.dispose();
    }
  });
});

describe("Nokogiri::XML::Node serialization", () => {
  it("to_xml serializes a text node and to_s follows the document type", () => {
    const doc = Document.parse("<root>a &amp; b<c/></root>");
    try {
      const text = doc.root!.children.first()!;
      expect(text.toXml()).toBe("a &amp; b");
      expect(text.toString()).toBe("a &amp; b");
      expect(doc.isXml()).toBe(true);
    } finally {
      doc.dispose();
    }
  });

  it("to_xml indents nested elements under FORMAT", () => {
    const doc = Document.parse("<root><a><b/></a></root>");
    try {
      expect(doc.root!.toXml({ indent: 2 })).toBe("<root>\n  <a>\n    <b/>\n  </a>\n</root>");
    } finally {
      doc.dispose();
    }
  });
});

describe("Nokogiri::XML::Node wrapper identity", () => {
  it("answers the same wrapper for the same C node on every read", () => {
    const doc = Document.parse("<root><a/></root>");
    try {
      const a = doc.root!.children.first()!;
      expect(doc.root!.children.first()).toBe(a);
      expect(a.parent).toBe(doc.root);
      expect(doc.root!.parent).toBe(doc);
      const b = doc.createElement("b");
      doc.root!.addChild(b);
      expect(doc.root!.children.toA()[1]).toBe(b);
    } finally {
      doc.dispose();
    }
  });
});

describe("Nokogiri::XML::Node wrapping", () => {
  it("wraps a processing instruction as ProcessingInstruction", () => {
    const doc = Document.parse("<root><?pi data?></root>");
    try {
      expect(doc.root!.children.first()).toBeInstanceOf(XML.ProcessingInstruction);
    } finally {
      doc.dispose();
    }
  });

  it("inspects character data by its text", () => {
    const doc = Document.parse("<root>c</root>");
    try {
      const text = doc.root!.children.first();
      if (!(text instanceof Text)) throw new TypeError("expected a Text");
      expect(text.inspect()).toMatch(/^#<Nokogiri::XML::Text:0x[0-9a-f]+ "c">$/);
    } finally {
      doc.dispose();
    }
  });

  it("wraps an attribute as Attr", () => {
    const doc = Document.parse('<root lang="en"/>');
    try {
      const libxml = Nokogiri.LibXml2!;
      const cAttr = libxml.XmlNodeStruct.properties(doc.root!.pointerId);
      const attr = nokoXmlNodeWrap(null, cAttr, doc);
      expect(attr).toBeInstanceOf(XML.Attr);
      expect(attr.name).toBe("lang");
      expect(nokoXmlNodeWrap(null, cAttr, doc)).toBe(attr);
    } finally {
      doc.dispose();
    }
  });

  it("removes a wrapped attribute from its element", () => {
    const doc = Document.parse('<root lang="en"/>');
    try {
      const cAttr = Nokogiri.LibXml2!.XmlNodeStruct.properties(doc.root!.pointerId);
      nokoXmlNodeWrap(null, cAttr, doc).remove();
      expect(doc.root!.toXml()).toBe("<root/>");
    } finally {
      doc.dispose();
    }
  });
});

describe("Nokogiri::XML::Node#name", () => {
  it("answers libxml2's node->name for every node type", () => {
    const names = XML.fragment("<a/>text<!--c--><b/>")
      .children.toA()
      .map((n) => n.name);
    expect(names).toEqual(["a", "text", "comment", "b"]);
  });
});

describe("Nokogiri::XML::Document#dispose", () => {
  it("frees an unlinked node with the document, once", () => {
    const doc = Document.parse("<root><a/><b/></root>");
    const a = doc.root!.children.first()!.unlink();
    const docPtr = doc.pointerId;
    const addChild = vi.spyOn(Nokogiri.LibXml2!, "xmlAddChild");
    try {
      doc.dispose();
      expect(addChild.mock.calls).toEqual([[docPtr, a.pointerId]]);
    } finally {
      addChild.mockRestore();
    }
  });
});

describe("Nokogiri::XML::PP::Node", () => {
  const source =
    '<root xmlns="http://tenderlovemaking.com/" xmlns:foo="bar"><awesome a="1"/></root>';

  it("inspects a node by its non-empty inspect attributes", () => {
    const doc = Document.parse(source);
    try {
      const awesome = doc.root!.children.first()!;
      const id = /0x[0-9a-f]+/.source;
      expect(awesome.inspect()).toMatch(
        new RegExp(
          `^#<Nokogiri::XML::Element:${id} name="awesome" ` +
            `namespace=#<Nokogiri::XML::Namespace:${id} href="http://tenderlovemaking.com/"> ` +
            `attributeNodes=\\[#<Nokogiri::XML::Attr:${id} name="a" value="1">\\]>$`,
        ),
      );
    } finally {
      doc.dispose();
    }
  });

  it("inspects a namespace by its prefix and href", () => {
    const doc = Document.parse(source);
    try {
      const ns = doc.root!.namespace!;
      expect(ns.inspect()).toBe(
        `#<Nokogiri::XML::Namespace:0x${rbObjId(ns).toString(16)} href=${rbInspect(ns.href)}>`,
      );
      const foo = doc.root!.namespaceDefinitions.find((n) => n.prefix === "foo")!;
      expect(foo.inspect()).toMatch(/ prefix="foo" href="bar">$/);
    } finally {
      doc.dispose();
    }
  });

  it("pretty prints a node as a group of its inspect attributes", async () => {
    const doc = Document.parse(source);
    try {
      const out = new StringIO("");
      await PP.pp(doc.root!.children.first(), out, 79);
      expect(out.string()).toMatch(
        new RegExp(
          [
            "^#\\(Element:0x[0-9a-f]+ \\{",
            '  name = "awesome",',
            '  namespace = #\\(Namespace:0x[0-9a-f]+ \\{ href = "http://tenderlovemaking.com/" \\}\\),',
            '  attributeNodes = \\[ #\\(Attr:0x[0-9a-f]+ \\{ name = "a", value = "1" \\}\\)\\]',
            "  \\}\\)\n$",
          ].join("\n"),
        ),
      );
    } finally {
      doc.dispose();
    }
  });
});

describe("Nokogiri::XML::Node#dup over libxml2", () => {
  const parse = () => Document.parse("<root><div><p>hello</p></div></root>");

  it("is a deep, parentless copy in the same document by default, and shallow at level 0", () => {
    const doc = parse();
    const div = doc.atCss("div")!;
    for (const copy of [div.dup(), div.clone(), div.dup(1)]) {
      expect(copy).toBeInstanceOf(XML.Element);
      expect(copy.pointerId).not.toBe(div.pointerId);
      expect(copy.parent).toBeNull();
      expect(copy.document).toBe(doc);
      expect(copy.children.first()!.toHtml()).toBe("<p>hello</p>");
    }
    expect(div.dup(0).children.length).toBe(0);
  });

  it("copies into another document and runs that document's decorators", () => {
    const doc1 = parse();
    const doc2 = Document.parse("<div/>");
    doc2.decorators(XML.Node).push({ awesome: () => true });
    const copy = doc1.atCss("div")!.dup(1, doc2);
    expect(copy.document).toBe(doc2);
    expect(copy.children.length).toBe(1);
    expect((copy as unknown as { awesome(): boolean }).awesome()).toBe(true);
    doc2.root!.addChild(copy);
    expect(doc2.atCss("div div p")!.parent).toBe(copy);
    expect(doc1.atCss("div p")).not.toBeNull();
  });

  it("drops the source document's decorators on dup and keeps them on clone", () => {
    const doc1 = parse();
    doc1.decorators(XML.Node).push({ awesome: () => true });
    const div = doc1.atCss("div")!;
    expect("awesome" in div).toBe(true);
    expect("awesome" in div.dup(1, Document.parse("<div/>"))).toBe(false);
    expect("awesome" in div.clone(1, Document.parse("<div/>"))).toBe(true);
    expect("awesome" in div.dup()).toBe(true);
  });

  it.each([
    ["libxml2", (source: string) => Document.parse(source)],
    ["HTML5", (source: string) => HTML5.Document.parse(source)],
  ])("dup drops methods another %s document installed", (_name, parseDoc) => {
    const doc1 = parseDoc("<div><p>x</p></div>");
    doc1.decorators(XML.Node).push({ awesome: () => true });
    const doc2 = parseDoc("<div></div>");
    const copy = doc1.atCss("p")!.clone(1, doc2);
    expect(copy.document).toBe(doc2);
    expect("awesome" in copy).toBe(true);
    expect("awesome" in copy.dup()).toBe(false);
  });

  it("dup drops a singleton method from a decorated node and keeps the decorator", () => {
    const doc = HTML5.Document.parse("<div></div>");
    const div = doc.atCss("div")!;
    Object.assign(rbObjSingletonClass(div).prototype, { mine: () => 1 });
    doc.decorators(XML.Node).push({ awesome: () => true });
    div.decorateBang();
    const copy = div.dup();
    expect("mine" in div).toBe(true);
    expect("mine" in copy).toBe(false);
    expect("awesome" in copy).toBe(true);
  });

  it("a decorator wins over a module the node was extended with before it", () => {
    const doc = HTML5.Document.parse("<div></div>");
    const div = doc.atCss("div")! as unknown as Node & { hello(): string };
    extend(div, { hello: () => "extended" });
    doc.decorators(XML.Node).push({ hello: () => "first" }, { hello: () => "last" });
    div.decorateBang();
    expect(div.hello()).toBe("last");
  });

  it("decorating a clone leaves the original's singleton class alone", () => {
    const div = HTML5.Document.parse("<div></div>").atCss("div")!;
    rbObjSingletonClass(div);
    const other = HTML5.Document.parse("<p></p>");
    other.decorators(XML.Node).push({ awesome: () => true });
    expect("awesome" in div.clone(1, other)).toBe(true);
    expect("awesome" in div).toBe(false);
  });

  it("a method added to a decorator later reaches the nodes decorated after it", () => {
    const doc = HTML5.Document.parse("<div></div><p></p>");
    const mod: Record<string, () => unknown> = { awesome: () => true };
    doc.decorators(XML.Node).push(mod);
    doc.atCss("div");
    mod.later = () => true;
    expect("later" in doc.atCss("p")!).toBe(true);
  });

  it("frees an unattached copy with its document", () => {
    const doc = parse();
    doc.root!.set("a", "1");
    doc.atCss("div")!.dup();
    (doc.root!.attributeNodes[0] as unknown as Node).dup();
    expect(() => doc.dispose()).not.toThrow();
  });

  it("DocumentFragment#dup copies the children into a new document", () => {
    const original = XML.DocumentFragment.parse("<div><p>hello</p></div>");
    const duplicate = original.dup();
    expect(duplicate).toBeInstanceOf(XML.DocumentFragment);
    expect(duplicate.document).not.toBe(original.document);
    expect(duplicate.toHtml()).toBe(original.toHtml());
    duplicate.atCss("div")!.addChild("<b>hello there</b>");
    expect(duplicate.atCss("b")).not.toBeNull();
    expect(original.atCss("b")).toBeNull();
  });
});

describe("Nokogiri::XML::Node over libxml2", () => {
  it("get reads a DTD default and a name whose prefix is undeclared", () => {
    const source = '<!DOCTYPE r [<!ATTLIST r d CDATA "dv">]><r xmlns:a="u" a:x="1" b:y="2"/>';
    const root = Document.parse(source).root!;
    expect(["d", "a:x", "b:y", "x", "a:d"].map((name) => root.get(name))).toEqual([
      "dv",
      "1",
      "2",
      null,
      null,
    ]);
  });

  it("replace merges a text node with its text siblings and keeps every wrapper valid", () => {
    const doc = Document.parse("<r>a<b/>c</r>");
    const c = doc.root!.children.at(2)!;
    const text = new Text("T", doc);
    doc.atXpath("//b")!.replace(text);
    expect(doc.root!.toXml()).toBe("<r>aTc</r>");
    expect([text.content, c.content]).toEqual(["aTc", "c"]);
  });

  it("serializes a document whose encoding is not UTF-8", () => {
    const source = '<?xml version="1.0" encoding="ISO-8859-1"?>\n<r>&#233;&#8364;</r>\n';
    const doc = Document.parse(source);
    expect(doc.encoding).toBe("ISO-8859-1");
    expect(doc.root!.toXml()).toBe("<r>\u00e9&#8364;</r>");

    const io = new StringIO(new Uint8Array(0));
    doc.root!.writeTo(io);
    expect(Array.from(io.string())).toEqual(
      Array.from("<r>\u00e9&#8364;</r>", (c) => c.charCodeAt(0)),
    );
  });

  it("serializes to UTF-16 and reads it back", () => {
    const xml = Document.parse("<r>\u00e9</r>").toXml({ encoding: "UTF-16" });
    expect(xml).toBe('<?xml version="1.0" encoding="UTF-16"?>\n<r>\u00e9</r>\n');
    const doc = Document.parse(new StringIO(encode(xml, "UTF-16") as Uint8Array));
    expect([doc.encoding, doc.toXml()]).toEqual(["UTF-16", xml]);
  });

  it("add_child copies an unlinked text node that merges into its sibling", () => {
    const doc = Document.parse("<r>a<b/>d</r>");
    const d = doc.root!.children.at(2)!;
    d.unlink();
    doc.atXpath("//b")!.unlink();
    doc.root!.addChild(d);
    expect([d.content, doc.root!.toXml()]).toEqual(["ad", "<r>ad</r>"]);
    doc.dispose();
  });

  it("reparenting into another document copies the node and moves its wrapper", () => {
    const source = Document.parse('<r xmlns="u"><p><q/></p></r>');
    const other = Document.parse("<o><x/></o>");
    const p = source.atXpath("//u:p", { u: "u" })!;
    other.atXpath("//x")!.replace(p);
    expect(p.document).toBe(other);
    expect(p.children.first()!.document).toBe(other);
    expect(other.root!.toXml({ saveWith: Node.SaveOptions.AS_XML })).toBe(
      '<o><p xmlns="u"><q/></p></o>',
    );
    expect(source.root!.children.length).toBe(0);
    source.dispose();
    expect(p.name).toBe("p");
  });

  it("reparenting refuses a cycle and a node type its parent cannot hold", () => {
    const doc = Document.parse("<root><a><b/>t</a></root>");
    const [a, b] = [doc.atXpath("//a")!, doc.atXpath("//b")!];
    expect(() => b.next!.addChild(b)).toThrow("cannot reparent Nokogiri::XML::Element there");
    expect(() => b.addChild(a)).toThrow("cycle detected: node 'a' is an ancestor of itself");
  });
});

it("append returns self, to support chaining", () => {
  const root = XML.parse("<root/>").root!;
  expect((root.append("<a/>") as Node).append("<b/>")).toBe(root);
  expect(root.children.toA().map((node) => node.name)).toEqual(["a", "b"]);
});

it("a namespace pointer has one wrapper", () => {
  const doc = Document.parse('<r xmlns:a="u"><a:b/><a:b/></r>');
  const root = doc.root!;
  const [first, second] = root.elements.toA();
  const namespace = first.namespace;
  expect(first.namespace).toBe(namespace);
  expect(second.namespace).toBe(namespace);
  expect(root.namespaceDefinitions[0]).toBe(namespace);
  expect(second.namespaceScopes[0]).toBe(namespace);
  root.namespace = namespace;
  expect(root.namespace).toBe(namespace);
  const { nsPtr } = namespace!._node as { nsPtr: number };
  expect(nokoXmlNamespaceWrap(nsPtr, null).href).toBe("u");
});

describe("Nokogiri::XML::Node#node_name", () => {
  it("reads and writes the name of an element and of an attribute", () => {
    const root = XML.Document.parse("<root foo='bar'/>").root!;
    const attr = root.attributeNodes[0];
    expect([root.nodeName, attr.nodeName]).toEqual(["root", "foo"]);

    root.nodeName = "a";
    attr.nodeName = "b";

    expect([root.name, attr.name]).toEqual(["a", "b"]);
    expect(root.toXml()).toBe('<a b="bar"/>');
  });
});

describe("an uninitialized Nokogiri::XML::Element", () => {
  const uninitialized = new RuntimeError(
    "Uninitialized Nokogiri::XML::Element struct (null data pointer)",
  );

  it("raises from blank?", () => {
    expect(() => rbClassAllocM(XML.Element).isBlank()).toThrow(uninitialized);
  });

  it("raises from attribute_nodes", () => {
    expect(() => rbClassAllocM(XML.Element).attributeNodes).toThrow(uninitialized);
  });
});

describe("Nokogiri::XML::Node#blank?", () => {
  it("is true only for a text or CDATA node with no content but whitespace", () => {
    const doc = Document.parse("<a> \t\n<b/><![CDATA[ ]]><![CDATA[x]]><!-- --></a>");
    try {
      expect(doc.root!.children.map((child) => child.isBlank())).toEqual([
        true,
        false,
        true,
        false,
        false,
      ]);
      expect(new Text("", doc).isBlank()).toBe(true);
      expect(doc.isBlank()).toBe(false);
    } finally {
      doc.dispose();
    }
  });
});

describe("Nokogiri::XML::Node#attribute_nodes", () => {
  it("is empty for a document that has an internal subset", () => {
    const doc = Document.parse("<!DOCTYPE a [<!ELEMENT a EMPTY>]><a/>");
    try {
      expect(doc.internalSubset).not.toBeNull();
      expect(doc.attributeNodes).toEqual([]);
    } finally {
      doc.dispose();
    }
  });

  it("lists the attribute declarations of an element declaration", () => {
    const doc = Document.parse(
      "<!DOCTYPE a [<!ELEMENT a EMPTY><!ATTLIST a x CDATA #IMPLIED>]><a/>",
    );
    try {
      const [x] = doc.internalSubset!.elements!["a"].attributeNodes;
      expect(x).toBeInstanceOf(XML.AttributeDecl);
      expect(x.name).toBe("x");
    } finally {
      doc.dispose();
    }
  });
});
