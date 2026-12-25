import { describe, it, expect, afterEach } from "vitest";
import type {} from "@blazetrails/vitest-matchers";
import {
  ArgumentError,
  Dir,
  Exception,
  File,
  NoMethodError,
  PP,
  Pathname,
  RuntimeError,
  StandardError,
  StringIO,
  rbFSend,
  rbInspect,
} from "@blazetrails/ruby-compat";
import { block } from "@blazetrails/ruby-compat/hash";
import { defineModule, extend, rbObjClone, rbObjDup } from "@blazetrails/ruby-compat/include";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { Nokogiri } from "../../lib/namespaces.js";
import { XML } from "../../lib/xml.js";
import { Document } from "../../lib/xml/document.js";
import { Node } from "../../lib/xml/node.js";
import { ParseOptions } from "../../lib/xml/parse-options.js";
import { Element } from "../../lib/xml/element.js";
import { Text } from "../../lib/xml/text.js";
import { CDATA } from "../../lib/xml/cdata.js";
import { Comment } from "../../lib/xml/comment.js";
import { Attr } from "../../lib/xml/attr.js";
import { SyntaxError as XmlSyntaxError } from "../../lib/xml/syntax-error.js";
import { SyntaxError as XPathSyntaxError } from "../../lib/xml/xpath/syntax-error.js";
import { NodeSet } from "../../lib/xml/node-set.js";
import { XPathContext } from "../../lib/xml/xpath-context.js";
import { EntityReference } from "../../lib/xml/entity-reference.js";
import type { DTD } from "../../lib/xml/dtd.js";
import { HTML5 } from "../../lib/html5.js";

interface PendingDocument extends Document {
  createInternalSubset(name: string, externalId: string | null, systemId: string | null): DTD;
  createExternalSubset(name: string, externalId: string | null, systemId: string | null): DTD;
}
const pending = (doc: unknown) => doc as PendingDocument;

describe("TestDocument", () => {
  describe("Nokogiri::XML::Document", () => {
    let doc: Document | null = null;

    afterEach(() => {
      doc?.dispose();
      doc = null;
    });

    it("create text node", () => {
      doc = Document.parse("<root/>");
      const txt = doc.createTextNode("foo");
      expect(txt).toBeExactInstanceOf(Text);
      expect(txt.text()).toBe("foo");
      expect(txt.document).toBe(doc);
    });

    it("create element", () => {
      doc = Document.parse("<root/>");
      const elm = doc.createElement("foo");
      expect(elm).toBeExactInstanceOf(Element);
      expect(elm.name).toBe("foo");
      expect(elm.document).toBe(doc);
    });

    it("create cdata", () => {
      doc = Document.parse("<root/>");
      const cdata = doc.createCdata("abc");
      expect(cdata).toBeExactInstanceOf(CDATA);
      expect(cdata.content).toBe("abc");
    });

    it("create comment", () => {
      doc = Document.parse("<root/>");
      const comment = doc.createComment("abc");
      expect(comment).toBeExactInstanceOf(Comment);
      expect(comment.content).toBe("abc");
    });

    it("create text node with block", () => {
      const xml = (doc = Document.parse("<root/>"));
      xml.createTextNode("foo", (txt) => {
        expect(txt).toBeExactInstanceOf(Text);
        expect(txt.text()).toBe("foo");
        expect(txt.document).toBe(xml);
      });
    });

    it("create element with block", () => {
      const xml = (doc = Document.parse("<root/>"));
      xml.createElement(
        "foo",
        block((elm: Node) => {
          expect(elm).toBeExactInstanceOf(Element);
          expect(elm.name).toBe("foo");
          expect(elm.document).toBe(xml);
        }),
      );
    });

    it("create cdata with block", () => {
      doc = Document.parse("<root/>");
      doc.createCdata("abc", (cdata) => {
        expect(cdata).toBeExactInstanceOf(CDATA);
        expect(cdata.content).toBe("abc");
      });
    });

    it("create comment with block", () => {
      doc = Document.parse("<root/>");
      doc.createComment("abc", (comment) => {
        expect(comment).toBeExactInstanceOf(Comment);
        expect(comment.content).toBe("abc");
      });
    });

    it("default namespace inheritance", () => {
      doc = new Document();
      expect(doc.namespaceInheritance).toBeFalsy();
      doc.namespaceInheritance = true;
      expect(doc.namespaceInheritance).toBeTruthy();
    });

    it("parse returns document with root", () => {
      doc = Document.parse("<root><child/></root>");
      expect(doc.errors).toHaveLength(0);
      expect(doc.root!.name).toBe("root");
    });

    it("parse collects errors on malformed input", () => {
      doc = Document.parse("<unclosed");
      expect(doc.errors.length).toBeGreaterThan(0);
      expect(doc.errors[0].level).toBe(3);
      expect(doc.errors[0].isFatal()).toBe(true);
    });

    it("root node has children", () => {
      const doc = Document.parse("<root><a/><b/></root>");
      const children = doc.root!.children.toA();
      expect(children).toHaveLength(2);
      expect(children[0].name).toBe("a");
      expect(children[1].name).toBe("b");
    });

    it("attributeNodes returns attribute name and value", () => {
      doc = Document.parse('<root lang="en" version="1"/>');
      const attrs = doc.root!.attributeNodes;
      expect(attrs).toHaveLength(2);
      const lang = attrs.find((a) => a.nodeName === "lang");
      expect(lang?.value).toBe("en");
      const version = attrs.find((a) => a.nodeName === "version");
      expect(version?.value).toBe("1");
    });

    it("text node reports isText and content", () => {
      doc = Document.parse("<root>hello</root>");
      const text = doc.root!.children.toA()[0];
      expect(text.isText()).toBe(true);
      expect(text.isElement()).toBe(false);
      expect(text.content).toBe("hello");
      expect(text.name).toBe("text");
    });

    it("cdata node reports isCdata and content", () => {
      doc = Document.parse("<root><![CDATA[raw data]]></root>");
      const cdata = doc.root!.children.toA()[0];
      expect(cdata.isCdata()).toBe(true);
      expect(cdata.content).toBe("raw data");
      expect(cdata.name).toBe("#cdata-section");
    });

    it("dispose does not throw", () => {
      const d = Document.parse("<root/>");
      expect(() => d.dispose()).not.toThrow();
    });
  });
});

describe("Nokogiri::XML::Searchable", () => {
  const xml = `<root><a id="x" class="one two" lang="en-US">1</a><b href="http://e.com/p.xml">2</b><c>3</c><d><e/></d></root>`;

  it("css on document searches from the root and on a node searches descendants", () => {
    const doc = Document.parse(xml);
    expect(doc.css("root").size).toBe(1);
    expect(doc.root!.css("root").size).toBe(0);
    expect(doc.root!.css("e").size).toBe(1);
    expect(doc.atCss("c")?.content).toBe("3");
  });

  it("css combinators and groups", () => {
    const doc = Document.parse(xml);
    expect(doc.css("root > a").size).toBe(1);
    expect(doc.css("root > e").size).toBe(0);
    expect(doc.css("a + b").size).toBe(1);
    expect(doc.css("a ~ c").size).toBe(1);
    expect(doc.css("a, c, e").size).toBe(3);
  });

  it("css attribute operators", () => {
    const doc = Document.parse(xml);
    expect(doc.css("#x.two").size).toBe(1);
    expect(doc.css("[href^=http]").size).toBe(1);
    expect(doc.css("[href$='.xml']").size).toBe(1);
    expect(doc.css("[href*='e.com']").size).toBe(1);
    expect(doc.css("[class~=one]").size).toBe(1);
    expect(doc.css("[lang|=en]").size).toBe(1);
    expect(doc.css("root > [id!=x]").size).toBe(0);
    expect(Document.parse(`<r><a k="1"/><a k="2"/><a/></r>`).css("[k!='1']").size).toBe(1);
    expect(Document.parse(`<r><a k='x"y&apos;z'/></r>`).css(`[k='x"y\\'z']`).size).toBe(1);
  });

  it("css pseudo classes", () => {
    const doc = Document.parse(xml);
    expect(doc.css("root > :first-child").first()?.name).toBe("a");
    expect(doc.css("root > :nth-child(2)").first()?.name).toBe("b");
    expect(doc.css("root > :not(a)").size).toBe(3);
    expect(doc.css("e:empty").size).toBe(1);
  });

  it("blank? answers true only for whitespace text", () => {
    const doc = Document.parse("<root> <a/>x</root>");
    const [space, a, text] = doc.root!.children;
    expect(space.isBlank()).toBe(true);
    expect(a.isBlank()).toBe(false);
    expect(text.isBlank()).toBe(false);
  });
  it("union dedups the same libxml node by pointer_id", () => {
    const doc = Document.parse("<root><a/><b/></root>");
    const union = doc.css("a, root > a");
    expect(union.length).toBe(1);
    expect(doc.css("a").plus(doc.css("a")).length).toBe(1);
  });

  it("css defaults its namespaces to the root's", () => {
    const doc = Document.parse('<root xmlns="urn:x" xmlns:y="urn:y"><a/><y:b/></root>');
    expect(doc.root!.namespaces).toEqual({ xmlns: "urn:x", "xmlns:y": "urn:y" });
    expect(doc.css("a").length).toBe(1);
    expect(doc.css("y|b").length).toBe(1);
    expect(doc.root!.children.toA()[0].namespaces).toEqual({ xmlns: "urn:x", "xmlns:y": "urn:y" });
  });
});

describe("Nokogiri::XML::Document.parse (trails)", () => {
  it("parse yields the options to the block", () => {
    let yielded: ParseOptions | null = null;
    const doc = Document.parse("<root/>", null, null, ParseOptions.DEFAULT_XML, (o) => {
      yielded = o;
    });
    expect(yielded).toBeInstanceOf(ParseOptions);
    doc.dispose();
  });

  it("parse sets encoding on an empty recovered document", () => {
    expect(Document.parse("", null, "UTF-8").encoding).toBe("UTF-8");
  });

  it("parse reads an IO", () => {
    const doc = Document.parse(new StringIO("<root/>"));
    expect(doc.root!.name).toBe("root");
    doc.dispose();
  });

  it("parse streams an IO's bytes through xmlReadIO, honouring url and encoding", () => {
    const bytes = Uint8Array.from(
      `<!DOCTYPE r SYSTEM "missing.dtd"><r>\u00e9${"x".repeat(9000)}</r>`,
      (c) => c.charCodeAt(0),
    );
    const doc = Document.parse(
      new StringIO(bytes),
      "http://example.com/a/b.xml",
      "ISO-8859-1",
      ParseOptions.DEFAULT_XML | ParseOptions.DTDLOAD,
    );
    expect(doc.root!.content).toBe(`\u00e9${"x".repeat(9000)}`);
    expect(doc.errors[0].message).toContain("http://example.com/a/missing.dtd");
  });

  it("parse keeps every byte of an IO whose read answers non-ASCII strings", () => {
    const source = `<r>${"\u00e9\u{1f600}".repeat(9000)}</r>`;
    let pos = 0;
    const read = (length?: number) => source.slice(pos, (pos += length!)) || null;
    const doc = Document.parse({ read });
    expect(doc.root!.content).toBe("\u00e9\u{1f600}".repeat(9000));
    expect(doc.errors).toEqual([]);
  });

  it("parse processes xincludes when the xinclude option is set", () => {
    const xml =
      '<r xmlns:xi="http://www.w3.org/2001/XInclude"><a xml:id="x">t</a><xi:include xpointer="x"/></r>';
    const doc = Document.parse(xml, null, null, ParseOptions.DEFAULT_XML | ParseOptions.XINCLUDE);
    expect(doc.css("a").size).toBe(2);
    doc.dispose();
  });

  it("a preloaded external DTD serves one parse", async () => {
    const file = "vendor/nokogiri/v1.19.7/test/files/staff.xml";
    const options = ParseOptions.DEFAULT_XML | ParseOptions.DTDLOAD;
    const dtd = "vendor/nokogiri/v1.19.7/test/files/staff.dtd";
    const parse = (flags: number) => Document.parse(File.read(file), file, null, flags);
    const { preloadInputFile } = Nokogiri.LibXml2!;
    expect((await preloadInputFile(() => parse(options), dtd)).externalSubset).not.toBeNull();
    expect(parse(options).externalSubset).toBeNull();
    await preloadInputFile(() => parse(ParseOptions.DEFAULT_XML), dtd);
    expect(parse(options).externalSubset).toBeNull();
    await expect(preloadInputFile(() => parse(null!), dtd)).rejects.toThrow();
    expect(parse(options).externalSubset).toBeNull();
  });

  it("xinclude start and end nodes follow NOXINCNODE", () => {
    const xml =
      '<r xmlns:xi="http://www.w3.org/2001/XInclude"><a xml:id="x">t</a><xi:include xpointer="x"/></r>';
    const options = ParseOptions.DEFAULT_XML | ParseOptions.XINCLUDE;
    const types = (flags: number) =>
      Document.parse(xml, null, null, flags).root!.children.map((child) => child.type);
    expect(types(options | ParseOptions.NOXINCNODE)).toEqual([1, 1]);
    expect(types(options)).toEqual([1, 19, 1, 20]);
    const include =
      '<xi:include xmlns:xi="http://www.w3.org/2001/XInclude" href="nope.xml"><xi:fallback><a/></xi:fallback></xi:include>';
    const doc = Document.parse(include, null, null, options);
    expect(doc.xpath("//node()").map((node) => node.name)).toEqual(["a"]);
  });

  it("parse treats an IO at eof as an empty document", () => {
    const doc = Document.parse({ read: () => "<root/>", isEof: () => true }, null, "UTF-8");
    expect(doc.encoding).toBe("UTF-8");
    expect(doc.root).toBeNull();
  });
});

describe("Nokogiri::XML::Document < Node (trails)", () => {
  it("parse of an empty-file Pathname takes the empty-document arm", async () => {
    const path = new Pathname(Dir.tmpdir()).join(`nokogiri-empty-${Date.now()}.xml`);
    await path.write("");
    try {
      expect(() => Document.parse(path, null, null, ParseOptions.STRICT)).toThrow("Empty document");
    } finally {
      await path.delete();
    }
  });

  it("Node.new, Text.new and EntityReference.new yield the node to a block", () => {
    const doc = new Document();
    const yielded: Node[] = [];
    const nodes = [
      new Node("a", doc, (node) => yielded.push(node)),
      new Text("x", doc, (node) => yielded.push(node)),
      new EntityReference(doc, "amp", (node) => yielded.push(node)),
      doc.createTextNode("y", (node) => yielded.push(node)),
      doc.createElement(
        "b",
        block((node: Node) => yielded.push(node)),
      ),
    ];
    expect(yielded).toEqual(nodes);
    expect(nodes[0]).toBeInstanceOf(Element);
  });

  it("Text.new checks its string and takes a Node's document", () => {
    const doc = Document.parse("<root/>");
    expect(() => new Text(null as never, doc)).toThrow("wrong argument type nil (expected String)");
    expect(() => new Text("x", null)).toThrow(
      "expected second parameter to be a Nokogiri::XML::Document, received NilClass",
    );
    expect(() => new Node(null as never, doc)).toThrow("no implicit conversion of nil into String");
    expect(new Text("x", doc.root).document).toBe(doc);
    expect(() => new Text("a\0b", doc)).toThrow("string contains null byte");
    expect(() => new EntityReference(doc, null as never)).toThrow(
      "no implicit conversion of nil into String",
    );
  });

  it("inherits type and xml? from XML::Node", () => {
    const doc = new Document();
    expect(doc).toBeInstanceOf(Node);
    expect(doc.type).toBe(Node.DOCUMENT_NODE);
    expect(doc.isXml()).toBe(true);
    doc.dispose();
  });

  it("a parsed document is built through the subclass constructor, as Document.new is", () => {
    class Sub extends Document {
      seen: unknown[];
      constructor(...args: [version?: string | null, ...args: unknown[]]) {
        super(...args);
        this.seen = args;
      }
    }
    const doc = Sub.readMemory("<root/>", null, null, 0) as Sub;
    expect(doc).toBeInstanceOf(Sub);
    expect(doc.seen).toEqual([]);
    expect(doc.namespaceInheritance).toBe(false);
    doc.dispose();
  });
});

describe("Nokogiri::XML::Document decorators (trails)", () => {
  it("decorate extends a node with each decorator registered for its class", () => {
    const doc = Document.parse("<root/>");
    const decorator = { decorated: () => "yes" };
    doc.decorators(Node).push(decorator);
    const node = doc.root!;
    doc.decorate(node);
    expect((node as unknown as { decorated(): string }).decorated()).toBe("yes");
    doc.dispose();
  });

  it("decorate overrides an inherited accessor of the same name", () => {
    const doc = Document.parse("<root/>");
    const name = () => "decorated";
    doc.decorators(Node).push({ name });
    const node = doc.root!;
    expect(node.name).toBe(name);
    doc.dispose();
  });

  it("decorate adds no instance variable", () => {
    const doc = Document.parse("<root/>");
    const node = doc.root!;
    const ivars = Object.keys(node);
    doc.decorators(Node).push({ decorated: () => "yes" });
    doc.decorate(node);
    expect(Object.keys(node)).toEqual(ivars);
    doc.dispose();
  });

  it("decorate is a no-op before any decorator is registered", () => {
    const doc = Document.parse("<root/>");
    const node = doc.root!;
    doc.decorate(node);
    expect("decorated" in node).toBe(false);
    doc.dispose();
  });
});

describe("TestDocument", () => {
  describe("Nokogiri::XML::Document", () => {
    const XML_FILE = "staff.xml";
    const STAFF = `<?xml version="1.0"?><!DOCTYPE staff [<!ELEMENT staff (employee)*>]><staff>${'<employee><name>a</name><address street="Yes">b</address></employee>'.repeat(5)}</staff>`;
    const xml = () => Document.parse(STAFF, XML_FILE);

    it("dtd with empty internal subset", () => {
      const doc = Document.parse(
        '<?xml version="1.0"?>\n<!DOCTYPE people >\n<people>\n</people>\n',
      );
      expect(doc.root).toBeTruthy();
    });

    it("strict parsing empty doc should raise exception", () => {
      for (const emptyString of ["", " "]) {
        expect(() => Document.parse(emptyString, null, null, ParseOptions.STRICT)).toThrow(
          XmlSyntaxError,
        );
        expect(() =>
          Document.parse(new StringIO(emptyString), null, null, ParseOptions.STRICT),
        ).toThrow(XmlSyntaxError);
      }
    });

    it("document with invalid prolog", () => {
      const doc = Document.parse("<? ?>");
      expect(doc.content).toBeEmpty();
    });

    it("document with refentity", () => {
      const doc = Document.parse("&amp;");
      expect(doc.content).toBe("");
    });

    it("document with initial space", () => {
      const doc = Document.parse(" <?xml version='1.0' encoding='utf-8' ?><first >");
      expect(doc.children.size).toBe(2);
    });

    it("million laugh attach", () => {
      const lol = (n: number, inner: string) => `<!ENTITY lol${n} "${`&${inner};`.repeat(10)}">`;
      const doc = Document.parse(
        `<?xml version="1.0"?>\n<!DOCTYPE lolz [\n<!ENTITY lol "lol">\n${[2, 3, 4, 5, 6, 7, 8, 9]
          .map((n) => lol(n, n === 2 ? "lol" : `lol${n - 1}`))
          .join("\n")}\n]>\n<lolz>&lol9;</lolz>\n`,
      );
      expect(doc).not.toBeNull();
    });

    it("create element with attributes", () => {
      const elm = xml().createElement("foo", { a: "1" });
      expect(elm).toBeExactInstanceOf(Element);
      expect(elm.attributes["a"]).toBeExactInstanceOf(Attr);
      expect(elm.get("a")).toBe("1");
    });

    it("create element doc default namespace not automatically applied", () => {
      const doc = Document.parse("<root xmlns='http://example.org/default'>");
      const node = doc.createElement("child");
      expect(node.namespace).toBeNull();
    });

    it("create element with namespace", () => {
      const elm = xml().createElement("foo", { "xmlns:foo": "http://tenderlovemaking.com" });
      expect(elm.namespaces["xmlns:foo"]).toBe("http://tenderlovemaking.com");
    });

    it("create element with hyphenated namespace", () => {
      const elm = xml().createElement("foo", { "xmlns:SOAP-ENC": "http://tenderlovemaking.com" });
      expect(elm.namespaces["xmlns:SOAP-ENC"]).toBe("http://tenderlovemaking.com");
    });

    it("create element with content", () => {
      const elm = xml().createElement("foo", "needs more xml/violence");
      expect(elm.content).toBe("needs more xml/violence");
    });

    it("empty node converted to html is not self closing", () => {
      const doc = Document.parse("<a></a>");
      expect(doc.innerHtml()).toBe("<a></a>");
    });

    it("fragment", () => {
      const fragment = xml().fragment();
      expect(fragment.children.length).toBe(0);
    });

    it("add child fragment with single node", () => {
      const doc = new Document();
      const fragment = doc.fragment("<hello />");
      doc.addChild(fragment);
      expect((doc.at("//hello") as unknown as { path: string }).path).toBe("/hello");
      expect(doc.root!.name).toBe("hello");
    });

    it("add child fragment with multiple nodes", () => {
      const doc = new Document();
      const fragment = doc.fragment("<hello /><goodbye />");
      expect(() => doc.addChild(fragment)).toThrow();
    });

    it("add child with multiple roots", () => {
      const doc = xml();
      expect(() => doc.addChild(doc.createElement("foo"))).toThrow();
    });

    it("add child with string", () => {
      const doc = new Document();
      doc.addChild("<div>quack!</div>");
      expect(doc.root!.children.length).toBe(1);
      expect(doc.root!.children.first()!.content).toBe("quack!");
    });

    it("prepend", () => {
      const doc = Document.parse("<root>");

      const nodeSet = doc.root!.prependChild("<branch/>") as unknown as {
        map(f: (n: Node) => string | null): (string | null)[];
      };
      expect(nodeSet.map((n) => n.name)).toEqual(["branch"]);

      const branch = doc.at("//branch")!;

      const leaves = ["leaf1", "leaf2", "leaf3"];
      for (const name of leaves) branch.prependChild(`<${name}/>`);
      expect(branch.children.length).toBe(leaves.length);
      expect(branch.children.map((n) => n.name)).toEqual([...leaves].reverse());
    });

    it("prepend child fragment with single node", () => {
      const doc = new Document();
      const fragment = doc.fragment("<hello />");
      doc.prependChild(fragment);
      expect((doc.at("//hello") as unknown as { path: string }).path).toBe("/hello");
      expect(doc.root!.name).toBe("hello");
    });

    it("prepend child fragment with multiple nodes", () => {
      const doc = new Document();
      const fragment = doc.fragment("<hello /><goodbye />");
      expect(() => doc.prependChild(fragment)).toThrow();
    });

    it("prepend child with multiple roots", () => {
      const doc = xml();
      expect(() => doc.prependChild(doc.createElement("foo"))).toThrow();
    });

    it("prepend child with string", () => {
      const doc = new Document();
      doc.prependChild("<div>quack!</div>");
      expect(doc.root!.children.length).toBe(1);
      expect(doc.root!.children.first()!.content).toBe("quack!");
    });

    it("parse handles nil gracefully", () => {
      const doc = Document.parse(null);
      expect(doc).toBeExactInstanceOf(Document);
    });

    it("parse takes block", () => {
      let options: ParseOptions | null = null;
      Document.parse(STAFF, null, null, ParseOptions.DEFAULT_XML, (cfg) => {
        options = cfg;
      });
      expect(options).toBeTruthy();
    });

    it("parse yields parse options", () => {
      let options: ParseOptions | null = null;
      Document.parse(STAFF, null, null, ParseOptions.DEFAULT_XML, (cfg) => {
        options = cfg;
        options.nonet().nowarning().dtdattr();
      });
      expect(options!.isNonet()).toBeTruthy();
      expect(options!.isNowarning()).toBeTruthy();
      expect(options!.isDtdattr()).toBeTruthy();
    });

    it("document parse method", () => {
      const doc = Document.parse(STAFF);
      expect(doc.root!.toString()).toBe(doc.root!.toString());
    });

    it("xpath syntax error", () => {
      expect(() => xml().xpath("\\")).toThrow();
    });

    it("ancestors", () => {
      expect(xml().ancestors().length).toBe(0);
    });

    it("root node parent is document", () => {
      const doc = xml();
      const parent = doc.root!.parent;
      expect(parent).toBe(doc);
      expect(parent).toBeExactInstanceOf(Document);
    });

    it("xmlns is automatically registered", () => {
      const doc = Document.parse(
        '<root xmlns="http://tenderlovemaking.com/">\n  <foo>\n    bar\n  </foo>\n</root>\n',
      );
      expect(doc.css("xmlns|foo").length).toBe(1);
      expect(doc.css("foo").length).toBe(1);
      expect(doc.css("|foo").length).toBe(0);
      expect(doc.xpath("//xmlns:foo").length).toBe(1);
      expect(doc.search("xmlns|foo").length).toBe(1);
      expect(doc.search("//xmlns:foo").length).toBe(1);
      expect(doc.at("xmlns|foo")).toBeTruthy();
      expect(doc.at("//xmlns:foo")).toBeTruthy();
      expect(doc.at("foo")).toBeTruthy();
    });

    it("xmlns is registered for nodesets", () => {
      const doc = Document.parse(
        '<root xmlns="http://tenderlovemaking.com/">\n  <foo>\n    <bar>\n      baz\n    </bar>\n  </foo>\n</root>\n',
      );
      expect(doc.css("xmlns|foo").css("xmlns|bar").length).toBe(1);
      expect(doc.css("foo").css("bar").length).toBe(1);
      expect(doc.xpath("//xmlns:foo").xpath("./xmlns:bar").length).toBe(1);
      expect(doc.search("xmlns|foo").search("xmlns|bar").length).toBe(1);
      expect(doc.search("//xmlns:foo").search("./xmlns:bar").length).toBe(1);
    });

    it("to xml with indent", () => {
      let doc = Document.parse("<root><foo><bar/></foo></root>");
      doc = Document.parse(doc.toXml({ indent: 5 }));

      assertIndent(5, doc);
    });

    it("write xml to with indent", () => {
      const io = new StringIO();
      let doc = Document.parse("<root><foo><bar/></foo></root>");
      doc.writeXmlTo(io, { indent: 5 });
      io.rewind();
      doc = Document.parse(io.read());
      assertIndent(5, doc);
    });

    type Unported = {
      removeNamespacesBang(): void;
      createInternalSubset(name: string, externalId: null, systemId: null): Node;
    } & Document;

    const assertIndent = (amount: number, doc: Document) => {
      const nodes: Node[] = [];
      doc.traverse((node) => {
        if (node.isText() && node.isBlank()) nodes.push(node);
      });
      expect(nodes).not.toBeEmpty();
      for (const node of nodes) {
        const len = node.content.replace(/[\r\n]/g, "").length;
        expect(len % amount).toBe(0);
      }
    };

    const utilDecorate = (document: Document, decoratorModule: object) => {
      document.decorators(Node).push(decoratorModule);
      document.decorators(NodeSet).push(decoratorModule);
      document.decorateBang();
    };

    it("encoding", () => {
      const xml = Document.parse(STAFF, XML_FILE, "UTF-8");
      expect(xml.encoding).toBe("UTF-8");
    });

    it("encoding setter raising", () => {
      const doc = Document.parse(`<?xml version="1.0" encoding="UTF-8"?><root/>`);
      expect(doc.encoding).toBe("UTF-8");

      expect(() => {
        doc.encoding = {} as never;
      }).toThrow(TypeError);

      expect(doc.encoding).toBe("UTF-8");
    });

    it("encoding set on uninitialized document raises without crashing", () => {
      const doc = Object.create(Document.prototype) as Document;

      expect(() => {
        doc.encoding = "UTF-8";
      }).toThrow(RuntimeError);
    });

    it("memory explosion on invalid xml", () => {
      const doc = Document.parse("<<<");
      expect(doc).not.toBeNull();
      expect(doc.errors).not.toBeEmpty();
    });

    it("memory explosion on wrong formatted element following the root element", () => {
      const doc = Document.parse("<a/><\n");
      expect(doc).not.toBeNull();
      expect(doc.errors).not.toBeEmpty();
    });

    it("document errors", () => {
      const doc = Document.parse("<foo><bar></foo>");

      expect(doc.errors).not.toBeEmpty();
      for (const error of doc.errors) {
        expect(rbInspect(error)).toMatch(error.message);
        expect(error.toString()).toMatch(error.message);
      }

      expect(doc.dup().errors).toEqual(doc.errors);
      expect(doc.clone().errors).toEqual(doc.errors);
    });

    it("strict document throws syntax error", () => {
      expect(() => Document.parse("<foo><bar></foo>", null, null, 0)).toThrow(XmlSyntaxError);

      expect(() => Document.parse("<foo><bar></foo>", { options: 0 })).toThrow(XmlSyntaxError);

      expect(() =>
        Document.parse("<foo><bar></foo>", null, null, undefined, (options) => options.strict()),
      ).toThrow(XmlSyntaxError);

      expect(() =>
        Document.parse(new StringIO("<foo><bar></foo>"), null, null, undefined, (options) =>
          options.strict(),
        ),
      ).toThrow(XmlSyntaxError);
    });

    it("XML function", () => {
      const xml = Document.parse(STAFF, XML_FILE);
      expect(xml.isXml()).toBeTruthy();
    });

    it("url", () => {
      expect(xml().url).toBeTruthy();
      expect(xml().url).toBe(XML_FILE);
    });

    it("url kwarg", () => {
      const xml = Document.parse(STAFF, { url: XML_FILE });
      expect(xml.url).toBe(XML_FILE);
    });

    it("document parent", () => {
      const xml = Document.parse(STAFF, XML_FILE);
      expect(() => rbFSend(xml, "parent")).toThrow(NoMethodError);
    });

    it("document name", () => {
      const xml = Document.parse(STAFF, XML_FILE);
      expect(xml.name).toBe("document");
    });

    it("parse can take io", async () => {
      const path = new Pathname(Dir.tmpdir()).join(`nokogiri-staff-${Date.now()}.xml`);
      await path.write(STAFF);
      const f = path.open("rb");
      const xml = Document.parse(f as never);
      expect(xml.isXml()).toBeTruthy();
      expect(xml.url).toBe(path.toString());
      const set = xml.search("//employee");
      expect(set).not.toBeEmpty();
      await path.delete();
    });

    it("parsing empty io", () => {
      const doc = Document.parse(new StringIO(""));
      expect(doc).not.toBeNull();
    });

    it("parse works with an object that responds to read", () => {
      const klass = class {
        contents = new StringIO("<div>foo</div>");

        read(...args: []) {
          return this.contents.read(...args);
        }
      };

      const doc = Document.parse(new klass());
      expect(doc.atCss("div")!.content).toBe("foo");
    });

    it("parse io raising a non standard error raises it", () => {
      const interrupt = class extends Exception {};
      const io = {
        read(_len?: number): string {
          throw new interrupt();
        },
      };

      expect(() => Document.parse(io as never)).toThrow(interrupt);
    });

    it("parse io raising a non standard error does not leave a stale error handler", () => {
      const c14nDoc = Document.parse(`<root xmlns="relative-uri"/>`);
      const interrupt = class extends Exception {};
      const io = {
        read(_len?: number): string {
          throw new interrupt();
        },
      };

      expect(() => Document.parse(io as never)).toThrow(interrupt);

      const canaries = Array.from({ length: 10_000 }, (): unknown[] => []);
      expect(() => c14nDoc.canonicalize()).toThrow(RuntimeError);
      expect(canaries.every((canary) => canary.length === 0)).toBeTruthy();
    });

    it("parse works with an object that responds to path", () => {
      const xml = Object.assign(new String("<root><sub>hello</sub></root>"), {
        path: () => "/i/should/be/the/document/url",
      });

      const doc = Document.parse(xml as never);

      expect(doc.url).toBe("/i/should/be/the/document/url");
    });

    it("search on empty documents", () => {
      const doc = new Document();
      let ns = doc.search("//foo");
      expect(ns.length).toBe(0);

      ns = doc.css("foo");
      expect(ns.length).toBe(0);

      ns = doc.xpath("//foo");
      expect(ns.length).toBe(0);
    });

    it("document search with multiple queries", () => {
      const xml =
        '<document>\n  <thing>\n    <div class="title">important thing</div>\n  </thing>\n  <thing>\n    <div class="content">stuff</div>\n  </thing>\n  <thing>\n    <p class="blah">more stuff</div>\n  </thing>\n</document>\n';
      const document = Document.parse(xml);
      expect(document).toBeInstanceOf(Document);

      expect(document.xpath(".//div", ".//p").length).toBe(3);
      expect(document.css(".title", ".content", "p").length).toBe(3);
      expect(document.search(".//div", "p.blah").length).toBe(3);
    });

    it("bad xpath raises syntax error", () => {
      expect(() => xml().xpath("\\")).toThrow(XPathSyntaxError);
    });

    it("find with namespace", () => {
      const doc = Document.parse(
        `<x xmlns:tenderlove='http://tenderlovemaking.com/'>\n  <tenderlove:foo awesome='true'>snuggles!</tenderlove:foo>\n</x>\n`,
      );

      let ctx = new XPathContext(doc);
      ctx.registerNs("tenderlove", "http://tenderlovemaking.com/");
      let set = ctx.evaluate("//tenderlove:foo") as NodeSet;
      expect(set.length).toBe(1);
      expect(set.first()!.name).toBe("foo");

      ctx = new XPathContext(doc);
      ctx.registerNs("america", "http://tenderlovemaking.com/");
      set = ctx.evaluate("//america:foo") as NodeSet;
      expect(set.length).toBe(1);
      expect(set.first()!.name).toBe("foo");

      ctx = new XPathContext(doc);
      ctx.registerNs("america", "http://tenderlovemaking.com");
      set = ctx.evaluate("//america:foo") as NodeSet;
      expect(set.length).toBe(0);
    });

    it("xml?", () => {
      expect(xml().isXml()).toBeTruthy();
    });

    it("document", () => {
      expect(xml().document).toBeTruthy();
    });

    it("singleton methods", () => {
      const doc = xml();
      let nodeSet = doc.search("//name");
      expect(nodeSet).toBeTruthy();
      expect(nodeSet).not.toBeEmpty();
      const node = nodeSet.first()! as unknown as Node & { test(): string };
      node.test = () => "test";
      nodeSet = doc.search("//name");
      expect(nodeSet).toBeTruthy();
      expect((nodeSet.first() as unknown as typeof node).test()).toBe("test");
    });

    it("multiple search", () => {
      const doc = xml();
      const nodeSet = doc.search("//employee", "//name");
      expect(nodeSet).toBeTruthy();
      const employees = doc.search("//employee");
      const names = doc.search("//name");
      expect(nodeSet.length).toBe(employees.length + names.length);
    });

    it("node set index", () => {
      const nodeSet = xml().search("//employee");
      expect(nodeSet).toBeTruthy();

      expect(nodeSet.length).toBe(5);
      expect(nodeSet.at(4)).toBeTruthy();
      expect(nodeSet.at(5) ?? null).toBeNull();
    });

    it("search", () => {
      const nodeSet = xml().search("//employee");
      expect(nodeSet).toBeTruthy();

      expect(nodeSet.length).toBe(5);

      nodeSet.each((node) => {
        expect(node.name).toBe("employee");
      });
    });

    it("dump", () => {
      expect(xml().serialize()).toBeTruthy();
      expect(xml().toXml()).toBeTruthy();
    });

    it("new", () => {
      const doc = new Document();
      expect(doc).toBeTruthy();
      expect(doc.isXml()).toBeTruthy();
      expect(doc.root).toBeNull();
    });

    it("remove namespaces", () => {
      const doc = Document.parse(
        `<root xmlns:a="http://a.flavorjon.es/" xmlns:b="http://b.flavorjon.es/">\n  <a:foo>hello from a</a:foo>\n  <b:foo>hello from b</b:foo>\n  <container xmlns:c="http://c.flavorjon.es/">\n    <c:foo c:attr='attr-value'>hello from c</c:foo>\n  </container>\n</root>\n`,
      ) as Unported;

      const namespaces = doc.root!.namespaces;

      expect(Object.keys(doc.root!.namespaces).length).toBe(2);
      expect(Object.keys(doc.atXpath("//container")!.namespaces).length).toBe(3);
      expect(doc.xpath("//foo").length).toBe(0);
      expect(doc.xpath("//a:foo").length).toBe(1);
      expect(doc.xpath("//a:foo").length).toBe(1);
      expect(doc.xpath("//x:foo", { x: "http://c.flavorjon.es/" }).length).toBe(1);
      expect(doc.toXml()).toMatch(/foo c:attr/);
      let node = doc.atXpath("//x:foo", { x: "http://c.flavorjon.es/" })!;
      expect(node.get("attr")).toBeNull();
      expect(node.get("c:attr")).toBe("attr-value");
      expect(node.attributeWithNs("attr", null)).toBeNull();
      expect(node.attributeWithNs("attr", "http://c.flavorjon.es/")!.value).toBe("attr-value");
      expect(node.attributes["attr"].value).toBe("attr-value");

      doc.removeNamespacesBang();

      expect(Object.keys(doc.root!.namespaces).length).toBe(0);
      expect(Object.keys(doc.atXpath("//container")!.namespaces).length).toBe(0);
      expect(doc.xpath("//foo").length).toBe(3);
      expect(doc.xpath("//a:foo", namespaces).length).toBe(0);
      expect(doc.xpath("//a:foo", namespaces).length).toBe(0);
      expect(doc.xpath("//x:foo", { x: "http://c.flavorjon.es/" }).length).toBe(0);
      expect(doc.toXml()).toMatch(/foo attr/);
      node = doc.atXpath("//container/foo")!;
      expect(node.get("attr")).toBe("attr-value");
      expect(node.get("c:attr")).toBeNull();
      expect(node.attributeWithNs("attr", null)!.value).toBe("attr-value");
      expect(node.attributeWithNs("attr", "http://c.flavorjon.es/")).toBeNull();
      expect(node.attributes["attr"].value).toBe("attr-value");
    });

    it("attribute decoration", () => {
      const decorator = { testMethod() {} };
      const doc = xml();

      utilDecorate(doc, decorator);

      expect(doc.search("//@street").first()).toRespondTo("testMethod");
    });

    it("subset is decorated", () => {
      const x = { awesomeBang() {} };
      const doc = xml();
      utilDecorate(doc, x);

      expect(doc).toRespondTo("awesomeBang");
      const nodeSet = doc.search("//staff");
      expect(nodeSet).toBeTruthy();
      expect(nodeSet).toRespondTo("awesomeBang");
      const subset = nodeSet.search(".//employee");
      expect(subset).toBeTruthy();
      expect(subset).toRespondTo("awesomeBang");
      const subSubset = nodeSet.search(".//name");
      expect(subSubset).toBeTruthy();
      expect(subSubset).toRespondTo("awesomeBang");
    });

    it("decorator is applied", () => {
      const x = { awesomeBang() {} };
      const doc = xml();
      utilDecorate(doc, x);

      expect(doc).toRespondTo("awesomeBang");
      const nodeSet = doc.search("//employee");
      expect(nodeSet).toBeTruthy();
      expect(nodeSet).toRespondTo("awesomeBang");
      nodeSet.each((node) => {
        expect(node).toRespondTo("awesomeBang");
      });
      expect(doc.root).toRespondTo("awesomeBang");
      expect(doc.children).toRespondTo("awesomeBang");
    });

    it("can be closed", async () => {
      const path = new Pathname(Dir.tmpdir()).join(`nokogiri-close-${Date.now()}.xml`);
      await path.write(STAFF);
      expect(() => {
        const f = path.open();
        Document.parse(f as never);
        f.close();
      }).not.toThrow();
      await path.delete();
    });

    it("million laugh attach 2", () => {
      const doc = Document.parse(`<?xml version="1.0" encoding="UTF-8"?>
 <!DOCTYPE member [
   <!ENTITY a "&b;&b;&b;&b;&b;&b;&b;&b;&b;&b;">
   <!ENTITY b "&c;&c;&c;&c;&c;&c;&c;&c;&c;&c;">
   <!ENTITY c "&d;&d;&d;&d;&d;&d;&d;&d;&d;&d;">
   <!ENTITY d "&e;&e;&e;&e;&e;&e;&e;&e;&e;&e;">
   <!ENTITY e "&f;&f;&f;&f;&f;&f;&f;&f;&f;&f;">
   <!ENTITY f "&g;&g;&g;&g;&g;&g;&g;&g;&g;&g;">
   <!ENTITY g "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxx">
 ]>
 <member>
 &a;
 </member>
`);
      expect(doc).not.toBeNull();
    });

    it("collect namespaces", () => {
      const doc = Document.parse(`<xml>
  <foo xmlns='hello'>
    <bar xmlns:foo='world' />
  </foo>
</xml>
`);
      expect(doc.collectNamespaces()).toEqual({ xmlns: "hello", "xmlns:foo": "world" });
    });

    it("add namespace", () => {
      expect(() => rbFSend(xml(), "add_namespace", "foo", "bar")).toThrow(NoMethodError);
    });

    it("attributes", () => {
      expect(() => rbFSend(xml(), "attributes")).toThrow(NoMethodError);
    });

    it("namespace", () => {
      expect(() => rbFSend(xml(), "namespace")).toThrow(NoMethodError);
    });

    it("namespace definitions", () => {
      expect(() => rbFSend(xml(), "namespace_definitions")).toThrow(NoMethodError);
    });

    it("line", () => {
      expect(() => rbFSend(xml(), "line")).toThrow(NoMethodError);
    });

    it("line=", () => {
      expect(() => rbFSend(xml(), "line=", 1)).toThrow(NoMethodError);
    });

    it("dup should not copy singleton class", () => {
      const m = defineModule({ foo() {} });

      const doc = Document.parse("<root/>");
      extend(doc, m);

      expect(doc).toRespondTo("foo");
      expect(rbObjDup(doc)).not.toRespondTo("foo");
    });

    it("clone should copy singleton class", () => {
      const m = defineModule({ foo() {} });

      const doc = Document.parse("<root/>");
      extend(doc, m);

      expect(doc).toRespondTo("foo");
      expect(rbObjClone(doc)).toRespondTo("foo");
    });

    it("document should not have default ns", () => {
      const doc = new Document();

      expect(() => rbFSend(doc, "default_namespace=", "http://innernet.com/")).toThrow(
        NoMethodError,
      );

      expect(() => rbFSend(doc, "add_namespace_definition", "foo", "bar")).toThrow(NoMethodError);
    });

    it("XML takes block", () => {
      let options: ParseOptions | null = null;
      XML(STAFF, XML_FILE, null, ParseOptions.DEFAULT_XML, (cfg) => {
        options = cfg;
        options.nonet().nowarning().dtdattr();
      });
      expect(options!.isNonet()).toBeTruthy();
      expect(options!.isNowarning()).toBeTruthy();
      expect(options!.isDtdattr()).toBeTruthy();
    });

    it("namespace should not exist", () => {
      expect(() => rbFSend(xml(), "namespace")).toThrow(NoMethodError);
    });

    it("parse can take pathnames", async () => {
      const atom = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom">${"<entry><author><name>a</name></author></entry>".repeat(20)}${"<!-- padding -->".repeat(256)}</feed>`;
      const path = new Pathname(Dir.tmpdir()).join(`nokogiri-atom-${Date.now()}.xml`);
      await path.write(atom);
      try {
        expect(path.size()).toBeGreaterThan(4096);

        const doc = Document.parse(path);

        expect(
          doc.xpath("/xmlns:feed/xmlns:entry/xmlns:author", {
            xmlns: "http://www.w3.org/2005/Atom",
          }).length,
        ).toBe(20);
        expect(doc.url).toBe(path.expandPath().toString());
      } finally {
        await path.delete();
      }
    });

    it("ignore unknown namespace", () => {
      const doc = Document.parse(`<xml>
  <unknown:foo xmlns='http://hello.com/' />
  <bar />
</xml>
`);
      expect(doc.xpath("//bar")).not.toBeEmpty();
    });

    it("create element with invalid namespace", () => {
      const elm = xml().createElement("foo", { "xmlns:SOAP!ENC": "http://tenderlovemaking.com" });
      expect(Object.keys(elm.namespaces)).not.toContain("xmlns:SOAP!ENC");
    });

    it("inspect object with no data ptr", () => {
      const doc = Document.parse("<root>");
      expect(rbInspect(doc)).not.toContain("(no data)");
    });

    it("non existent function", () => {
      let exception: unknown;
      expect(() => {
        try {
          xml().xpath("//name[foo()]");
        } catch (e) {
          exception = e;
          throw e;
        }
      }).toThrow(XPathSyntaxError);
      expect((exception as XPathSyntaxError).message).toContain("Unregistered function");
    });

    // PERMANENT-SKIP: docs/porting/out-of-scope.md, "Ruby pattern matching has no port".
    it.skip("create element with a prefix declared on the root uses that namespace", () => {
      const doc = Document.parse("<root xmlns:foo='http://example.org/foo'/>");
      const node = doc.createElement("foo:child");
      doc.root!.addChild(node);
    });

    it("subclass initialize modify", () => {
      const doc = new (class extends Document {
        constructor() {
          super();
          const bodyNode = new Node("body", this);
          bodyNode.content = "stuff";
          this.root = bodyNode;
        }
      })();
      expect(doc.root!.content).toBe("stuff");
    });

    it("manually adding reference entities", () => {
      const d = new Document();
      const root = new Element("bar", d);
      const txt = new Text("foo", d);
      const ent = new EntityReference(d, "#8217");
      root.addChild(txt);
      root.addChild(ent);
      d.addChild(root);
      expect(d.toHtml()).toMatch(/&#8217;/);
    });

    it("pp", async () => {
      const out = new StringIO("");
      await PP.pp(xml(), out);
      expect(out.string().length).toBeGreaterThan(0);
    });

    it("create internal subset on existing subset", () => {
      expect(pending(xml()).internalSubset).not.toBeNull();
      expect(() => pending(xml()).createInternalSubset("staff", null, "staff.dtd")).toThrow(
        RuntimeError,
      );
    });

    it("create internal subset", () => {
      const xml = pending(Document.parse("<root />"));
      expect(xml.internalSubset).toBeNull();

      xml.createInternalSubset("name", null, "staff.dtd");
      const ss = xml.internalSubset!;
      expect(ss.name).toBe("name");
      expect(ss.externalId).toBeNull();
      expect(ss.systemId).toBe("staff.dtd");
    });

    // BLOCKED: nokogiri-xml-document-subset-version-dup-surface
    it.skip("replacing internal subset", () => {
      const document = pending(HTML5.Document.parse("<!DOCTYPE foo><html><div>hello</div></html>"));

      expect(document.internalSubset!.name).toBe("foo");

      document.internalSubset!.unlink();
      document.createInternalSubset("bar", null, null);

      expect(document.internalSubset!.name).toBe("bar");
      expect(document.toHtml().startsWith("<!DOCTYPE bar>")).toBe(true);
    });

    it("external subset", async () => {
      expect(xml().externalSubset).toBeNull();
      const file = "vendor/nokogiri/v1.19.7/test/files/staff.xml";
      const doc = await Nokogiri.LibXml2!.preloadInputFile(
        () =>
          Document.parse(File.read(file), file, undefined, undefined, (config) => config.dtdload()),
        "vendor/nokogiri/v1.19.7/test/files/staff.dtd",
      );
      expect(doc.externalSubset).toBeTruthy();
    });

    // BLOCKED: nokogiri-xml-document-subset-version-dup-surface
    it.skip("create external subset fails with existing subset", () => {
      expect(pending(xml()).externalSubset).toBeNull();
      const doc = pending(
        Document.parse(STAFF, XML_FILE, undefined, undefined, (config) => config.dtdload()),
      );
      expect(doc.externalSubset).toBeTruthy();

      expect(() => doc.createExternalSubset("staff", null, "staff.dtd")).toThrow(RuntimeError);
    });

    // BLOCKED: nokogiri-xml-document-subset-version-dup-surface
    it.skip("create external subset", () => {
      const doc = pending(xml());
      const dtd = doc.createExternalSubset("staff", null, "staff.dtd");
      expect(dtd.externalId).toBeNull();
      expect(dtd.systemId).toBe("staff.dtd");
      expect(dtd.name).toBe("staff");
      expect(doc.externalSubset).toBe(dtd);
    });

    it("version", () => {
      expect(xml().version).toBe("1.0");
    });

    for (const method of ["dup", "clone"] as const) {
      it(`document ${method}`, () => {
        const copy = xml()[method]();
        expect(copy).toBeInstanceOf(Document);
        expect(copy.isXml()).toBeTruthy();
        expect(copy.xpath("//employee")).not.toBeEmpty();
      });

      // BLOCKED: nokogiri-xml-node-parse-in-context
      it.skip(`node ownership after document ${method}`, () => {
        const html = "<html><head></head><body><div>replace me</div></body></html>";
        const doc = pending(Document.parse(html));
        const copy = doc[method]();
        expect(copy.atCss("div")!.document).toBe(copy);

        (copy.atCss("div") as Node & { parse(tags: string): unknown }).parse("<div>replaced</div>");
      });

      it(`document ${method} shallow copy`, () => {
        const doc = Document.parse("<root><child/></root>");
        const copy = doc[method](0);

        expect(doc.atCss("child")).not.toBeNull();
        expect(copy.atCss("child")).toBeNull();
      });
    }

    describe("JRuby-only methods", () => {
      describe("Document.wrap", () => {
        it("does not have the method", () => {
          expect(Document).not.toRespondTo("wrap");
        });
      });

      describe("Document#to_java", () => {
        it("does not have the method", () => {
          expect(new Document()).not.toRespondTo("toJava");
        });
      });
    });

    describe("XML::Document.parse", () => {
      const xmlStrict = () => new ParseOptions(ParseOptions.DEFAULT_XML).norecover();

      it("sets the test up correctly", () => {
        expect(xmlStrict().isStrict()).toBeTruthy();
      });

      describe("read memory", () => {
        const input = "<html><body><div";

        describe("strict parsing", () => {
          it("raises exception on parse error", () => {
            let error!: XmlSyntaxError;
            expect(() => {
              try {
                Document.parse(input, null, null, xmlStrict());
              } catch (e) {
                throw (error = e as XmlSyntaxError);
              }
            }).toThrow(StandardError);
            expect(error.path).toBeNull();
          });

          it("raises exception on parse error with kwargs", () => {
            let error!: XmlSyntaxError;
            expect(() => {
              try {
                Document.parse(input, { options: xmlStrict() });
              } catch (e) {
                throw (error = e as XmlSyntaxError);
              }
            }).toThrow(StandardError);
            expect(error.path).toBeNull();
          });
        });

        describe("default options", () => {
          it("does not raise exception on parse error", () => {
            const doc = Document.parse(input);
            expect(doc.errors.length).toBeGreaterThan(0);
          });
        });
      });

      describe("read io", () => {
        const input = () => new StringIO("<html><body><div");

        describe("strict parsing", () => {
          it("raises exception on parse error", () => {
            expect(() => Document.parse(input(), null, null, xmlStrict())).toThrow(StandardError);
          });

          it("raises exception on parse error with kwargs", () => {
            expect(() => Document.parse(input(), { options: xmlStrict() })).toThrow(StandardError);
          });
        });

        describe("default options", () => {
          it("does not raise exception on parse error", () => {
            const doc = Document.parse(input());
            expect(doc.errors.length).toBeGreaterThan(0);
          });
        });
      });
    });

    describe("subclassing", () => {
      class klass extends Document {
        initializedWith: unknown[];
        initializedCount: number;

        constructor(...args: unknown[]) {
          super(...(args as [string | null]));
          this.initializedWith = args;
          this.initializedCount ??= 0;
          this.initializedCount += 1;
        }
      }

      describe(".new", () => {
        it("returns an instance of the expected class", () => {
          const doc = new klass();
          expect(doc).toBeExactInstanceOf(klass);
        });

        it("calls #initialize exactly once", () => {
          const doc = new klass();
          expect(doc.initializedCount).toBe(1);
        });

        it("passes arguments to #initialize", () => {
          const doc = new klass("1.0", 1);
          expect(doc.initializedWith).toEqual(["1.0", 1]);
        });
      });

      it("#dup returns the expected class", () => {
        const doc = new klass().dup();
        expect(doc).toBeExactInstanceOf(klass);
      });

      it("#clone returns the expected class", () => {
        const doc = new klass().clone();
        expect(doc).toBeExactInstanceOf(klass);
      });

      describe(".parse", () => {
        it("returns an instance of the expected class", () => {
          const doc = klass.parse(STAFF);
          expect(doc).toBeExactInstanceOf(klass);
        });

        it("calls #initialize exactly once", () => {
          const doc = klass.parse(STAFF) as klass;
          expect(doc.initializedCount).toBe(1);
        });

        it("parses the doc", () => {
          const doc = klass.parse(STAFF);
          expect(doc.root!.toString()).toBe(xml().root!.toString());
        });
      });
    });

    describe("#root=", () => {
      it("assigns a root node", () => {
        const doc = new Document();
        const node = doc.createElement("div");
        expect(doc.root).toBeNull();

        doc.root = node;

        expect(doc.root).toEqual(node);
      });

      it("allows removing the root node by setting to nil", () => {
        const doc = xml();
        expect(doc.root).toBeInstanceOf(Node);
        expect((doc.root = null)).toBeNull();
        expect(doc.root).toBeNull();
      });

      it("supports moving nodes across documents", () => {
        const source = Document.parse("<root>foo</root>");
        const target = new Document();
        expect(target.root).toBeNull();
        target.root = source.root;
        expect(target.root!.content).toBe("foo");
      });

      it("raises an exception when assigning a non-element node as the root", () => {
        const doc = Document.parse("<root/>") as Unported;
        const dtd = doc.createInternalSubset("a", null, null);
        dtd.unlink();

        let e!: TypeError;
        expect(() => {
          try {
            doc.root = dtd;
          } catch (error) {
            throw (e = error as TypeError);
          }
        }).toThrow(TypeError);
        expect(e.message).toBe("root must be a Nokogiri::XML::Element");

        expect(doc.root!.name).toBe("root");
      });

      it("raises an exception if passed something besides a Node", () => {
        const doc = Document.parse(
          "<root>\n  <div>one</div>\n  <div>two</div>\n  <div>three</div>\n</root>\n",
        );
        const nodeSet = doc.css("div");
        expect(nodeSet).toBeInstanceOf(NodeSet);
        let e!: ArgumentError;
        expect(() => {
          try {
            doc.root = nodeSet as never;
          } catch (error) {
            throw (e = error as ArgumentError);
          }
        }).toThrow(ArgumentError);
        expect(e.message).toBe("expected Nokogiri::XML::Node but received Nokogiri::XML::NodeSet");
      });
    });

    describe("#path", () => {
      it("should return '/'", () => {
        const xml = "<root></root>\n";

        const doc = Document.parse(xml);
        expect(doc.path).toBe("/");
        expect(doc.atXpath(doc.path)).toEqual(doc);
      });
    });
  });
});
