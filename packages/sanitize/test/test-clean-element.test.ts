import { beforeEach, describe, expect, it } from "vitest";
import { HTML5, Nokogiri, type Node } from "@blazetrails/nokogiri";
import { Set } from "@blazetrails/ruby-compat/set";
import { Sanitize } from "@blazetrails/sanitize";

await Nokogiri.loadPath["nokogiri/extension"]();

describe("Sanitize::Transformers::CleanElement", () => {
  const strings = {
    basic: {
      html: '<b>Lo<!-- comment -->rem</b> <a href="pants" title="foo" style="text-decoration: underline;">ipsum</a> <a href="http://foo.com/"><strong>dolor</strong></a> sit<br/>amet <style>.foo { color: #fff; }</style> <script>alert("hello world");</script>',
      default: "Lorem ipsum dolor sit amet  ",
      restricted: "<b>Lorem</b> ipsum <strong>dolor</strong> sit amet  ",
      basic:
        '<b>Lorem</b> <a href="pants" rel="nofollow">ipsum</a> <a href="http://foo.com/" rel="nofollow"><strong>dolor</strong></a> sit<br>amet  ',
      relaxed:
        '<b>Lorem</b> <a href="pants" title="foo" style="text-decoration: underline;">ipsum</a> <a href="http://foo.com/"><strong>dolor</strong></a> sit<br>amet <style>.foo { color: #fff; }</style> ',
    },

    malformed: {
      html: 'Lo<!-- comment -->rem</b> <a href=pants title="foo>ipsum <a href="http://foo.com/"><strong>dolor</a></strong> sit<br/>amet <script>alert("hello world");',
      default: "Lorem dolor sit amet ",
      restricted: "Lorem <strong>dolor</strong> sit amet ",
      basic: 'Lorem <a href="pants" rel="nofollow"><strong>dolor</strong></a> sit<br>amet ',
      relaxed:
        'Lorem <a href="pants" title="foo&gt;ipsum &lt;a href="><strong>dolor</strong></a> sit<br>amet ',
    },

    unclosed: {
      html: "<p>a</p><blockquote>b",
      default: " a  b ",
      restricted: " a  b ",
      basic: "<p>a</p><blockquote>b</blockquote>",
      relaxed: "<p>a</p><blockquote>b</blockquote>",
    },

    malicious: {
      html: '<b>Lo<!-- comment -->rem</b> <a href="javascript:pants" title="foo">ipsum</a> <a href="http://foo.com/"><strong>dolor</strong></a> sit<br/>amet <<foo>script>alert("hello world");</script>',
      default: 'Lorem ipsum dolor sit amet &lt;script&gt;alert("hello world");',
      restricted:
        '<b>Lorem</b> ipsum <strong>dolor</strong> sit amet &lt;script&gt;alert("hello world");',
      basic:
        '<b>Lorem</b> <a rel="nofollow">ipsum</a> <a href="http://foo.com/" rel="nofollow"><strong>dolor</strong></a> sit<br>amet &lt;script&gt;alert("hello world");',
      relaxed:
        '<b>Lorem</b> <a title="foo">ipsum</a> <a href="http://foo.com/"><strong>dolor</strong></a> sit<br>amet &lt;script&gt;alert("hello world");',
    },
  };

  const protocols = {
    "protocol-based JS injection: simple, no spaces": {
      html: "<a href=\"javascript:alert('XSS');\">foo</a>",
      default: "foo",
      restricted: "foo",
      basic: '<a rel="nofollow">foo</a>',
      relaxed: "<a>foo</a>",
    },

    "protocol-based JS injection: simple, spaces before": {
      html: "<a href=\"javascript    :alert('XSS');\">foo</a>",
      default: "foo",
      restricted: "foo",
      basic: '<a rel="nofollow">foo</a>',
      relaxed: "<a>foo</a>",
    },

    "protocol-based JS injection: simple, spaces after": {
      html: "<a href=\"javascript:    alert('XSS');\">foo</a>",
      default: "foo",
      restricted: "foo",
      basic: '<a rel="nofollow">foo</a>',
      relaxed: "<a>foo</a>",
    },

    "protocol-based JS injection: simple, spaces before and after": {
      html: "<a href=\"javascript    :   alert('XSS');\">foo</a>",
      default: "foo",
      restricted: "foo",
      basic: '<a rel="nofollow">foo</a>',
      relaxed: "<a>foo</a>",
    },

    "protocol-based JS injection: preceding colon": {
      html: "<a href=\":javascript:alert('XSS');\">foo</a>",
      default: "foo",
      restricted: "foo",
      basic: '<a rel="nofollow">foo</a>',
      relaxed: "<a>foo</a>",
    },

    "protocol-based JS injection: UTF-8 encoding": {
      html: '<a href="javascript&#58;">foo</a>',
      default: "foo",
      restricted: "foo",
      basic: '<a rel="nofollow">foo</a>',
      relaxed: "<a>foo</a>",
    },

    "protocol-based JS injection: long UTF-8 encoding": {
      html: '<a href="javascript&#0058;">foo</a>',
      default: "foo",
      restricted: "foo",
      basic: '<a rel="nofollow">foo</a>',
      relaxed: "<a>foo</a>",
    },

    "protocol-based JS injection: long UTF-8 encoding without semicolons": {
      html: "<a href=&#0000106&#0000097&#0000118&#0000097&#0000115&#0000099&#0000114&#0000105&#0000112&#0000116&#0000058&#0000097&#0000108&#0000101&#0000114&#0000116&#0000040&#0000039&#0000088&#0000083&#0000083&#0000039&#0000041>foo</a>",
      default: "foo",
      restricted: "foo",
      basic: '<a rel="nofollow">foo</a>',
      relaxed: "<a>foo</a>",
    },

    "protocol-based JS injection: hex encoding": {
      html: '<a href="javascript&#x3A;">foo</a>',
      default: "foo",
      restricted: "foo",
      basic: '<a rel="nofollow">foo</a>',
      relaxed: "<a>foo</a>",
    },

    "protocol-based JS injection: long hex encoding": {
      html: '<a href="javascript&#x003A;">foo</a>',
      default: "foo",
      restricted: "foo",
      basic: '<a rel="nofollow">foo</a>',
      relaxed: "<a>foo</a>",
    },

    "protocol-based JS injection: hex encoding without semicolons": {
      html: "<a href=&#x6A&#x61&#x76&#x61&#x73&#x63&#x72&#x69&#x70&#x74&#x3A&#x61&#x6C&#x65&#x72&#x74&#x28&#x27&#x58&#x53&#x53&#x27&#x29>foo</a>",
      default: "foo",
      restricted: "foo",
      basic: '<a rel="nofollow">foo</a>',
      relaxed: "<a>foo</a>",
    },

    "protocol-based JS injection: null char": {
      html: '<img src=java\0script:alert("XSS")>',
      default: "",
      restricted: "",
      basic: "",
      relaxed: "<img>",
    },

    "protocol-based JS injection: invalid URL char": {
      html: '<img src=java\\script:alert("XSS")>',
      default: "",
      restricted: "",
      basic: "",
      relaxed: "<img>",
    },

    "protocol-based JS injection: spaces and entities": {
      html: "<img src=\" &#14;  javascript:alert('XSS');\">",
      default: "",
      restricted: "",
      basic: "",
      relaxed: "<img>",
    },

    "protocol whitespace": {
      html: '<a href=" http://example.com/"></a>',
      default: "",
      restricted: "",
      basic: '<a href="http://example.com/" rel="nofollow"></a>',
      relaxed: '<a href="http://example.com/"></a>',
    },
  };

  describe("Default config", () => {
    it("should remove non-allowlisted elements, leaving safe contents behind", () => {
      expect(Sanitize.fragment('foo <b>bar</b> <strong><a href="#a">baz</a></strong> quux')).toBe(
        "foo bar baz quux",
      );

      expect(Sanitize.fragment('<script>alert("<xss>");</script>')).toBe("");

      expect(Sanitize.fragment('<<script>script>alert("<xss>");</<script>>')).toBe("&lt;");

      expect(Sanitize.fragment('< script <>> alert("<xss>");</script>')).toBe(
        '&lt; script &lt;&gt;&gt; alert("");',
      );
    });

    it("should surround the contents of :whitespace_elements with space characters when removing the element", () => {
      expect(Sanitize.fragment("foo<div>bar</div>baz")).toBe("foo bar baz");

      expect(Sanitize.fragment("foo<br>bar<br>baz")).toBe("foo bar baz");

      expect(Sanitize.fragment("foo<hr>bar<hr>baz")).toBe("foo bar baz");
    });

    it("should not choke on several instances of the same element in a row", () => {
      expect(
        Sanitize.fragment(
          '<img src="http://www.google.com/intl/en_ALL/images/logo.gif"><img src="http://www.google.com/intl/en_ALL/images/logo.gif"><img src="http://www.google.com/intl/en_ALL/images/logo.gif"><img src="http://www.google.com/intl/en_ALL/images/logo.gif">',
        ),
      ).toBe("");
    });

    it("should not preserve the content of removed `iframe` elements", () => {
      expect(Sanitize.fragment("<iframe>hello! <script>alert(0)</script></iframe>")).toBe("");
    });

    it("should not preserve the content of removed `math` elements", () => {
      expect(Sanitize.fragment("<math>hello! <script>alert(0)</script></math>")).toBe("");
    });

    it("should not preserve the content of removed `noembed` elements", () => {
      expect(Sanitize.fragment("<noembed>hello! <script>alert(0)</script></noembed>")).toBe("");
    });

    it("should not preserve the content of removed `noframes` elements", () => {
      expect(Sanitize.fragment("<noframes>hello! <script>alert(0)</script></noframes>")).toBe("");
    });

    it("should not preserve the content of removed `noscript` elements", () => {
      expect(Sanitize.fragment("<noscript>hello! <script>alert(0)</script></noscript>")).toBe("");
    });

    it("should not preserve the content of removed `plaintext` elements", () => {
      expect(Sanitize.fragment("<plaintext>hello! <script>alert(0)</script>")).toBe("");
    });

    it("should not preserve the content of removed `script` elements", () => {
      expect(Sanitize.fragment("<script>hello! <script>alert(0)</script></script>")).toBe("");
    });

    it("should not preserve the content of removed `style` elements", () => {
      expect(Sanitize.fragment("<style>hello! <script>alert(0)</script></style>")).toBe("");
    });

    it("should not preserve the content of removed `svg` elements", () => {
      expect(Sanitize.fragment("<svg>hello! <script>alert(0)</script></svg>")).toBe("");
    });

    it("should not preserve the content of removed `xmp` elements", () => {
      expect(Sanitize.fragment("<xmp>hello! <script>alert(0)</script></xmp>")).toBe("");
    });

    for (const [name, data] of Object.entries(strings)) {
      it(`should clean ${name} HTML`, () => {
        expect(Sanitize.fragment(data.html)).toBe(data.default);
      });
    }

    for (const [name, data] of Object.entries(protocols)) {
      it(`should not allow ${name}`, () => {
        expect(Sanitize.fragment(data.html)).toBe(data.default);
      });
    }
  });

  describe("Restricted config", () => {
    let s: Sanitize;
    beforeEach(() => {
      s = new Sanitize(Sanitize.Config.RESTRICTED);
    });

    for (const [name, data] of Object.entries(strings)) {
      it(`should clean ${name} HTML`, () => {
        expect(s.fragment(data.html)).toBe(data.restricted);
      });
    }

    for (const [name, data] of Object.entries(protocols)) {
      it(`should not allow ${name}`, () => {
        expect(s.fragment(data.html)).toBe(data.restricted);
      });
    }
  });

  describe("Basic config", () => {
    let s: Sanitize;
    beforeEach(() => {
      s = new Sanitize(Sanitize.Config.BASIC);
    });

    it("should not choke on valueless attributes", () => {
      expect(s.fragment("foo <a href>foo</a> bar")).toBe(
        'foo <a href="" rel="nofollow">foo</a> bar',
      );
    });

    it("should downcase attribute names", () => {
      expect(s.fragment("<a HREF=\"javascript:alert('foo')\">bar</a>")).toBe(
        '<a rel="nofollow">bar</a>',
      );
    });

    for (const [name, data] of Object.entries(strings)) {
      it(`should clean ${name} HTML`, () => {
        expect(s.fragment(data.html)).toBe(data.basic);
      });
    }

    for (const [name, data] of Object.entries(protocols)) {
      it(`should not allow ${name}`, () => {
        expect(s.fragment(data.html)).toBe(data.basic);
      });
    }
  });

  describe("Relaxed config", () => {
    let s: Sanitize;
    beforeEach(() => {
      s = new Sanitize(Sanitize.Config.RELAXED);
    });

    it("should encode special chars in attribute values", () => {
      expect(
        s.fragment('<a href="http://example.com" title="<b>&eacute;xamples</b> & things">foo</a>'),
      ).toBe(
        '<a href="http://example.com" title="&lt;b&gt;éxamples&lt;/b&gt; &amp; things">foo</a>',
      );
    });

    for (const [name, data] of Object.entries(strings)) {
      it(`should clean ${name} HTML`, () => {
        expect(s.fragment(data.html)).toBe(data.relaxed);
      });
    }

    for (const [name, data] of Object.entries(protocols)) {
      it(`should not allow ${name}`, () => {
        expect(s.fragment(data.html)).toBe(data.relaxed);
      });
    }
  });

  describe("Custom configs", () => {
    it("should allow attributes on all elements if allowlisted under :all", () => {
      const input = '<p class="foo">bar</p>';

      expect(Sanitize.fragment(input)).toBe(" bar ");

      expect(Sanitize.fragment(input, { elements: ["p"], attributes: { ":all": ["class"] } })).toBe(
        input,
      );

      expect(Sanitize.fragment(input, { elements: ["p"], attributes: { div: ["class"] } })).toBe(
        "<p>bar</p>",
      );

      expect(
        Sanitize.fragment(input, {
          elements: ["p"],
          attributes: { p: ["title"], ":all": ["class"] },
        }),
      ).toBe(input);
    });

    it("should not allow relative URLs when relative URLs aren't allowlisted", () => {
      const input = '<a href="/foo/bar">Link</a>';

      expect(
        Sanitize.fragment(input, {
          elements: ["a"],
          attributes: { a: ["href"] },
          protocols: { a: { href: ["http"] } },
        }),
      ).toBe("<a>Link</a>");
    });

    it("should allow relative URLs containing colons when the colon is not in the first path segment", () => {
      const input = '<a href="/wiki/Special:Random">Random Page</a>';

      expect(
        Sanitize.fragment(input, {
          elements: ["a"],
          attributes: { a: ["href"] },
          protocols: { a: { href: [":relative"] } },
        }),
      ).toBe(input);
    });

    it("should allow relative URLs containing colons when the colon is part of an anchor", () => {
      let input = '<a href="#fn:1">Footnote 1</a>';

      expect(
        Sanitize.fragment(input, {
          elements: ["a"],
          attributes: { a: ["href"] },
          protocols: { a: { href: [":relative"] } },
        }),
      ).toBe(input);

      input = '<a href="somepage#fn:1">Footnote 1</a>';

      expect(
        Sanitize.fragment(input, {
          elements: ["a"],
          attributes: { a: ["href"] },
          protocols: { a: { href: [":relative"] } },
        }),
      ).toBe(input);
    });

    it("should remove the contents of filtered nodes when :remove_contents is true", () => {
      expect(
        Sanitize.fragment("foo bar <div>baz<span>quux</span></div>", { removeContents: true }),
      ).toBe("foo bar   ");
    });

    it("should remove the contents of specified nodes when :remove_contents is an Array or Set of element names as strings", () => {
      expect(
        Sanitize.fragment(
          'foo bar <div>baz<span>quux</span> <b>hi</b><script>alert("hello!");</script></div>',
          { removeContents: ["script", "span"] },
        ),
      ).toBe("foo bar  baz hi ");

      expect(
        Sanitize.fragment(
          'foo bar <div>baz<span>quux</span> <b>hi</b><script>alert("hello!");</script></div>',
          { removeContents: new Set(["script", "span"]) },
        ),
      ).toBe("foo bar  baz hi ");
    });

    it("should remove the contents of specified nodes when :remove_contents is an Array or Set of element names as symbols", () => {
      expect(
        Sanitize.fragment(
          'foo bar <div>baz<span>quux</span> <b>hi</b><script>alert("hello!");</script></div>',
          { removeContents: ["script", "span"] },
        ),
      ).toBe("foo bar  baz hi ");

      expect(
        Sanitize.fragment(
          'foo bar <div>baz<span>quux</span> <b>hi</b><script>alert("hello!");</script></div>',
          { removeContents: new Set(["script", "span"]) },
        ),
      ).toBe("foo bar  baz hi ");
    });

    it("should remove the contents of allowlisted iframes", () => {
      expect(
        Sanitize.fragment("<iframe>hi <script>hello</script></iframe>", { elements: ["iframe"] }),
      ).toBe("<iframe></iframe>");
    });

    it("should not allow arbitrary HTML5 data attributes by default", () => {
      expect(Sanitize.fragment('<b data-foo="bar"></b>', { elements: ["b"] })).toBe("<b></b>");

      expect(
        Sanitize.fragment('<b class="foo" data-foo="bar"></b>', {
          attributes: { b: ["class"] },
          elements: ["b"],
        }),
      ).toBe('<b class="foo"></b>');
    });

    it("should allow arbitrary HTML5 data attributes when the :attributes config includes :data", () => {
      const s = new Sanitize({ attributes: { b: [":data"] }, elements: ["b"] });

      expect(s.fragment('<b data-foo="valid" data-bar="valid"></b>')).toBe(
        '<b data-foo="valid" data-bar="valid"></b>',
      );

      expect(s.fragment('<b data-="invalid"></b>')).toBe("<b></b>");

      expect(s.fragment('<b data-="invalid"></b>')).toBe("<b></b>");

      expect(s.fragment('<b data-xml="invalid"></b>')).toBe("<b></b>");

      expect(s.fragment('<b data-xmlfoo="invalid"></b>')).toBe("<b></b>");

      expect(s.fragment('<b data-f:oo="valid"></b>')).toBe("<b></b>");

      expect(s.fragment('<b data-f/oo="partial"></b>')).toBe('<b data-f=""></b>');

      expect(s.fragment('<b data-éfoo="valid"></b>')).toBe("<b></b>");
    });

    it("should replace whitespace_elements with configured :before and :after values", () => {
      const s = new Sanitize({
        whitespaceElements: {
          p: { before: "\n", after: "\n" },
          div: { before: "\n", after: "\n" },
          br: { before: "\n", after: "\n" },
        },
      });

      expect(s.fragment("<p>foo</p>")).toBe("\nfoo\n");
      expect(s.fragment("<p>foo</p><p>bar</p>")).toBe("\nfoo\n\nbar\n");
      expect(s.fragment("foo<div>bar</div>baz")).toBe("foo\nbar\nbaz");
      expect(s.fragment("foo<br>bar<br>baz")).toBe("foo\nbar\nbaz");
    });

    it("should handle protocols correctly regardless of case", () => {
      let input = '<a href="hTTpS://foo.com/">Text</a>';

      expect(
        Sanitize.fragment(input, {
          elements: ["a"],
          attributes: { a: ["href"] },
          protocols: { a: { href: ["https"] } },
        }),
      ).toBe(input);

      input = '<a href="mailto:someone@example.com?Subject=Hello">Text</a>';

      expect(
        Sanitize.fragment(input, {
          elements: ["a"],
          attributes: { a: ["href"] },
          protocols: { a: { href: ["https"] } },
        }),
      ).toBe("<a>Text</a>");
    });

    it("should sanitize protocols in data attributes even if data attributes are generically allowed", () => {
      const input = '<a data-url="mailto:someone@example.com">Text</a>';

      expect(
        Sanitize.fragment(input, {
          elements: ["a"],
          attributes: { a: [":data"] },
          protocols: { a: { "data-url": ["https"] } },
        }),
      ).toBe("<a>Text</a>");

      expect(
        Sanitize.fragment(input, {
          elements: ["a"],
          attributes: { a: [":data"] },
          protocols: { a: { "data-url": ["mailto"] } },
        }),
      ).toBe(input);
    });

    it("should prevent `<meta>` tags from being used to set a non-UTF-8 charset", () => {
      expect(
        Sanitize.document('<html><head><meta charset="utf-8"></head><body>Howdy!</body></html>', {
          elements: ["html", "head", "meta", "body"],
          attributes: { meta: ["charset"] },
        }),
      ).toBe('<html><head><meta charset="utf-8"></head><body>Howdy!</body></html>');

      expect(
        Sanitize.document('<html><meta charset="utf-8">Howdy!</html>', {
          elements: ["html", "meta"],
          attributes: { meta: ["charset"] },
        }),
      ).toBe('<html><meta charset="utf-8">Howdy!</html>');

      expect(
        Sanitize.document('<html><meta charset="us-ascii">Howdy!</html>', {
          elements: ["html", "meta"],
          attributes: { meta: ["charset"] },
        }),
      ).toBe('<html><meta charset="utf-8">Howdy!</html>');

      expect(
        Sanitize.document(
          '<html><meta http-equiv="content-type" content=" text/html; charset=us-ascii">Howdy!</html>',
          { elements: ["html", "meta"], attributes: { meta: ["content", "http-equiv"] } },
        ),
      ).toBe(
        '<html><meta http-equiv="content-type" content=" text/html;charset=utf-8">Howdy!</html>',
      );

      expect(
        Sanitize.document(
          '<html><meta http-equiv="Content-Type" content="text/plain;charset = us-ascii">Howdy!</html>',
          { elements: ["html", "meta"], attributes: { meta: ["content", "http-equiv"] } },
        ),
      ).toBe(
        '<html><meta http-equiv="Content-Type" content="text/plain;charset=utf-8">Howdy!</html>',
      );
    });

    it("should not modify `<meta>` tags that already set a UTF-8 charset", () => {
      expect(
        Sanitize.document(
          '<html><head><meta http-equiv="Content-Type" content="text/html;charset=utf-8"></head><body>Howdy!</body></html>',
          {
            elements: ["html", "head", "meta", "body"],
            attributes: { meta: ["content", "http-equiv"] },
          },
        ),
      ).toBe(
        '<html><head><meta http-equiv="Content-Type" content="text/html;charset=utf-8"></head><body>Howdy!</body></html>',
      );
    });

    it("always removes `<noscript>` elements even if `noscript` is in the allowlist", () => {
      expect(Sanitize.fragment("<noscript>foo</noscript>", { elements: ["noscript"] })).toBe("");
    });

    it("always removes elements inside text content elements, keeping only text", () => {
      const s = new Sanitize({
        elements: ["a", "abbr", "svg", "textarea"],
        removeContents: ["abbr"],
      });

      expect(s.fragment("<svg><textarea>foo <a>bar</a><abbr>baz</abbr></textarea></svg>")).toBe(
        "<svg><textarea>foo bar</textarea></svg>",
      );
    });

    it("always removes elements inside text content elements even if they're allowlisted by a transformer", () => {
      const s = new Sanitize({
        elements: ["a", "svg", "textarea"],
        removeContents: false,
        transformers: (env: { node: Node; nodeName: string }) =>
          env.nodeName === "a" ? { nodeAllowlist: [env.node] } : null,
      });

      expect(s.fragment('<svg><textarea><a title="x">foo</a></textarea></svg>')).toBe(
        "<svg><textarea>foo</textarea></svg>",
      );
    });

    it("always removes elements that browsers don't allow inside `<select>`, `<option>`, and `<optgroup>`", () => {
      const s = new Sanitize({
        elements: ["div", "option", "optgroup", "select", "xmp"],
        removeContents: false,
      });

      expect(
        s.fragment(
          "<select><template><div>foo <xmp>bar</xmp></div></template><option>baz</option></select>",
        ),
      ).toBe("<select> foo bar <option>baz</option></select>");

      expect(
        s.fragment(
          "<select><option><template><div>foo</div></template></option><optgroup><template>bar</template><option>baz</option></optgroup></select>",
        ),
      ).toBe("<select><option> foo </option><optgroup>bar<option>baz</option></optgroup></select>");
    });

    it("always removes elements that browsers don't allow inside `<select>` even if they're allowlisted by a transformer", () => {
      const s = new Sanitize({
        elements: ["select", "xmp"],
        removeContents: false,
        transformers: (env: { node: Node; nodeName: string }) =>
          env.nodeName === "xmp" ? { nodeAllowlist: [env.node] } : null,
      });

      expect(s.fragment("<select><template><xmp>foo</xmp></template></select>")).toBe(
        "<select>foo</select>",
      );
    });

    it("keeps elements that browsers allow inside `<select>`", () => {
      expect(
        Sanitize.fragment(
          '<select><template><option>a</option></template><optgroup label="x"><option>b</option></optgroup><hr></select>',
          {
            elements: ["hr", "optgroup", "option", "select", "template"],
            attributes: { optgroup: ["label"] },
          },
        ),
      ).toBe(
        '<select><option>a</option><optgroup label="x"><option>b</option></optgroup><hr></select>',
      );
    });

    it("always removes MathML and SVG elements whose `<math>` or `<svg>` ancestor was removed", () => {
      const s = new Sanitize({
        elements: ["a", "abbr", "mi", "mo", "p"],
        attributes: { a: ["href"] },
        removeContents: false,
      });

      expect(
        s.fragment(
          '<svg><a href="https://example.com">foo</a> <abbr>bar</abbr><foreignObject><p>baz <abbr>qux</abbr></p></foreignObject></svg>',
        ),
      ).toBe("foo bar<p>baz <abbr>qux</abbr></p>");

      expect(s.fragment("<math><mi>x</mi><mo>+</mo></math>")).toBe("x+");
    });

    it("always removes MathML and SVG elements whose `<math>` or `<svg>` ancestor was removed even if they're allowlisted by a transformer", () => {
      const s = new Sanitize({
        elements: ["a"],
        attributes: { a: ["href"] },
        removeContents: false,
        transformers: (env: { node: Node; nodeName: string }) =>
          env.nodeName === "a" ? { nodeAllowlist: [env.node] } : null,
      });

      expect(s.fragment('<svg><a href="https://example.com">foo</a></svg>')).toBe("foo");
    });

    it("keeps MathML and SVG elements whose `<math>` or `<svg>` ancestor is kept", () => {
      expect(
        Sanitize.fragment('<svg><a href="https://example.com">foo</a></svg>', {
          elements: ["a", "svg"],
          attributes: { a: ["href"] },
        }),
      ).toBe('<svg><a href="https://example.com">foo</a></svg>');

      expect(
        Sanitize.fragment("<math><mi>x</mi><mo>+</mo></math>", { elements: ["math", "mi", "mo"] }),
      ).toBe("<math><mi>x</mi><mo>+</mo></math>");
    });

    it("always removes elements in namespaces other than HTML, MathML, and SVG", () => {
      const frag = HTML5.fragment("<div></div>");
      const div = frag.atCss("div")!;

      for (const [namespace, text] of Object.entries({
        "http://www.w3.org/1999/xhtml": "x",
        "urn:x": "y",
      })) {
        const xmp = frag.document.createElement("xmp", text);
        xmp.addNamespaceDefinition(null, namespace);
        div.append(xmp);
      }

      Sanitize.nodeBang(frag, { elements: ["div", "xmp"], removeContents: false });
      expect(frag.toHtml()).toBe("<div>xy</div>");
    });

    it("keeps allowlisted MathML and SVG elements without a parent", () => {
      const path = HTML5.fragment('<svg><path d="M0" onclick="alert(1)"></path></svg>').atCss(
        "path",
      )!;
      path.unlink();

      Sanitize.nodeBang(path, { elements: ["path", "svg"], attributes: { path: ["d"] } });
      expect(path.toHtml()).toBe('<path d="M0"></path>');
    });
  });
});
