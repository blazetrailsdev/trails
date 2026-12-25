import { beforeEach, describe, expect, it } from "vitest";
import type {} from "@blazetrails/vitest-matchers";
import { File } from "@blazetrails/ruby-compat";
import { Nokogiri, XML } from "../../lib/index.js";

const XML_FILE = "vendor/nokogiri/v1.19.7/test/files/staff.xml";

const { Comment, Document, DocumentFragment, Node, NodeSet, ParseOptions } = XML;

type XmlDocument = InstanceType<typeof Document>;
type XmlNode = InstanceType<typeof Node>;
type Options = InstanceType<typeof ParseOptions>;
type Unported = XmlNode & { child: XmlNode; parse(input: string): InstanceType<typeof NodeSet> };

const utilDecorate = (document: XmlDocument, decoratorModule: object) => {
  document.decorators(Node).push(decoratorModule);
  document.decorators(NodeSet).push(decoratorModule);
  document.decorateBang();
};

describe("TestDocumentFragment", () => {
  describe("Nokogiri::XML::DocumentFragment", () => {
    let xml: XmlDocument;

    beforeEach(() => {
      xml = XML.parse(File.read(XML_FILE), XML_FILE);
    });

    it("replace text node", () => {
      const html = "foo";
      const doc = DocumentFragment.parse(html);
      doc.children.at(0)!.replace("bar");
      expect(doc.children.at(0)!.content).toBe("bar");
    });

    // BLOCKED: nokogiri-xml-node-parse-in-context
    it.skip("fragment is relative", () => {
      const doc = Nokogiri.XML('<root><a xmlns="blah" /></root>');
      const ctx = (doc.root as Unported).child;
      const fragment = new DocumentFragment(doc, "<hello />", ctx) as unknown as Unported;
      const hello = fragment.child;

      expect(hello.name).toBe("hello");
      expect(hello.namespace).toEqualRuby((doc.root as Unported).child.namespace);
    });

    // BLOCKED: nokogiri-xml-node-parse-in-context
    it.skip("node fragment is relative", () => {
      const doc = Nokogiri.XML('<root><a xmlns="blah" /></root>');
      expect((doc.root as Unported).child).toBeTruthy();
      const fragment = (doc.root as Unported).child.fragment("<hello />") as unknown as Unported;
      const hello = fragment.child;

      expect(hello.name).toBe("hello");
      expect(hello.namespace).toEqualRuby((doc.root as Unported).child.namespace);
    });

    it("new", () => {
      expect(new DocumentFragment(xml)).toBeTruthy();
    });

    it("fragment should have document", () => {
      const fragment = new DocumentFragment(xml);
      expect(fragment.document).toBe(xml);
    });

    it("name", () => {
      const fragment = new DocumentFragment(xml);
      expect(fragment.name).toBe("#document-fragment");
    });

    it("static method", () => {
      const fragment = DocumentFragment.parse("<div>a</div>");
      expect(fragment).toBeExactInstanceOf(DocumentFragment);
    });

    it("static method with namespaces", () => {
      const fragment = DocumentFragment.parse("<o:div>a</o:div>");
      expect(fragment).toBeExactInstanceOf(DocumentFragment);
    });

    it("unparented text node parse", () => {
      expect(() => {
        const fragment = DocumentFragment.parse("foo");
        fragment.children.after("<bar/>");
      }).not.toThrow();
    });

    it("xml fragment", () => {
      const fragment = XML.fragment("<div>a</div>");
      expect(fragment.toString()).toBe("<div>a</div>");
    });

    it("xml fragment has multiple toplevel children", () => {
      const doc = "<div>b</div><div>e</div>";
      const fragment = new Document().fragment(doc);
      expect(fragment.toString()).toBe("<div>b</div><div>e</div>");
    });

    it("xml fragment has outer text", () => {
      let doc = "a<div>b</div>";
      let fragment = new Document().fragment(doc);
      expect(fragment.toString()).toBe("a<div>b</div>");

      doc = "<div>b</div>c";
      fragment = new Document().fragment(doc);
      expect(fragment.toString()).toBe("<div>b</div>c");
    });

    it("xml fragment case sensitivity", () => {
      const doc = "<crazyDiv>b</crazyDiv>";
      const fragment = new Document().fragment(doc);
      expect(fragment.toString()).toBe("<crazyDiv>b</crazyDiv>");
    });

    it("xml fragment with leading whitespace", () => {
      const doc = "     <div>b</div>  ";
      const fragment = new Document().fragment(doc);
      expect(fragment.toString()).toBe("     <div>b</div>  ");
    });

    it("xml fragment with leading whitespace and newline", () => {
      const doc = "     \n<div>b</div>  ";
      const fragment = new Document().fragment(doc);
      expect(fragment.toString()).toBe("     \n<div>b</div>  ");
    });

    it("fragment children search", () => {
      const fragment = new Document().fragment('<div><p id="content">hi</p></div>');
      const expected = fragment.children.xpath(".//p");
      expect(expected.length).toBe(1);

      const css = fragment.children.css("p");
      const searchCss = fragment.children.search("p");
      const searchXpath = fragment.children.search(".//p");
      expect(css.toA()).toEqual(expected.toA());
      expect(searchCss.toA()).toEqual(expected.toA());
      expect(searchXpath.toA()).toEqual(expected.toA());
    });

    it("fragment css search with whitespace and node removal", () => {
      const fragment = DocumentFragment.parse(
        '  <p id="content">hi</p> x <!--y--> <p>another paragraph</p>\n',
      );
      const children = fragment.css("p");
      expect(children.length).toBe(2);
      children.first()!.remove();
      expect(fragment.xpath(".//p | self::p").length).toBe(1);
      expect(fragment.css("p").length).toBe(1);
    });

    it("fragment search three ways", () => {
      const frag = new Document().fragment('<p id="content">foo</p><p id="content">bar</p>');
      const expected = frag.xpath('./*[@id = "content"]');
      expect(expected.length).toBe(2);

      for (const [method, query] of [
        ["css", "#content"],
        ["search", "#content"],
        ["search", "./*[@id = 'content']"],
      ] as const) {
        const result = frag[method](query);
        expect(
          result.toA(),
          `fragment search with :${method} using '${query}' expected '${expected}' got '${result}'`,
        ).toEqual(expected.toA());
      }
    });

    it("search direct children of fragment", () => {
      const xml =
        '<div class="section header" id="1">\n  <div class="subsection header">sub 1</div>\n  <div class="subsection header">sub 2</div>\n</div>\n<div class="section header" id="2">\n  <div class="subsection header">sub 3</div>\n  <div class="subsection header">sub 4</div>\n</div>\n';
      const fragment = XML.fragment(xml);
      const result = fragment.greaterThan("div.header");
      expect(result.length).toBe(2);
      expect(result.map((n) => n.get("id"))).toEqual(["1", "2"]);

      expect(fragment.greaterThan(".no-such-match")).toHaveLength(0);
    });

    it("fragment search with multiple queries", () => {
      const xml =
        '<thing>\n  <div class="title">important thing</div>\n</thing>\n<thing>\n  <div class="content">stuff</div>\n</thing>\n<thing>\n  <p class="blah">more stuff</div>\n</thing>\n';
      const fragment = XML.fragment(xml);
      expect(fragment).toBeInstanceOf(DocumentFragment);

      expect(fragment.xpath(".//div", ".//p").length).toBe(3);
      expect(fragment.css(".title", ".content", "p").length).toBe(3);
      expect(fragment.search(".//div", "p.blah").length).toBe(3);
    });

    it("fragment without a namespace does not get a namespace", () => {
      const doc = Nokogiri.XML(
        '<root xmlns="http://tenderlovemaking.com/" xmlns:foo="http://flavorjon.es/" xmlns:bar="http://google.com/">\n  <foo:existing></foo:existing>\n</root>\n',
      );
      const frag = doc.fragment("<newnode></newnode>");
      expect(frag.namespace).toBeNull();
    });

    // BLOCKED: nokogiri-xml-node-parse-in-context
    it.skip("fragment namespace resolves against document root", () => {
      const doc = Nokogiri.XML(
        '<root xmlns:foo="http://flavorjon.es/" xmlns:bar="http://google.com/">\n  <foo:existing></foo:existing>\n</root>\n',
      );
      const ns = doc.root!.namespaceDefinitions.find((x) => x.prefix === "bar");

      const frag = doc.fragment("<bar:newnode></bar:newnode>");
      expect(frag.children.first()!.namespace).toBeTruthy();
      expect(frag.children.first()!.namespace).toEqualRuby(ns);
    });

    it("fragment invalid namespace is silently ignored", () => {
      const doc = Nokogiri.XML(
        '<root xmlns:foo="http://flavorjon.es/" xmlns:bar="http://google.com/">\n  <foo:existing></foo:existing>\n</root>\n',
      );
      const frag = doc.fragment("<baz:newnode></baz:newnode>");
      expect(frag.children.first()!.namespace).toBeNull();
    });

    it("decorator is applied", () => {
      const x = { awesomeBang() {} };
      utilDecorate(xml, x);
      const fragment = new DocumentFragment(xml, "<div>a</div><div>b</div>");

      const nodeSet = fragment.css("div");
      expect(nodeSet).toBeTruthy();
      expect(nodeSet).toRespondTo("awesomeBang");
      nodeSet.each((node) => {
        expect(node, node.constructor.name).toRespondTo("awesomeBang");
      });
      expect(fragment.children, fragment.children.constructor.name).toRespondTo("awesomeBang");
    });

    it("decorator is applied to empty set", () => {
      const x = { awesomeBang() {} };
      utilDecorate(xml, x);
      const fragment = new DocumentFragment(xml, "");
      expect(fragment.children, fragment.children.constructor.name).toRespondTo("awesomeBang");
    });

    // BLOCKED: nokogiri-xml-comment-and-cdata-native-new
    it.skip("add node to doc fragment segfault", () => {
      const frag = new DocumentFragment(xml, "<p>hello world</p>");
      expect(() => new Comment(frag as never, "moo")).not.toThrow();
    });

    it("issue 1077 parsing of frozen strings", () => {
      const input =
        '<?xml version="1.0" encoding="utf-8"?>\n<library>\n  <book title="I like turtles"/>\n</library>\n';

      expect(() => DocumentFragment.parse(input)).not.toThrow();
    });

    it("dup should exist in a new document", () => {
      const original = DocumentFragment.parse("<div><p>hello</p></div>");
      const duplicate = original.dup();
      expect(duplicate.document).not.toEqualRuby(original.document);
    });

    it("dup should create an xml document fragment", () => {
      const original = DocumentFragment.parse("<div><p>hello</p></div>");
      const duplicate = original.dup();
      expect(duplicate).toBeExactInstanceOf(DocumentFragment);
    });

    it("dup creates tree with identical structure", () => {
      const original = DocumentFragment.parse("<div><p>hello</p></div>");
      const duplicate = original.dup();
      expect(duplicate.toHtml()).toBe(original.toHtml());
    });

    it("dup creates tree with identical structure stress", () => {
      const original = DocumentFragment.parse("<div><p>hello</p></div>");
      const duplicate = original.dup();

      for (let i = 0; i < 100; i++) duplicate.toHtml();

      expect(duplicate.toHtml()).toBe(original.toHtml());
    });

    it("dup creates mutable tree", () => {
      const original = DocumentFragment.parse("<div><p>hello</p></div>");
      const duplicate = original.dup();
      duplicate.atCss("div")!.addChild("<b>hello there</b>");
      expect(original.atCss("b")).toBeNull();
      expect(duplicate.atCss("b")).not.toBeNull();
    });

    // BLOCKED: nokogiri-xml-node-parse-in-context
    it.skip("in context fragment parsing recovery", () => {
      const contextXml = "<root xmlns:n='https://example.com/foo'></root>";
      const contextDoc = Document.parse(contextXml);
      const invalidXmlFragment = "<n:a><b></n:a>";
      const fragment = (contextDoc.root as Unported).parse(invalidXmlFragment);

      expect(fragment.first()!.name).toBe("a");
      expect(fragment.first()!.namespace!.prefix).toBe("n");
      expect(fragment.first()!.namespace!.href).toBe("https://example.com/foo");
    });

    // BLOCKED: nokogiri-xml-node-parse-in-context
    it.skip("for libxml in context fragment parsing bug workaround", () => {
      const fragment = XML.fragment("<div></div>");
      const parent = fragment.children.first() as unknown as Unported;
      const child = parent.parse("<h1></h1>").first()!;
      parent.addChild(child);
    });

    it("for libxml in context memory badness when encountering encoding errors", () => {
      const html =
        '<html>\n  <head>\n    <meta http-equiv="Content-Type" content="text/html; charset=shizzle" />\n  </head>\n  <body>\n    <div>Foo</div>\n  </body>\n</html>\n';
      const doc = Nokogiri.HTML4(html);
      doc.atCss("div")!.replace("Bar");
    });

    describe("parse options", () => {
      let xmlDefault: Options, xmlStrict: Options;
      const input = "<a>foo</a";

      beforeEach(() => {
        xmlDefault = new ParseOptions(ParseOptions.DEFAULT_XML);
        xmlStrict = new ParseOptions(ParseOptions.DEFAULT_XML).norecover();
      });

      it("sets the test up correctly", () => {
        expect(xmlStrict.isStrict()).toBeTruthy();
      });

      describe("XML.fragment", () => {
        it("has sane defaults", () => {
          const frag = XML.fragment(input);
          expect(frag.toHtml()).toBe("<a>foo</a>");
          expect(frag.errors).not.toHaveLength(0);
        });

        it("accepts options", () => {
          const frag = XML.fragment(input, xmlDefault);
          expect(frag.toHtml()).toBe("<a>foo</a>");
          expect(frag.errors).not.toHaveLength(0);

          expect(() => XML.fragment(input, xmlStrict)).toThrow(Nokogiri.SyntaxError);
        });

        it("accepts kwargs", () => {
          const frag = XML.fragment(input, { options: xmlDefault });
          expect(frag.toHtml()).toBe("<a>foo</a>");
          expect(frag.errors).not.toHaveLength(0);

          expect(() => XML.fragment(input, { options: xmlStrict })).toThrow(Nokogiri.SyntaxError);
        });

        it("takes a config block", () => {
          let defaultConfig: Options | null = null;
          XML.fragment(input, undefined, (config) => {
            defaultConfig = config;
          });
          expect(defaultConfig!.isStrict()).toBeFalsy();

          expect(() => XML.fragment(input, undefined, (o) => o.norecover())).toThrow(
            Nokogiri.SyntaxError,
          );
        });
      });

      describe("XML::DocumentFragment.parse", () => {
        it("has sane defaults", () => {
          const frag = DocumentFragment.parse(input);
          expect(frag.toHtml()).toBe("<a>foo</a>");
          expect(frag.errors).not.toHaveLength(0);
        });

        it("accepts options", () => {
          const frag = DocumentFragment.parse(input, xmlDefault);
          expect(frag.toHtml()).toBe("<a>foo</a>");
          expect(frag.errors).not.toHaveLength(0);

          expect(() => DocumentFragment.parse(input, xmlStrict)).toThrow(Nokogiri.SyntaxError);
        });

        it("accepts kwargs", () => {
          const frag = DocumentFragment.parse(input, { options: xmlDefault });
          expect(frag.toHtml()).toBe("<a>foo</a>");
          expect(frag.errors).not.toHaveLength(0);

          expect(() => DocumentFragment.parse(input, { options: xmlStrict })).toThrow(
            Nokogiri.SyntaxError,
          );
        });

        it("takes a config block", () => {
          let defaultConfig: Options | null = null;
          DocumentFragment.parse(input, undefined, (config) => {
            defaultConfig = config;
          });
          expect(defaultConfig!.isStrict()).toBeFalsy();

          expect(() => DocumentFragment.parse(input, undefined, (o) => o.norecover())).toThrow(
            Nokogiri.SyntaxError,
          );
        });
      });

      describe("XML::DocumentFragment.new", () => {
        describe("without a context node", () => {
          it("has sane defaults", () => {
            const frag = new DocumentFragment(new Document(), input);
            expect(frag.toHtml()).toBe("<a>foo</a>");
            expect(frag.errors).not.toHaveLength(0);
          });

          it("accepts options", () => {
            const frag = new DocumentFragment(new Document(), input, null, xmlDefault);
            expect(frag.toHtml()).toBe("<a>foo</a>");
            expect(frag.errors).not.toHaveLength(0);

            expect(() => new DocumentFragment(new Document(), input, null, xmlStrict)).toThrow(
              Nokogiri.SyntaxError,
            );
          });

          it("accepts options as kwargs", () => {
            const frag = new DocumentFragment(new Document(), input, { options: xmlDefault });
            expect(frag.toHtml()).toBe("<a>foo</a>");
            expect(frag.errors).not.toHaveLength(0);

            expect(
              () => new DocumentFragment(new Document(), input, { options: xmlStrict }),
            ).toThrow(Nokogiri.SyntaxError);
          });

          it("takes a config block", () => {
            let defaultConfig: Options | null = null;
            new DocumentFragment(new Document(), input, undefined, undefined, (config) => {
              defaultConfig = config;
            });
            expect(defaultConfig!.isStrict()).toBeFalsy();

            expect(
              () =>
                new DocumentFragment(new Document(), input, undefined, undefined, (o) =>
                  o.norecover(),
                ),
            ).toThrow(Nokogiri.SyntaxError);
          });
        });

        describe("with a context node", () => {
          let document: XmlDocument;
          let contextNode: XmlNode | null;

          beforeEach(() => {
            document = Document.parse("<context></context>");
            contextNode = document.atCss("context");
          });

          // BLOCKED: nokogiri-xml-node-parse-in-context
          it.skip("has sane defaults", () => {
            const frag = new DocumentFragment(document, input, contextNode);
            expect(frag.toHtml()).toBe("<a>foo</a>");
            expect(frag.errors).not.toHaveLength(0);
          });

          // BLOCKED: nokogiri-xml-node-parse-in-context
          it.skip("accepts options", () => {
            const frag = new DocumentFragment(document, input, contextNode, xmlDefault);
            expect(frag.toHtml()).toBe("<a>foo</a>");
            expect(frag.errors).not.toHaveLength(0);

            expect(() => new DocumentFragment(document, input, contextNode, xmlStrict)).toThrow(
              Nokogiri.SyntaxError,
            );
          });

          it("takes a config block", () => {
            let defaultConfig: Options | null = null;
            new DocumentFragment(document, input, contextNode, undefined, (config) => {
              defaultConfig = config;
            });
            expect(defaultConfig!.isStrict()).toBeFalsy();

            expect(
              () =>
                new DocumentFragment(document, input, contextNode, undefined, (o) => o.norecover()),
            ).toThrow(Nokogiri.SyntaxError);
          });
        });
      });
    });

    describe("subclassing", () => {
      class Klass extends DocumentFragment {
        initializedWith: unknown[];
        initializedCount = 0;

        constructor(...args: ConstructorParameters<typeof DocumentFragment>) {
          super(...args);
          this.initializedWith = args;
          this.initializedCount += 1;
        }
      }

      describe(".new", () => {
        it("returns an instance of the right class", () => {
          const fragment = new Klass(xml, "<div>a</div>");
          expect(fragment).toBeExactInstanceOf(Klass);
        });

        it("calls #initialize exactly once", () => {
          const fragment = new Klass(xml, "<div>a</div>");
          expect(fragment.initializedCount).toBe(1);
        });

        it("passes args to #initialize", () => {
          const options = { options: ParseOptions.DEFAULT_XML };
          const fragment = new Klass(xml, "<div>a</div>", options);
          expect(fragment.initializedWith).toEqual([xml, "<div>a</div>", options]);
        });
      });

      it("#dup returns the expected class", () => {
        const doc = new Klass(xml, "<div>a</div>").dup();
        expect(doc).toBeExactInstanceOf(Klass);
      });

      describe(".parse", () => {
        it("returns an instance of the right class", () => {
          const fragment = Klass.parse("<div>a</div>");
          expect(fragment).toBeExactInstanceOf(Klass);
        });

        it("calls #initialize exactly once", () => {
          const fragment = Klass.parse("<div>a</div>") as Klass;
          expect(fragment.initializedCount).toBe(1);
        });

        it("passes the fragment", () => {
          const fragment = Klass.parse("<div>a</div>");
          expect(fragment.toString()).toBe(DocumentFragment.parse("<div>a</div>").toString());
        });
      });
    });

    describe("#path", () => {
      it("should return '?'", () => {
        const xml = "<root1></root1>\n<root2></root2>\n";

        const frag = DocumentFragment.parse(xml);
        expect(frag.path).toBe("?");
      });
    });
  });
});
