import { beforeEach, describe, expect, it } from "vitest";
import { HTML4, HTML5, Nokogiri, VersionInfo, XML, type Node } from "@blazetrails/nokogiri";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { Sanitize } from "@blazetrails/sanitize";

await Nokogiri.loadPath["nokogiri/extension"]();

describe("Malicious HTML", () => {
  let s: Sanitize;
  beforeEach(() => {
    s = new Sanitize(Sanitize.Config.RELAXED);
  });

  describe("comments", () => {
    it("should not allow script injection via conditional comments", () => {
      expect(s.fragment("<!--[if gte IE 4]>\n<script>alert('XSS');</script>\n<![endif]-->")).toBe(
        "",
      );
    });
  });

  describe("interpolation (ERB, PHP, etc.)", () => {
    it("should escape ERB-style tags", () => {
      expect(s.fragment("<% naughty_ruby_code %>")).toBe("&lt;% naughty_ruby_code %&gt;");

      expect(s.fragment("<%= naughty_ruby_code %>")).toBe("&lt;%= naughty_ruby_code %&gt;");
    });

    it("should remove PHP-style tags", () => {
      expect(s.fragment("<? naughtyPHPCode(); ?>")).toBe("");

      expect(s.fragment("<?= naughtyPHPCode(); ?>")).toBe("");
    });
  });

  describe("<body>", () => {
    it("should not be possible to inject JS via a malformed event attribute", () => {
      expect(
        s.document(
          '<html><head></head><body onload!#$%&()*~+-_.,:;?@[/|\\]^`=alert("XSS")></body></html>',
        ),
      ).toBe("<html><head></head><body></body></html>");
    });
  });

  describe("<iframe>", () => {
    it("should not be possible to inject an iframe using an improperly closed tag", () => {
      expect(s.fragment("<iframe src=http://ha.ckers.org/scriptlet.html <")).toBe("");
    });
  });

  describe("<img>", () => {
    it("should not be possible to inject JS via an unquoted <img> src attribute", () => {
      expect(s.fragment("<img src=javascript:alert('XSS')>")).toBe("<img>");
    });

    it("should not be possible to inject JS using grave accents as <img> src delimiters", () => {
      expect(s.fragment("<img src=`javascript:alert('XSS')`>")).toBe("<img>");
    });

    it("should not be possible to inject <script> via a malformed <img> tag", () => {
      expect(s.fragment('<img """><script>alert("XSS")</script>">')).toBe('<img>"&gt;');
    });

    it("should not be possible to inject protocol-based JS", () => {
      expect(
        s.fragment(
          "<img src=&#106;&#97;&#118;&#97;&#115;&#99;&#114;&#105;&#112;&#116;&#58;&#97;&#108;&#101;&#114;&#116;&#40;&#39;&#88;&#83;&#83;&#39;&#41;>",
        ),
      ).toBe("<img>");

      expect(
        s.fragment(
          "<img src=&#0000106&#0000097&#0000118&#0000097&#0000115&#0000099&#0000114&#0000105&#0000112&#0000116&#0000058&#0000097&#0000108&#0000101&#0000114&#0000116&#0000040&#0000039&#0000088&#0000083&#0000083&#0000039&#0000041>",
        ),
      ).toBe("<img>");

      expect(
        s.fragment(
          "<img src=&#x6A&#x61&#x76&#x61&#x73&#x63&#x72&#x69&#x70&#x74&#x3A&#x61&#x6C&#x65&#x72&#x74&#x28&#x27&#x58&#x53&#x53&#x27&#x29>",
        ),
      ).toBe("<img>");

      expect(s.fragment("<img src=\"jav&#x09;ascript:alert('XSS');\">")).toBe("<img>");

      expect(s.fragment("<img src=\"jav&#x0A;ascript:alert('XSS');\">")).toBe("<img>");

      expect(s.fragment("<img src=\"jav&#x0D;ascript:alert('XSS');\">")).toBe("<img>");

      expect(s.fragment('<img src=java\0script:alert("XSS")>')).toBe("<img>");

      expect(s.fragment("<img src=\" &#14;  javascript:alert('XSS');\">")).toBe("<img>");

      expect(s.fragment("<img src=\"j\na v\tascript://alert('XSS');\">")).toBe("<img>");
    });

    it("should not be possible to inject protocol-based JS via whitespace", () => {
      expect(s.fragment("<img src=\"jav\tascript:alert('XSS');\">")).toBe("<img>");
    });

    it("should not be possible to inject JS using a half-open <img> tag", () => {
      expect(s.fragment("<img src=\"javascript:alert('XSS')\"")).toBe("");
    });
  });

  describe("<script>", () => {
    it("should not be possible to inject <script> using a malformed non-alphanumeric tag name", () => {
      expect(s.fragment('<script/xss src="http://ha.ckers.org/xss.js">alert(1)</script>')).toBe("");
    });

    it("should not be possible to inject <script> via extraneous open brackets", () => {
      expect(s.fragment('<<script>alert("XSS");//<</script>')).toBe("&lt;");
    });
  });

  describe("unsafe libxml2 server-side includes in attributes", () => {
    const usingUnpatchedLibxml2 = VersionInfo.instance().isLibxml2UsingSystem();

    const tagConfigs = [
      {
        tagName: "a",
        escapedAttrs: ["action", "href", "src", "name"],
        unescapedAttrs: [],
      },

      {
        tagName: "div",
        escapedAttrs: ["action", "href", "src"],
        unescapedAttrs: ["name"],
      },
    ];

    beforeEach(() => {
      s = new Sanitize({
        elements: ["a", "div"],

        attributes: {
          ":all": ["action", "href", "src", "name"],
        },
      });
    });

    for (const tagConfig of tagConfigs) {
      const tagName = tagConfig.tagName;

      for (const attrName of tagConfig.escapedAttrs) {
        const input = `<${tagName} ${attrName}='examp<!--" onmouseover=alert(1)>-->le.com'>foo</${tagName}>`;

        it.skipIf(usingUnpatchedLibxml2)("should escape unsafe characters in attributes", () => {
          expect(s.fragment(input)).toBe(
            `<${tagName} ${attrName}="examp&lt;!--%22%20onmouseover=alert(1)&gt;--&gt;le.com">foo</${tagName}>`,
          );

          const fragment = HTML4.fragment(input);
          s.nodeBang(fragment);
          expect(fragment.toHtml()).toBe(
            `<${tagName} ${attrName}="examp&lt;!--%22%20onmouseover=alert(1)&gt;--&gt;le.com">foo</${tagName}>`,
          );
        });

        it("should round-trip to the same output", () => {
          const output = s.fragment(input);
          expect(s.fragment(output)).toBe(output);
        });
      }

      for (const attrName of tagConfig.unescapedAttrs) {
        const input = `<${tagName} ${attrName}='examp<!--" onmouseover=alert(1)>-->le.com'>foo</${tagName}>`;

        it.skipIf(usingUnpatchedLibxml2)("should not escape characters unnecessarily", () => {
          expect(s.fragment(input)).toBe(
            `<${tagName} ${attrName}="examp&lt;!--&quot; onmouseover=alert(1)&gt;--&gt;le.com">foo</${tagName}>`,
          );

          const fragment = HTML4.fragment(input);
          s.nodeBang(fragment);
          expect(fragment.toHtml()).toBe(
            `<${tagName} ${attrName}='examp&lt;!--" onmouseover=alert(1)&gt;--&gt;le.com'>foo</${tagName}>`,
          );
        });

        it("should round-trip to the same output", () => {
          const output = s.fragment(input);
          expect(s.fragment(output)).toBe(output);
        });
      }
    }
  });

  describe("foreign content bypass in relaxed config", () => {
    it("prevents a sanitization bypass via carefully crafted foreign content", () => {
      for (const tagName of [
        "iframe",
        "noembed",
        "noframes",
        "noscript",
        "plaintext",
        "script",
        "style",
        "xmp",
      ]) {
        expect(
          s.fragment(`<math><${tagName}>/*&lt;/${tagName}&gt;&lt;img src onerror=alert(1)>*/`),
        ).toBe("");

        expect(
          s.fragment(`<svg><${tagName}>/*&lt;/${tagName}&gt;&lt;img src onerror=alert(1)>*/`),
        ).toBe("");
      }
    });
  });

  describe("foreign content bypass in unsafe custom config that allows MathML or SVG", () => {
    const unescapedContentElements = ["noembed", "noframes", "plaintext", "script", "xmp"];

    const removedContentElements = ["iframe"];

    const removedElements = ["noscript", "style"];

    beforeEach(() => {
      s = new Sanitize(
        Sanitize.Config.merge(Sanitize.Config.RELAXED, {
          elements: [
            ...Sanitize.Config.RELAXED.elements,
            ...unescapedContentElements,
            ...removedContentElements,
            "math",
            "svg",
          ],
        }),
      );
    });

    for (const name of unescapedContentElements) {
      it(`forcibly escapes text content inside \`<${name}>\` in a MathML namespace`, () => {
        expect(s.fragment(`<math><${name}>&lt;img src=x onerror=alert(1)&gt;</${name}>`)).toBe(
          `<math><${name}>&lt;img src=x onerror=alert(1)&gt;</${name}></math>`,
        );
      });

      it(`forcibly escapes text content inside \`<${name}>\` in an SVG namespace`, () => {
        expect(s.fragment(`<svg><${name}>&lt;img src=x onerror=alert(1)&gt;</${name}>`)).toBe(
          `<svg><${name}>&lt;img src=x onerror=alert(1)&gt;</${name}></svg>`,
        );
      });
    }

    for (const name of removedContentElements) {
      it(`removes text content inside \`<${name}>\` in a MathML namespace`, () => {
        expect(s.fragment(`<math><${name}>&lt;img src=x onerror=alert(1)&gt;</${name}>`)).toBe(
          `<math><${name}></${name}></math>`,
        );
      });

      it(`removes text content inside \`<${name}>\` in an SVG namespace`, () => {
        expect(s.fragment(`<svg><${name}>&lt;img src=x onerror=alert(1)&gt;</${name}>`)).toBe(
          `<svg><${name}></${name}></svg>`,
        );
      });
    }

    for (const name of removedElements) {
      it(`removes \`<${name}>\` elements in a MathML namespace`, () => {
        expect(s.fragment(`<math><${name}>&lt;img src=x onerror=alert(1)&gt;</${name}>`)).toBe(
          "<math></math>",
        );
      });

      it(`removes \`<${name}>\` elements in an SVG namespace`, () => {
        expect(s.fragment(`<svg><${name}>&lt;img src=x onerror=alert(1)&gt;</${name}>`)).toBe(
          "<svg></svg>",
        );
      });
    }
  });

  describe("sanitization bypass by exploiting scripting-disabled <noscript> behavior", () => {
    beforeEach(() => {
      s = new Sanitize(
        Sanitize.Config.merge(Sanitize.Config.RELAXED, {
          elements: [...Sanitize.Config.RELAXED.elements, "noscript"],
        }),
      );
    });

    it("is prevented by removing `<noscript>` elements regardless of the allowlist", () => {
      expect(
        s.fragment("<noscript><div id='</noscript>&lt;img src=x onerror=alert(1)&gt; '>"),
      ).toBe("");
    });
  });

  describe("foreign content namespace confusion", () => {
    const textContentElements = ["noembed", "noframes", "textarea", "title", "xmp"];

    for (const name of textContentElements) {
      describe(`with \`<${name}>\``, () => {
        beforeEach(() => {
          s = new Sanitize(
            Sanitize.Config.merge(Sanitize.Config.RELAXED, {
              allowComments: true,
              elements: [...Sanitize.Config.RELAXED.elements, name],
              removeContents: false,
            }),
          );
        });

        for (const [namespace, integrationPoint] of Object.entries({
          math: "mi",
          svg: "foreignObject",
        })) {
          const htmlChildren = namespace === "svg" && name === "title";

          it(`prevents attribute values inside \`<${name}>\` in a \`<${namespace}>\` element from breaking out`, () => {
            expect(
              s.fragment(
                `<${namespace}><${name}><a title="</${name}><img src=x onerror=alert(1)>">`,
              ),
            ).toBe(
              htmlChildren
                ? `<a title="&lt;/${name}&gt;&lt;img src=x onerror=alert(1)&gt;"></a>`
                : "",
            );
          });

          it(`prevents comments inside \`<${name}>\` in a \`<${namespace}>\` element from breaking out`, () => {
            expect(
              s.fragment(`<${namespace}><${name}><!--</${name}><img src=x onerror=alert(1)>-->`),
            ).toBe(`<!--</${name}><img src=x onerror=alert(1)>-->`);

            expect(
              s.fragment(`<${namespace}><${name}><a><!--</${name}><img src=x onerror=alert(1)>-->`),
            ).toBe(
              htmlChildren
                ? `<a><!--</${name}><img src=x onerror=alert(1)>--></a>`
                : `<!--</${name}><img src=x onerror=alert(1)>-->`,
            );
          });

          for (const rawTextName of ["noembed", "noframes", "plaintext", "xmp"].filter(
            (rawTextName) => rawTextName !== name,
          )) {
            it(`prevents the contents of \`<${rawTextName}>\` inside \`<${name}>\` in a \`<${namespace}>\` element from breaking out`, () => {
              const s = new Sanitize(
                Sanitize.Config.merge(Sanitize.Config.RELAXED, {
                  elements: [
                    ...Sanitize.Config.RELAXED.elements,
                    integrationPoint,
                    name,
                    rawTextName,
                  ],
                  removeContents: false,
                }),
              );

              expect(
                s.fragment(
                  `<${namespace}><${name}><${integrationPoint}><${rawTextName}></${name}><img src=x onerror=alert(1)>`,
                ),
              ).toBe(`<${rawTextName}></${name}><img src=x onerror=alert(1)></${rawTextName}>`);
            });
          }
        }
      });
    }

    describe("with `<select>`", () => {
      for (const [namespace, integrationPoint] of Object.entries({
        math: "mi",
        svg: "foreignObject",
      })) {
        for (const rawTextName of ["noembed", "noframes", "plaintext", "xmp"]) {
          it(`prevents the contents of \`<${rawTextName}>\` inside \`<select>\` in a \`<${namespace}>\` element from breaking out`, () => {
            const s = new Sanitize({
              elements: ["input", "option", "select", rawTextName],
              removeContents: false,
            });

            expect(
              s.fragment(
                `<${namespace}><select><${integrationPoint}><${rawTextName}><input><img src=x onerror=alert(1)>`,
              ),
            ).toBe(`<${rawTextName}><input><img src=x onerror=alert(1)></${rawTextName}>`);

            expect(
              s.fragment(
                `<${namespace}><select><option><${integrationPoint}><${rawTextName}><input><img src=x onerror=alert(1)>`,
              ),
            ).toBe(`<${rawTextName}><input><img src=x onerror=alert(1)></${rawTextName}>`);
          });
        }
      }
    });
  });

  describe("raw text elements inside `<select>` via `<template>`", () => {
    for (const rawTextName of ["noembed", "noframes", "plaintext", "style", "xmp"]) {
      describe(`with \`<${rawTextName}>\``, () => {
        beforeEach(() => {
          s = new Sanitize(
            Sanitize.Config.merge(Sanitize.Config.RELAXED, {
              elements: [
                ...Sanitize.Config.RELAXED.elements,
                "optgroup",
                "option",
                "select",
                rawTextName,
              ],
              removeContents: false,
            }),
          );
        });

        for (const [prefix, [open, close]] of Object.entries({
          "<select>": ["<select>", "</select>"],
          "<select><option>": ["<select><option>", "</option></select>"],
          "<select><optgroup><option>": [
            "<select><optgroup><option>",
            "</option></optgroup></select>",
          ],
        })) {
          it(`prevents the contents of \`<${rawTextName}>\` inside \`<template>\` in \`${prefix}\` from breaking out`, () => {
            expect(
              s.fragment(`${prefix}<template><${rawTextName}><input><img src=x onerror=alert(1)>`),
            ).toBe(`${open}&lt;input&gt;&lt;img src=x onerror=alert(1)&gt;${close}`);

            expect(
              s.fragment(
                `${prefix}<template><div><${rawTextName}><input><img src=x onerror=alert(1)>`,
              ),
            ).toBe(`${open} &lt;input&gt;&lt;img src=x onerror=alert(1)&gt; ${close}`);
          });
        }
      });
    }
  });

  describe("unescaped text element containing its own end tag", () => {
    beforeEach(() => {
      s = new Sanitize({
        elements: ["b", "noembed", "noframes", "script", "svg", "xmp"],
        removeContents: ["script"],
      });
    });

    function buildFragment(name: string) {
      const frag = HTML5.fragment(`<${name}></${name}>`);
      return [frag, frag.atCss(name)!] as const;
    }

    function text(node: Node, content: string) {
      return new XML.Text(content, node.document);
    }

    for (const name of ["noembed", "noframes", "script", "xmp"]) {
      it(`removes the contents of \`<${name}>\` if its text contains \`</${name}>\``, () => {
        const [frag, node] = buildFragment(name);
        node.append(text(node, `</${name}><img src=x onerror=alert(1)>`));
        s.nodeBang(frag);

        expect(frag.toHtml()).toBe(`<${name}></${name}>`);
      });
    }

    it("matches end tags case-insensitively and with any valid terminator", () => {
      for (const endTag of [
        "</XMP>",
        "</xmp ",
        "</xmp\t",
        "</xmp\n",
        "</xmp\f",
        "</xmp\r",
        "</xmp/",
      ]) {
        const [frag, node] = buildFragment("xmp");
        node.append(text(node, `${endTag}<img src=x onerror=alert(1)>`));
        s.nodeBang(frag);

        expect(frag.toHtml(), `end tag: ${rbInspect(endTag)}`).toBe("<xmp></xmp>");
      }
    });

    it("removes the contents if the end tag is split across adjacent text nodes", () => {
      const [frag, node] = buildFragment("xmp");
      node.append(text(node, "</xm"));
      node.append(text(node, "p><img src=x onerror=alert(1)>"));
      s.nodeBang(frag);

      expect(frag.toHtml()).toBe("<xmp></xmp>");
    });

    it("removes the contents if the end tag is in the text of a removed child element", () => {
      const [frag, node] = buildFragment("xmp");
      node.append(frag.document.createElement("b", "</xmp><img src=x onerror=alert(1)>"));
      s.nodeBang(frag);

      expect(frag.toHtml()).toBe("<xmp></xmp>");
    });

    it("removes the contents if the end tag is formed by removing an element between text nodes", () => {
      const [frag, node] = buildFragment("xmp");
      node.append(text(node, "</xmp"));
      node.append(frag.document.createElement("script", "x"));
      node.append(text(node, "><img src=x onerror=alert(1)>"));
      s.nodeBang(frag);

      expect(frag.toHtml()).toBe("<xmp></xmp>");
    });

    it("removes the contents if the end tag is in a CDATA section", () => {
      const [frag, node] = buildFragment("xmp");
      node.append(new XML.CDATA(frag.document, "</xmp><img src=x onerror=alert(1)>"));
      s.nodeBang(frag);

      expect(frag.toHtml()).toBe("<xmp></xmp>");
    });

    it("keeps text that doesn't contain the element's own end tag", () => {
      for (const content of ["</xmpfoo><b>", "</xmp", "</noembed><b>", "<xmp><b>"]) {
        const [frag, node] = buildFragment("xmp");
        node.append(text(node, content));
        s.nodeBang(frag);

        expect(frag.toHtml(), `content: ${rbInspect(content)}`).toBe(`<xmp>${content}</xmp>`);
      }
    });

    it("keeps escaped text in a foreign element", () => {
      const frag = HTML5.fragment("<svg><xmp></xmp></svg>");
      const node = frag.atCss("xmp")!;
      node.append(text(node, "</xmp><img src=x onerror=alert(1)>"));
      s.nodeBang(frag);

      expect(frag.toHtml()).toBe(
        "<svg><xmp>&lt;/xmp&gt;&lt;img src=x onerror=alert(1)&gt;</xmp></svg>",
      );
    });

    it("keeps parsed text", () => {
      expect(s.fragment("<xmp>&lt;/xmp&gt;</xmp>")).toBe("<xmp>&lt;/xmp&gt;</xmp>");
    });
  });
});
