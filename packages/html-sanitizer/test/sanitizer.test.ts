import { describe, expect, test } from "vitest";
import { NotImplementedError } from "@blazetrails/ruby-compat";
import { rbModName } from "@blazetrails/ruby-compat/object";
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
    let error: unknown;
    try {
      xpathSanitize("<h1>hello<h1>", { xpaths: ["..faulty_xpath"] });
    } catch (e) {
      error = e;
    }
    expect(rbModName((error as object).constructor)).toBe("Nokogiri::XML::XPath::SyntaxError");
  });

  test("remove xpaths called with xpath string", () => {
    expect(xpathSanitize("<a></a>", { xpaths: ".//a" })).toBe("");
  });

  test("remove xpaths called with enumerable xpaths", () => {
    expect(xpathSanitize("<a><span></span></a>", { xpaths: [".//a", ".//span"] })).toBe("");
  });
});

type ModuleUnderTest = typeof HTML4 | typeof HTML5;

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

  // PERMANENT-SKIP: CLAUDE.md, "A String has no encoding tag either"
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

  // PERMANENT-SKIP: CLAUDE.md, "A String has no encoding tag either"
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
