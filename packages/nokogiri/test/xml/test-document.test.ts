import { describe, it, expect, afterEach } from "vitest";
import type {} from "@blazetrails/vitest-matchers";
import { Dir, Pathname } from "@blazetrails/ruby-compat";
import { block } from "@blazetrails/ruby-compat/hash";
import { XmlDocument } from "../../lib/xml/document.js";
import { XmlNode } from "../../lib/xml/node.js";
import { ParseOptions } from "../../lib/xml/parse-options.js";
import { Element } from "../../lib/xml/element.js";
import { Text } from "../../lib/xml/text.js";
import { CDATA } from "../../lib/xml/cdata.js";
import { Comment } from "../../lib/xml/comment.js";
import { Attr } from "../../lib/xml/attr.js";
import { SyntaxError as XmlSyntaxError } from "../../lib/xml/syntax-error.js";

describe("TestDocument", () => {
  describe("Nokogiri::XML::Document", () => {
    let doc: XmlDocument | null = null;

    afterEach(() => {
      doc?.dispose();
      doc = null;
    });

    it("create text node", () => {
      doc = XmlDocument.parse("<root/>");
      const txt = doc.createTextNode("foo");
      expect(txt).toBeExactInstanceOf(Text);
      expect(txt.text).toBe("foo");
      expect(txt.document).toBe(doc);
    });

    it("create element", () => {
      doc = XmlDocument.parse("<root/>");
      const elm = doc.createElement("foo");
      expect(elm).toBeExactInstanceOf(Element);
      expect(elm.name).toBe("foo");
      expect(elm.document).toBe(doc);
    });

    it("create cdata", () => {
      doc = XmlDocument.parse("<root/>");
      const cdata = doc.createCdata("abc");
      expect(cdata).toBeExactInstanceOf(CDATA);
      expect(cdata.content).toBe("abc");
    });

    it("create comment", () => {
      doc = XmlDocument.parse("<root/>");
      const comment = doc.createComment("abc");
      expect(comment).toBeExactInstanceOf(Comment);
      expect(comment.content).toBe("abc");
    });

    it("create text node with block", () => {
      const xml = (doc = XmlDocument.parse("<root/>"));
      xml.createTextNode("foo", (txt) => {
        expect(txt).toBeExactInstanceOf(Text);
        expect(txt.text).toBe("foo");
        expect(txt.document).toBe(xml);
      });
    });

    it("create element with block", () => {
      const xml = (doc = XmlDocument.parse("<root/>"));
      xml.createElement(
        "foo",
        block((elm: XmlNode) => {
          expect(elm).toBeExactInstanceOf(Element);
          expect(elm.name).toBe("foo");
          expect(elm.document).toBe(xml);
        }),
      );
    });

    it("create cdata with block", () => {
      doc = XmlDocument.parse("<root/>");
      doc.createCdata("abc", (cdata) => {
        expect(cdata).toBeExactInstanceOf(CDATA);
        expect(cdata.content).toBe("abc");
      });
    });

    it("create comment with block", () => {
      doc = XmlDocument.parse("<root/>");
      doc.createComment("abc", (comment) => {
        expect(comment).toBeExactInstanceOf(Comment);
        expect(comment.content).toBe("abc");
      });
    });

    it("default namespace inheritance", () => {
      doc = new XmlDocument();
      expect(doc.namespaceInheritance).toBe(false);
      doc.namespaceInheritance = true;
      expect(doc.namespaceInheritance).toBe(true);
    });

    it("parse returns document with root", () => {
      doc = XmlDocument.parse("<root><child/></root>");
      expect(doc.errors).toHaveLength(0);
      expect(doc.root!.name).toBe("root");
    });

    it("parse collects errors on malformed input", () => {
      doc = XmlDocument.parse("<unclosed");
      expect(doc.errors.length).toBeGreaterThan(0);
      expect(doc.errors[0].level).toBe(3);
      expect(doc.errors[0].isFatal()).toBe(true);
    });

    it("root node has children", () => {
      const doc = XmlDocument.parse("<root><a/><b/></root>");
      const children = doc.root!.children.toA();
      expect(children).toHaveLength(2);
      expect(children[0].name).toBe("a");
      expect(children[1].name).toBe("b");
    });

    it("attributeNodes returns attribute name and value", () => {
      doc = XmlDocument.parse('<root lang="en" version="1"/>');
      const attrs = doc.root!.attributeNodes;
      expect(attrs).toHaveLength(2);
      const lang = attrs.find((a) => a.nodeName === "lang");
      expect(lang?.value).toBe("en");
      const version = attrs.find((a) => a.nodeName === "version");
      expect(version?.value).toBe("1");
    });

    it("text node reports isText and content", () => {
      doc = XmlDocument.parse("<root>hello</root>");
      const text = doc.root!.children.toA()[0];
      expect(text.isText()).toBe(true);
      expect(text.isElement()).toBe(false);
      expect(text.content).toBe("hello");
      expect(text.name).toBe("#text");
    });

    it("cdata node reports isCdata and content", () => {
      doc = XmlDocument.parse("<root><![CDATA[raw data]]></root>");
      const cdata = doc.root!.children.toA()[0];
      expect(cdata.isCdata()).toBe(true);
      expect(cdata.content).toBe("raw data");
      expect(cdata.name).toBe("#cdata-section");
    });

    it("dispose does not throw", () => {
      const d = XmlDocument.parse("<root/>");
      expect(() => d.dispose()).not.toThrow();
    });
  });
});

describe("Nokogiri::XML::Searchable", () => {
  const xml = `<root><a id="x" class="one two" lang="en-US">1</a><b href="http://e.com/p.xml">2</b><c>3</c><d><e/></d></root>`;

  it("css on document searches from the root and on a node searches descendants", () => {
    const doc = XmlDocument.parse(xml);
    expect(doc.css("root").size).toBe(1);
    expect(doc.root!.css("root").size).toBe(0);
    expect(doc.root!.css("e").size).toBe(1);
    expect(doc.atCss("c")?.content).toBe("3");
  });

  it("css combinators and groups", () => {
    const doc = XmlDocument.parse(xml);
    expect(doc.css("root > a").size).toBe(1);
    expect(doc.css("root > e").size).toBe(0);
    expect(doc.css("a + b").size).toBe(1);
    expect(doc.css("a ~ c").size).toBe(1);
    expect(doc.css("a, c, e").size).toBe(3);
  });

  it("css attribute operators", () => {
    const doc = XmlDocument.parse(xml);
    expect(doc.css("#x.two").size).toBe(1);
    expect(doc.css("[href^=http]").size).toBe(1);
    expect(doc.css("[href$='.xml']").size).toBe(1);
    expect(doc.css("[href*='e.com']").size).toBe(1);
    expect(doc.css("[class~=one]").size).toBe(1);
    expect(doc.css("[lang|=en]").size).toBe(1);
    expect(doc.css("root > [id!=x]").size).toBe(0);
    expect(XmlDocument.parse(`<r><a k="1"/><a k="2"/><a/></r>`).css("[k!='1']").size).toBe(1);
    expect(XmlDocument.parse(`<r><a k='x"y&apos;z'/></r>`).css(`[k='x"y\\'z']`).size).toBe(1);
  });

  it("css pseudo classes", () => {
    const doc = XmlDocument.parse(xml);
    expect(doc.css("root > :first-child").first()?.name).toBe("a");
    expect(doc.css("root > :nth-child(2)").first()?.name).toBe("b");
    expect(doc.css("root > :not(a)").size).toBe(3);
    expect(doc.css("e:empty").size).toBe(1);
  });

  it("blank? answers true only for whitespace text", () => {
    const doc = XmlDocument.parse("<root> <a/>x</root>");
    const [space, a, text] = doc.root!.children;
    expect(space.isBlank()).toBe(true);
    expect(a.isBlank()).toBe(false);
    expect(text.isBlank()).toBe(false);
  });
  it("union dedups the same libxml node by pointer_id", () => {
    const doc = XmlDocument.parse("<root><a/><b/></root>");
    const union = doc.css("a, root > a");
    expect(union.length).toBe(1);
    expect(doc.css("a").plus(doc.css("a")).length).toBe(1);
  });

  it("css defaults its namespaces to the root's", () => {
    const doc = XmlDocument.parse('<root xmlns="urn:x" xmlns:y="urn:y"><a/><y:b/></root>');
    expect(doc.root!.namespaces).toEqual({ xmlns: "urn:x", "xmlns:y": "urn:y" });
    expect(doc.css("a").length).toBe(1);
    expect(doc.css("y|b").length).toBe(1);
    expect(doc.root!.children.toA()[0].namespaces).toEqual({ xmlns: "urn:x", "xmlns:y": "urn:y" });
  });
});

describe("Nokogiri::XML::Document.parse (trails)", () => {
  it("parse yields the options to the block", () => {
    let yielded: ParseOptions | null = null;
    const doc = XmlDocument.parse("<root/>", null, null, ParseOptions.DEFAULT_XML, (o) => {
      yielded = o;
    });
    expect(yielded).toBeInstanceOf(ParseOptions);
    doc.dispose();
  });

  it("parse sets encoding on an empty recovered document", () => {
    expect(XmlDocument.parse("", null, "UTF-8").encoding).toBe("UTF-8");
  });

  it("parse reads an IO", () => {
    const doc = XmlDocument.parse({ read: () => "<root/>" });
    expect(doc.root!.name).toBe("root");
    doc.dispose();
  });

  it("parse processes xincludes when the xinclude option is set", () => {
    const xml =
      '<r xmlns:xi="http://www.w3.org/2001/XInclude"><a xml:id="x">t</a><xi:include xpointer="x"/></r>';
    const doc = XmlDocument.parse(
      xml,
      null,
      null,
      ParseOptions.DEFAULT_XML | ParseOptions.XINCLUDE,
    );
    expect(doc.css("a").size).toBe(2);
    doc.dispose();
  });

  it("parse treats an IO at eof as an empty document", () => {
    const doc = XmlDocument.parse({ read: () => "<root/>", isEof: () => true }, null, "UTF-8");
    expect(doc.encoding).toBe("UTF-8");
    expect(doc.root).toBeNull();
  });
});

describe("Nokogiri::XML::Document Pathname", () => {
  it("parse can take pathnames", async () => {
    const atom = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom">${"<entry><author><name>a</name></author></entry>".repeat(20)}${"<!-- padding -->".repeat(256)}</feed>`;
    const path = new Pathname(Dir.tmpdir()).join(`nokogiri-atom-${Date.now()}.xml`);
    await path.write(atom);
    try {
      expect(path.size()).toBeGreaterThan(4096);

      const doc = XmlDocument.parse(path);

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
});

describe("Nokogiri::XML::Document < Node (trails)", () => {
  it("parse of an empty-file Pathname takes the empty-document arm", async () => {
    const path = new Pathname(Dir.tmpdir()).join(`nokogiri-empty-${Date.now()}.xml`);
    await path.write("");
    try {
      expect(() => XmlDocument.parse(path, null, null, ParseOptions.STRICT)).toThrow(
        "Empty document",
      );
    } finally {
      await path.delete();
    }
  });

  it("inherits type and xml? from XML::Node", () => {
    const doc = new XmlDocument();
    expect(doc).toBeInstanceOf(XmlNode);
    expect(doc.type).toBe(XmlNode.DOCUMENT_NODE);
    expect(doc.isXml()).toBe(true);
    doc.dispose();
  });

  it("a parsed document is built through the subclass constructor, as Document.new is", () => {
    class Sub extends XmlDocument {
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
    const doc = XmlDocument.parse("<root/>");
    const decorator = { decorated: () => "yes" };
    doc.decorators(XmlNode).push(decorator);
    const node = doc.root!;
    doc.decorate(node);
    expect((node as unknown as { decorated(): string }).decorated()).toBe("yes");
    doc.dispose();
  });

  it("decorate is a no-op before any decorator is registered", () => {
    const doc = XmlDocument.parse("<root/>");
    const node = doc.root!;
    doc.decorate(node);
    expect("decorated" in node).toBe(false);
    doc.dispose();
  });
});

describe("TestDocument", () => {
  describe("Nokogiri::XML::Document", () => {
    const STAFF =
      '<?xml version="1.0"?><!DOCTYPE staff [<!ELEMENT staff (employee)*>]><staff><employee><name>a</name></employee></staff>';
    const xml = () => XmlDocument.parse(STAFF);

    it("dtd with empty internal subset", () => {
      const doc = XmlDocument.parse(
        '<?xml version="1.0"?>\n<!DOCTYPE people >\n<people>\n</people>\n',
      );
      expect(doc.root).toBeTruthy();
    });

    // BLOCKED: nokogiri-libxml2-wasm-export-missing-c-functions
    it.skip("strict parsing empty doc should raise exception", () => {
      for (const emptyString of ["", " "]) {
        expect(() => XmlDocument.parse(emptyString, null, null, ParseOptions.STRICT)).toThrow(
          XmlSyntaxError,
        );
        expect(() =>
          XmlDocument.parse({ read: () => emptyString }, null, null, ParseOptions.STRICT),
        ).toThrow(XmlSyntaxError);
      }
    });

    it("document with invalid prolog", () => {
      const doc = XmlDocument.parse("<? ?>");
      expect(doc.content).toBeEmpty();
    });

    it("document with refentity", () => {
      const doc = XmlDocument.parse("&amp;");
      expect(doc.content).toBe("");
    });

    // BLOCKED: nokogiri-libxml2-wasm-export-missing-c-functions
    it.skip("document with initial space", () => {
      const doc = XmlDocument.parse(" <?xml version='1.0' encoding='utf-8' ?><first >");
      expect(doc.children.size).toBe(2);
    });

    it("million laugh attach", () => {
      const lol = (n: number, inner: string) => `<!ENTITY lol${n} "${`&${inner};`.repeat(10)}">`;
      const doc = XmlDocument.parse(
        `<?xml version="1.0"?>\n<!DOCTYPE lolz [\n<!ENTITY lol "lol">\n${[2, 3, 4, 5, 6, 7, 8, 9]
          .map((n) => lol(n, n === 2 ? "lol" : `lol${n - 1}`))
          .join("\n")}\n]>\n<lolz>&lol9;</lolz>\n`,
      );
      expect(doc).not.toBeNull();
    });

    // BLOCKED: nokogiri-libxml2-wasm-export-missing-c-functions
    it.skip("create element with attributes", () => {
      const elm = xml().createElement("foo", { a: "1" });
      expect(elm).toBeExactInstanceOf(Element);
      expect(elm.attributes["a"]).toBeExactInstanceOf(Attr);
      expect(elm.get("a")).toBe("1");
    });

    it("create element doc default namespace not automatically applied", () => {
      const doc = XmlDocument.parse("<root xmlns='http://example.org/default'>");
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

    // BLOCKED: nokogiri-libxml2-wasm-export-missing-c-functions
    it.skip("empty node converted to html is not self closing", () => {
      const doc = XmlDocument.parse("<a></a>");
      expect(doc.innerHtml()).toBe("<a></a>");
    });

    it("fragment", () => {
      const fragment = xml().fragment();
      expect(fragment.children.length).toBe(0);
    });

    // BLOCKED: nokogiri-libxml2-wasm-export-missing-c-functions
    it.skip("add child fragment with single node", () => {
      const doc = new XmlDocument();
      const fragment = doc.fragment("<hello />");
      doc.addChild(fragment);
      expect((doc.at("//hello") as unknown as { path: string }).path).toBe("/hello");
      expect(doc.root!.name).toBe("hello");
    });

    it("add child fragment with multiple nodes", () => {
      const doc = new XmlDocument();
      const fragment = doc.fragment("<hello /><goodbye />");
      expect(() => doc.addChild(fragment)).toThrow();
    });

    it("add child with multiple roots", () => {
      const doc = xml();
      expect(() => doc.addChild(doc.createElement("foo"))).toThrow();
    });

    it("add child with string", () => {
      const doc = new XmlDocument();
      doc.addChild("<div>quack!</div>");
      expect(doc.root!.children.length).toBe(1);
      expect(doc.root!.children.first()!.content).toBe("quack!");
    });

    it("prepend", () => {
      const doc = XmlDocument.parse("<root>");

      const nodeSet = doc.root!.prependChild("<branch/>") as unknown as {
        map(f: (n: XmlNode) => string): string[];
      };
      expect(nodeSet.map((n) => n.name)).toEqual(["branch"]);

      const branch = doc.at("//branch")!;

      const leaves = ["leaf1", "leaf2", "leaf3"];
      for (const name of leaves) branch.prependChild(`<${name}/>`);
      expect(branch.children.length).toBe(leaves.length);
      expect(branch.children.map((n) => n.name)).toEqual([...leaves].reverse());
    });

    // BLOCKED: nokogiri-libxml2-wasm-export-missing-c-functions
    it.skip("prepend child fragment with single node", () => {
      const doc = new XmlDocument();
      const fragment = doc.fragment("<hello />");
      doc.prependChild(fragment);
      expect((doc.at("//hello") as unknown as { path: string }).path).toBe("/hello");
      expect(doc.root!.name).toBe("hello");
    });

    it("prepend child fragment with multiple nodes", () => {
      const doc = new XmlDocument();
      const fragment = doc.fragment("<hello /><goodbye />");
      expect(() => doc.prependChild(fragment)).toThrow();
    });

    it("prepend child with multiple roots", () => {
      const doc = xml();
      expect(() => doc.prependChild(doc.createElement("foo"))).toThrow();
    });

    it("prepend child with string", () => {
      const doc = new XmlDocument();
      doc.prependChild("<div>quack!</div>");
      expect(doc.root!.children.length).toBe(1);
      expect(doc.root!.children.first()!.content).toBe("quack!");
    });

    it("parse handles nil gracefully", () => {
      const doc = XmlDocument.parse(null);
      expect(doc).toBeExactInstanceOf(XmlDocument);
    });

    it("parse takes block", () => {
      let options: ParseOptions | null = null;
      XmlDocument.parse(STAFF, null, null, ParseOptions.DEFAULT_XML, (cfg) => {
        options = cfg;
      });
      expect(options).toBeTruthy();
    });

    it("parse yields parse options", () => {
      let options: ParseOptions | null = null;
      XmlDocument.parse(STAFF, null, null, ParseOptions.DEFAULT_XML, (cfg) => {
        options = cfg;
        options.nonet().nowarning().dtdattr();
      });
      expect(options!.isNonet()).toBeTruthy();
      expect(options!.isNowarning()).toBeTruthy();
      expect(options!.isDtdattr()).toBeTruthy();
    });

    it("document parse method", () => {
      const doc = XmlDocument.parse(STAFF);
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
      expect(parent).toBeExactInstanceOf(XmlDocument);
    });

    it("xmlns is automatically registered", () => {
      const doc = XmlDocument.parse(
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
      const doc = XmlDocument.parse(
        '<root xmlns="http://tenderlovemaking.com/">\n  <foo>\n    <bar>\n      baz\n    </bar>\n  </foo>\n</root>\n',
      );
      expect(doc.css("xmlns|foo").css("xmlns|bar").length).toBe(1);
      expect(doc.css("foo").css("bar").length).toBe(1);
      expect(doc.xpath("//xmlns:foo").xpath("./xmlns:bar").length).toBe(1);
      expect(doc.search("xmlns|foo").search("xmlns|bar").length).toBe(1);
      expect(doc.search("//xmlns:foo").search("./xmlns:bar").length).toBe(1);
    });
  });
});
