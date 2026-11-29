import { describe, expect, it } from "vitest";
import type { SafeBuffer } from "@blazetrails/activesupport";
import { OutputBuffer } from "../../lib/buffers.js";
import {
  Cycle,
  concat,
  currentCycle,
  cycle,
  excerpt,
  highlight as _highlight,
  pluralize,
  resetCycle,
  simpleFormat as _simpleFormat,
  truncate,
  wordWrap,
  TextHelper,
  type TextHelperHost,
} from "../../lib/helpers/text-helper.js";
import { include } from "@blazetrails/ruby-compat";
import { raw } from "../../lib/helpers/output-safety-helper.js";
import { contentTag } from "../../lib/helpers/tag-helper.js";
import { Base } from "../../lib/base.js";
import { I18n, inflections } from "@blazetrails/activesupport";
import { assertNil } from "@blazetrails/activesupport/testing/assertions";
import { HTML5 as SanitizerHTML5 } from "@blazetrails/html-sanitizer";
import { HTML5 } from "@blazetrails/nokogiri";
import type { SanitizeHelperClass } from "../../lib/helpers/sanitize-helper.js";

const view = new (Base.withEmptyTemplateCache())(null, {}, null);
const simpleFormat = _simpleFormat.bind(view);
const highlight = _highlight.bind(view);

function newHost(initial = ""): TextHelperHost {
  return { outputBuffer: new OutputBuffer(initial) };
}

const linkTo = (label: string, _href: string): SafeBuffer => raw(`<a href="#">${label}</a>`);

describe("TextHelperTest", () => {
  it("simple format should be html safe", () => {
    expect(simpleFormat("<b> test with HTML tags </b>").htmlSafe).toBeTruthy();
  });

  it("simple format included in isolation", () => {
    const helperKlass = class {};
    include(helperKlass, TextHelper);
    const helper = new helperKlass() as { simpleFormat: OmitThisParameter<typeof _simpleFormat> };
    expect(helper.simpleFormat("<b> test with HTML tags </b>").htmlSafe).toBeTruthy();
  });

  it("simple format", () => {
    expect(simpleFormat(null).toString()).toBe("<p></p>");
    expect(simpleFormat("ridiculous\r\n cross\r platform linebreaks").toString()).toBe(
      "<p>ridiculous\n<br /> cross\n<br /> platform linebreaks</p>",
    );
    expect(simpleFormat("A paragraph\n\nand another one!").toString()).toBe(
      "<p>A paragraph</p>\n\n<p>and another one!</p>",
    );
    expect(simpleFormat("A paragraph\n With a newline").toString()).toBe(
      "<p>A paragraph\n<br /> With a newline</p>",
    );

    expect(simpleFormat("A\nB\nC\nD").toString()).toBe("<p>A\n<br />B\n<br />C\n<br />D</p>");

    expect(simpleFormat("A\r\n  \nB\n\n\r\n\t\nC\nD").toString()).toBe(
      "<p>A\n<br />  \n<br />B</p>\n\n<p>\t\n<br />C\n<br />D</p>",
    );

    expect(simpleFormat("This is a classy test", { class: "test" }).toString()).toBe(
      '<p class="test">This is a classy test</p>',
    );
    expect(simpleFormat("para 1\n\npara 2", { class: "test" }).toString()).toBe(
      '<p class="test">para 1</p>\n\n<p class="test">para 2</p>',
    );
  });

  it("simple format should sanitize input when sanitize option is not false", () => {
    expect(simpleFormat("<b> test with unsafe string </b><script>code!</script>").toString()).toBe(
      "<p><b> test with unsafe string </b>code!</p>",
    );
  });

  it("simple format should sanitize input when sanitize option is true", () => {
    expect(
      simpleFormat(
        "<b> test with unsafe string </b><script>code!</script>",
        {},
        { sanitize: true },
      ).toString(),
    ).toBe("<p><b> test with unsafe string </b>code!</p>");
  });

  it("simple format should sanitize input when sanitize options is specified", () => {
    expect(
      simpleFormat(
        '<a target="_blank" href="http://example.com">Continue</a>',
        {},
        { sanitizeOptions: { attributes: ["target", "href"] } },
      ).toString(),
    ).toBe('<p><a target="_blank" href="http://example.com">Continue</a></p>');
  });

  it("simple format should sanitize input when sanitize options is not specified", () => {
    expect(
      simpleFormat('<a target="_blank" href="http://example.com">Continue</a>').toString(),
    ).toBe('<p><a href="http://example.com">Continue</a></p>');
  });

  it("simple format should not sanitize input when sanitize option is false", () => {
    expect(
      simpleFormat(
        "<b> test with unsafe string </b><script>code!</script>",
        {},
        { sanitize: false },
      ).toString(),
    ).toBe("<p><b> test with unsafe string </b><script>code!</script></p>");
  });

  it("simple format with custom wrapper", () => {
    expect(simpleFormat(null, {}, { wrapperTag: "div" }).toString()).toBe("<div></div>");
    expect(simpleFormat(null, {}, { wrapperTag: undefined }).toString()).toBe("<p></p>");
  });

  it("simple format with custom wrapper and multi line breaks", () => {
    expect(
      simpleFormat(
        "We want to put a wrapper...\n\n...right there.",
        {},
        { wrapperTag: "div" },
      ).toString(),
    ).toBe("<div>We want to put a wrapper...</div>\n\n<div>...right there.</div>");
  });

  it("simple format should not change the text passed", () => {
    const text = "<b>Ok</b><script>code!</script>";
    const before = text;
    simpleFormat(text);
    expect(text).toBe(before);
  });

  it("simple format does not modify the html options hash", () => {
    const options = { class: "foobar" };
    const passed = { ...options };
    simpleFormat("some text", passed);
    expect(passed).toEqual(options);
  });

  it("simple format does not modify the options hash", () => {
    const options = { wrapperTag: "div", sanitize: false };
    const passed = { ...options };
    simpleFormat("some text", {}, passed);
    expect(passed).toEqual(options);
  });

  it("truncate", () => {
    expect(truncate("Hello World!", { length: 12 })?.toString()).toBe("Hello World!");
    expect(truncate("Hello World!!", { length: 12 })?.toString()).toBe("Hello Wor...");
  });

  it("truncate should use default length of 30", () => {
    const str = "This is a string that will go longer then the default truncate length of 30";
    expect(truncate(str)?.toString()).toBe(str.slice(0, 27) + "...");
  });

  it("truncate with options hash", () => {
    expect(
      truncate("This is a string that will go longer then the default truncate length of 30", {
        omission: "[...]",
      })?.toString(),
    ).toBe("This is a string that wil[...]");
    expect(truncate("Hello World!", { length: 10 })?.toString()).toBe("Hello W...");
    expect(truncate("Hello World!", { omission: "[...]", length: 10 })?.toString()).toBe(
      "Hello[...]",
    );
    expect(
      truncate("Hello Big World!", { omission: "[...]", length: 13, separator: " " })?.toString(),
    ).toBe("Hello[...]");
    expect(
      truncate("Hello Big World!", { omission: "[...]", length: 14, separator: " " })?.toString(),
    ).toBe("Hello Big[...]");
    expect(
      truncate("Hello Big World!", { omission: "[...]", length: 15, separator: " " })?.toString(),
    ).toBe("Hello Big[...]");
  });

  it("truncate multibyte", () => {
    expect(truncate("아리랑 아리 아라리오", { length: 10 })?.toString()).toBe("아리랑 아리 ...");
  });

  it("truncate does not modify the options hash", () => {
    const options = { length: 10 };
    const passed = { ...options };
    truncate("some text", passed);
    expect(passed).toEqual(options);
  });

  it("truncate with link options", () => {
    expect(
      truncate("Here is a long test and I need a continue to read link", { length: 27 }, () =>
        linkTo("Continue", "#"),
      )?.toString(),
    ).toBe('Here is a long test and ...<a href="#">Continue</a>');
  });

  it("truncate should be html safe", () => {
    expect(truncate("Hello World!", { length: 12 })?.htmlSafe).toBeTruthy();
  });

  it("truncate should escape the input", () => {
    expect(truncate("Hello <script>code!</script>World!!", { length: 12 })?.toString()).toBe(
      "Hello &lt;sc...",
    );
  });

  it("truncate should not escape the input with escape false", () => {
    expect(
      truncate("Hello <script>code!</script>World!!", { length: 12, escape: false })?.toString(),
    ).toBe("Hello <sc...");
  });

  it("truncate with escape false should be html safe", () => {
    expect(
      truncate("Hello <script>code!</script>World!!", { length: 12, escape: false })?.htmlSafe,
    ).toBeTruthy();
  });

  it("truncate with block should be html safe", () => {
    const out = truncate(
      "Here's a long test and I need a continue to read link",
      { length: 27 },
      () => linkTo("Continue", "#"),
    );
    expect(out?.htmlSafe).toBeTruthy();
  });

  it("truncate with block should escape the input", () => {
    expect(
      truncate(
        "<script>code!</script>Here's a long test and I need a continue to read link",
        { length: 27 },
        () => linkTo("Continue", "#"),
      )?.toString(),
    ).toBe('&lt;script&gt;code!&lt;/script&gt;He...<a href="#">Continue</a>');
  });

  it("truncate with block should not escape the input with escape false", () => {
    expect(
      truncate(
        "<script>code!</script>Here's a long test and I need a continue to read link",
        { length: 27, escape: false },
        () => linkTo("Continue", "#"),
      )?.toString(),
    ).toBe('<script>code!</script>He...<a href="#">Continue</a>');
  });

  it("truncate with block with escape false should be html safe", () => {
    const out = truncate(
      "<script>code!</script>Here's a long test and I need a continue to read link",
      { length: 27, escape: false },
      () => linkTo("Continue", "#"),
    );
    expect(out?.htmlSafe).toBeTruthy();
  });

  it("truncate with block should escape the block", () => {
    expect(
      truncate(
        "Here is a long test and I need a continue to read link",
        { length: 27 },
        () => "<script>alert('foo');</script>",
      )?.toString(),
    ).toBe("Here is a long test and ...&lt;script&gt;alert(&#39;foo&#39;);&lt;/script&gt;");
  });

  it("word_wrap", () => {
    const input = "123 1234 12 12 123 1 1 1 123";
    expect(wordWrap(input, { lineWidth: 3 })).toBe("123\n1234\n12\n12\n123\n1 1\n1\n123");
    expect(wordWrap(input, { lineWidth: 3, breakSequence: "-+" })).toBe(
      "123-+1234-+12-+12-+123-+1 1-+1-+123",
    );
  });

  it("word_wrap with newlines", () => {
    const input = "1\n1 1 1\n1";
    expect(wordWrap(input, { lineWidth: 3 })).toBe("1\n1 1\n1\n1");
    expect(wordWrap(input, { lineWidth: 3, breakSequence: "-+" })).toBe("1-+1 1-+1-+1");
  });

  it("word_wrap with multiple consecutive newlines", () => {
    const input = "1\n\n\n1 1 1\n\n\n1";
    expect(wordWrap(input, { lineWidth: 3 })).toBe("1\n\n\n1 1\n1\n\n\n1");
    expect(wordWrap(input, { lineWidth: 3, breakSequence: "-+" })).toBe("1-+-+-+1 1-+1-+-+-+1");
  });

  it("word_wrap with trailing newlines", () => {
    const input = "1\n1 1 1\n1\n\n\n";
    expect(wordWrap(input, { lineWidth: 3 })).toBe("1\n1 1\n1\n1");
    expect(wordWrap(input, { lineWidth: 3, breakSequence: "-+" })).toBe("1-+1 1-+1-+1");
  });

  it("word_wrap with leading spaces", () => {
    const input = "  1 1\n  1 1\n";
    expect(wordWrap(input, { lineWidth: 3 })).toBe("  1\n1\n  1\n1");
    expect(wordWrap(input, { lineWidth: 3, breakSequence: "-+" })).toBe("  1-+1-+  1-+1");
  });

  it("word_wrap when no wrapping is necessary", () => {
    expect(wordWrap("1", { lineWidth: 3 })).toBe("1");
    expect(wordWrap("", { lineWidth: 3 })).toBe("");
  });

  it("pluralization", () => {
    expect(pluralize(1, "count")).toBe("1 count");
    expect(pluralize(2, "count")).toBe("2 counts");
    expect(pluralize("1", "count")).toBe("1 count");
    expect(pluralize("2", "count")).toBe("2 counts");
    expect(pluralize("1,066", "count")).toBe("1,066 counts");
    expect(pluralize("1.25", "count")).toBe("1.25 counts");
    expect(pluralize("1.0", "count")).toBe("1.0 count");
    expect(pluralize("1.00", "count")).toBe("1.00 count");
    expect(pluralize(2, "count", "counters")).toBe("2 counters");
    expect(pluralize(null, "count", "counters")).toBe("0 counters");
    expect(pluralize(2, "count", null, { plural: "counters" })).toBe("2 counters");
    expect(pluralize(null, "count", null, { plural: "counters" })).toBe("0 counters");
    expect(pluralize(2, "person")).toBe("2 people");
    expect(pluralize(10, "buffalo")).toBe("10 buffaloes");
    expect(pluralize(1, "berry")).toBe("1 berry");
    expect(pluralize(12, "berry")).toBe("12 berries");
  });

  it("localized pluralization", () => {
    const oldLocale = I18n.locale();
    const enforceAvailableLocales = I18n.enforceAvailableLocales();
    I18n.setEnforceAvailableLocales(false);

    try {
      I18n.setLocale("de");

      inflections("de", (inflect) => {
        inflect.irregular("region", "regionen");
      });

      expect(pluralize(1, "region")).toBe("1 region");
      expect(pluralize(2, "region")).toBe("2 regionen");
      expect(pluralize(2, "region", null, { locale: "en" })).toBe("2 regions");
    } finally {
      I18n.setLocale(oldLocale);
      I18n.setEnforceAvailableLocales(enforceAvailableLocales);
    }
  });

  it("highlight should be html safe", () => {
    expect(highlight("This is a beautiful morning", "beautiful").htmlSafe).toBeTruthy();
  });

  it("highlight", () => {
    expect(highlight("This is a beautiful morning", "beautiful").toString()).toBe(
      "This is a <mark>beautiful</mark> morning",
    );
    expect(
      highlight("This is a beautiful morning, but also a beautiful day", "beautiful").toString(),
    ).toBe("This is a <mark>beautiful</mark> morning, but also a <mark>beautiful</mark> day");
    expect(
      highlight("This is a beautiful morning, but also a beautiful day", "beautiful", {
        highlighter: "<b>\\1</b>",
      }).toString(),
    ).toBe("This is a <b>beautiful</b> morning, but also a <b>beautiful</b> day");
    expect(
      highlight("This text is not changed because we supplied an empty phrase", null).toString(),
    ).toBe("This text is not changed because we supplied an empty phrase");
  });

  it("highlight pending", () => {
    expect(highlight("   ", "blank text is returned verbatim").toString()).toBe("   ");
  });

  it("highlight should return blank string for nil", () => {
    expect(highlight(null, "blank string is returned for nil").toString()).toBe("");
  });

  it("highlight should sanitize input", () => {
    expect(
      highlight("This is a beautiful morning<script>code!</script>", "beautiful").toString(),
    ).toBe("This is a <mark>beautiful</mark> morningcode!");
  });

  it("highlight should not sanitize if sanitize option if false", () => {
    expect(
      highlight("This is a beautiful morning<script>code!</script>", "beautiful", {
        sanitize: false,
      }).toString(),
    ).toBe("This is a <mark>beautiful</mark> morning<script>code!</script>");
  });

  it("highlight with regexp", () => {
    expect(highlight("This is a beautiful! morning", "beautiful!").toString()).toBe(
      "This is a <mark>beautiful!</mark> morning",
    );
    expect(highlight("This is a beautiful! morning", "beautiful! morning").toString()).toBe(
      "This is a <mark>beautiful! morning</mark>",
    );
    expect(highlight("This is a beautiful? morning", "beautiful? morning").toString()).toBe(
      "This is a <mark>beautiful? morning</mark>",
    );
  });

  it("highlight accepts regexp", () => {
    expect(
      highlight(
        "This day was challenging for judge Allen and his colleagues.",
        /\ballen\b/i,
      ).toString(),
    ).toBe("This day was challenging for judge <mark>Allen</mark> and his colleagues.");
  });

  it("highlight with multiple phrases in one pass", () => {
    expect(highlight("wow em", ["wow", "em"], { highlighter: "<em>\\1</em>" }).toString()).toBe(
      "<em>wow</em> <em>em</em>",
    );
  });

  it("highlight with html", () => {
    expect(
      highlight(
        "<p>This is a beautiful morning, but also a beautiful day</p>",
        "beautiful",
      ).toString(),
    ).toBe(
      "<p>This is a <mark>beautiful</mark> morning, but also a <mark>beautiful</mark> day</p>",
    );
    expect(
      highlight(
        "<p>This is a <em>beautiful</em> morning, but also a beautiful day</p>",
        "beautiful",
      ).toString(),
    ).toBe(
      "<p>This is a <em><mark>beautiful</mark></em> morning, but also a <mark>beautiful</mark> day</p>",
    );
    expect(
      highlight(
        '<p>This is a <em class="error">beautiful</em> morning, but also a beautiful <span class="last">day</span></p>',
        "beautiful",
      ).toString(),
    ).toBe(
      '<p>This is a <em class="error"><mark>beautiful</mark></em> morning, but also a <mark>beautiful</mark> <span class="last">day</span></p>',
    );
    expect(
      highlight(
        '<p class="beautiful">This is a beautiful morning, but also a beautiful day</p>',
        "beautiful",
      ).toString(),
    ).toBe(
      '<p class="beautiful">This is a <mark>beautiful</mark> morning, but also a <mark>beautiful</mark> day</p>',
    );
    expect(
      highlight(
        '<p>This is a beautiful <a href="http://example.com/beautiful#top?what=beautiful%20morning&when=now+then">morning</a>, but also a beautiful day</p>',
        "beautiful",
      ).toString(),
    ).toBe(
      '<p>This is a <mark>beautiful</mark> <a href="http://example.com/beautiful#top?what=beautiful%20morning&amp;when=now+then">morning</a>, but also a <mark>beautiful</mark> day</p>',
    );
    expect(highlight("<div>abc div</div>", "div", { highlighter: "<b>\\1</b>" }).toString()).toBe(
      "<div>abc <b>div</b></div>",
    );
  });

  it("highlight does not modify the options hash", () => {
    const options = { highlighter: "<b>\\1</b>", sanitize: false };
    const passedOptions = { ...options };
    highlight("<div>abc div</div>", "div", passedOptions);
    expect(passedOptions).toEqual(options);
  });

  it("highlight with block", () => {
    expect(
      highlight(
        "one two three",
        ["one", "two", "three"],
        {},
        (word) => `<b>${word}</b>`,
      ).toString(),
    ).toBe("<b>one</b> <b>two</b> <b>three</b>");
  });

  it("highlight escapes quotes in the highlighted phrase", () => {
    expect(
      String(
        highlight('rails" onclick="alert(1)', 'rails" onclick="alert(1)', {
          highlighter: '<a href="search?q=\\1">\\1</a>',
        }),
      ),
    ).toBe(
      '<a href="search?q=rails&quot; onclick=&quot;alert(1)">rails&quot; onclick=&quot;alert(1)</a>',
    );
    expect(
      String(
        highlight("rails' onclick='alert(1)", /rails.*/, { highlighter: "<a title='\\1'>\\1</a>" }),
      ),
    ).toBe("<a title='rails&#39; onclick=&#39;alert(1)'>rails&#39; onclick=&#39;alert(1)</a>");
    expect(
      String(
        highlight('rails" onclick="alert(1)', /rails.*/, {
          highlighter: '<a title="\\0">\\0</a>',
          sanitize: false,
        }),
      ),
    ).toBe('<a title="rails&quot; onclick=&quot;alert(1)">rails&quot; onclick=&quot;alert(1)</a>');
  });

  it("highlight does not escape the highlighted phrase twice", () => {
    expect(
      String(
        highlight("ruby & rails", /ruby.*rails/, { highlighter: '<mark title="\\1">\\1</mark>' }),
      ),
    ).toBe('<mark title="ruby &amp; rails">ruby &amp; rails</mark>');
  });

  it("highlight with regexp groups in highlighter", () => {
    expect(
      String(
        highlight('ruby on "rails"', /(on) (\S+)/, {
          highlighter: '<b>\\2</b> <i title="\\3">\\3</i>\\4',
        }),
      ),
    ).toBe('ruby <b>on</b> <i title="&quot;rails&quot;">&quot;rails&quot;</i>');
  });

  it("highlight with html safe highlighter", () => {
    expect(
      String(
        highlight('"rails"', '"rails"', {
          highlighter: contentTag.call(view, "mark", "\\1", { title: "\\1" }),
        }),
      ),
    ).toBe('<mark title="&quot;rails&quot;">&quot;rails&quot;</mark>');
  });

  it("highlight does not replace the end of a tag", () => {
    const text = '<img src="x"> onerror=alert(1) a=" <b>end</b>';
    expect(String(highlight(text, ">", { highlighter: "\\1" }))).toBe(text);
    expect(String(highlight(text, ">", {}, () => ""))).toBe(text);
    expect(String(highlight(text, /.*end/, { highlighter: "\\1" }))).toBe(text);
    expect(String(highlight(text, />.*/, { highlighter: "\\1" }))).toBe(text);
    expect(String(highlight(text, ">", { highlighter: "\\1", sanitize: false }))).toBe(text);
    expect(String(highlight(text, />.*/, { highlighter: "\\1", sanitize: false }))).toBe(text);

    expect(String(highlight("<p>rails</p>", ">"))).toBe("<p>rails</p>");
    expect(String(highlight("<p>rails</p>", />rails/))).toBe("<p>rails</p>");
    expect(String(highlight("<p>rails</p>", /.*rails.*/))).toBe("<p><mark>rails</mark></p>");
    expect(
      String(highlight("<p>rails</p>", /.*rails.*/, {}, (match) => `<mark>${match}</mark>`)),
    ).toBe("<p><mark>rails</mark></p>");

    expect(String(highlight("> 1 > 2", "&gt;"))).toBe("<mark>&gt;</mark> 1 <mark>&gt;</mark> 2");
    expect(String(highlight("> 1 > 2", ">", { sanitize: false }))).toBe(
      "<mark>&gt;</mark> 1 <mark>&gt;</mark> 2",
    );
    expect(String(highlight("<p>1 > 2</p>", ">", { sanitize: false }))).toBe(
      "<p>1 <mark>&gt;</mark> 2</p>",
    );
  });

  it("highlight preserves regexp boundaries after a tag", () => {
    expect(String(highlight("<p>rails</p>", /^rails/))).toBe("<p>rails</p>");
    expect(String(highlight("<p>rails</p>", /(?<=>)rails/))).toBe("<p><mark>rails</mark></p>");
  });

  it("excerpt", () => {
    expect(excerpt("This is a beautiful morning", "beautiful", { radius: 5 })).toBe(
      "...is a beautiful morn...",
    );
    expect(excerpt("This is a beautiful morning", "this", { radius: 5 })).toBe("This is a...");
    expect(excerpt("This is a beautiful morning", "morning", { radius: 5 })).toBe(
      "...iful morning",
    );
    assertNil(excerpt("This is a beautiful morning", "day"));
  });

  it("excerpt with regex", () => {
    expect(excerpt("This is a beautiful! morning", "beautiful", { radius: 5 })).toBe(
      "...is a beautiful! mor...",
    );
    expect(excerpt("This is a beautiful? morning", "beautiful", { radius: 5 })).toBe(
      "...is a beautiful? mor...",
    );
    expect(excerpt("This is a beautiful? morning", /\bbeau\w*\b/i, { radius: 5 })).toBe(
      "...is a beautiful? mor...",
    );
    expect(excerpt("This is a beautiful? morning", /\b(beau\w*)\b/i, { radius: 5 })).toBe(
      "...is a beautiful? mor...",
    );
    expect(
      excerpt("This day was challenging for judge Allen and his colleagues.", /\ballen\b/i, {
        radius: 5,
      }),
    ).toBe("...udge Allen and...");
    expect(
      excerpt("This day was challenging for judge Allen and his colleagues.", /\ballen\b/i, {
        radius: 1,
        separator: " ",
      }),
    ).toBe("...judge Allen and...");
    expect(
      excerpt(
        "This day was challenging for judge Allen and his colleagues.",
        /\b(\w*allen\w*)\b/i,
        {
          radius: 5,
        },
      ),
    ).toBe("...was challenging for...");
  });

  it("excerpt should not be html safe", () => {
    expect(
      (
        excerpt("This is a beautiful! morning", "beautiful", { radius: 5 }) as unknown as {
          htmlSafe?: boolean;
        }
      ).htmlSafe,
    ).toBeFalsy();
  });

  it("excerpt in borderline cases", () => {
    expect(excerpt("", "", { radius: 0 })).toBe("");
    expect(excerpt("a", "a", { radius: 0 })).toBe("a");
    expect(excerpt("abc", "b", { radius: 0 })).toBe("...b...");
    expect(excerpt("abc", "b", { radius: 1 })).toBe("abc");
    expect(excerpt("abcd", "b", { radius: 1 })).toBe("abc...");
    expect(excerpt("zabc", "b", { radius: 1 })).toBe("...abc");
    expect(excerpt("zabcd", "b", { radius: 1 })).toBe("...abc...");
    expect(excerpt("zabcd", "b", { radius: 2 })).toBe("zabcd");
    expect(excerpt("  zabcd  ", "b", { radius: 4 })).toBe("zabcd");
    expect(excerpt("z  abc  d", "b", { radius: 1 })).toBe("...abc...");
  });

  it("excerpt with omission", () => {
    expect(
      excerpt("This is a beautiful morning", "beautiful", { omission: "[...]", radius: 5 }),
    ).toBe("[...]is a beautiful morn[...]");
    expect(
      excerpt(
        "This is the ultimate supercalifragilisticexpialidoceous very looooooooooooooooooong looooooooooooong beautiful morning with amazing sunshine and awesome temperatures. So what are you gonna do about it?",
        "very",
        { omission: "[...]" },
      ),
    ).toBe(
      "This is the ultimate supercalifragilisticexpialidoceous very looooooooooooooooooong looooooooooooong beautiful morning with amazing sunshine and awesome tempera[...]",
    );
  });

  it("excerpt with utf8", () => {
    expect(excerpt("That's why e\ufb03ciency could not be helped", "could", { radius: 8 })).toBe(
      "...\ufb03ciency could not be...",
    );
  });

  it("excerpt does not modify the options hash", () => {
    const options = { omission: "[...]", radius: 5 };
    const passedOptions = { ...options };
    excerpt("This is a beautiful morning", "beautiful", passedOptions);
    expect(passedOptions).toEqual(options);
  });

  it("excerpt with separator", () => {
    const options = { separator: " ", radius: 1 };
    expect(excerpt("This is a very beautiful morning", "very", options)).toBe(
      "...a very beautiful...",
    );
    expect(excerpt("This is a very beautiful morning", "this", options)).toBe("This is...");
    expect(excerpt("This is a very beautiful morning", "morning", options)).toBe(
      "...beautiful morning",
    );

    const opts2 = { separator: "\n", radius: 0 };
    expect(excerpt("my very\nvery\nvery long\nstring", "long", opts2)).toBe("...very long...");

    const opts3 = { separator: "\n", radius: 1 };
    expect(excerpt("my very\nvery\nvery long\nstring", "long", opts3)).toBe(
      "...very\nvery long\nstring",
    );

    const opts4 = { separator: "_" };
    expect(excerpt("foo", "foo", opts4)).toBe("foo");

    expect(excerpt("This is a beautiful morning", "a", { separator: null })).toBe(
      excerpt("This is a beautiful morning", "a"),
    );
  });

  it("concat", () => {
    const host = newHost("foo");
    expect(concat.call(host, "bar").toStr()).toBe("foobar");
    expect(host.outputBuffer.toStr()).toBe("foobar");
  });

  it("cycle class", () => {
    const value = new Cycle("one", 2, "3");
    expect(value.toString()).toBe("one");
    expect(value.toString()).toBe("2");
    expect(value.toString()).toBe("3");
    expect(value.toString()).toBe("one");
    value.reset();
    expect(value.toString()).toBe("one");
    expect(value.toString()).toBe("2");
    expect(value.toString()).toBe("3");
  });

  it("cycle class with no arguments", () => {
    // @ts-expect-error testing runtime guard
    expect(() => new Cycle()).toThrow();
  });

  it("cycle", () => {
    const host = newHost();
    expect(cycle.call(host, "one", 2, "3")).toBe("one");
    expect(cycle.call(host, "one", 2, "3")).toBe("2");
    expect(cycle.call(host, "one", 2, "3")).toBe("3");
    expect(cycle.call(host, "one", 2, "3")).toBe("one");
    expect(cycle.call(host, "one", 2, "3")).toBe("2");
    expect(cycle.call(host, "one", 2, "3")).toBe("3");
  });

  it("cycle with array", () => {
    const host = newHost();
    const array = [1, 2, 3];
    expect(cycle.call(host, array)).toBe("1");
    expect(cycle.call(host, array)).toBe("2");
    expect(cycle.call(host, array)).toBe("3");
  });

  it("cycle with no arguments", () => {
    const host = newHost();
    // @ts-expect-error testing runtime guard
    expect(() => cycle.call(host)).toThrow();
  });

  it("cycle resets with new values", () => {
    const host = newHost();
    expect(cycle.call(host, "even", "odd")).toBe("even");
    expect(cycle.call(host, "even", "odd")).toBe("odd");
    expect(cycle.call(host, "even", "odd")).toBe("even");
    expect(cycle.call(host, 1, 2, 3)).toBe("1");
    expect(cycle.call(host, 1, 2, 3)).toBe("2");
    expect(cycle.call(host, 1, 2, 3)).toBe("3");
    expect(cycle.call(host, 1, 2, 3)).toBe("1");
  });

  it("named cycles", () => {
    const host = newHost();
    expect(cycle.call(host, 1, 2, 3, { name: "numbers" })).toBe("1");
    expect(cycle.call(host, "red", "blue", { name: "colors" })).toBe("red");
    expect(cycle.call(host, 1, 2, 3, { name: "numbers" })).toBe("2");
    expect(cycle.call(host, "red", "blue", { name: "colors" })).toBe("blue");
    expect(cycle.call(host, 1, 2, 3, { name: "numbers" })).toBe("3");
    expect(cycle.call(host, "red", "blue", { name: "colors" })).toBe("red");
  });

  it("current cycle with default name", () => {
    const host = newHost();
    cycle.call(host, "even", "odd");
    expect(currentCycle.call(host)).toBe("even");
    cycle.call(host, "even", "odd");
    expect(currentCycle.call(host)).toBe("odd");
    cycle.call(host, "even", "odd");
    expect(currentCycle.call(host)).toBe("even");
  });

  it("current cycle with named cycles", () => {
    const host = newHost();
    cycle.call(host, "red", "blue", { name: "colors" });
    expect(currentCycle.call(host, "colors")).toBe("red");
    cycle.call(host, "red", "blue", { name: "colors" });
    expect(currentCycle.call(host, "colors")).toBe("blue");
    cycle.call(host, "red", "blue", { name: "colors" });
    expect(currentCycle.call(host, "colors")).toBe("red");
  });

  it("current cycle safe call", () => {
    const host = newHost();
    expect(() => currentCycle.call(host)).not.toThrow();
    expect(() => currentCycle.call(host, "colors")).not.toThrow();
  });

  it("current cycle with more than two names", () => {
    const host = newHost();
    cycle.call(host, 1, 2, 3);
    expect(currentCycle.call(host)).toBe("1");
    cycle.call(host, 1, 2, 3);
    expect(currentCycle.call(host)).toBe("2");
    cycle.call(host, 1, 2, 3);
    expect(currentCycle.call(host)).toBe("3");
    cycle.call(host, 1, 2, 3);
    expect(currentCycle.call(host)).toBe("1");
  });

  it("default named cycle", () => {
    const host = newHost();
    expect(cycle.call(host, 1, 2, 3)).toBe("1");
    expect(cycle.call(host, 1, 2, 3, { name: "default" })).toBe("2");
    expect(cycle.call(host, 1, 2, 3)).toBe("3");
  });

  it("reset cycle", () => {
    const host = newHost();
    expect(cycle.call(host, 1, 2, 3)).toBe("1");
    expect(cycle.call(host, 1, 2, 3)).toBe("2");
    resetCycle.call(host);
    expect(cycle.call(host, 1, 2, 3)).toBe("1");
  });

  it("reset unknown cycle", () => {
    const host = newHost();
    expect(() => resetCycle.call(host, "colors")).not.toThrow();
  });

  it("reset named cycle", () => {
    const host = newHost();
    expect(cycle.call(host, 1, 2, 3, { name: "numbers" })).toBe("1");
    expect(cycle.call(host, "red", "blue", { name: "colors" })).toBe("red");
    resetCycle.call(host, "numbers");
    expect(cycle.call(host, 1, 2, 3, { name: "numbers" })).toBe("1");
    expect(cycle.call(host, "red", "blue", { name: "colors" })).toBe("blue");
    expect(cycle.call(host, 1, 2, 3, { name: "numbers" })).toBe("2");
    expect(cycle.call(host, "red", "blue", { name: "colors" })).toBe("red");
  });

  it("cycle no instance variable clashes", () => {
    const host = Object.assign(newHost(), { cycles: ["Specialized", "Fuji", "Giant"] });
    expect(cycle.call(host, "red", "blue")).toBe("red");
    expect(cycle.call(host, "red", "blue")).toBe("blue");
    expect(cycle.call(host, "red", "blue")).toBe("red");
    expect(host.cycles).toEqual(["Specialized", "Fuji", "Giant"]);
  });
});

describe("TextHelperHTML5SanitizerTest", () => {
  const klass = class extends Base.withEmptyTemplateCache() {};
  (klass as unknown as SanitizeHelperClass).safeListSanitizer =
    new SanitizerHTML5.SafeListSanitizer();
  const html5View = new klass(null, {}, null);

  it("highlight keeps markup inside attribute values inert", () => {
    const html = _highlight.call(
      html5View,
      `<a title="x > y" class="<img src=x onerror=alert(1)>">z</a>`,
      "class",
    );

    expect(HTML5.fragment(html.toString()).css("img")).toBeEmpty();
  });

  it("simple format keeps markup inside attribute values inert", () => {
    const html = _simpleFormat.call(
      html5View,
      `<a title="x\n\n<img src=x onerror=alert(1)>">link</a>`,
      { class: "post" },
    );

    expect(HTML5.fragment(html.toString()).css("img")).toBeEmpty();
  });
});
