import { describe, expect, it } from "vitest";
import { StringIO } from "@blazetrails/ruby-compat";
import { HTML4 } from "../../lib/index.js";

describe("Nokogiri::HTML4::DocumentFragment", () => {
  it("body_fragment_should_contain_body", () => {
    const fragment = HTML4.DocumentFragment.parse("  <body><div>foo</div></body>");
    expect(fragment.toString()).toMatch(/^<body>/);
  });

  it("html_fragment_has_outer_text", () => {
    const fragment = new HTML4.Document().fragment("a<div>b</div>c");
    expect(fragment.toString()).toBe("a<div>b</div>c");
  });

  it("error_propagation_on_fragment_parse_in_node_context_should_not_include_preexisting_errors", () => {
    const doc = HTML4.Document.parse("<html><body><div></jimmy></body></html>");
    expect(doc.errors).not.toEqual([]);
    const docErrors = doc.errors.map(String);

    const contextNode = doc.atCss("div");
    const frag = new HTML4.DocumentFragment(doc, "<hello>oh, hello there.</goodbye>", contextNode);
    expect(frag.errors).not.toEqual([]);

    expect(frag.errors.some((err) => docErrors.includes(String(err)))).toBe(false);
  });

  it("parse_with_io", () => {
    let fragment = HTML4.DocumentFragment.parse(new StringIO("<div>hello</div>"), "UTF-8");
    expect(fragment).toBeInstanceOf(HTML4.DocumentFragment);
    expect(fragment.toString()).toBe("<div>hello</div>");

    fragment = HTML4.DocumentFragment.parse(new StringIO("<div>hello</div>"));
    expect(fragment.toString()).toBe("<div>hello</div>");
  });
});
