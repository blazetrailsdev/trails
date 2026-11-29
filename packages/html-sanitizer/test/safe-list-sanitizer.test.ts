import { afterEach, describe, expect, test } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat";
import {
  HTML4SafeListSanitizer as SafeListSanitizer,
  type SanitizeOptions,
} from "../lib/sanitizer.js";
import { Loofah } from "../lib/loofah.js";
import { DEFAULT_ALLOWED_ATTRIBUTES, DEFAULT_ALLOWED_TAGS } from "../lib/config.js";

const sanitize = (
  input: string | null | undefined,
  options?: { tags?: Iterable<string>; attributes?: Iterable<string>; scrubber?: unknown },
) => new SafeListSanitizer().sanitize(input, options as SanitizeOptions);

const assertSanitized = (raw: string, expected?: string) => {
  expect(sanitize(raw)).toBe(expected ?? raw);
};

describe("SafeListSanitizer", () => {
  afterEach(() => {
    SafeListSanitizer.allowedTags = new Set(DEFAULT_ALLOWED_TAGS);
    SafeListSanitizer.allowedAttributes = new Set(DEFAULT_ALLOWED_ATTRIBUTES);
  });

  test("sanitize_form", () => {
    assertSanitized('<form action="/foo/bar" method="post"><input></form>', "");
  });

  test("sanitize_script", () => {
    assertSanitized(
      'a b c<script language="Javascript">blah blah blah</script>d e f',
      "a b cblah blah blahd e f",
    );
  });

  test("sanitize_js_handlers", () => {
    expect(
      sanitize(
        `onthis="do that" <a href="#" onclick="hello" name="foo" onbogus="remove me">hello</a>`,
      ),
    ).toBe(`onthis="do that" <a href="#" name="foo">hello</a>`);
  });

  test("sanitize_javascript_href", () => {
    const out = sanitize(
      `href="javascript:bang" <a href="javascript:bang" name="hello">foo</a>, <span href="javascript:bang">bar</span>`,
    )!;
    expect(out).toContain(`<a name="hello">foo</a>`);
    expect(out).toContain(`<span>bar</span>`);
    expect(out).not.toMatch(/<[^>]+\bhref="javascript:/i);
  });

  test("should_allow_anchors", () => {
    expect(sanitize(`<a href="foo" onclick="bar"><script>baz</script></a>`)).toBe(
      `<a href="foo">baz</a>`,
    );
  });

  test("allow_colons_in_path_component", () => {
    assertSanitized(`<a href="./this:that">foo</a>`);
  });

  for (const attr of ["src", "width", "height", "alt"]) {
    test(`should_allow_image_${attr}_attribute`, () => {
      assertSanitized(`<img ${attr}="foo" onclick="bar" />`, `<img ${attr}="foo">`);
    });
  }

  test("lang_and_xml_lang", () => {
    assertSanitized(`<div lang="en" xml:lang="en">foo</div>`);
  });

  test("should_handle_non_html", () => {
    assertSanitized("abc");
  });

  test("should_handle_blank_text", () => {
    expect(sanitize(null)).toBeNull();
    expect(sanitize(undefined)).toBeNull();
    expect(sanitize("")).toBe("");
    expect(sanitize("   ")).toBe("   ");
  });

  test("setting_allowed_tags_affects_sanitization", () => {
    SafeListSanitizer.allowedTags = new Set(["u"]);
    expect(sanitize("<a><u></u></a>")).toBe("<u></u>");
  });

  test("setting_allowed_attributes_affects_sanitization", () => {
    SafeListSanitizer.allowedAttributes = new Set(["foo"]);
    SafeListSanitizer.allowedTags = new Set(["a"]);
    expect(sanitize(`<a foo="hello" bar="world"></a>`)).toBe(`<a foo="hello"></a>`);
  });

  test("custom_tags_overrides_allowed_tags", () => {
    SafeListSanitizer.allowedTags = new Set(["u"]);
    expect(sanitize("<a><u></u></a>", { tags: ["a"] })).toBe("<a></a>");
  });

  test("custom_attributes_overrides_allowed_attributes", () => {
    SafeListSanitizer.allowedAttributes = new Set(["foo"]);
    SafeListSanitizer.allowedTags = new Set(["a"]);
    expect(sanitize(`<a foo="hello" bar="world"></a>`, { attributes: ["bar"] })).toBe(
      `<a bar="world"></a>`,
    );
  });

  test("should_allow_prune", () => {
    const pruning = new SafeListSanitizer({ prune: true });
    expect(pruning.sanitize("<u>leave me <b>now</b></u>", { tags: ["u"] })).toBe(
      "<u>leave me </u>",
    );
  });

  test("should_allow_custom_tags", () => {
    expect(sanitize("<u>foo</u>", { tags: ["u"] })).toBe("<u>foo</u>");
  });

  test("should_allow_only_custom_tags", () => {
    expect(sanitize("<u>foo</u> with <i>bar</i>", { tags: ["u"] })).toBe("<u>foo</u> with bar");
  });

  test("should_allow_custom_tags_with_attributes", () => {
    assertSanitized(`<blockquote cite="http://example.com/">foo</blockquote>`);
  });

  test("should_allow_custom_tags_with_custom_attributes", () => {
    const text = `<blockquote foo="bar">Lorem ipsum</blockquote>`;
    expect(sanitize(text, { attributes: ["foo"] })).toBe(text);
  });

  test("should_raise_argument_error_if_tags_is_not_enumerable", () => {
    expect(() => sanitize("<a>some html</a>", { tags: "foo" })).toThrow(ArgumentError);
  });

  test("should_raise_argument_error_if_attributes_is_not_enumerable", () => {
    expect(() => sanitize("<a>some html</a>", { attributes: "foo" })).toThrow(ArgumentError);
  });

  test("should_strip_src_attribute_in_img_with_bad_protocols", () => {
    expect(sanitize(`<img src="javascript:bang" title="1">`)).not.toContain("javascript:");
  });

  test("should_strip_href_attribute_in_a_with_bad_protocols", () => {
    expect(sanitize(`<a href="javascript:bang" title="1">boo</a>`)).not.toContain("javascript:");
  });

  test("should_block_script_tag", () => {
    expect(sanitize(`<SCRIPT\nSRC=http://ha.ckers.org/xss.js></SCRIPT>`)).toBe("");
  });

  test("should_sanitize_img_vbscript", () => {
    expect(sanitize(`<img src='vbscript:msgbox("XSS")' />`)).not.toContain("vbscript:");
  });

  test("should_sanitize_img_dynsrc_lowsrc", () => {
    expect(sanitize(`<img lowsrc="javascript:alert('XSS')" />`)).not.toContain("javascript:");
  });

  for (const hack of [
    `<IMG SRC="javascript:alert('XSS');">`,
    `<IMG SRC=javascript:alert('XSS')>`,
    `<IMG SRC=JaVaScRiPt:alert('XSS')>`,
    `<IMG SRC="jav\tascript:alert('XSS');">`,
    `<IMG SRC="jav&#x09;ascript:alert('XSS');">`,
    `<IMG SRC=" &#14;  javascript:alert('XSS');">`,
  ]) {
    test(`should_not_fall_for_xss_image_hack: ${hack.slice(0, 40)}`, () => {
      const out = sanitize(hack)!.toLowerCase();
      expect(out).not.toContain("javascript:");
      expect(out).not.toContain("alert(");
    });
  }

  test("should_sanitize_invalid_tag_names", () => {
    expect(sanitize(`a b c<script/XSS src="http://ha.ckers.org/xss.js"></script>d e f`)).toBe(
      "a b cd e f",
    );
  });

  test("should_not_accept_non_loofah_inheriting_scrubber", () => {
    const scrubber = {
      scrub(node: { name: string }) {
        node.name = "h1";
      },
    };

    expect(() => sanitize("<a>some html</a>", { scrubber })).toThrow(Loofah.ScrubberNotFound);
  });

  test("should_accept_loofah_inheriting_scrubber", () => {
    const scrubber = new Loofah.Scrubber();
    scrubber.scrub = (node) => node.replace(`<h1>${node.innerHtml()}</h1>`);

    const html = "<script>hello!</script>";
    expect(sanitize(html, { scrubber })).toBe("<h1>hello!</h1>");
  });

  test("should_accept_loofah_scrubber_that_wraps_a_block", () => {
    const scrubber = new Loofah.Scrubber({}, (node) =>
      node.replace(`<h1>${node.innerHtml()}</h1>`),
    );
    const html = "<script>hello!</script>";
    expect(sanitize(html, { scrubber })).toBe("<h1>hello!</h1>");
  });

  test("custom_scrubber_takes_precedence_over_other_options", () => {
    const scrubber = new Loofah.Scrubber({}, (node) =>
      node.replace(`<h1>${node.innerHtml()}</h1>`),
    );
    const html = "<script>hello!</script>";
    expect(sanitize(html, { scrubber, tags: ["foo"] })).toBe("<h1>hello!</h1>");
  });

  const sanitizeCss = (input: string) => new SafeListSanitizer().sanitizeCss(input);

  test("should_sanitize_illegal_style_properties", () => {
    const raw = `display:block; position:absolute; left:0; top:0; width:100%; height:100%; z-index:1; background-color:black; background-image:url(http://www.ragingplatypus.com/i/cam-full.jpg); background-x:center; background-y:center; background-repeat:repeat;`;
    const expected = `display:block;width:100%;height:100%;background-color:black;background-x:center;background-y:center;`;
    expect(sanitizeCss(raw)).toBe(expected);
  });

  test("should_sanitize_with_trailing_space", () => {
    const raw = "display:block; ";
    const expected = "display:block;";
    expect(sanitizeCss(raw)).toBe(expected);
  });

  test("should_sanitize_xul_style_attributes", () => {
    const raw = `-moz-binding:url('http://ha.ckers.org/xssmoz.xml#xss')`;
    expect(sanitizeCss(raw)).toBe("");
  });

  test("should_sanitize_div_style_expression", () => {
    const raw = `width: expression(alert('XSS'));`;
    expect(sanitizeCss(raw)).toBe("");
  });

  test("should_sanitize_across_newlines", () => {
    const raw = `\nwidth:\nexpression(alert('XSS'));\n`;
    expect(sanitizeCss(raw)).toBe("");
  });

  test("mediatype_other_disallowed", () => {
    expect(
      sanitize('<a href="data:foo/bar;base64,PHNjcmlwdD5hbGVydCgnWFNTJyk8L3NjcmlwdD4=">foo</a>'),
    ).toBe("<a>foo</a>");

    expect(
      sanitize('<a href="DATA:foo/bar;base64,PHNjcmlwdD5hbGVydCgnWFNTJyk8L3NjcmlwdD4=">foo</a>'),
    ).toBe("<a>foo</a>");
  });

  test("mediatype_missing_treated_as_text_plain", () => {
    assertSanitized('<a href="data:,PHNjcmlwdD5hbGVydCgnWFNTJyk8L3NjcmlwdD4=">foo</a>');

    assertSanitized('<a href="DATA:,PHNjcmlwdD5hbGVydCgnWFNTJyk8L3NjcmlwdD4=">foo</a>');
  });

  test("mediatype_invalid_treated_as_text_plain", () => {
    assertSanitized('<a href="data:foo;base64,PHNjcmlwdD5hbGVydCgnWFNTJyk8L3NjcmlwdD4=">foo</a>');

    assertSanitized('<a href="DATA:foo;base64,PHNjcmlwdD5hbGVydCgnWFNTJyk8L3NjcmlwdD4=">foo</a>');
  });

  test("use_xlink_href_local_ref_is_preserved", () => {
    const input = `<svg><use xlink:href="#p"></use></svg>`;
    const actual = sanitize(input, { tags: ["svg", "use"], attributes: ["href", "xlink:href"] });

    expect(actual).toBe(input);
  });

  test("use_xlink_href_external_ref_is_scrubbed", () => {
    const input = `<svg><use xlink:href="http://bad.com/x#p"></use></svg>`;
    const expected = `<svg><use></use></svg>`;
    const actual = sanitize(input, { tags: ["svg", "use"], attributes: ["href", "xlink:href"] });

    expect(actual).toBe(expected);
  });

  test("use_href_local_ref_is_preserved", () => {
    const input = `<svg><use href="#p"></use></svg>`;
    const actual = sanitize(input, { tags: ["svg", "use"], attributes: ["href"] });

    expect(actual).toBe(input);
  });

  test("use_href_external_ref_is_scrubbed", () => {
    const input = `<svg><use href="http://bad.com/x#p"></use></svg>`;
    const expected = `<svg><use></use></svg>`;
    const actual = sanitize(input, { tags: ["svg", "use"], attributes: ["href"] });

    expect(actual).toBe(expected);
  });

  test("use_href_external_ref_with_leading_newline_is_scrubbed", () => {
    const input = `<svg><use href="\nhttp://bad.com/x#p"></use></svg>`;
    const expected = `<svg><use></use></svg>`;
    const actual = sanitize(input, { tags: ["svg", "use"], attributes: ["href"] });

    expect(actual).toBe(expected);
  });

  test("use_href_external_ref_after_a_local_ref_is_scrubbed", () => {
    const input = `<svg><use href="#p\nhttp://bad.com/x"></use></svg>`;
    const expected = `<svg><use></use></svg>`;
    const actual = sanitize(input, { tags: ["svg", "use"], attributes: ["href"] });

    expect(actual).toBe(expected);
  });

  test("use_href_removal_does_not_skip_the_next_attribute", () => {
    const input = `<svg><use href="http://bad.com/x" fill="url(http://bad.com/) #fff"></use></svg>`;
    const expected = `<svg><use fill="#fff"></use></svg>`;
    const actual = sanitize(input, { tags: ["svg", "use"], attributes: ["href", "fill"] });

    expect(actual).toBe(expected);
  });

  test("use_href_unsafe_uri_is_scrubbed", () => {
    const input = `<svg><use href="javascript:alert(1)"></use></svg>`;
    const expected = `<svg><use></use></svg>`;
    const actual = sanitize(input, { tags: ["svg", "use"], attributes: ["href"] });

    expect(actual).toBe(expected);
  });

  test("use_xlink_href_unsafe_uri_is_scrubbed", () => {
    const input = `<svg><use xlink:href="javascript:alert(1)"></use></svg>`;
    const expected = `<svg><use></use></svg>`;
    const actual = sanitize(input, { tags: ["svg", "use"], attributes: ["href", "xlink:href"] });

    expect(actual).toBe(expected);
  });

  test("use_href_unsafe_uri_removal_does_not_skip_the_next_attribute", () => {
    const input = `<svg><use href="javascript:alert(1)" fill="url(http://bad.com/) #fff"></use></svg>`;
    const expected = `<svg><use fill="#fff"></use></svg>`;
    const actual = sanitize(input, { tags: ["svg", "use"], attributes: ["href", "fill"] });

    expect(actual).toBe(expected);
  });

  test("reentrant_sanitize_call_does_not_share_scrubber_configuration", () => {
    const sanitizer = new SafeListSanitizer();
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
});
