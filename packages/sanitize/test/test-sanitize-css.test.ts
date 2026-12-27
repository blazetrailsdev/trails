import { beforeEach, describe, expect, it } from "vitest";
import { Crass } from "@blazetrails/crass";
import { Sanitize } from "@blazetrails/sanitize";

describe("Sanitize::CSS", () => {
  describe("instance methods", () => {
    let default_: InstanceType<typeof Sanitize.CSS>;
    let relaxed: InstanceType<typeof Sanitize.CSS>;
    let custom: InstanceType<typeof Sanitize.CSS>;
    beforeEach(() => {
      default_ = new Sanitize.CSS();
      relaxed = new Sanitize.CSS(Sanitize.Config.RELAXED.css);
      custom = new Sanitize.CSS({ properties: ["background", "color", "width"] });
    });

    describe("#properties", () => {
      it("should sanitize CSS properties", () => {
        const css = 'background: #fff; width: expression(alert("hi"));';

        expect(default_.properties(css)).toBe(" ");
        expect(relaxed.properties(css)).toBe("background: #fff; ");
        expect(custom.properties(css)).toBe("background: #fff; ");
      });

      it("should allow allowlisted URL protocols", () => {
        for (const css of [
          "background: url(relative.jpg)",
          "background: url('relative.jpg')",
          "background: url(http://example.com/http.jpg)",
          "background: url('ht\\tp://example.com/http.jpg')",
          "background: url(https://example.com/https.jpg)",
          "background: url('https://example.com/https.jpg')",
          "background: image-set('relative.jpg' 1x, 'relative-2x.jpg' 2x)",
          "background: image-set('https://example.com/https.jpg' 1x, 'https://example.com/https-2x.jpg' 2x)",
          "background: image-set('https://example.com/https.jpg' type('image/jpeg'), 'https://example.com/https.avif' type('image/avif'))",
          "background: -webkit-image-set('relative.jpg' 1x, 'relative-2x.jpg' 2x)",
          "background: -webkit-image-set('https://example.com/https.jpg' 1x, 'https://example.com/https-2x.jpg' 2x)",
          "background: -webkit-image-set('https://example.com/https.jpg' type('image/jpeg'), 'https://example.com/https.avif' type('image/avif'))",
          "background: image('relative.jpg');",
          "background: image('https://example.com/https.jpg');",
          "background: image(rtl 'https://example.com/https.jpg');",
          "background: src('relative.jpg')",
          "background: src('https://example.com/https.jpg')",
        ]) {
          expect(default_.properties(css)).toBe("");
          expect(relaxed.properties(css)).toBe(css);
          expect(custom.properties(css)).toBe("");
        }
      });

      it("should not allow non-allowlisted URL protocols", () => {
        for (const css of [
          "background: url(javascript:alert(0))",
          "background: url(ja\\56 ascript:alert(0))",
          "background: url('javascript:foo')",
          "background: url('ja\\56 ascript:alert(0)')",
          "background: url('ja\\va\\script\\:alert(0)')",
          "background: url('javas\\\ncript:alert(0)')",
          "background: url('java\\0script:foo')",
          "background: src('javascript:foo')",
          "background: SRC('javascript:foo')",
          "background: s\\72 c('javascript:foo')",
          "background: src(var(--x))",
          "background: src('https://example.com/https.jpg' 'javascript:foo')",
        ]) {
          expect(default_.properties(css)).toBe("");
          expect(relaxed.properties(css)).toBe("");
          expect(custom.properties(css)).toBe("");
        }
      });

      it("should not allow substitution functions in image functions", () => {
        for (const css of [
          "background: image-set(var(--x) 1x)",
          "background: image-set(var(--x, 'javascript:foo') 1x)",
          "background: image-set(VaR(--x, 'https://example.com/https.jpg') 1x)",
          "background: image-set(v\\61r(--x) 1x)",
          "background: image-set(attr(data-x) 1x)",
          "background: image-set(env(foo, 'javascript:foo') 1x)",
          "background: image-set(if(media(screen): 'javascript:foo') 1x)",
          "background: image-set(inherit(--x) 1x)",
          "background: image-set(--f() 1x)",
          "background: image-set(\\2d-f() 1x)",
          "background: image-set('https://example.com/https.jpg' type(var(--x)))",
          "background: image-set(linear-gradient(var(--x), red) 1x)",
          "background: image-set(image(var(--x)) 1x)",
          "background: -webkit-image-set(var(--x) 1x)",
          "background: image(var(--x))",
        ]) {
          expect(default_.properties(css)).toBe("");
          expect(relaxed.properties(css)).toBe("");
          expect(custom.properties(css)).toBe("");
        }
      });

      describe("when only absolute https URLs are allowed", () => {
        let https: InstanceType<typeof Sanitize.CSS>;
        beforeEach(() => {
          https = new Sanitize.CSS({
            properties: ["--x", "background-image"],
            protocols: ["https"],
          });
        });

        it("should validate strings at any depth in image functions", () => {
          for (const css of [
            "background-image: image-set('relative.jpg' 1x)",
            "background-image: image-set('http://example.com/http.jpg' 1x)",
            "background-image: image-set(var(--x, 'http://example.com/http.jpg') 1x)",
            "background-image: image-set(foo('http://example.com/http.jpg') 1x)",
            "background-image: image-set(('http://example.com/http.jpg') 1x)",
            "background-image: image-set('https://example.com/https.jpg' type(('image/png')))",
          ]) {
            expect(https.properties(css)).toBe("");
          }
        });

        it("should not validate MIME types in type() functions as URLs", () => {
          const css =
            "background-image: image-set('https://example.com/https.jpg' type('image/png'), 'https://example.com/https.avif' type('image/avif'))";
          expect(https.properties(css)).toBe(css);
        });

        it("should not allow an image function to use a custom property's value", () => {
          expect(
            https.properties(
              "--x: 'http://example.com/http.jpg'; background-image: image-set(var(--x) 1x)",
            ),
          ).toBe("--x: 'http://example.com/http.jpg'; ");
        });
      });

      it("should not allow -moz-binding", () => {
        const css = "-moz-binding:url('http://ha.ckers.org/xssmoz.xml#xss')";

        expect(default_.properties(css)).toBe("");
        expect(relaxed.properties(css)).toBe("");
        expect(custom.properties(css)).toBe("");
      });

      it("should not allow expressions", () => {
        for (const css of [
          "width:expression(alert(1))",
          "width:  /**/expression(alert(1)",
          "width:e\\78 pression(\n\nalert(\n1)",
          "width:\nexpression(alert(1));",
          "xss:expression(alert(1))",
          "height: foo(expression(alert(1)));",
        ]) {
          expect(default_.properties(css)).toBe("");
          expect(relaxed.properties(css)).toBe("");
          expect(custom.properties(css)).toBe("");
        }
      });

      it("should not allow behaviors", () => {
        const css = "behavior: url(xss.htc);";

        expect(default_.properties(css)).toBe("");
        expect(relaxed.properties(css)).toBe("");
        expect(custom.properties(css)).toBe("");
      });

      describe("when :allow_comments is true", () => {
        it("should preserve comments", () => {
          expect(relaxed.properties("color: #fff; /* comment */ width: 100px;")).toBe(
            "color: #fff; /* comment */ width: 100px;",
          );

          expect(relaxed.properties("color: #fff; /* \n\ncomment */ width: 100px;")).toBe(
            "color: #fff; /* \n\ncomment */ width: 100px;",
          );
        });
      });

      describe("when :allow_comments is false", () => {
        it("should strip comments", () => {
          expect(custom.properties("color: #fff; /* comment */ width: 100px;")).toBe(
            "color: #fff;  width: 100px;",
          );

          expect(custom.properties("color: #fff; /* \n\ncomment */ width: 100px;")).toBe(
            "color: #fff;  width: 100px;",
          );
        });

        it("should keep tokens separated by a comment separate", () => {
          expect(custom.properties("background: red/**/blue;")).toBe("background: red/**/blue;");
          expect(custom.properties("background:/**/red/**/blue/**/;")).toBe(
            "background:red/**/blue;",
          );
          expect(custom.properties("width: calc(1px/**/+/**/2px);")).toBe(
            "width: calc(1px+/**/2px);",
          );
        });
      });

      describe("when :allow_hacks is true", () => {
        it("should allow common CSS hacks", () => {
          expect(relaxed.properties("_border: 1px solid #fff; *width: 10px")).toBe(
            "_border: 1px solid #fff; *width: 10px",
          );
        });
      });

      describe("when :allow_hacks is false", () => {
        it("should not allow common CSS hacks", () => {
          expect(custom.properties("_border: 1px solid #fff; *width: 10px")).toBe(" ");
        });
      });
    });

    describe("#stylesheet", () => {
      it("should sanitize a CSS stylesheet", () => {
        const css = `
          /* Yay CSS! */
          .foo { color: #fff; }
          #bar { background: url(yay.jpg); }

          @media screen (max-width:480px) {
            .foo { width: 400px; }
            #bar:not(.baz) { height: 100px; }
          }
        `.trim();

        expect(default_.stylesheet(css).trim()).toBe(
          `
          .foo {  }
          #bar {  }
        `.trim(),
        );

        expect(relaxed.stylesheet(css)).toBe(css);

        expect(custom.stylesheet(css).trim()).toBe(
          `
          .foo { color: #fff; }
          #bar {  }
        `.trim(),
        );
      });

      describe("when :allow_comments is true", () => {
        it("should preserve comments", () => {
          expect(relaxed.stylesheet(".foo { color: #fff; /* comment */ width: 100px; }")).toBe(
            ".foo { color: #fff; /* comment */ width: 100px; }",
          );

          expect(relaxed.stylesheet(".foo { color: #fff; /* \n\ncomment */ width: 100px; }")).toBe(
            ".foo { color: #fff; /* \n\ncomment */ width: 100px; }",
          );
        });

        it("should keep tokens separated by a comment in an at-rule prelude separate", () => {
          expect(relaxed.stylesheet("@media/**/screen { a { color: red } }")).toBe(
            "@media/**/screen { a { color: red } }",
          );

          expect(
            relaxed.stylesheet("@media screen and/**/(min-width: 1px) { a { color: red } }"),
          ).toBe("@media screen and/**/(min-width: 1px) { a { color: red } }");

          expect(relaxed.stylesheet("@media /* comment */ screen { a { color: red } }")).toBe(
            "@media  screen { a { color: red } }",
          );
        });
      });

      describe("when :allow_comments is false", () => {
        it("should strip comments", () => {
          expect(custom.stylesheet(".foo { color: #fff; /* comment */ width: 100px; }")).toBe(
            ".foo { color: #fff;  width: 100px; }",
          );

          expect(custom.stylesheet(".foo { color: #fff; /* \n\ncomment */ width: 100px; }")).toBe(
            ".foo { color: #fff;  width: 100px; }",
          );
        });

        it("should keep tokens separated by a comment separate", () => {
          expect(custom.stylesheet("a/**/b { color: red }")).toBe("a/**/b { color: red }");

          expect(custom.stylesheet("a/**/.b/**/#c/**/:hover/**/>/**/d { color: red }")).toBe(
            "a.b#c:hover>d { color: red }",
          );
        });
      });

      describe("when :allow_hacks is true", () => {
        it("should allow common CSS hacks", () => {
          expect(relaxed.stylesheet(".foo { _border: 1px solid #fff; *width: 10px }")).toBe(
            ".foo { _border: 1px solid #fff; *width: 10px }",
          );
        });
      });

      describe("when :allow_hacks is false", () => {
        it("should not allow common CSS hacks", () => {
          expect(custom.stylesheet(".foo { _border: 1px solid #fff; *width: 10px }")).toBe(
            ".foo {  }",
          );
        });
      });
    });

    describe("#tree!", () => {
      it("should sanitize a Crass CSS parse tree", () => {
        const tree = Crass.parse(
          "@import url(foo.css);\n" +
            ".foo { background: #fff; font: 16pt 'Comic Sans MS'; }\n" +
            "#bar { top: 125px; background: green; }",
        );

        expect(custom.treeBang(tree)).toBe(tree);

        expect(Crass.Parser.stringify(tree)).toBe(
          "\n" + ".foo { background: #fff;  }\n" + "#bar {  background: green; }",
        );
      });
    });
  });

  describe("class methods", () => {
    describe(".properties", () => {
      it("should sanitize CSS properties with the given config", () => {
        const css = 'background: #fff; width: expression(alert("hi"));';

        expect(Sanitize.CSS.properties(css)).toBe(" ");
        expect(Sanitize.CSS.properties(css, Sanitize.Config.RELAXED.css)).toBe(
          "background: #fff; ",
        );
        expect(Sanitize.CSS.properties(css, { properties: ["background", "color", "width"] })).toBe(
          "background: #fff; ",
        );
      });
    });

    describe(".stylesheet", () => {
      it("should sanitize a CSS stylesheet with the given config", () => {
        const css = `
          /* Yay CSS! */
          .foo { color: #fff; }
          #bar { background: url(yay.jpg); }

          @media screen (max-width:480px) {
            .foo { width: 400px; }
            #bar:not(.baz) { height: 100px; }
          }
        `.trim();

        expect(Sanitize.CSS.stylesheet(css).trim()).toBe(
          `
          .foo {  }
          #bar {  }
        `.trim(),
        );

        expect(Sanitize.CSS.stylesheet(css, Sanitize.Config.RELAXED.css)).toBe(css);

        expect(
          Sanitize.CSS.stylesheet(css, { properties: ["background", "color", "width"] }).trim(),
        ).toBe(
          `
          .foo { color: #fff; }
          #bar {  }
        `.trim(),
        );
      });
    });

    describe(".tree!", () => {
      it("should sanitize a Crass CSS parse tree with the given config", () => {
        const tree = Crass.parse(
          "@import url(foo.css);\n" +
            ".foo { background: #fff; font: 16pt 'Comic Sans MS'; }\n" +
            "#bar { top: 125px; background: green; }",
        );

        expect(Sanitize.CSS.treeBang(tree, { properties: ["background", "color", "width"] })).toBe(
          tree,
        );

        expect(Crass.Parser.stringify(tree)).toBe(
          "\n" + ".foo { background: #fff;  }\n" + "#bar {  background: green; }",
        );
      });
    });
  });

  describe("functionality", () => {
    let relaxed: InstanceType<typeof Sanitize.CSS>;
    beforeEach(() => {
      relaxed = new Sanitize.CSS(Sanitize.Config.RELAXED.css);
    });

    it("should parse the contents of @media rules properly", () => {
      let css = '@media { p[class="center"] { text-align: center; }}';
      expect(relaxed.stylesheet(css)).toBe(css);

      css = `
        @media (max-width: 720px) {
          p.foo > .bar { float: right; width: expression(body.scrollLeft + 50 + 'px'); }
          #baz { color: green; }

          @media (orientation: portrait) {
            #baz { color: red; }
          }
        }
      `.trim();

      expect(relaxed.stylesheet(css)).toBe(
        `
        @media (max-width: 720px) {
          p.foo > .bar { float: right;  }
          #baz { color: green; }

          @media (orientation: portrait) {
            #baz { color: red; }
          }
        }
      `.trim(),
      );
    });

    it("should parse @page rules properly", () => {
      const css = `
        @page { margin: 2cm } /* All margins set to 2cm */

        @page :right {
          @top-center { content: "Preliminary edition" }
          @bottom-center { content: counter(page) }
        }

        @page {
          size: 8.5in 11in;
          margin: 10%;

          @top-left {
            content: "Hamlet";
          }
          @top-right {
            content: "Page " counter(page);
          }
        }
      `.trim();

      expect(relaxed.stylesheet(css)).toBe(css);
    });

    describe(":at_rules", () => {
      it("should remove blockless at-rules that aren't allowlisted", () => {
        const css = `
          @charset 'utf-8';
          @import url('foo.css');
          .foo { color: green; }
        `.trim();

        expect(relaxed.stylesheet(css).trim()).toBe(
          `
          .foo { color: green; }
        `.trim(),
        );
      });

      it("preserves allowlisted @container at-rules", () => {
        const css = `
          @container (width > 400px) {
            h2 {
              font-size: 1.5em;
            }
          }

          /* with an optional <container-name> */
          @container tall (height > 30rem) {
            h2 {
              line-height: 1.6;
            }
          }

          /* multiple queries in a single condition */
          @container (width > 400px) and style(--responsive: true) {
            h2 {
              font-size: 1.5em;
            }
          }

          /* condition list */
          @container card (width > 400px), style(--responsive: true) {
            h2 {
              font-size: 1.5em;
            }
          }
        `.trim();

        expect(relaxed.stylesheet(css).trim()).toBe(css);
      });

      describe("when blockless at-rules are allowlisted", () => {
        let scss: InstanceType<typeof Sanitize.CSS>;
        beforeEach(() => {
          scss = new Sanitize.CSS(
            Sanitize.Config.merge(Sanitize.Config.RELAXED.css, {
              atRules: ["charset", "import"],
            }),
          );
        });

        it("should not remove them", () => {
          const css = `
            @charset 'utf-8';
            @import url('foo.css');
            .foo { color: green; }
          `.trim();

          expect(scss.stylesheet(css)).toBe(
            `
            @charset 'utf-8';
            @import url('foo.css');
            .foo { color: green; }
          `.trim(),
          );
        });

        it("should remove them if they have invalid blocks", () => {
          const css = `
            @charset { color: green }
            @import { color: green }
            .foo { color: green; }
          `.trim();

          expect(scss.stylesheet(css).trim()).toBe(
            `
            .foo { color: green; }
          `.trim(),
          );
        });
      });

      describe("when validating @import rules", () => {
        describe("with no validation proc specified", () => {
          let scss: InstanceType<typeof Sanitize.CSS>;
          beforeEach(() => {
            scss = new Sanitize.CSS(
              Sanitize.Config.merge(Sanitize.Config.RELAXED.css, { atRules: ["import"] }),
            );
          });

          it("should allow any URL value", () => {
            const css = `
              @import url('https://somesite.com/something.css');
            `.trim();

            expect(scss.stylesheet(css).trim()).toBe(
              `
              @import url('https://somesite.com/something.css');
            `.trim(),
            );
          });
        });

        describe("with a validation proc specified", () => {
          let scss: InstanceType<typeof Sanitize.CSS>;
          beforeEach(() => {
            const googleFontValidator = (url: string) =>
              url.startsWith("https://fonts.googleapis.com");

            scss = new Sanitize.CSS(
              Sanitize.Config.merge(Sanitize.Config.RELAXED.css, {
                atRules: ["import"],
                importUrlValidator: googleFontValidator,
              }),
            );
          });

          it("should allow a google fonts url", () => {
            const css = `
              @import 'https://fonts.googleapis.com/css?family=Indie+Flower';
              @import url('https://fonts.googleapis.com/css?family=Indie+Flower');
            `.trim();

            expect(scss.stylesheet(css).trim()).toBe(
              `
              @import 'https://fonts.googleapis.com/css?family=Indie+Flower';
              @import url('https://fonts.googleapis.com/css?family=Indie+Flower');
            `.trim(),
            );
          });

          it("should not allow a nasty url", () => {
            const css = `
              @import 'https://fonts.googleapis.com/css?family=Indie+Flower';
              @import 'https://nastysite.com/nasty_hax0r.css';
              @import url('https://nastysite.com/nasty_hax0r.css');
            `.trim();

            expect(scss.stylesheet(css).trim()).toBe(
              `
              @import 'https://fonts.googleapis.com/css?family=Indie+Flower';
            `.trim(),
            );
          });

          it("should not allow a blank url", () => {
            const css = `
              @import 'https://fonts.googleapis.com/css?family=Indie+Flower';
              @import '';
              @import url('');
            `.trim();

            expect(scss.stylesheet(css).trim()).toBe(
              `
              @import 'https://fonts.googleapis.com/css?family=Indie+Flower';
            `.trim(),
            );
          });
        });
      });
    });
  });
});
