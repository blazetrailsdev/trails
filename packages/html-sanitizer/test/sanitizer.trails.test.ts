import "../../nokogiri/test/support/setup-extension.js";
import { describe, expect, test } from "vitest";
import { rbModName } from "@blazetrails/ruby-compat/object";
import { HTML, HTML4, HTML5 } from "../lib/index.js";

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

  test("keeps script contents as text", () => {
    expect(fullSanitize("hi <script>alert(1)</script> bye")).toBe("hi alert(1) bye");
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
