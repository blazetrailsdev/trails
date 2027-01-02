import "./test-helper.js";
import { describe, expect, test } from "vitest";
import { isModuleIncluded } from "@blazetrails/ruby-compat/include";
import { rbModName } from "@blazetrails/ruby-compat/object";
import { HTML, HTML4, HTML5, type SanitizeOptions } from "../lib/index.js";

describe("Sanitizer.isHtml5Support", () => {
  test("probes Nokogiri and memoizes the answer on the receiver", () => {
    expect(HTML.Sanitizer.isHtml5Support()).toBe(true);
    expect(Object.hasOwn(HTML.Sanitizer, "_html5Support")).toBe(true);
    expect(HTML.Sanitizer.bestSupportedVendor()).toBe(HTML5.Sanitizer);
  });
});

describe("HTML4FullSanitizer", () => {
  const fullSanitize = (input: string | null | undefined) =>
    new HTML4.FullSanitizer().sanitize(input);

  test("treats undefined as nil", () => {
    expect(fullSanitize(undefined)).toBeNull();
  });

  test("drops script contents, which libxml2 parses as CDATA", () => {
    expect(fullSanitize("hi <script>alert(1)</script> bye")).toBe("hi  bye");
  });
});

describe("HTML4LinkSanitizer", () => {
  const linkSanitize = (input: string | null | undefined) =>
    new HTML4.LinkSanitizer().sanitize(input);

  test("answers nil and empty input unchanged", () => {
    expect(linkSanitize(null)).toBeNull();
    expect(linkSanitize(undefined)).toBeNull();
    expect(linkSanitize("")).toBe("");
  });

  test("preserves common multimedia tags", () => {
    expect(linkSanitize('<p>see <img src="x" alt="y"></p>')).toBe(
      '<p>see <img src="x" alt="y"></p>',
    );
    expect(linkSanitize('<video src="v.mp4"></video>')).toBe('<video src="v.mp4"></video>');
    expect(linkSanitize("<details><summary>more</summary>info</details>")).toBe(
      "<details><summary>more</summary>info</details>",
    );
  });

  test("strips href from non-anchor elements", () => {
    expect(linkSanitize("<div href='oops'>hi</div>")).toBe("<div>hi</div>");
  });
});

describe("HTML5::Sanitizer", () => {
  test("is named for its Ruby constant", () => {
    expect(rbModName(HTML5.Sanitizer as object)).toBe("Trails::HTML5::Sanitizer");
  });
});

describe("U+00A0 serialization", () => {
  const input = '<p title="a\u00A0b">a&nbsp;b\u00A0c</p>';

  test("HTML4 writes the character", () => {
    const expected = '<p title="a\u00A0b">a\u00A0b\u00A0c</p>';
    expect(new HTML4.SafeListSanitizer().sanitize(input)).toBe(expected);
    expect(new HTML4.LinkSanitizer().sanitize(input)).toBe(expected);
    expect(new HTML4.FullSanitizer().sanitize(input)).toBe("a\u00A0b\u00A0c");
  });

  test("HTML5 writes the entity", () => {
    const expected = '<p title="a&nbsp;b">a&nbsp;b&nbsp;c</p>';
    expect(new HTML5.SafeListSanitizer().sanitize(input)).toBe(expected);
    expect(new HTML5.LinkSanitizer().sanitize(input)).toBe(expected);
    expect(new HTML5.FullSanitizer().sanitize(input)).toBe("a&nbsp;b&nbsp;c");
  });
});

describe("HTML::Concern", () => {
  const { ComposedSanitize, Parser, Scrubber, Serializer } = HTML.Concern;

  test.each([
    [HTML4.FullSanitizer, Parser.HTML4, Scrubber.Full],
    [HTML4.LinkSanitizer, Parser.HTML4, Scrubber.Link],
    [HTML4.SafeListSanitizer, Parser.HTML4, Scrubber.SafeList],
    [HTML5.FullSanitizer, Parser.HTML5, Scrubber.Full],
    [HTML5.LinkSanitizer, Parser.HTML5, Scrubber.Link],
    [HTML5.SafeListSanitizer, Parser.HTML5, Scrubber.SafeList],
  ])("composes %o", (klass, parser, scrubber) => {
    for (const concern of [ComposedSanitize, parser, scrubber, Serializer.UTF8Encode]) {
      expect(isModuleIncluded(klass, concern)).toBe(true);
    }
  });

  test("SafeList gives each class its own copy of the defaults", () => {
    const { DEFAULT_ALLOWED_TAGS, DEFAULT_ALLOWED_ATTRIBUTES } = Scrubber.SafeList;
    for (const klass of [HTML4.SafeListSanitizer, HTML5.SafeListSanitizer]) {
      expect(klass.allowedTags).toEqual(DEFAULT_ALLOWED_TAGS);
      expect(klass.allowedTags).not.toBe(DEFAULT_ALLOWED_TAGS);
      expect(klass.allowedAttributes).toEqual(DEFAULT_ALLOWED_ATTRIBUTES);
    }
    expect(HTML4.SafeListSanitizer.allowedTags).not.toBe(HTML5.SafeListSanitizer.allowedTags);
  });

  test.each([HTML4.SafeListSanitizer, HTML5.SafeListSanitizer])(
    "a SafeList subclass does not read its parent's allowed tags",
    (parent: typeof HTML4.SafeListSanitizer) => {
      class Subclass extends parent {}
      const input = '<custom>a</custom><b id="x">c</b>';

      expect(Subclass.allowedTags).toBeNull();
      expect(Subclass.allowedAttributes).toBeNull();
      expect(new Subclass().sanitize(input)).toBe('a<b id="x">c</b>');
      expect(new parent().sanitize(input)).toBe("a<b>c</b>");

      const allowed = new Set(["custom"]);
      Subclass.allowedTags = allowed;
      expect(Subclass.allowedTags).toBe(allowed);
      expect(parent.allowedTags).not.toBe(allowed);
      expect(new Subclass().sanitize(input)).toBe("<custom>a</custom>c");
    },
  );

  test("a subclass overrides a concern's methods and reaches them through super", () => {
    type Fragment = Parameters<InstanceType<typeof HTML4.SafeListSanitizer>["scrub"]>[0];
    const calls: string[] = [];
    class Subclass extends HTML4.SafeListSanitizer {
      sanitize(html: string): string;
      sanitize(html: null | undefined): null;
      sanitize(html: string | null | undefined): string | null;
      sanitize(html: string | null | undefined): string | null {
        calls.push("sanitize");
        return super.sanitize(html, { tags: ["b"] });
      }

      parseFragment(html: string) {
        calls.push("parseFragment");
        return super.parseFragment(html);
      }

      scrub(fragment: Fragment, options: SanitizeOptions = {}): Fragment {
        calls.push("scrub");
        return super.scrub(fragment, options);
      }

      serialize(fragment: Fragment): string {
        calls.push("serialize");
        return super.serialize(fragment);
      }

      sanitizeCss(styleString: string): string {
        calls.push("sanitizeCss");
        return super.sanitizeCss(styleString);
      }
    }

    expect(new Subclass().sanitize("<b>a</b><i>b</i>")).toBe("<b>a</b>b");
    new Subclass().sanitizeCss("color: red;");
    expect(calls).toEqual(["sanitize", "parseFragment", "scrub", "serialize", "sanitizeCss"]);
  });

  test.each([HTML4.SafeListSanitizer, HTML5.SafeListSanitizer])(
    "SafeList falls back to the class's list for a null option",
    (klass: typeof HTML4.SafeListSanitizer) => {
      const input = '<custom>a</custom><b id="x">c</b>';

      expect(new klass().sanitize(input, { tags: null, attributes: null })).toBe("a<b>c</b>");
      expect(
        new klass().sanitize(input, {
          tags: klass.allowedTags,
          attributes: klass.allowedAttributes,
        }),
      ).toBe("a<b>c</b>");
    },
  );
});
