import { beforeEach, describe, expect, it } from "vitest";
import { HTML5, Nokogiri, type Node } from "@blazetrails/nokogiri";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Sanitize } from "@blazetrails/sanitize";

await Nokogiri.loadPath["nokogiri/extension"]();

describe("Sanitize", () => {
  describe("initializer", () => {
    it("should not modify a transformers array in the given config", () => {
      const transformers = [() => {}];

      new Sanitize({ transformers });
      expect(transformers.length).toBe(1);
    });
  });

  describe("instance methods", () => {
    let s: Sanitize;
    beforeEach(() => {
      s = new Sanitize();
    });

    describe("#document", () => {
      beforeEach(() => {
        s = new Sanitize({ elements: ["html"] });
      });

      it("should sanitize an HTML document", () => {
        expect(
          s.document(
            '<!doctype html><html><b>Lo<!-- comment -->rem</b> <a href="pants" title="foo">ipsum</a> <a href="http://foo.com/"><strong>dolor</strong></a> sit<br/>amet <script>alert("hello world");</script></html>',
          ),
        ).toBe("<html>Lorem ipsum dolor sit amet </html>");
      });

      it("should not modify the input string", () => {
        const input = "<!DOCTYPE html><b>foo</b>";
        s.document(input);
        expect(input).toBe("<!DOCTYPE html><b>foo</b>");
      });

      it("should not choke on frozen documents", () => {
        expect(s.document("<!doctype html><html><b>foo</b>")).toBe("<html>foo</html>");
      });

      it("should normalize newlines", () => {
        expect(s.document("a\r\n\n\r\r\r\nz")).toBe("<html>a\n\n\n\n\nz</html>");
      });

      it("should strip control characters (except ASCII whitespace)", () => {
        const sampleControlChars = "\u0001\u0008\u000b\u000e\u001f\u007f\u009f";
        const whitespace = "\t\n\f\u0020";
        expect(s.document(`a${sampleControlChars}${whitespace}z`)).toBe(
          `<html>a${whitespace}z</html>`,
        );
      });

      it("should strip non-characters", () => {
        const sampleNonChars =
          "\ufdd0\ufdef\ufffe\uffff\u{1fffe}\u{1ffff}\u{2fffe}\u{2ffff}\u{3fffe}\u{3ffff}\u{4fffe}\u{4ffff}\u{5fffe}\u{5ffff}\u{6fffe}\u{6ffff}\u{7fffe}\u{7ffff}\u{8fffe}\u{8ffff}\u{9fffe}\u{9ffff}\u{afffe}\u{affff}\u{bfffe}\u{bffff}\u{cfffe}\u{cffff}\u{dfffe}\u{dffff}\u{efffe}\u{effff}\u{ffffe}\u{fffff}\u{10fffe}\u{10ffff}";
        expect(s.document(`a${sampleNonChars}z`)).toBe("<html>az</html>");
      });

      describe("when html body exceeds Nokogiri::Gumbo::DEFAULT_MAX_TREE_DEPTH", () => {
        let content: string;
        beforeEach(() => {
          content = nestHtmlContent("<b>foo</b>", Nokogiri.Gumbo.DEFAULT_MAX_TREE_DEPTH);
          content = `<html>${content}</html>`;
        });

        it("raises an ArgumentError exception", () => {
          expect(() => s.document(content)).toThrow(ArgumentError);
        });

        describe("and :max_tree_depth of -1 is supplied in :parser_options", () => {
          beforeEach(() => {
            s = new Sanitize({ elements: ["html"], parserOptions: { maxTreeDepth: -1 } });
          });

          it("does not raise an ArgumentError exception", () => {
            expect(s.document(content)).toBe("<html>foo</html>");
          });
        });
      });
    });

    describe("#fragment", () => {
      it("should sanitize an HTML fragment", () => {
        expect(
          s.fragment(
            '<b>Lo<!-- comment -->rem</b> <a href="pants" title="foo">ipsum</a> <a href="http://foo.com/"><strong>dolor</strong></a> sit<br/>amet <script>alert("hello world");</script>',
          ),
        ).toBe("Lorem ipsum dolor sit amet ");
      });

      it("should not modify the input string", () => {
        const input = "<b>foo</b>";
        s.fragment(input);
        expect(input).toBe("<b>foo</b>");
      });

      it("should not choke on fragments containing <html> or <body>", () => {
        expect(s.fragment("<html><b>foo</b></html>")).toBe("foo");
        expect(s.fragment("<body><b>foo</b></body>")).toBe("foo");
        expect(s.fragment("<html><body><b>foo</b></body></html>")).toBe("foo");
        expect(s.fragment("<!DOCTYPE html><html><body><b>foo</b></body></html>")).toBe("foo");
      });

      it("should not choke on frozen fragments", () => {
        expect(s.fragment("<b>foo</b>")).toBe("foo");
      });

      it("should normalize newlines", () => {
        expect(s.fragment("a\r\n\n\r\r\r\nz")).toBe("a\n\n\n\n\nz");
      });

      it("should strip control characters (except ASCII whitespace)", () => {
        const sampleControlChars = "\u0001\u0008\u000b\u000e\u001f\u007f\u009f";
        const whitespace = "\t\n\f\u0020";
        expect(s.fragment(`a${sampleControlChars}${whitespace}z`)).toBe(`a${whitespace}z`);
      });

      it("should strip non-characters", () => {
        const sampleNonChars =
          "\ufdd0\ufdef\ufffe\uffff\u{1fffe}\u{1ffff}\u{2fffe}\u{2ffff}\u{3fffe}\u{3ffff}\u{4fffe}\u{4ffff}\u{5fffe}\u{5ffff}\u{6fffe}\u{6ffff}\u{7fffe}\u{7ffff}\u{8fffe}\u{8ffff}\u{9fffe}\u{9ffff}\u{afffe}\u{affff}\u{bfffe}\u{bffff}\u{cfffe}\u{cffff}\u{dfffe}\u{dffff}\u{efffe}\u{effff}\u{ffffe}\u{fffff}\u{10fffe}\u{10ffff}";
        expect(s.fragment(`a${sampleNonChars}z`)).toBe("az");
      });

      describe("when html body exceeds Nokogiri::Gumbo::DEFAULT_MAX_TREE_DEPTH", () => {
        let content: string;
        beforeEach(() => {
          content = nestHtmlContent("<b>foo</b>", Nokogiri.Gumbo.DEFAULT_MAX_TREE_DEPTH);
          content = `<body>${content}</body>`;
        });

        it("raises an ArgumentError exception", () => {
          expect(() => s.fragment(content)).toThrow(ArgumentError);
        });

        describe("and :max_tree_depth of -1 is supplied in :parser_options", () => {
          beforeEach(() => {
            s = new Sanitize({ parserOptions: { maxTreeDepth: -1 } });
          });

          it("does not raise an ArgumentError exception", () => {
            expect(s.fragment(content)).toBe("foo");
          });
        });
      });
    });

    describe("#node!", () => {
      it("should sanitize a Nokogiri::XML::Node", () => {
        const doc = HTML5.parse(
          '<b>Lo<!-- comment -->rem</b> <a href="pants" title="foo">ipsum</a> <a href="http://foo.com/"><strong>dolor</strong></a> sit<br/>amet <script>alert("hello world");</script>',
        );
        const frag = doc.fragment();

        doc.xpath("/html/body/node()").each((node) => {
          frag.append(node);
        });

        s.nodeBang(frag);
        expect(frag.toHtml()).toBe("Lorem ipsum dolor sit amet ");
      });

      describe("when the given node is an allowlisted element with a parent", () => {
        beforeEach(() => {
          s = new Sanitize(Sanitize.Config.BASIC);
        });

        it("should sanitize the element and its descendants", () => {
          const frag = HTML5.fragment(
            '<p title="x"><b onclick="alert(1)">foo</b><script>alert(1)</script></p>',
          );
          const node = frag.atCss("p")!;

          expect(s.nodeBang(node)).toBe(node);
          expect(frag.toHtml()).toBe("<p><b>foo</b></p>");
        });

        it("should not sanitize the element's siblings", () => {
          const frag = HTML5.fragment('<i onclick="a">x</i><p>foo</p><i onclick="b">y</i>');
          s.nodeBang(frag.atCss("p")!);

          expect(frag.toHtml()).toBe('<i onclick="a">x</i><p>foo</p><i onclick="b">y</i>');
        });
      });

      describe("when the given node is a non-allowlisted element with a parent", () => {
        beforeEach(() => {
          s = new Sanitize(Sanitize.Config.BASIC);
        });

        it("should sanitize the element's descendants after moving them into its parent", () => {
          const frag = HTML5.fragment(
            '<div id="host"><form onmouseover="alert(1)"><img src="x" onerror="alert(1)"><a href="javascript:alert(1)" onclick="alert(1)">x</a><script>alert(1)</script><b title="x">y</b></form></div>',
          );
          s.nodeBang(frag.atCss("form")!);

          expect(frag.toHtml()).toBe('<div id="host"><a rel="nofollow">x</a><b>y</b></div>');
        });

        it("should return the removed element without its attributes", () => {
          const frag = HTML5.fragment('<div><form id="a" onmouseover="alert(1)">x</form></div>');
          const form = frag.atCss("form")!;

          expect(s.nodeBang(form)).toBe(form);
          expect(form.parent).toBeNull();
          expect(form.toHtml()).toBe("<form></form>");
        });

        it("should remove the element's contents if configured to", () => {
          const frag = HTML5.fragment("<div>a<script>alert(1)</script>b</div>");
          s.nodeBang(frag.atCss("script")!);

          expect(frag.toHtml()).toBe("<div>ab</div>");
        });

        it("should sanitize the element's descendants when it's replaced with whitespace", () => {
          const frag = HTML5.fragment(
            '<div>a<p onclick="alert(1)"><b onclick="alert(1)">x</b><img src="x" onerror="alert(1)"></p>b</div>',
          );
          Sanitize.nodeBang(frag.atCss("p")!, Sanitize.Config.RESTRICTED);

          expect(frag.toHtml()).toBe("<div>a <b>x</b> b</div>");
        });

        it("should not sanitize the element's siblings", () => {
          const frag = HTML5.fragment(
            '<i onclick="a">x</i><form><b onclick="c">y</b></form><i onclick="b">z</i>',
          );
          s.nodeBang(frag.atCss("form")!);

          expect(frag.toHtml()).toBe('<i onclick="a">x</i><b>y</b><i onclick="b">z</i>');
        });

        it("should sanitize the element's descendants with its own config when called from a transformer", () => {
          const transformer = (env: { node: Node; nodeName: string }) => {
            if (env.nodeName === "div") Sanitize.nodeBang(env.node, Sanitize.Config.RESTRICTED);
          };

          expect(
            Sanitize.fragment(
              '<div><a href="http://example.com/" title="t">x</a><i>y</i></div>',
              Sanitize.Config.merge(Sanitize.Config.RELAXED, { transformers: transformer }),
            ),
          ).toBe(" x<i>y</i> ");
        });

        it("should sanitize the element's descendants when a transformer moves the element's next sibling before it", () => {
          const transformer = (env: { node: Node }) => {
            const node = env.node;
            if (node.name === "div" && node.nextSibling) {
              node.addPreviousSibling(node.nextSibling);
            }
          };

          const frag = HTML5.fragment(
            '<p>a</p><div><b onclick="alert(1)">x</b><script>alert(1)</script></div><span>y</span>',
          );
          Sanitize.nodeBang(
            frag.atCss("div")!,
            Sanitize.Config.merge(Sanitize.Config.BASIC, { transformers: transformer }),
          );

          expect(frag.toHtml()).toBe("<p>a</p><span>y</span> <b>x</b> ");
        });

        it("should not sanitize the element's siblings when a transformer removes the element's previous sibling", () => {
          const transformer = (env: { node: Node; nodeName: string }) => {
            if (env.nodeName === "div") env.node.previousSibling?.unlink();
          };

          const frag = HTML5.fragment(
            '<a href="javascript:x()">a</a><i>b</i><div><b onclick="alert(1)">x</b></div><a href="javascript:y()">c</a>',
          );
          Sanitize.nodeBang(
            frag.atCss("div")!,
            Sanitize.Config.merge(Sanitize.Config.BASIC, { transformers: transformer }),
          );

          expect(frag.toHtml()).toBe(
            '<a href="javascript:x()">a</a> <b>x</b> <a href="javascript:y()">c</a>',
          );
        });

        it("should sanitize the element's descendants when a transformer replaces the element with them", () => {
          const transformer = (env: { node: Node }) => {
            const node = env.node;

            if (node.name === "div") {
              node.addPreviousSibling(node.children);
              node.unlink();
            }
          };

          const frag = HTML5.fragment(
            '<p>a</p><div><img src="x" onerror="alert(1)"></div><p onclick="x">b</p>',
          );
          Sanitize.nodeBang(frag.atCss("div")!, {
            elements: ["img", "p"],
            attributes: { img: ["src"] },
            transformers: transformer,
          });

          expect(frag.toHtml()).toBe('<p>a</p><img src="x"><p onclick="x">b</p>');
        });

        it("should sanitize the element's descendants when a transformer moves one of them past the element's next sibling", () => {
          const transformer = (env: { node: Node }) => {
            const node = env.node;
            if (node.name === "x" && node.nextSibling) node.parent!.addChild(node);
          };

          const frag = HTML5.fragment(
            '<div><form><x><img src="x" onerror="alert(1)"></x>a</form><i onclick="x">b</i></div>',
          );
          Sanitize.nodeBang(frag.atCss("form")!, {
            elements: ["div", "i", "img"],
            attributes: { img: ["src"] },
            transformers: transformer,
          });

          expect(frag.toHtml()).toBe('<div>a<i onclick="x">b</i><img src="x"></div>');
        });

        it("should remove the contents of an unescaped text parent if the element's text would end it early", () => {
          const frag = HTML5.fragment("<xmp></xmp>");
          const b = frag.document.createElement("b", "</xmp><img src=x onerror=alert(1)>");
          frag.atCss("xmp")!.append(b);
          Sanitize.nodeBang(b, Sanitize.Config.RELAXED);

          expect(frag.toHtml()).toBe("<xmp></xmp>");
        });
      });

      describe("when the given node is a non-allowlisted element without a parent", () => {
        it("should keep the element but remove its attributes and sanitize its descendants", () => {
          const div = HTML5.fragment(
            '<div id="a" onclick="alert(1)"><b title="x">foo</b><script>alert(1)</script><div>bar</div></div>',
          ).atCss("div")!;
          div.unlink();

          new Sanitize(
            Sanitize.Config.merge(Sanitize.Config.BASIC, { attributes: { ":all": ["id"] } }),
          ).nodeBang(div);
          expect(div.toHtml()).toBe("<div><b>foo</b> bar </div>");
        });

        it("should remove the element's contents if they'd be removed along with it", () => {
          const div = new HTML5.Document().createElement("div", "foo");

          Sanitize.nodeBang(div, { removeContents: ["div"] });
          expect(div.toHtml()).toBe("<div></div>");
        });

        it("should remove the element's contents if they'd be serialized without being escaped", () => {
          const doc = new HTML5.Document();

          "iframe noembed noframes noscript plaintext script style xmp"
            .split(" ")
            .forEach((name) => {
              const element = doc.createElement(name, "<img src=x onerror=alert(1)>");

              Sanitize.nodeBang(element, { removeContents: false });
              expect(element.toHtml()).toBe(`<${name}></${name}>`);
            });
        });

        it("should remove the contents of a foreign element that browsers would parse as an unescaped text element", () => {
          const svg = HTML5.fragment(
            "<svg><script>alert(1)</script><style>a{}</style></svg>",
          ).atCss("svg")!;

          svg.children.each((element) => {
            element.unlink();
            Sanitize.nodeBang(element, { removeContents: false });
            expect(element.toHtml()).toBe(`<${element.name}></${element.name}>`);
          });
        });

        it("should sanitize the descendants of a foreign element as if it were an HTML element", () => {
          Object.entries({ math: "mrow", svg: "g" }).forEach(([root, name]) => {
            const element = HTML5.fragment(
              `<${root}><${name}><style>a { font-family: x&gt;position:fixed }</style><a href="https://example.com/">foo</a></${name}></${root}>`,
            ).atCss(name)!;
            element.unlink();

            Sanitize.nodeBang(element, Sanitize.Config.RELAXED);
            expect(element.toHtml()).toBe(`<${name}>foo</${name}>`);
          });
        });

        it("should remove the contents of a <math> or <svg> element", () => {
          const config = Sanitize.Config.merge(Sanitize.Config.RELAXED, { removeContents: false });
          const style = '<style>a { font-family: "<img src=x onerror=alert(1)>" }</style>';

          Object.entries({
            [`<math><mtext>${style}</mtext></math>`]: "math",
            [`<svg><foreignObject>${style}</foreignObject></svg>`]: "svg",
            [`<svg><math><foreignObject>${style}</foreignObject></math></svg>`]: "svg > math",
          }).forEach(([html, selector]) => {
            const element = HTML5.fragment(html).atCss(selector)!;
            element.unlink();

            Sanitize.nodeBang(element, config);
            expect(element.toHtml()).toBe(`<${element.name}></${element.name}>`);
          });
        });
      });

      describe("when the given node is a document and <html> isn't allowlisted", () => {
        it("should raise a Sanitize::Error", () => {
          const doc = HTML5.parse("foo");
          expect(() => s.nodeBang(doc)).toThrow(Sanitize.Error);
        });
      });
    });
  });

  describe("class methods", () => {
    describe(".document", () => {
      it("should sanitize an HTML document with the given config", () => {
        const html =
          '<!doctype html><html><b>Lo<!-- comment -->rem</b> <a href="pants" title="foo">ipsum</a> <a href="http://foo.com/"><strong>dolor</strong></a> sit<br/>amet <script>alert("hello world");</script></html>';
        expect(Sanitize.document(html, { elements: ["html"] })).toBe(
          "<html>Lorem ipsum dolor sit amet </html>",
        );
      });
    });

    describe(".fragment", () => {
      it("should sanitize an HTML fragment with the given config", () => {
        const html =
          '<b>Lo<!-- comment -->rem</b> <a href="pants" title="foo">ipsum</a> <a href="http://foo.com/"><strong>dolor</strong></a> sit<br/>amet <script>alert("hello world");</script>';
        expect(Sanitize.fragment(html, { elements: ["strong"] })).toBe(
          "Lorem ipsum <strong>dolor</strong> sit amet ",
        );
      });
    });

    describe(".node!", () => {
      it("should sanitize a Nokogiri::XML::Node with the given config", () => {
        const doc = HTML5.parse(
          '<b>Lo<!-- comment -->rem</b> <a href="pants" title="foo">ipsum</a> <a href="http://foo.com/"><strong>dolor</strong></a> sit<br/>amet <script>alert("hello world");</script>',
        );
        const frag = doc.fragment();

        doc.xpath("/html/body/node()").each((node) => {
          frag.append(node);
        });

        Sanitize.nodeBang(frag, { elements: ["strong"] });
        expect(frag.toHtml()).toBe("Lorem ipsum <strong>dolor</strong> sit amet ");
      });
    });
  });

  function nestHtmlContent(htmlContent: string, depth: number) {
    return `${"<span>".repeat(depth)}${htmlContent}${"</span>".repeat(depth)}`;
  }
});
