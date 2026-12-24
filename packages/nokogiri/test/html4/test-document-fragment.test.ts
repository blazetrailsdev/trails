import { describe, expect, it } from "vitest";
import type {} from "@blazetrails/vitest-matchers";
import { File, StringIO, forceEncoding, rbObjDup } from "@blazetrails/ruby-compat";
import { HTML4, Nokogiri, XML } from "../../lib/index.js";

const HTML_FILE = "vendor/nokogiri/v1.19.7/test/files/tlm.html";

const EUC_JP_INPUT = forceEncoding(
  Uint8Array.from("<div>\xA4\xB3\xA4\xF3\xA4\xCB\xA4\xC1\xA4\xCF\xA1\xAA</div>", (c) =>
    c.charCodeAt(0),
  ),
  "EUC-JP",
);

type Html4Document = InstanceType<typeof HTML4.Document>;
type ParseOptions = InstanceType<typeof XML.ParseOptions>;

describe("TestDocumentFragment", () => {
  describe("Nokogiri::HTML4::DocumentFragment", () => {
    const parseHtml = () => HTML4.parse(File.read(HTML_FILE), HTML_FILE);

    it("ascii 8bit encoding", () => {
      const s = new TextEncoder().encode("hello");
      expect(HTML4.DocumentFragment.parse(s).toHtml()).toBe("hello");
    });

    it("unlink empty document", () => {
      const frag = HTML4.DocumentFragment.parse("").unlink();
      expect(frag.parent).toBeNull();
    });

    it("colons are not removed", () => {
      const doc = HTML4.DocumentFragment.parse("<span>3:30pm</span>");
      expect(doc.toString()).toMatch(/3:30/);
    });

    // BLOCKED: nokogiri-xml-node-parse-in-context
    it.skip("parse in context", () => {
      const root = parseHtml().root as unknown as { parse(input: string): object };
      expect(String(root.parse("<br />"))).toBe("<br>");
    });

    it("inner html=", () => {
      const fragment = HTML4.fragment("<hr />");

      fragment.setInnerHtml("hello");
      expect(fragment.innerHtml()).toBe("hello");
    });

    it("ancestors search", () => {
      const html = "<div>\n  <ul>\n    <li>foo</li>\n  </ul>\n</div>\n";
      const fragment = HTML4.fragment(html);
      const li = fragment.at("li")!;
      expect(li.isMatches("li")).toBeTruthy();
    });

    it("new", () => {
      expect(new HTML4.DocumentFragment(parseHtml())).toBeTruthy();
    });

    it("body fragment should contain body", () => {
      const fragment = HTML4.DocumentFragment.parse("  <body><div>foo</div></body>");
      expect(fragment.toString()).toMatch(/^<body>/);
    });

    it("nonbody fragment should not contain body", () => {
      const fragment = HTML4.DocumentFragment.parse("<div>foo</div>");
      expect(fragment.toString()).toMatch(/^<div>/);
    });

    it("fragment should have document", () => {
      const html = parseHtml();
      const fragment = new HTML4.DocumentFragment(html);
      expect(fragment.document).toBe(html);
    });

    it("empty fragment should be searchable by css", () => {
      const fragment = HTML4.fragment("");
      expect(fragment.css("a").size).toBe(0);
    });

    it("empty fragment should be searchable", () => {
      const fragment = HTML4.fragment("");
      expect(fragment.search("//a").size).toBe(0);
    });

    it("name", () => {
      const fragment = new HTML4.DocumentFragment(parseHtml());
      expect(fragment.name).toBe("#document-fragment");
    });

    it("static method", () => {
      const fragment = HTML4.DocumentFragment.parse("<div>a</div>");
      expect(fragment).toBeExactInstanceOf(HTML4.DocumentFragment);
    });

    it("html fragment", () => {
      const fragment = HTML4.fragment("<div>a</div>");
      expect(fragment.toString()).toBe("<div>a</div>");
    });

    it("html fragment has outer text", () => {
      const fragment = new HTML4.Document().fragment("a<div>b</div>c");
      expect(fragment.toString()).toBe("a<div>b</div>c");
    });

    it("html fragment case insensitivity", () => {
      const fragment = new HTML4.Document().fragment("<Div>b</Div>");
      expect(fragment.toString()).toBe("<div>b</div>");
    });

    it("html fragment with leading whitespace", () => {
      const fragment = new HTML4.Document().fragment("     <div>b</div>  ");
      expect(fragment.toString()).toMatch(/ {5}<div>b<\/div> */);
    });

    it("html fragment with leading whitespace and newline", () => {
      const fragment = new HTML4.Document().fragment("     \n<div>b</div>  ");
      expect(fragment.toString()).toMatch(/ {5}\n<div>b<\/div> */);
    });

    it("html fragment with input and intermediate whitespace", () => {
      const doc = '<label>Label</label><input type="text"> <span>span</span>';
      const fragment = new HTML4.Document().fragment(doc);
      expect(fragment.toString()).toBe('<label>Label</label><input type="text"> <span>span</span>');
    });

    it("html fragment with leading text and newline", () => {
      const fragment = new HTML4.Document().fragment("First line\nSecond line<br>Broken line");
      expect(fragment.toString()).toBe("First line\nSecond line<br>Broken line");
    });

    it("html fragment with leading whitespace and text and newline", () => {
      const fragment = new HTML4.Document().fragment("  First line\nSecond line<br>Broken line");
      expect(fragment.toString()).toBe("  First line\nSecond line<br>Broken line");
    });

    it("html fragment with leading entity", () => {
      const failed = "&quot;test<br/>test&quot;";
      const fragment = HTML4.DocumentFragment.parse(failed);
      expect(fragment.toHtml()).toBe('"test<br>test"');
    });

    it("to s", () => {
      const doc = "<span>foo<br></span><span>bar</span>";
      const fragment = new HTML4.Document().fragment(doc);
      expect(fragment.toString()).toBe("<span>foo<br></span><span>bar</span>");
    });

    it("to html", () => {
      const doc = "<span>foo<br></span><span>bar</span>";
      const fragment = new HTML4.Document().fragment(doc);
      expect(fragment.toHtml()).toBe("<span>foo<br></span><span>bar</span>");
    });

    it("to xhtml", () => {
      const doc = "<span>foo<br></span><span>bar</span><p></p>";
      const fragment = new HTML4.Document().fragment(doc);
      expect(fragment.toXhtml()).toBe("<span>foo<br /></span><span>bar</span><p></p>");
    });

    it("to xml", () => {
      const doc = "<span>foo<br></span><span>bar</span>";
      const fragment = new HTML4.Document().fragment(doc);
      expect(fragment.toXml()).toBe("<span>foo<br/></span><span>bar</span>");
    });

    it("element with xmlns attribute and child element", () => {
      const html = '<p xmlns="foo"><bad>x</bad></p>';
      const fragment = HTML4.DocumentFragment.parse(html);
      expect(fragment.toHtml()).toBe(html);
      expect(fragment.atCss("bad")!.text()).toBe("x");
    });

    it("fragment script tag with cdata", () => {
      const doc = new HTML4.Document();
      const fragment = doc.fragment("<script>var foo = 'bar';</script>");
      expect(fragment.toString()).toBe("<script>var foo = 'bar';</script>");
    });

    it("fragment with comment", () => {
      const doc = new HTML4.Document();
      const fragment = doc.fragment("<p>hello<!-- your ad here --></p>");
      expect(fragment.toString()).toBe("<p>hello<!-- your ad here --></p>");
    });

    it("element children counts", () => {
      const doc = HTML4.DocumentFragment.parse("   <div>  </div>\n   ");
      expect(doc.elementChildren.length).toBe(1);
    });

    it("malformed fragment is corrected", () => {
      const fragment = HTML4.DocumentFragment.parse("<div </div>");

      expect(
        fragment.deconstruct().map((node) => ({
          name: node.name,
          attributes: (node.attributeNodes as InstanceType<typeof XML.Attr>[]).map((attr) => ({
            name: attr.name,
            value: attr.value,
          })),
        })),
      ).toMatchObject([
        {
          name: "div",
          attributes: [
            { name: "<", value: "" },
            { name: "div", value: "" },
          ],
        },
      ]);
    });

    it.fails("malformed html5 fragment serializes like gumbo", () => {
      const fragment = HTML4.DocumentFragment.parse("<div </div>");

      expect(fragment.toString()).toBe('<div <="" div=""></div>');
    });

    it("unclosed script tag", () => {
      const fragment = HTML4.DocumentFragment.parse("foo <script>bar");
      expect(fragment.toHtml()).toBe("foo <script>bar</script>");
    });

    it("error propagation on fragment parse", () => {
      const frag = HTML4.DocumentFragment.parse("<hello>oh, hello there</goodbye>");
      expect(frag.errors).not.toHaveLength(0);
    });

    it("error propagation on fragment parse in node context", () => {
      const doc = HTML4.Document.parse("<html><body><div></div></body></html>");
      const contextNode = doc.atCss("div");
      const frag = new HTML4.DocumentFragment(doc, "<hello>oh, hello there</goodbye>", contextNode);
      expect(frag.errors).not.toHaveLength(0);
    });

    it("error propagation on fragment parse in node context should not include preexisting errors", () => {
      const doc = HTML4.Document.parse("<html><body><div></jimmy></body></html>");
      expect(doc.errors).not.toHaveLength(0);
      const docErrors = doc.errors.map(String);

      const contextNode = doc.atCss("div");
      const frag = new HTML4.DocumentFragment(
        doc,
        "<hello>oh, hello there.</goodbye>",
        contextNode,
      );
      expect(frag.errors).not.toHaveLength(0);

      expect(
        !frag.errors.some((err) => docErrors.includes(String(err))),
        "errors should not include pre-existing document errors",
      ).toBeTruthy();
    });

    it("capturing nonparse errors during fragment clone", () => {
      const original = HTML4.fragment("<div id='unique'></div><div id='unique'></div>");
      const originalErrors = rbObjDup(original.errors);

      const copy = original.dup();
      expect(copy.errors).toEqual(originalErrors);
    });

    it("capturing nonparse errors during node copy between fragments", () => {
      const frag1 = HTML4.fragment("<div id='unique'>one</foo1>");
      const frag2 = HTML4.fragment("<div id='unique'>two</foo2>");
      const node1 = frag1.atCss("#unique")!;
      const node2 = frag2.atCss("#unique")!;
      const originalErrors1 = rbObjDup(frag1.errors);
      const originalErrors2 = rbObjDup(frag2.errors);

      expect(originalErrors1).not.toHaveLength(0);
      expect(originalErrors2).not.toHaveLength(0);

      node1.addChild(node2);

      expect(frag1.errors).toEqual(originalErrors1);
      expect(frag2.errors).toEqual(originalErrors2);
    });

    it("dup should create an html document fragment", () => {
      const original = HTML4.DocumentFragment.parse("<div><p>hello</p></div>");
      const duplicate = original.dup();
      expect(duplicate).toBeExactInstanceOf(HTML4.DocumentFragment);
    });

    it("parse with io", () => {
      let fragment = HTML4.DocumentFragment.parse(new StringIO("<div>hello</div>"), "UTF-8");
      expect(fragment).toBeExactInstanceOf(HTML4.DocumentFragment);
      expect(fragment.toString()).toBe("<div>hello</div>");

      fragment = HTML4.DocumentFragment.parse(new StringIO("<div>hello</div>"));
      expect(fragment.toString()).toBe("<div>hello</div>");
    });

    describe("encoding", () => {
      describe("#fragment", () => {
        it("parses an encoded string", () => {
          const input = EUC_JP_INPUT;
          const fragment = HTML4.fragment(input);
          expect((fragment.document as Html4Document).encoding).toBe("EUC-JP");
          expect(fragment.content).toBe("こんにちは！");
        });

        it("returns a string matching the passed encoding", () => {
          const input = "<div>hello world</div>";

          const fragment = HTML4.fragment(input, "ISO-8859-1");
          expect((fragment.document as Html4Document).encoding).toBe("ISO-8859-1");
          expect(fragment.content).toBe("hello world");
        });
      });

      describe("#parse", () => {
        it("parses an encoded string", () => {
          const input = EUC_JP_INPUT;

          const fragment = HTML4.DocumentFragment.parse(input);
          expect((fragment.document as Html4Document).encoding).toBe("EUC-JP");
          expect(fragment.content).toBe("こんにちは！");
        });

        it("returns a string matching the passed encoding", () => {
          const input = "<div>hello world</div>";

          const fragment = HTML4.DocumentFragment.parse(input, "ISO-8859-1");
          expect((fragment.document as Html4Document).encoding).toBe("ISO-8859-1");
          expect(fragment.content).toBe("hello world");
        });

        it("returns a string matching an encoding passed with kwargs", () => {
          const input = "<div>hello world</div>";

          const fragment = HTML4.DocumentFragment.parse(input, { encoding: "ISO-8859-1" });
          expect((fragment.document as Html4Document).encoding).toBe("ISO-8859-1");
          expect(fragment.content).toBe("hello world");
        });

        // PERMANENT-SKIP: docs/porting/strings.md, "A String has no encoding tag either"
        it.skip("respects encoding for empty strings", () => {});
      });

      describe("#to_html", () => {
        // PERMANENT-SKIP: docs/porting/strings.md, "A String has no encoding tag either"
        it.skip("serializes empty strings with the passed encoding", () => {});
      });
    });

    describe("parse options", () => {
      const html4Default = new XML.ParseOptions(XML.ParseOptions.DEFAULT_HTML);
      const html4Strict = new XML.ParseOptions(XML.ParseOptions.DEFAULT_HTML).norecover();
      const html4Huge = new XML.ParseOptions(XML.ParseOptions.DEFAULT_HTML).huge();
      const input = "<div>foo</div>";

      it("sets the test up correctly", () => {
        expect(html4Default.isStrict()).toBeFalsy();
        expect(html4Default.isHuge()).toBeFalsy();
        expect(html4Strict.isStrict()).toBeTruthy();
        expect(html4Huge.isHuge()).toBeTruthy();
      });

      describe("HTML4.fragment", () => {
        it("has reasonable defaults", () => {
          const frag = HTML4.fragment(input);

          expect(frag.toHtml()).toBe("<div>foo</div>");
          expect(frag.parseOptions).toEqual(html4Default);
        });

        it("accepts options", () => {
          const frag = HTML4.fragment(input, null, html4Huge);

          expect(frag.toHtml()).toBe("<div>foo</div>");
          expect(frag.parseOptions).toEqual(html4Huge);
        });

        it("accepts options as kwargs", () => {
          const frag = HTML4.DocumentFragment.parse(input, { options: html4Huge });

          expect(frag.toHtml()).toBe("<div>foo</div>");
          expect(frag.parseOptions).toEqual(html4Huge);
        });

        it("takes a config block", () => {
          let defaultConfig: ParseOptions | null = null;
          const frag = HTML4.fragment(input, undefined, undefined, (config) => {
            defaultConfig = rbObjDup(config);
            config.huge();
          });

          expect(defaultConfig).toEqual(html4Default);
          expect(defaultConfig!.isHuge()).toBeFalsy();
          expect(frag.parseOptions!.isHuge()).toBeTruthy();
        });
      });

      describe("HTML4::DocumentFragment.parse", () => {
        it("has reasonable defaults", () => {
          const frag = HTML4.DocumentFragment.parse(input);

          expect(frag.toHtml()).toBe("<div>foo</div>");
          expect(frag.parseOptions).toEqual(html4Default);
        });

        it("accepts options", () => {
          const frag = HTML4.DocumentFragment.parse(input, null, html4Huge);

          expect(frag.toHtml()).toBe("<div>foo</div>");
          expect(frag.parseOptions).toEqual(html4Huge);
        });

        it("takes a config block", () => {
          let defaultConfig: ParseOptions | null = null;
          const frag = HTML4.DocumentFragment.parse(input, undefined, undefined, (config) => {
            defaultConfig = rbObjDup(config);
            config.huge();
          });

          expect(defaultConfig).toEqual(html4Default);
          expect(defaultConfig!.isHuge()).toBeFalsy();
          expect(frag.parseOptions!.isHuge()).toBeTruthy();
        });
      });

      describe("HTML4::DocumentFragment.new", () => {
        describe("without a context node", () => {
          it("has reasonable defaults", () => {
            const frag = new HTML4.DocumentFragment(new HTML4.Document(), input);

            expect(frag.toHtml()).toBe("<div>foo</div>");
            expect(frag.parseOptions).toEqual(html4Default);
          });

          it("accepts options", () => {
            const frag = new HTML4.DocumentFragment(new HTML4.Document(), input, null, html4Huge);

            expect(frag.toHtml()).toBe("<div>foo</div>");
            expect(frag.parseOptions).toEqual(html4Huge);
          });

          it("takes a config block", () => {
            let defaultConfig: ParseOptions | null = null;
            const doc = new HTML4.Document();
            const frag = new HTML4.DocumentFragment(doc, input, undefined, undefined, (config) => {
              defaultConfig = rbObjDup(config);
              config.huge();
            });

            expect(defaultConfig).toEqual(html4Default);
            expect(defaultConfig!.isHuge()).toBeFalsy();
            expect(frag.parseOptions!.isHuge()).toBeTruthy();
          });
        });

        describe("with a context node", () => {
          const input = "<div>foo</div";
          const context = () => {
            const document = HTML4.Document.parse("<context></context>");
            return [document, input, document.atCss("context")] as const;
          };

          it("has sane defaults", () => {
            const frag = new HTML4.DocumentFragment(...context());
            expect(frag.toHtml()).toBe("<div>foo</div>");
            expect(frag.errors).not.toHaveLength(0);
          });

          it("accepts options", () => {
            const frag = new HTML4.DocumentFragment(...context(), html4Default);
            expect(frag.toHtml()).toBe("<div>foo</div>");
            expect(frag.errors).not.toHaveLength(0);

            expect(() => new HTML4.DocumentFragment(...context(), html4Strict)).toThrow(
              Nokogiri.SyntaxError,
            );
          });

          it("takes a config block", () => {
            let defaultConfig: ParseOptions | null = null;
            new HTML4.DocumentFragment(...context(), undefined, (config) => {
              defaultConfig = config;
            });
            expect(defaultConfig!.isStrict()).toBeFalsy();

            expect(
              () => new HTML4.DocumentFragment(...context(), undefined, (o) => o.norecover()),
            ).toThrow(Nokogiri.SyntaxError);
          });
        });
      });
    });

    describe("subclassing", () => {
      class Klass extends HTML4.DocumentFragment {
        initializedWith: unknown[];
        initializedCount = 0;

        constructor(...args: ConstructorParameters<typeof HTML4.DocumentFragment>) {
          super(...args);
          this.initializedWith = args;
          this.initializedCount += 1;
        }
      }

      describe(".new", () => {
        it("returns an instance of the right class", () => {
          const fragment = new Klass(parseHtml(), "<div>a</div>");
          expect(fragment).toBeExactInstanceOf(Klass);
        });

        it("calls #initialize exactly once", () => {
          const fragment = new Klass(parseHtml(), "<div>a</div>");
          expect(fragment.initializedCount).toBe(1);
        });

        it("passes args to #initialize", () => {
          const html = parseHtml();
          const fragment = new Klass(html, "<div>a</div>", { options: 1 });
          expect(fragment.initializedWith).toEqual([html, "<div>a</div>", { options: 1 }]);
        });
      });

      it("#dup returns the expected class", () => {
        const doc = new Klass(parseHtml(), "<div>a</div>").dup();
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
          expect(fragment.toString()).toBe(HTML4.DocumentFragment.parse("<div>a</div>").toString());
        });
      });
    });
  });
});
