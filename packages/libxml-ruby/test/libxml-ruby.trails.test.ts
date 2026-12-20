import { describe, expect, it } from "vitest";
import { File, NoMethodError, StringIO, TypeError } from "@blazetrails/ruby-compat";
import { LibXML, type SaxCallbacks } from "../lib/libxml-ruby.js";

describe("LibXML::XML (trails)", () => {
  it("walks children and attributes of a parsed node", () => {
    const doc = LibXML.XML.Parser.io(new StringIO('<a x="1">hi<b/><![CDATA[c]]></a>')).parse();
    const root = doc.root!;
    expect(root.name).toBe("a");
    expect(root.isElement()).toBe(true);
    const kinds: string[] = [];
    root.eachChild((c) => {
      kinds.push(
        c.isElement()
          ? `element:${c.name}`
          : c.isCdata()
            ? `cdata:${c.content}`
            : c.isText()
              ? `text:${c.content}`
              : "?",
      );
    });
    expect(kinds).toEqual(["text:hi", "element:b", "cdata:c"]);
    const attrs: [string, string][] = [];
    root.eachAttr((a) => attrs.push([a.name, a.value]));
    expect(attrs).toEqual([["x", "1"]]);
  });

  it("raises LibXML::XML::Error on malformed input", () => {
    expect(() => LibXML.XML.Parser.string("<a>").parse()).toThrow(LibXML.XML.Error);
  });

  it("dispatches SAX events, including the old-style element callbacks", () => {
    const result: string[] = [];
    const handler: SaxCallbacks = {
      ...LibXML.XML.SaxParser.Callbacks,
      onStartDocument: () => result.push("startdoc"),
      onEndDocument: () => result.push("end_document"),
      onStartElement: (name, attributes) =>
        result.push(`start_element: ${name} ${JSON.stringify(attributes)}`),
      onEndElement: (name) => result.push(`end_element: ${name}`),
      onCharacters: (chars) => result.push(`characters: ${chars}`),
      onCdataBlock: (cdata) => result.push(`cdata: ${cdata}`),
    };
    const parser = LibXML.XML.SaxParser.io(
      new StringIO('<x:a xmlns:x="u" k="v">t<![CDATA[d]]></x:a>'),
    );
    parser.callbacks = handler;
    expect(parser.parse()).toBe(true);
    expect(result).toEqual([
      "startdoc",
      'start_element: x:a {"k":"v"}',
      "characters: t",
      "cdata: d",
      "end_element: x:a",
      "end_document",
    ]);
  });

  it("sets and resets the error handler", () => {
    LibXML.XML.Error.setHandler(LibXML.XML.Error.QUIET_HANDLER);
    expect(LibXML.XML.Error.getHandler()).toBe(LibXML.XML.Error.QUIET_HANDLER);
    LibXML.XML.Error.resetHandler();
    expect(LibXML.XML.Error.getHandler()).toBeNull();
    LibXML.XML.Error.setHandler(LibXML.XML.Error.VERBOSE_HANDLER);
  });

  it("passes an element's own namespace declarations to onStartElementNs", () => {
    const seen: [string, string | null, string | null, Record<string, string | null>][] = [];
    const parser = LibXML.XML.SaxParser.string('<x:a xmlns:x="u"><x:b/></x:a>');
    parser.callbacks = {
      ...LibXML.XML.SaxParser.Callbacks,
      onStartElementNs: (name, _attributes, prefix, uri, namespaces) => {
        seen.push([name, prefix, uri, namespaces]);
      },
    };
    parser.parse();
    expect(seen).toEqual([
      ["a", "x", "u", { x: "u" }],
      ["b", "x", "u", {}],
    ]);
  });

  it("calls onStartDocument, onError and onEndDocument, then raises the last error", () => {
    const result: string[] = [];
    const parser = LibXML.XML.SaxParser.string("<Results>");
    parser.callbacks = {
      ...LibXML.XML.SaxParser.Callbacks,
      onStartDocument: () => result.push("startdoc"),
      onError: () => result.push("error"),
      onEndDocument: () => result.push("end_document"),
    };
    expect(() => parser.parse()).toThrow(LibXML.XML.Error);
    expect(result[0]).toBe("startdoc");
    expect(result.at(-1)).toBe("end_document");
    expect(result).toContain("error");
  });
});

describe("LibXML::XML::Attr (trails)", () => {
  it("to_h and to_a walk the attribute and its following siblings", () => {
    const doc = LibXML.XML.Parser.io(new StringIO('<a x="1" y="2"/>')).parse();
    let first: InstanceType<typeof LibXML.XML.Attr> | null = null;
    doc.root!.eachAttr((attr) => {
      first ??= attr;
    });
    expect(first!.toH()).toEqual({ x: "1", y: "2" });
    expect(first!.toA()).toEqual([
      ["x", "1"],
      ["y", "2"],
    ]);
  });
});

describe("LibXML::XML::Attr __proto__ (trails)", () => {
  it("to_h keeps an attribute named __proto__", () => {
    const doc = LibXML.XML.Parser.io(new StringIO('<a __proto__="1"/>')).parse();
    let first: InstanceType<typeof LibXML.XML.Attr> | null = null;
    doc.root!.eachAttr((attr) => {
      first ??= attr;
    });
    expect(Object.hasOwn(first!.toH(), "__proto__")).toBe(true);
    expect(first!.map((a) => a.name)).toEqual(["__proto__"]);
  });
});

describe("LibXML::XML::Attr predicates (trails)", () => {
  it("answers child?, doc?, last?, parent?, prev?, node_type_name and to_s", () => {
    const doc = LibXML.XML.Document.string('<a x="1" y="2"/>');
    const attrs: InstanceType<typeof LibXML.XML.Attr>[] = [];
    doc.root!.eachAttr((attr) => attrs.push(attr));
    const [x, y] = attrs;
    expect(() => x.isChild()).toThrow(NoMethodError);
    expect(x.doc).toBe(doc);
    expect(x.isDoc()).toBe(true);
    expect(x.isLast()).toBe(false);
    expect(x.isParent()).toBe(true);
    expect(x.parent!.name).toBe("a");
    expect(x.isPrev()).toBe(false);
    expect(y.isPrev()).toBe(true);
    expect(y.prev!.name).toBe("x");
    expect(x.nodeTypeName()).toBe("attribute");
    expect(x.toString()).toBe("x = 1");
  });
});

describe("LibXML::XML::Document (trails)", () => {
  it("node_type_name and the document kind predicates", () => {
    const doc = LibXML.XML.Document.string("<a/>");
    expect(doc.nodeTypeName()).toBe("document_xml");
    expect(doc.isDocument()).toBe(true);
    expect(doc.isDocbookDoc()).toBe(false);
    expect(doc.isHtmlDoc()).toBe(false);
  });

  it("document, io and file parse through Parser", async () => {
    const doc = LibXML.XML.Document.io(new StringIO("<a><b/></a>"));
    expect(LibXML.XML.Document.document(doc).root!.name).toBe("a");
    const file = File.join(import.meta.dirname, "model/rubynet.xml");
    expect((await LibXML.XML.Document.file(file)).root!.name).toBe("rubynet");
  });
});

describe("LibXML::XML::Error formatting (trails)", () => {
  it("level_to_s, domain_to_s, code_to_s, to_s and eql?", () => {
    const error = new LibXML.XML.Error("boom ");
    error.level = LibXML.XML.Error.ERROR;
    error.domain = LibXML.XML.Error.PARSER;
    expect(error.levelToS()).toBe("Error:");
    expect(error.domainToS()).toBe("PARSER");
    expect(error.codeToS()).toBe("");
    expect(error.toString()).toBe("Error: boom.");
    error.file = "f.xml";
    error.line = 3;
    expect(error.message).toBe("Error: boom at f.xml:3.");
    const other = new LibXML.XML.Error("boom ");
    expect(error.isEql(other)).toBe(false);
    Object.assign(other, { level: error.level, domain: error.domain, file: "f.xml", line: 3 });
    expect(error.isEql(other)).toBe(true);
  });
});

describe("LibXML::XML::Parser::Context (trails)", () => {
  it("reports a missing file with libxml's strerror text", async () => {
    const error = await LibXML.XML.Parser.Context.file("nope.xml").catch((e: unknown) => e);
    expect(String(error)).toBe('Warning: failed to load "nope.xml": No such file or directory.');
  });

  it("keeps the options argument on every constructor", async () => {
    const doc = LibXML.XML.Document.string("<a/>");
    expect(LibXML.XML.Parser.Context.document(doc, 2).options).toBe(2);
    expect(LibXML.XML.Parser.Context.string("<a/>", 2).options).toBe(2);
    expect(LibXML.XML.Parser.Context.io(new StringIO("<a/>"), 2).options).toBe(2);
    const file = File.join(import.meta.dirname, "model/rubynet.xml");
    expect((await LibXML.XML.Parser.Context.file(file, 2)).options).toBe(2);
  });
});

describe("LibXML::XML::Parser error handler (trails)", () => {
  it("passes a successful parse's warnings to the handler", () => {
    const seen: string[] = [];
    LibXML.XML.Error.setHandler((error) => seen.push(error.toString()));
    LibXML.XML.Parser.string('<a xmlns="foo"/>').parse();
    expect(seen).toEqual(["Warning: xmlns: URI foo is not absolute at :1."]);
    LibXML.XML.Error.setHandler(LibXML.XML.Error.VERBOSE_HANDLER);
  });

  it("raises the context's last diagnostic when the context is parsed again", () => {
    LibXML.XML.Error.setHandler(LibXML.XML.Error.QUIET_HANDLER);
    const parser = LibXML.XML.Parser.string('<a xmlns="foo"/>');
    parser.parse();
    expect(() => parser.parse()).toThrow("Warning: xmlns: URI foo is not absolute at :1.");
    expect(() => new LibXML.XML.SaxParser(parser.context).parse()).toThrow(
      "Warning: xmlns: URI foo is not absolute at :1.",
    );
    LibXML.XML.Error.setHandler(LibXML.XML.Error.VERBOSE_HANDLER);
  });
});

describe("LibXML::XML::SaxParser errors (trails)", () => {
  it("passes warnings to on_error and fires no event on a closed context", () => {
    const events: string[] = [];
    const parser = LibXML.XML.SaxParser.string('<a xmlns="foo"/>');
    parser.callbacks = {
      ...LibXML.XML.SaxParser.Callbacks,
      onStartDocument: () => events.push("start"),
      onError: (error) => events.push(error.toString()),
    };
    parser.parse();
    expect(events).toEqual(["start", "Warning: xmlns: URI foo is not absolute at :1."]);
    parser.context.close();
    events.length = 0;
    expect(() => parser.parse()).toThrow("Warning: xmlns: URI foo is not absolute at :1.");
    expect(events).toEqual([]);
  });
});

describe("LibXML::XML::Node and XPath (trails)", () => {
  it("append repoints a merged text node", () => {
    const parent = LibXML.XML.Node.new("p", "a");
    const txt = LibXML.XML.Parser.string("<x>b</x>").parse().root!.first!;
    const standalone = LibXML.XML.Node.new("q", "b").first!;
    parent.append(standalone);
    expect(standalone.content).toBe("ab");
    expect(txt.content).toBe("b");
  });

  it("append adds string content and nil as empty", () => {
    const node = LibXML.XML.Node.new("p");
    node.append("x").append(null);
    expect(node.toString()).toBe("<p>x</p>");
    const text = node.first!;
    text.append("y");
    expect(text.content).toBe("xy");
  });

  it("serializes non-element nodes", () => {
    const doc = LibXML.XML.Parser.string("<a>hi</a>").parse();
    expect(doc.root!.first!.toString()).toBe("hi");
  });

  it("document honours default save no empty tags", () => {
    const doc = LibXML.XML.Parser.string("<r/>").parse();
    LibXML.XML.defaultSaveNoEmptyTags = true;
    try {
      expect(doc.toString()).toContain("<r></r>");
    } finally {
      LibXML.XML.defaultSaveNoEmptyTags = false;
    }
  });

  it("find returns scalar XPath results and raises XML::Error", () => {
    const doc = LibXML.XML.Parser.string("<a><c/><c q='1'/></a>").parse();
    expect(doc.find("count(//c)")).toBe(2);
    expect(doc.find("string(//c/@q)")).toBe("1");
    expect(doc.find("boolean(//c)")).toBe(true);
    expect(() => doc.find("//[")).toThrow(LibXML.XML.Error);
  });

  it("find wraps attribute results as Attr and is Enumerable", () => {
    const doc = LibXML.XML.Parser.string("<a><c q='1'/><c q='2'/></a>").parse();
    const set = doc.find("//@q") as InstanceType<typeof LibXML.XML.XPath.Object>;
    expect(set.first).toBeInstanceOf(LibXML.XML.Attr);
    expect(set.map((a) => a.name)).toEqual(["q", "q"]);
    const empty = doc.find("//z") as InstanceType<typeof LibXML.XML.XPath.Object>;
    expect(empty.each(() => {})).toBeNull();
  });

  it("register namespaces without a uri raises TypeError", () => {
    const doc = LibXML.XML.Parser.string("<a/>").parse();
    const context = doc.context();
    expect(() => context.registerNamespaces("p")).toThrow(TypeError);
    expect(context.registerNamespacesFromNode(doc)).toBe(context);
  });

  it("root parent is the document", () => {
    const doc = LibXML.XML.Parser.string("<a/>").parse();
    expect(doc.root!.parent).toBe(doc);
  });

  it("space preserve on a text node is a no-op", () => {
    const doc = LibXML.XML.Parser.string("<a>t</a>").parse();
    const text = doc.root!.first!;
    text.spacePreserve = true;
    expect(text.spacePreserve).toBe(LibXML.XML.Node.SPACE_NOT_INHERIT);
  });

  it("Node.new checks content type", () => {
    expect(() => LibXML.XML.Node.new("a", 5 as unknown as string)).toThrow(TypeError);
    expect(LibXML.XML.Node.new("a", " ").first!.isBlank()).toBe(true);
  });

  it("a docless subtree keeps one wrapper per node across a move", () => {
    const p = LibXML.XML.Node.new("p");
    p.append(LibXML.XML.Node.new("c", "g"));
    const c1 = p.first!;
    const c2 = p.first!;
    expect(c1).toBe(c2);
    const q = LibXML.XML.Node.new("q");
    q.append(c2);
    expect(c1.parent).toBe(q);
    expect(c1.first!.content).toBe("g");
  });

  it("registers ancestor namespaces from a text node", () => {
    const doc = LibXML.XML.Parser.string("<p:a xmlns:p='urn:x'><p:c>t</p:c></p:a>").parse();
    const text = doc.root!.first!.first!;
    expect((text.find("../../p:c") as InstanceType<typeof LibXML.XML.XPath.Object>).length).toBe(1);
  });

  it("space preserve is not inherited by a non-element", () => {
    const doc = LibXML.XML.Parser.string("<a xml:space='preserve'>t</a>").parse();
    expect(doc.root!.spacePreserve).toBe(LibXML.XML.Node.SPACE_PRESERVE);
    expect(doc.root!.first!.spacePreserve).toBe(LibXML.XML.Node.SPACE_NOT_INHERIT);
  });

  it("base uri resolves xml:base on ancestors", () => {
    const doc = LibXML.XML.Parser.string(
      "<a xml:base='http://x.org/d/'><b xml:base='e/'><c/></b></a>",
    ).parse();
    expect(doc.root!.first!.first!.baseUri).toBe("http://x.org/d/e/");
    expect(doc.root!.baseUri).toBe("http://x.org/d/");
  });

  async function collect() {
    const gc = (globalThis as unknown as { gc: () => void }).gc;
    for (let i = 0; i < 5; i++) {
      gc();
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  }

  it("a moved docless subtree survives collection of its old root", async () => {
    let g: InstanceType<typeof LibXML.XML.Node> | null = null;
    (() => {
      const p = LibXML.XML.Node.new("p");
      const c = LibXML.XML.Node.new("c");
      c.append(LibXML.XML.Node.new("g", "x"));
      p.append(c);
      g = p.first!.first!;
      LibXML.XML.Node.new("q").append(p.first!);
    })();
    await collect();
    expect(g!.name).toBe("g");
    expect(g!.content).toBe("x");
  });

  it("a text node merged by append survives collection of the appended wrapper", async () => {
    let t1: InstanceType<typeof LibXML.XML.Node> | null = null;
    (() => {
      const p = LibXML.XML.Node.new("p", "a");
      t1 = p.first!;
      const h = LibXML.XML.Node.new("h", "b");
      p.append(h.first!);
    })();
    await collect();
    expect(t1!.content).toBe("ab");
  });

  it("attributes keep a docless node alive", async () => {
    let attributes: InstanceType<typeof LibXML.XML.Node>["attributes"] | null = null;
    (() => {
      const a = LibXML.XML.Node.new("a");
      (a._xnode as unknown as { setAttr(name: string, value: string): void }).setAttr("x", "1");
      attributes = a.attributes;
    })();
    await collect();
    const reuse = Array.from({ length: 50 }, (_, i) => LibXML.XML.Node.new(`r${i}`, "zz"));
    expect(attributes!.toH()).toEqual({ x: "1" });
    expect(reuse).toHaveLength(50);
  });
});
