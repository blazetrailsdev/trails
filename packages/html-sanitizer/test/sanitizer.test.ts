import "../../nokogiri/test/support/setup-extension.js";
import { describe, expect, test, vi } from "vitest";
import { ArgumentError, NotImplementedError, stderr } from "@blazetrails/ruby-compat";
import * as Nokogiri from "@blazetrails/nokogiri";
import { XML } from "@blazetrails/nokogiri";
import { Loofah } from "../lib/loofah.js";
import { HTML, HTML4, HTML5, Sanitizer, type SanitizeOptions } from "../lib/index.js";

const loofahHtml5Support = Sanitizer.isHtml5Support();

describe("BaseSanitizerTest", () => {
  class XpathRemovalTestSanitizer extends HTML.Sanitizer {
    override sanitize(html: string, options: SanitizeOptions & { xpaths?: unknown } = {}): string {
      const fragment = Loofah.html4Fragment(html);
      return this.removeXpaths(fragment, options.xpaths).toString();
    }
  }

  const xpathSanitize = (input: string, options: { xpaths?: unknown } = {}) =>
    new XpathRemovalTestSanitizer().sanitize(input, options);

  test("sanitizer sanitize raises not implemented error", () => {
    expect(() => new HTML.Sanitizer().sanitize("asdf")).toThrow(NotImplementedError);
  });

  test("remove xpaths removes an xpath", () => {
    const html = `<h1>hello <script>code!</script></h1>`;
    expect(xpathSanitize(html, { xpaths: [".//script"] })).toBe(`<h1>hello </h1>`);
  });

  test("remove xpaths removes all occurrences of xpath", () => {
    const html = `<section><header><script>code!</script></header><p>hello <script>code!</script></p></section>`;
    expect(xpathSanitize(html, { xpaths: [".//script"] })).toBe(
      `<section><header></header><p>hello </p></section>`,
    );
  });

  test("remove xpaths called with faulty xpath", () => {
    expect(() => xpathSanitize("<h1>hello<h1>", { xpaths: ["..faulty_xpath"] })).toThrow(
      XML.XPath.SyntaxError,
    );
  });

  test("remove xpaths called with xpath string", () => {
    expect(xpathSanitize("<a></a>", { xpaths: ".//a" })).toBe("");
  });

  test("remove xpaths called with enumerable xpaths", () => {
    expect(xpathSanitize("<a><span></span></a>", { xpaths: [".//a", ".//span"] })).toBe("");
  });
});

type ModuleUnderTest = typeof HTML4 | typeof HTML5;
type SafeList = InstanceType<ModuleUnderTest["SafeListSanitizer"]>;

function FullSanitizerTest(moduleUnderTest: ModuleUnderTest) {
  const fullSanitize = (input: string | null) =>
    new moduleUnderTest.FullSanitizer().sanitize(input);

  test("strip tags with quote", () => {
    const input = '<" <img src="trollface.gif" onload="alert(1)"> hi';
    const result = fullSanitize(input);
    const acceptableResults = [`&lt;"  hi`, ` hi`];

    expect(acceptableResults).toContain(result);
  });

  test("strip invalid html", () => {
    expect(fullSanitize("<<<bad html")).toBe("&lt;&lt;");
  });

  test("strip nested tags", () => {
    const expected = "Wei&lt;a onclick='alert(document.cookie);'/&gt;rdos";
    const input = "Wei<<a>a onclick='alert(document.cookie);'</a>/>rdos";
    expect(fullSanitize(input)).toBe(expected);
  });

  test("strip tags multiline", () => {
    const expected = `This is a test.\n\n\n\nIt no longer contains any HTML.\n`;
    const input = `<h1>This is <b>a <a href="" target="_blank">test</a></b>.</h1>\n\n<!-- it has a comment -->\n\n<p>It no <b>longer <strong>contains <em>any <strike>HTML</strike></em>.</strong></b></p>\n`;

    expect(fullSanitize(input)).toBe(expected);
  });

  test("remove unclosed tags", () => {
    const input = "This is <-- not\n a comment here.";
    const result = fullSanitize(input);
    const acceptableResults = [`This is &lt;-- not\n a comment here.`, `This is `];

    expect(acceptableResults).toContain(result);
  });

  test("strip cdata", () => {
    const input = "This has a <![CDATA[<section>]]> here.";
    const result = fullSanitize(input);
    const acceptableResults = [
      `This has a &lt;![CDATA[]]&gt; here.`,
      `This has a ]]&gt; here.`,
      `This has a  here.`,
    ];

    expect(acceptableResults).toContain(result);
  });

  test("strip blank string", () => {
    expect(fullSanitize(null)).toBeNull();
    expect(fullSanitize("")).toBe("");
    expect(fullSanitize("   ")).toBe("   ");
  });

  test("strip tags with plaintext", () => {
    expect(fullSanitize("Don't touch me")).toBe("Don't touch me");
  });

  test("strip tags with tags", () => {
    expect(
      fullSanitize("<p>This <u>is<u> a <a href='test.html'><strong>test</strong></a>.</p>"),
    ).toBe("This is a test.");
  });

  test("escape tags with many open quotes", () => {
    expect(fullSanitize("<<<bad html>")).toBe("&lt;&lt;");
  });

  test("strip tags with sentence", () => {
    expect(fullSanitize("This is a test.")).toBe("This is a test.");
  });

  test("strip tags with comment", () => {
    expect(fullSanitize("This has a <!-- comment --> here.")).toBe("This has a  here.");
  });

  test("strip tags with frozen string", () => {
    expect(fullSanitize("Frozen string with no tags")).toBe("Frozen string with no tags");
  });

  test("full sanitize respect html escaping of the given string", () => {
    expect(fullSanitize("test\\r\\nstring")).toBe("test\\r\\nstring");
    expect(fullSanitize("&")).toBe("&amp;");
    expect(fullSanitize("&amp;")).toBe("&amp;");
    expect(fullSanitize("&amp;amp;")).toBe("&amp;amp;");
    expect(fullSanitize("omg &lt;script&gt;BOM&lt;/script&gt;")).toBe(
      "omg &lt;script&gt;BOM&lt;/script&gt;",
    );
  });

  // PERMANENT-SKIP: docs/porting/strings.md, "A String has no encoding tag either"
  test.skip("sanitize ascii 8bit string", () => {});
}

function LinkSanitizerTest(moduleUnderTest: ModuleUnderTest) {
  const linkSanitize = (input: string | null) =>
    new moduleUnderTest.LinkSanitizer().sanitize(input);

  test("strip links with tags in tags", () => {
    const expected = "&lt;a href='hello'&gt;all <b>day</b> long&lt;/a&gt;";
    const input = "<<a>a href='hello'>all <b>day</b> long<</A>/a>";
    expect(linkSanitize(input)).toBe(expected);
  });

  test("strip links with unclosed tags", () => {
    expect(linkSanitize("<a<a")).toBe("");
  });

  test("strip links with plaintext", () => {
    expect(linkSanitize("Don't touch me")).toBe("Don't touch me");
  });

  test("strip links with line feed and uppercase tag", () => {
    expect(linkSanitize("<a href='almost'>on my mind</a>\n<A href='almost'>all day long</A>")).toBe(
      "on my mind\nall day long",
    );
  });

  test("strip links leaves nonlink tags", () => {
    expect(
      linkSanitize("<a href='almost'>My mind</a>\n<A href='almost'>all <b>day</b> long</A>"),
    ).toBe("My mind\nall <b>day</b> long");
  });

  test("strip links with links", () => {
    expect(
      linkSanitize(
        "<a href='http://www.rubyonrails.com/'><a href='http://www.rubyonrails.com/' onlclick='steal()'>0wn3d</a></a>",
      ),
    ).toBe("0wn3d");
  });

  test("strip links with linkception", () => {
    expect(
      linkSanitize(
        "<a href='http://www.rubyonrails.com/'>Mag<a href='http://www.ruby-lang.org/'>ic",
      ),
    ).toBe("Magic");
  });

  // PERMANENT-SKIP: docs/porting/strings.md, "A String has no encoding tag either"
  test.skip("sanitize ascii 8bit string", () => {});
}

describe("HTML4FullSanitizerTest", () => {
  FullSanitizerTest(HTML4);
});

describe.skipIf(!loofahHtml5Support)("HTML5FullSanitizerTest", () => {
  FullSanitizerTest(HTML5);
});

describe("HTML4LinkSanitizerTest", () => {
  LinkSanitizerTest(HTML4);
});

describe.skipIf(!loofahHtml5Support)("HTML5LinkSanitizerTest", () => {
  LinkSanitizerTest(HTML5);
});

function SafeListSanitizerTest(moduleUnderTest: ModuleUnderTest) {
  const safeListSanitize = (input: string | null, options: SanitizeOptions = {}) =>
    new moduleUnderTest.SafeListSanitizer().sanitize(input, options);

  const assertSanitized = (input: string, expected: string | null = null) => {
    expect(safeListSanitize(input)).toBe(expected ?? input);
  };

  const scopeAllowedTags = <T>(tags: Iterable<string>, block: (s: SafeList) => T): T => {
    const oldTags = moduleUnderTest.SafeListSanitizer.allowedTags;
    moduleUnderTest.SafeListSanitizer.allowedTags = new Set(tags);
    try {
      return block(new moduleUnderTest.SafeListSanitizer());
    } finally {
      moduleUnderTest.SafeListSanitizer.allowedTags = oldTags;
    }
  };

  const scopeAllowedAttributes = <T>(
    attributes: Iterable<string>,
    block: (s: SafeList) => T,
  ): T => {
    const oldAttributes = moduleUnderTest.SafeListSanitizer.allowedAttributes;
    moduleUnderTest.SafeListSanitizer.allowedAttributes = new Set(attributes);
    try {
      return block(new moduleUnderTest.SafeListSanitizer());
    } finally {
      moduleUnderTest.SafeListSanitizer.allowedAttributes = oldAttributes;
    }
  };

  const sanitizeCss = (input: string) => new moduleUnderTest.SafeListSanitizer().sanitizeCss(input);

  const convertToCssHex = (string: string, escapeParens = false) =>
    [...string]
      .map((c) =>
        !escapeParens && (c === "(" || c === ")")
          ? c
          : `\\00${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`,
      )
      .join("");

  const assertIncludes = (acceptableResults: string[], result: string | null | undefined) =>
    expect(acceptableResults).toContain(result);

  test("sanitize nested script", () => {
    expect(
      safeListSanitize(
        '<script><script></script>alert("XSS");<script><</script>/</script><script>script></script>',
        { tags: ["em"] },
      ),
    ).toBe('&lt;script&gt;alert("XSS");&lt;/script&gt;');
  });

  test("sanitize nested script in style", () => {
    const input =
      '<style><script></style>alert("XSS");<style><</style>/</style><style>script></style>';
    assertIncludes(
      [
        `&lt;script&gt;alert("XSS");&lt;/script&gt;`,
        `&amp;lt;script&amp;gt;alert("XSS");&amp;lt;&amp;lt;/style&amp;gt;/script&amp;gt;`,
      ],
      safeListSanitize(input, { tags: ["em"] }),
    );
  });

  test("strip unclosed cdata", () => {
    assertIncludes(
      [
        "This has an unclosed &lt;![CDATA[]] here...",
        "This has an unclosed ]] here...",
        "This has an unclosed ",
      ],
      safeListSanitize("This has an unclosed <![CDATA[<section>]] here..."),
    );
  });

  test("sanitize form", () => {
    assertSanitized('<form action="/foo/bar" method="post"><input></form>', "");
  });

  test("sanitize plaintext", () => {
    assertIncludes(
      [
        "<span>foo</span>",
        "&lt;span&gt;foo&lt;/span&gt;&lt;/plaintext&gt;",
        "&lt;span&gt;foo&lt;/span&gt;",
      ],
      safeListSanitize("<plaintext><span>foo</span></plaintext>"),
    );
  });

  test("sanitize script", () => {
    assertSanitized(
      'a b c<script language="Javascript">blah blah blah</script>d e f',
      "a b cblah blah blahd e f",
    );
  });

  test("sanitize js handlers", () => {
    const raw = `onthis="do that" <a href="#" onclick="hello" name="foo" onbogus="remove me">hello</a>`;
    assertSanitized(raw, `onthis="do that" <a href="#" name="foo">hello</a>`);
  });

  test("sanitize javascript href", () => {
    const raw = `href="javascript:bang" <a href="javascript:bang" name="hello">foo</a>, <span href="javascript:bang">bar</span>`;
    assertSanitized(raw, `href="javascript:bang" <a name="hello">foo</a>, <span>bar</span>`);
  });

  test("sanitize image src", () => {
    const raw = `src="javascript:bang" <img src="javascript:bang" width="5">foo</img>, <span src="javascript:bang">bar</span>`;
    assertSanitized(raw, `src="javascript:bang" <img width="5">foo, <span>bar</span>`);
  });

  test("should allow anchors", () => {
    assertSanitized(
      `<a href="foo" onclick="bar"><script>baz</script></a>`,
      `<a href="foo">baz</a>`,
    );
  });

  test("video poster sanitization", () => {
    scopeAllowedTags(["video"], () =>
      scopeAllowedAttributes(["src", "poster"], () => {
        assertSanitized(
          `<video src="videofile.ogg" autoplay  poster="posterimage.jpg"></video>`,
          `<video src="videofile.ogg" poster="posterimage.jpg"></video>`,
        );
        assertSanitized(
          `<video src="videofile.ogg" poster=javascript:alert(1)></video>`,
          `<video src="videofile.ogg"></video>`,
        );
      }),
    );
  });

  test("allow colons in path component", () => {
    assertSanitized(`<a href="./this:that">foo</a>`);
  });

  for (const imgAttr of ["src", "width", "height", "alt"]) {
    test(`should allow image ${imgAttr} attribute`, () => {
      assertSanitized(`<img ${imgAttr}="foo" onclick="bar" />`, `<img ${imgAttr}="foo">`);
    });
  }

  test("lang and xml lang", () => {
    assertSanitized(`<div lang="en" xml:lang="en">foo</div>`);
  });

  test("should handle non html", () => {
    assertSanitized("abc");
  });

  test("should handle blank text", () => {
    expect(safeListSanitize(null)).toBeNull();
    expect(safeListSanitize("")).toBe("");
    expect(safeListSanitize("   ")).toBe("   ");
  });

  test("setting allowed tags affects sanitization", () => {
    scopeAllowedTags(["u"], (sanitizer) => {
      expect(sanitizer.sanitize("<a><u></u></a>")).toBe("<u></u>");
    });
  });

  test("setting allowed attributes affects sanitization", () => {
    scopeAllowedAttributes(["foo"], (sanitizer) => {
      expect(sanitizer.sanitize('<a foo="hello" bar="world"></a>')).toBe('<a foo="hello"></a>');
    });
  });

  test("custom tags overrides allowed tags", () => {
    scopeAllowedTags(["u"], (sanitizer) => {
      expect(sanitizer.sanitize("<a><u></u></a>", { tags: ["a"] })).toBe("<a></a>");
    });
  });

  test("custom attributes overrides allowed attributes", () => {
    scopeAllowedAttributes(["foo"], (sanitizer) => {
      const input = '<a foo="hello" bar="world"></a>';
      expect(sanitizer.sanitize(input, { attributes: ["bar"] })).toBe('<a bar="world"></a>');
    });
  });

  test("should allow prune", () => {
    const sanitizer = new moduleUnderTest.SafeListSanitizer({ prune: true });
    const text = "<u>leave me <b>now</b></u>";
    expect(sanitizer.sanitize(text, { tags: ["u"] })).toBe("<u>leave me </u>");
  });

  test("should allow custom tags", () => {
    expect(safeListSanitize("<u>foo</u>", { tags: ["u"] })).toBe("<u>foo</u>");
  });

  test("should allow only custom tags", () => {
    const text = "<u>foo</u> with <i>bar</i>";
    expect(safeListSanitize(text, { tags: ["u"] })).toBe("<u>foo</u> with bar");
  });

  test("should allow custom tags with attributes", () => {
    const text = `<blockquote cite="http://example.com/">foo</blockquote>`;
    expect(safeListSanitize(text)).toBe(text);
  });

  test("should allow custom tags with custom attributes", () => {
    const text = `<blockquote foo="bar">Lorem ipsum</blockquote>`;
    expect(safeListSanitize(text, { attributes: ["foo"] })).toBe(text);
  });

  test("scrub style if style attribute option is passed", () => {
    const input =
      '<p style="color: #000; background-image: url(http://www.ragingplatypus.com/i/cam-full.jpg);"></p>';
    assertIncludes(
      ['<p style="color: #000;"></p>', '<p style="color:#000;"></p>'],
      safeListSanitize(input, { attributes: ["style"] }),
    );
  });

  test("should raise argument error if tags is not enumerable", () => {
    expect(() =>
      safeListSanitize("<a>some html</a>", { tags: "foo" as unknown as string[] }),
    ).toThrow(ArgumentError);
  });

  test("should raise argument error if attributes is not enumerable", () => {
    expect(() =>
      safeListSanitize("<a>some html</a>", { attributes: "foo" as unknown as string[] }),
    ).toThrow(ArgumentError);
  });

  test("should not accept non loofah inheriting scrubber", () => {
    const scrubber = {
      scrub(node: { name: string }) {
        node.name = "h1";
      },
    };
    expect(() =>
      safeListSanitize("<a>some html</a>", {
        scrubber: scrubber as unknown as InstanceType<typeof Loofah.Scrubber>,
      }),
    ).toThrow(Loofah.ScrubberNotFound);
  });

  test("should accept loofah inheriting scrubber", () => {
    const scrubber = new Loofah.Scrubber();
    scrubber.scrub = (node) => node.replace(`<h1>${node.innerHtml()}</h1>`);
    expect(safeListSanitize("<script>hello!</script>", { scrubber })).toBe("<h1>hello!</h1>");
  });

  test("should accept loofah scrubber that wraps a block", () => {
    const scrubber = new Loofah.Scrubber((node) => node.replace(`<h1>${node.innerHtml()}</h1>`));
    expect(safeListSanitize("<script>hello!</script>", { scrubber })).toBe("<h1>hello!</h1>");
  });

  test("custom scrubber takes precedence over other options", () => {
    const scrubber = new Loofah.Scrubber((node) => node.replace(`<h1>${node.innerHtml()}</h1>`));
    expect(safeListSanitize("<script>hello!</script>", { scrubber, tags: ["foo"] })).toBe(
      "<h1>hello!</h1>",
    );
  });

  test("should strip src attribute in img with bad protocols", () => {
    assertSanitized(`<img src="javascript:bang" title="1">`, `<img title="1">`);
  });

  test("should strip href attribute in a with bad protocols", () => {
    assertSanitized(`<a href="javascript:bang" title="1">boo</a>`, `<a title="1">boo</a>`);
  });

  test("should block script tag", () => {
    assertSanitized(`<SCRIPT\nSRC=http://ha.ckers.org/xss.js></SCRIPT>`, "");
  });

  test("should not fall for xss image hack with uppercase tags", () => {
    assertSanitized(`<IMG """><SCRIPT>alert("XSS")</SCRIPT>">`, `<img>alert("XSS")"&gt;`);
  });

  for (const imgHack of [
    `<IMG SRC="javascript:alert('XSS');">`,
    `<IMG SRC=javascript:alert('XSS')>`,
    `<IMG SRC=JaVaScRiPt:alert('XSS')>`,
    `<IMG SRC=javascript:alert(&quot;XSS&quot;)>`,
    `<IMG SRC=javascript:alert(String.fromCharCode(88,83,83))>`,
    `<IMG SRC=&#106;&#97;&#118;&#97;&#115;&#99;&#114;&#105;&#112;&#116;&#58;&#97;&#108;&#101;&#114;&#116;&#40;&#39;&#88;&#83;&#83;&#39;&#41;>`,
    `<IMG SRC=&#0000106&#0000097&#0000118&#0000097&#0000115&#0000099&#0000114&#0000105&#0000112&#0000116&#0000058&#0000097&#0000108&#0000101&#0000114&#0000116&#0000040&#0000039&#0000088&#0000083&#0000083&#0000039&#0000041>`,
    `<IMG SRC=&#x6A&#x61&#x76&#x61&#x73&#x63&#x72&#x69&#x70&#x74&#x3A&#x61&#x6C&#x65&#x72&#x74&#x28&#x27&#x58&#x53&#x53&#x27&#x29>`,
    `<IMG SRC="jav\tascript:alert('XSS');">`,
    `<IMG SRC="jav&#x09;ascript:alert('XSS');">`,
    `<IMG SRC="jav&#x0A;ascript:alert('XSS');">`,
    `<IMG SRC="jav&#x0D;ascript:alert('XSS');">`,
    `<IMG SRC=" &#14;  javascript:alert('XSS');">`,
    `<IMG SRC="javascript&#x3a;alert('XSS');">`,
    "<IMG SRC=`javascript:alert(\"RSnake says, 'XSS'\")`>",
  ]) {
    test(`should not fall for xss image hack ${imgHack}`, () => {
      assertSanitized(imgHack, "<img>");
    });
  }

  test("should sanitize tag broken up by null", () => {
    assertIncludes(["", 'alert("XSS")'], safeListSanitize(`<SCR\0IPT>alert("XSS")</SCR\0IPT>`));
  });

  test("should sanitize invalid script tag", () => {
    assertSanitized(`<SCRIPT/XSS SRC="http://ha.ckers.org/xss.js"></SCRIPT>`, "");
  });

  test("should sanitize script tag with multiple open brackets", () => {
    assertSanitized(`<<SCRIPT>alert("XSS");//<</SCRIPT>`, `&lt;alert("XSS");//&lt;`);
  });

  test("should sanitize script tag with multiple open brackets 2", () => {
    const input = `<iframe src=http://ha.ckers.org/scriptlet.html\n<a`;
    assertIncludes(["", "&lt;a"], safeListSanitize(input));
  });

  test("should sanitize unclosed script", () => {
    assertSanitized(`<SCRIPT SRC=http://ha.ckers.org/xss.js?<B>`, "");
  });

  test("should sanitize half open scripts", () => {
    assertIncludes(["<img>", ""], safeListSanitize(`<IMG SRC="javascript:alert('XSS')"`));
  });

  test("should not fall for ridiculous hack", () => {
    const imgHack = `<IMG\nSRC\n=\n"\nj\na\nv\na\ns\nc\nr\ni\np\nt\n:\na\nl\ne\nr\nt\n(\n'\nX\nS\nS\n'\n)\n"\n>`;
    assertSanitized(imgHack, "<img>");
  });

  test("should sanitize attributes", () => {
    assertIncludes(
      [
        `<span title="'&gt;&lt;script&gt;alert()&lt;/script&gt;">blah</span>`,
        `<span title="'><script>alert()</script>">blah</span>`,
      ],
      safeListSanitize(`<SPAN title="'><script>alert()</script>">blah</SPAN>`),
    );
  });

  test("should sanitize invalid tag names", () => {
    assertSanitized(
      `a b c<script/XSS src="http://ha.ckers.org/xss.js"></script>d e f`,
      "a b cd e f",
    );
  });

  test("should sanitize non alpha and non digit characters in tags", () => {
    assertSanitized('<a onclick!#$%&()*~+-_.,:;?@[/|\\]^`=alert("XSS")>foo</a>', "<a>foo</a>");
  });

  test("should sanitize invalid tag names in single tags", () => {
    assertIncludes(
      ["<img>", `<img src="http://ha.ckers.org/xss.js">`],
      safeListSanitize(`<img/src="http://ha.ckers.org/xss.js"/>`),
    );
  });

  test("should sanitize img dynsrc lowsrc", () => {
    assertSanitized(`<img lowsrc="javascript:alert('XSS')" />`, "<img>");
  });

  test("should sanitize img vbscript", () => {
    assertSanitized(`<img src='vbscript:msgbox("XSS")' />`, "<img>");
  });

  test("should sanitize cdata section", () => {
    assertIncludes(
      ["&lt;![CDATA[<span>section</span>]]&gt;", "section]]&gt;", ""],
      safeListSanitize("<![CDATA[<span>section</span>]]>"),
    );
  });

  test("should sanitize unterminated cdata section", () => {
    assertIncludes(
      ["&lt;![CDATA[<span>neverending...</span>", "neverending...", ""],
      safeListSanitize("<![CDATA[<span>neverending..."),
    );
  });

  test("should not mangle urls with ampersand", () => {
    assertSanitized(`<a href="http://www.domain.com?var1=1&amp;var2=2">my link</a>`);
  });

  test("should sanitize neverending attribute", () => {
    expect(safeListSanitize('<span class="\\">')).toBe('<span class="\\"></span>');
  });

  [
    `<a href="javascript&#x3a;alert('XSS');">`,
    `<a href="javascript&#x003a;alert('XSS');">`,
    `<a href="javascript&#x3A;alert('XSS');">`,
    `<a href="javascript&#x003A;alert('XSS');">`,
  ].forEach((encHack, i) => {
    test(`x03a handling ${i + 1}`, () => {
      assertSanitized(encHack, "<a></a>");
    });
  });

  test("x03a legitimate", () => {
    assertSanitized(`<a href="http&#x3a;//legit">asdf</a>`, `<a href="http://legit">asdf</a>`);
    assertSanitized(`<a href="http&#x3A;//legit">asdf</a>`, `<a href="http://legit">asdf</a>`);
  });

  // PERMANENT-SKIP: docs/porting/strings.md, "A String has no encoding tag either"
  test.skip("sanitize ascii 8bit string", () => {});

  test("sanitize data attributes", () => {
    assertSanitized(`<a href="/blah" data-method="post">foo</a>`, `<a href="/blah">foo</a>`);
    assertSanitized(
      `<a data-remote="true" data-type="script" data-method="get" data-cross-domain="true" href="attack.js">Launch the missiles</a>`,
      `<a href="attack.js">Launch the missiles</a>`,
    );
  });

  test("allow data attribute if requested", () => {
    const text = `<a data-foo="foo">foo</a>`;
    expect(safeListSanitize(text, { attributes: ["data-foo"] })).toBe(`<a data-foo="foo">foo</a>`);
  });

  const VOID_ELEMENTS = [
    "area",
    "base",
    "br",
    "col",
    "embed",
    "hr",
    "img",
    "input",
    "keygen",
    "link",
    "meta",
    "param",
    "source",
    "track",
    "wbr",
  ];

  for (const tagName of [
    "strong",
    "em",
    "b",
    "i",
    "p",
    "code",
    "pre",
    "tt",
    "samp",
    "kbd",
    "var",
    "sub",
    "sup",
    "dfn",
    "cite",
    "big",
    "small",
    "address",
    "hr",
    "br",
    "div",
    "span",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "ul",
    "ol",
    "li",
    "dl",
    "dt",
    "dd",
    "abbr",
    "acronym",
    "a",
    "img",
    "blockquote",
    "del",
    "ins",
    "time",
  ]) {
    test(`default safelist should allow ${tagName}`, () => {
      // eslint-disable-next-line vitest/no-conditional-in-test -- mirrors sanitizer_test.rb:708-712
      if (VOID_ELEMENTS.includes(tagName)) {
        assertSanitized(`<${tagName}>`);
      } else {
        assertSanitized(`<${tagName}>foo</${tagName}>`);
      }
    });
  }

  test("datetime attribute", () => {
    assertSanitized(`<time datetime="2023-01-01">Today</time>`);
  });

  test("abbr attribute", () => {
    scopeAllowedTags(["table", "tr", "th", "td"], () => {
      assertSanitized(`<table><tr><td abbr="UK">United Kingdom</td></tr></table>`);
    });
  });

  test("uri escaping of href attr in a tag in safe list sanitizer", () => {
    const html = `<a href='examp<!--" unsafeattr=foo()>-->le.com'>test</a>`;

    const text = safeListSanitize(html);

    const acceptableResults = [
      `<a href="examp&lt;!--%22%20unsafeattr=foo()&gt;--&gt;le.com">test</a>`,
      `<a href="examp<!--%22%20unsafeattr=foo()>-->le.com">test</a>`,
      `<a href="examp&lt;!--%22 unsafeattr=foo()&gt;--&gt;le.com">test</a>`,
    ];

    assertIncludes(acceptableResults, text);
  });

  test("uri escaping of src attr in a tag in safe list sanitizer", () => {
    const html = `<a src='examp<!--" unsafeattr=foo()>-->le.com'>test</a>`;

    const text = safeListSanitize(html);

    const acceptableResults = [
      `<a src="examp&lt;!--%22%20unsafeattr=foo()&gt;--&gt;le.com">test</a>`,
      `<a src="examp<!--%22%20unsafeattr=foo()>-->le.com">test</a>`,
      `<a src="examp&lt;!--%22 unsafeattr=foo()&gt;--&gt;le.com">test</a>`,
    ];

    assertIncludes(acceptableResults, text);
  });

  test("uri escaping of name attr in a tag in safe list sanitizer", () => {
    const html = `<a name='examp<!--" unsafeattr=foo()>-->le.com'>test</a>`;

    const text = safeListSanitize(html);

    const acceptableResults = [
      `<a name="examp&lt;!--%22%20unsafeattr=foo()&gt;--&gt;le.com">test</a>`,
      `<a name="examp<!--%22%20unsafeattr=foo()>-->le.com">test</a>`,
      `<a name="examp&lt;!--%22 unsafeattr=foo()&gt;--&gt;le.com">test</a>`,
    ];

    assertIncludes(acceptableResults, text);
  });

  test("uri escaping of name action in a tag in safe list sanitizer", () => {
    const html = `<a action='examp<!--" unsafeattr=foo()>-->le.com'>test</a>`;

    const text = safeListSanitize(html, { attributes: ["action"] });

    const acceptableResults = [
      `<a action="examp&lt;!--%22%20unsafeattr=foo()&gt;--&gt;le.com">test</a>`,
      `<a action="examp<!--%22%20unsafeattr=foo()>-->le.com">test</a>`,
      `<a action="examp&lt;!--%22 unsafeattr=foo()&gt;--&gt;le.com">test</a>`,
    ];

    assertIncludes(acceptableResults, text);
  });

  test("exclude node type processing instructions", () => {
    assertIncludes(
      ["<div>text</div>", "<div>text</div><b>text</b>"],
      safeListSanitize("<div>text</div><?div content><b>text</b>"),
    );
  });

  test("exclude node type comment", () => {
    expect(safeListSanitize("<div>text</div><!-- comment --><b>text</b>")).toBe(
      "<div>text</div><b>text</b>",
    );
  });

  const PAYLOAD = "base64,PHNjcmlwdD5hbGVydCgnWFNTJyk8L3NjcmlwdD4=";

  for (const mediatype of ["text/plain", "text/css", "image/png", "image/gif", "image/jpeg"]) {
    test(`mediatype ${mediatype} allowed`, () => {
      let input = `<img src="data:${mediatype};${PAYLOAD}">`;
      expect(safeListSanitize(input)).toBe(input);
      input = `<img src="DATA:${mediatype};${PAYLOAD}">`;
      expect(safeListSanitize(input)).toBe(input);
    });
  }

  test("mediatype text html disallowed", () => {
    expect(safeListSanitize(`<img src="data:text/html;${PAYLOAD}">`)).toBe("<img>");
    expect(safeListSanitize(`<img src="DATA:text/html;${PAYLOAD}">`)).toBe("<img>");
  });

  test("mediatype image svg xml disallowed", () => {
    expect(safeListSanitize(`<img src="data:image/svg+xml;${PAYLOAD}">`)).toBe("<img>");
    expect(safeListSanitize(`<img src="DATA:image/svg+xml;${PAYLOAD}">`)).toBe("<img>");
  });

  // PERMANENT-SKIP: sanitizer_test.rb:850 defines this arm only for Loofah <= 2.25.1; trails ports vendor/loofah/v2.25.3
  test.skip("mediatype other disallowed", () => {
    let input = `<a href="data:foo;${PAYLOAD}">foo</a>`;
    let expected = "<a>foo</a>";
    let actual = safeListSanitize(input);
    expect(actual).toBe(expected);

    input = `<a href="DATA:foo;${PAYLOAD}">foo</a>`;
    expected = "<a>foo</a>";
    actual = safeListSanitize(input);
    expect(actual).toBe(expected);
  });

  test("mediatype other disallowed", () => {
    let input = `<a href="data:foo/bar;${PAYLOAD}">foo</a>`;
    let expected = "<a>foo</a>";
    let actual = safeListSanitize(input);
    expect(actual).toBe(expected);

    input = `<a href="DATA:foo/bar;${PAYLOAD}">foo</a>`;
    expected = "<a>foo</a>";
    actual = safeListSanitize(input);
    expect(actual).toBe(expected);
  });

  test("mediatype missing treated as text plain", () => {
    let input = `<a href="data:,PHNjcmlwdD5hbGVydCgnWFNTJyk8L3NjcmlwdD4=">foo</a>`;
    expect(safeListSanitize(input)).toBe(input);
    input = `<a href="DATA:,PHNjcmlwdD5hbGVydCgnWFNTJyk8L3NjcmlwdD4=">foo</a>`;
    expect(safeListSanitize(input)).toBe(input);
  });

  test("mediatype invalid treated as text plain", () => {
    let input = `<a href="data:foo;${PAYLOAD}">foo</a>`;
    expect(safeListSanitize(input)).toBe(input);
    input = `<a href="DATA:foo;${PAYLOAD}">foo</a>`;
    expect(safeListSanitize(input)).toBe(input);
  });

  test("scrubbing svg attr values that allow ref", () => {
    const actual = scopeAllowedAttributes(["fill"], () =>
      safeListSanitize('<div fill="yellow url(http://bad.com/) #fff">hey</div>'),
    );
    expect(actual).toBe('<div fill="yellow #fff">hey</div>');
  });

  test("use xlink href local ref is preserved", () => {
    const input = '<svg><use xlink:href="#p"></use></svg>';
    const actual = safeListSanitize(input, {
      tags: ["svg", "use"],
      attributes: ["href", "xlink:href"],
    });

    expect(actual).toBe(input);
  });

  test("use xlink href external ref is scrubbed", () => {
    const input = '<svg><use xlink:href="http://bad.com/x#p"></use></svg>';
    const expected = "<svg><use></use></svg>";
    const actual = safeListSanitize(input, {
      tags: ["svg", "use"],
      attributes: ["href", "xlink:href"],
    });

    expect(actual).toBe(expected);
  });

  test("use href local ref is preserved", () => {
    const input = '<svg><use href="#p"></use></svg>';
    const actual = safeListSanitize(input, { tags: ["svg", "use"], attributes: ["href"] });

    expect(actual).toBe(input);
  });

  test("use href external ref is scrubbed", () => {
    const input = '<svg><use href="http://bad.com/x#p"></use></svg>';
    const expected = "<svg><use></use></svg>";
    const actual = safeListSanitize(input, { tags: ["svg", "use"], attributes: ["href"] });

    expect(actual).toBe(expected);
  });

  test("use href external ref with leading newline is scrubbed", () => {
    const input = '<svg><use href="\nhttp://bad.com/x#p"></use></svg>';
    const expected = "<svg><use></use></svg>";
    const actual = safeListSanitize(input, { tags: ["svg", "use"], attributes: ["href"] });

    expect(actual).toBe(expected);
  });

  test("use href external ref after a local ref is scrubbed", () => {
    const input = '<svg><use href="#p\nhttp://bad.com/x"></use></svg>';
    const expected = "<svg><use></use></svg>";
    const actual = safeListSanitize(input, { tags: ["svg", "use"], attributes: ["href"] });

    expect(actual).toBe(expected);
  });

  test("use href removal does not skip the next attribute", () => {
    const input = '<svg><use href="http://bad.com/x" fill="url(http://bad.com/) #fff"></use></svg>';
    const expected = '<svg><use fill="#fff"></use></svg>';
    const actual = safeListSanitize(input, { tags: ["svg", "use"], attributes: ["href", "fill"] });

    expect(actual).toBe(expected);
  });

  test("use href unsafe uri is scrubbed", () => {
    const input = '<svg><use href="javascript:alert(1)"></use></svg>';
    const expected = "<svg><use></use></svg>";
    const actual = safeListSanitize(input, { tags: ["svg", "use"], attributes: ["href"] });

    expect(actual).toBe(expected);
  });

  test("use xlink href unsafe uri is scrubbed", () => {
    const input = '<svg><use xlink:href="javascript:alert(1)"></use></svg>';
    const expected = "<svg><use></use></svg>";
    const actual = safeListSanitize(input, {
      tags: ["svg", "use"],
      attributes: ["href", "xlink:href"],
    });

    expect(actual).toBe(expected);
  });

  test("use href unsafe uri removal does not skip the next attribute", () => {
    const input =
      '<svg><use href="javascript:alert(1)" fill="url(http://bad.com/) #fff"></use></svg>';
    const expected = '<svg><use fill="#fff"></use></svg>';
    const actual = safeListSanitize(input, { tags: ["svg", "use"], attributes: ["href", "fill"] });

    expect(actual).toBe(expected);
  });

  test("style with css payload", () => {
    const input = `<style>div > span { background: "red"; }</style>`;
    const tags = ["style"];
    const actual = safeListSanitize(input, { tags });
    const acceptableResults = [
      `<style>div &gt; span { background: "red"; }</style>`,
      `<style>div > span { background: "red"; }</style>`,
    ];

    assertIncludes(acceptableResults, actual);
  });

  test("combination of select and style with css payload", () => {
    const input = `<select><style>div > span { background: "red"; }</style></select>`;
    const tags = ["select", "style"];
    const actual = safeListSanitize(input, { tags });
    const acceptableResults = [
      `<select><style>div &gt; span { background: "red"; }</style></select>`,
      `<select>div &gt; span { background: "red"; }</select>`,
    ];

    assertIncludes(acceptableResults, actual);
  });

  test("combination of select and style with script payload", () => {
    const input = "<select><style><script>alert(1)</script></style></select>";
    const tags = ["select", "style"];
    const actual = safeListSanitize(input, { tags });
    const acceptableResults = [
      "<select><style>&lt;script&gt;alert(1)&lt;/script&gt;</style></select>",
      "<select>alert(1)</select>",
    ];

    assertIncludes(acceptableResults, actual);
  });

  test("combination of svg and style with script payload", () => {
    const input = "<svg><style><script>alert(1)</script></style></svg>";
    const tags = ["svg", "style"];
    const actual = safeListSanitize(input, { tags });
    const acceptableResults = [
      "<svg><style>&lt;script&gt;alert(1)&lt;/script&gt;</style></svg>",
      "<svg><style></style></svg>",
    ];

    assertIncludes(acceptableResults, actual);
  });

  test("combination of math and style with img payload", () => {
    const input = "<math><style><img src=x onerror=alert(1)></style></math>";
    const tags = ["math", "style"];
    const actual = safeListSanitize(input, { tags });
    const acceptableResults = [
      "<math><style>&lt;img src=x onerror=alert(1)&gt;</style></math>",
      "<math><style></style></math>",
    ];

    assertIncludes(acceptableResults, actual);
  });

  test("combination of math and style with img payload 2", () => {
    const input = "<math><style><img src=x onerror=alert(1)></style></math>";
    const tags = ["math", "style", "img"];
    const actual = safeListSanitize(input, { tags });
    const acceptableResults = [
      "<math><style>&lt;img src=x onerror=alert(1)&gt;</style></math>",
      '<math><style></style></math><img src="x">',
    ];

    assertIncludes(acceptableResults, actual);
  });

  test("combination of svg and style with img payload", () => {
    const input = "<svg><style><img src=x onerror=alert(1)></style></svg>";
    const tags = ["svg", "style"];
    const actual = safeListSanitize(input, { tags });
    const acceptableResults = [
      "<svg><style>&lt;img src=x onerror=alert(1)&gt;</style></svg>",
      "<svg><style></style></svg>",
    ];

    assertIncludes(acceptableResults, actual);
  });

  test("combination of svg and style with img payload 2", () => {
    const input = "<svg><style><img src=x onerror=alert(1)></style></svg>";
    const tags = ["svg", "style", "img"];
    const actual = safeListSanitize(input, { tags });
    const acceptableResults = [
      "<svg><style>&lt;img src=x onerror=alert(1)&gt;</style></svg>",
      '<svg><style></style></svg><img src="x">',
    ];

    assertIncludes(acceptableResults, actual);
  });

  test("combination of svg and style with escaped img payload", () => {
    const input = "<svg><style>&lt;img src onerror=alert(1)>";
    const tags = ["svg", "style"];
    const actual = safeListSanitize(input, { tags });
    const acceptableResults = [
      "<svg><style>&amp;lt;img src onerror=alert(1)&gt;</style></svg>",
      "<svg><style>&lt;img src onerror=alert(1)&gt;</style></svg>",
    ];

    assertIncludes(acceptableResults, actual);
  });

  test("combination of math and style with escaped img payload", () => {
    const input = "<math><style>&lt;img src onerror=alert(1)>";
    const tags = ["math", "style"];
    const actual = safeListSanitize(input, { tags });
    const acceptableResults = [
      "<math><style>&amp;lt;img src onerror=alert(1)&gt;</style></math>",
      "<math><style>&lt;img src onerror=alert(1)&gt;</style></math>",
    ];

    assertIncludes(acceptableResults, actual);
  });

  test("combination of style and disallowed svg with script payload", () => {
    const input = "<svg><style><style class='</style><script>alert(1)</script>'>";
    const tags = ["style"];
    const actual = safeListSanitize(input, { tags });
    const acceptableResults = ["<style>&lt;style class='</style>alert(1)'&gt;", ""];

    assertIncludes(acceptableResults, actual);
  });

  test("combination of style and disallowed math with script payload", () => {
    const input = "<math><style><style class='</style><script>alert(1)</script>'>";
    const tags = ["style"];
    const actual = safeListSanitize(input, { tags });
    const acceptableResults = ["<style>&lt;style class='</style>alert(1)'&gt;", ""];

    assertIncludes(acceptableResults, actual);
  });

  test("math with disallowed mtext and img payload", () => {
    const input = "<math><mtext><table><mglyph><style><img src=: onerror=alert(1)>";
    const tags = ["math", "style"];
    const actual = safeListSanitize(input, { tags });
    const acceptableResults = [
      "<math><style>&lt;img src=: onerror=alert(1)&gt;</style></math>",
      "<math></math>",
    ];

    assertIncludes(acceptableResults, actual);
  });

  test("should sanitize illegal style properties", () => {
    const raw = `display:block; position:absolute; left:0; top:0; width:100%; height:100%; z-index:1; background-color:black; background-image:url(http://www.ragingplatypus.com/i/cam-full.jpg); background-x:center; background-y:center; background-repeat:repeat;`;
    const expected = `display:block;width:100%;height:100%;background-color:black;background-x:center;background-y:center;`;
    expect(sanitizeCss(raw)).toBe(expected);
  });

  test("should sanitize with trailing space", () => {
    expect(sanitizeCss("display:block; ")).toBe("display:block;");
  });

  test("should sanitize xul style attributes", () => {
    expect(sanitizeCss(`-moz-binding:url('http://ha.ckers.org/xssmoz.xml#xss')`)).toBe("");
  });

  test("should sanitize div background image unicode encoded", () => {
    for (const propval of [
      convertToCssHex("url(javascript:alert(1))", false),
      convertToCssHex("url(javascript:alert(1))", true),
      convertToCssHex("url(https://example.com)", false),
      convertToCssHex("url(https://example.com)", true),
    ]) {
      expect(sanitizeCss("background-image:" + propval)).toBeEmpty();
    }
  });

  test("should allow div background image unicode encoded safe functions", () => {
    for (const propval of [
      convertToCssHex("rgb(255,0,0)", false),
      convertToCssHex("rgb(255,0,0)", true),
    ]) {
      expect(sanitizeCss("background-image:" + propval)).toContain("background-image");
    }
  });

  test("should sanitize div style expression", () => {
    expect(sanitizeCss(`width: expression(alert('XSS'));`)).toBe("");
  });

  test("should sanitize across newlines", () => {
    expect(sanitizeCss(`\nwidth:\nexpression(alert('XSS'));\n`)).toBe("");
  });

  const pruneCases: [string, string, string[], SanitizeOptions, string[]][] = [
    [
      "mglyph",
      "<math><mtext><table><mglyph><style><img src=: onerror=alert(1)>",
      ["math", "mtext", "table", "mglyph", "style"],
      {},
      [
        "<math><mtext><table><style>&lt;img src=: onerror=alert(1)&gt;</style></table></mtext></math>",
        "<math><mtext><style><img src=: onerror=alert(1)></style><table></table></mtext></math>",
      ],
    ],
    [
      "malignmark",
      "<math><mtext><table><malignmark><style><img src=: onerror=alert(1)>",
      ["math", "mtext", "table", "malignmark", "style"],
      {},
      [
        "<math><mtext><table><style>&lt;img src=: onerror=alert(1)&gt;</style></table></mtext></math>",
        "<math><mtext><style><img src=: onerror=alert(1)></style><table></table></mtext></math>",
      ],
    ],
    [
      "noscript",
      "<div><noscript><p id='</noscript><script>alert(1)</script>'></noscript>",
      ["p", "div", "noscript"],
      { attributes: ["id"] },
      [
        `<div><p id="&lt;/noscript&gt;&lt;script&gt;alert(1)&lt;/script&gt;"></p></div>`,
        `<div><p id="</noscript><script>alert(1)</script>"></p></div>`,
      ],
    ],
  ];
  for (const [tag, input, tags, options, acceptableResults] of pruneCases) {
    test(`should prune ${tag}`, () => {
      let actual: string | null | undefined = null;
      assertOutput(
        new RegExp(`WARNING: '${tag}' tags cannot be allowed by the PermitScrubber`),
        () => {
          actual = safeListSanitize(input, { tags, ...options });
        },
      );
      assertIncludes(acceptableResults, actual);
    });
  }

  test("reentrant sanitize call does not share scrubber configuration", () => {
    const sanitizer = new moduleUnderTest.SafeListSanitizer();
    let permissiveResult: string | null | undefined = null;

    const strictOptions = {
      tags: ["div"],
      get attributes(): string[] {
        if (permissiveResult == null) {
          permissiveResult = sanitizer.sanitize("<script>alert(2)</script>", {
            tags: ["script"],
            attributes: [],
          });
        }
        return [];
      },
    };

    const strictResult = sanitizer.sanitize("<div>x</div><script>alert(1)</script>", strictOptions);

    expect(permissiveResult).toBe("<script>alert(2)</script>");
    expect(strictResult).toBe("<div>x</div>alert(1)");
  });

  return { safeListSanitize };
}

function assertOutput(stderrPattern: RegExp, block: () => void): void {
  let err = "";
  const write = vi.spyOn(stderr, "write").mockImplementation((s: string) => {
    err += s;
    return true;
  });
  try {
    block();
  } finally {
    write.mockRestore();
  }
  expect(err).toMatch(stderrPattern);
}

describe("HTML4SafeListSanitizerTest", () => {
  SafeListSanitizerTest(HTML4);
});

describe.skipIf(!loofahHtml5Support)("HTML5SafeListSanitizerTest", () => {
  const { safeListSanitize } = SafeListSanitizerTest(HTML5);

  test("should not be vulnerable to nokogiri foreign style serialization bug", () => {
    const input = "<svg><style>&lt;img src onerror=alert(1)>";
    const browser = Nokogiri.HTML5.Document.parse(
      new HTML5.SafeListSanitizer().sanitize(input, { tags: ["svg", "style"] }) ?? null,
    );
    expect(browser.atXpath("//img/@onerror") ?? null).toBeNull();
  });

  test("should not be vulnerable to ns confusion 2519936", () => {
    const input = "<math><style><style class='</style><script>alert(1)</script>'>";
    const browser = Nokogiri.HTML5.Document.parse(
      new HTML5.SafeListSanitizer().sanitize(input, { tags: ["style"] }) ?? null,
    );
    expect(browser.atXpath("//script") ?? null).toBeNull();
  });

  test("should not be vulnerable to ns confusion 2519941", () => {
    const input = "<math><mtext><table><mglyph><style><img src=: onerror=alert(1)>";
    const browser = Nokogiri.HTML5.Document.parse(
      new HTML5.SafeListSanitizer().sanitize(input, { tags: ["math", "style"] }) ?? null,
    );
    expect(browser.atXpath("//img/@onerror") ?? null).toBeNull();
  });

  for (const tag of ["mglyph", "malignmark"]) {
    test(`should not be vulnerable to ${tag} namespace confusion`, () => {
      const input = `<math><mtext><table><${tag}><style><img src=: onerror=alert(1)>`;
      let result: string | null | undefined = null;
      assertOutput(/WARNING/, () => {
        result = safeListSanitize(input, { tags: ["math", "mtext", "table", tag, "style"] });
      });
      const browser = Nokogiri.HTML5.Document.parse(result ?? null);
      expect(browser.atXpath("//img/@onerror") ?? null).toBeNull();
    });
  }

  test("should not be vulnerable to noscript attacks", () => {
    const input = '<noscript><p id="</noscript><script>alert(1)</script>"></noscript>';
    let result: string | null | undefined = null;
    assertOutput(/WARNING/, () => {
      result = new HTML5.SafeListSanitizer().sanitize(input, {
        tags: ["p", "div", "noscript"],
        attributes: ["id", "class", "style"],
      });
    });
    const browser = Nokogiri.HTML5.Document.parse(result ?? null, null, null, {
      parseNoscriptContentAsText: true,
    });
    expect(browser.atXpath("//script") ?? null).toBeNull();
  });
});
