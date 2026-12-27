import { describe, expect, it } from "vitest";
import { HTML5, Nokogiri, XML } from "@blazetrails/nokogiri";
import { Crass } from "@blazetrails/crass";
import { Sanitize } from "@blazetrails/sanitize";

await Nokogiri.loadPath["nokogiri/extension"]();

const { Config, CSS, Transformers } = Sanitize;

describe("Sanitize::CSS", () => {
  it("properties keeps allowed properties and drops the rest", () => {
    const css = "background: url(foo.png); color: #fff; width: expression(alert(1)); bogus: 1;";
    expect(CSS.properties(css, Config.RELAXED)).toBe("background: url(foo.png); color: #fff;  ");
    expect(CSS.properties(css)).toBe("   ");
  });

  it("stylesheet sanitizes nested rules and drops disallowed at-rules", () => {
    expect(
      CSS.stylesheet(
        "@import url(evil.css);@media screen { a { color: red; bogus: 1; } } b { x: y }",
        Config.RELAXED,
      ),
    ).toBe("@media screen { a { color: red;  } } b { }");
    expect(CSS.stylesheet("@media print;", Config.RELAXED)).toBe("@media print{}");
  });

  it("tree! sanitizes a parse tree in place", () => {
    const tree = Crass.parse("a{bogus:1;color:red}");
    expect(CSS.treeBang(tree, Config.RELAXED)).toBe(tree);
    expect(Crass.Parser.stringify(tree)).toBe("a{color:red}");
  });

  it("rejects a URL whose protocol is not allowed, one inside image-set() included", () => {
    for (const value of [
      "url(javascript:alert(1))",
      "url(\u00a0http:x)",
      "image-set('javascript:x' 1x)",
      "image-set(var(--x) 1x)",
    ]) {
      expect(CSS.properties(`background:${value}`, Config.RELAXED)).toBe("");
    }
  });

  it("separates tokens that only a dropped comment kept apart", () => {
    const config = Config.merge(Config.RELAXED.css, { allowComments: false });
    expect(CSS.properties("background:u/**/rl(x)", config)).toBe("background:u/**/rl(x)");
  });

  it("asks the import URL validator for a Ruby-truthy answer", () => {
    const css = "@import 'http://a.test/x.css';";
    const config = (importUrlValidator: (url: string) => unknown) => ({
      atRules: ["import"],
      importUrlValidator,
    });
    expect(
      CSS.stylesheet(
        css,
        config((url) => url.startsWith("http://a.test")),
      ),
    ).toBe(css);
    expect(
      CSS.stylesheet(
        css,
        config(() => 0),
      ),
    ).toBe(css);
    expect(
      CSS.stylesheet(
        css,
        config(() => null),
      ),
    ).toBe("");
  });

  it("reads a 0 flag as true, as Ruby does", () => {
    const config = { allowComments: 0, allowHacks: 0, properties: ["color"] };
    expect(CSS.properties("/* c */*color:red", config)).toBe("/* c */*color:red");
  });

  it("reads the whole config where its css key is false", () => {
    expect(CSS.properties("color:red", { css: false, properties: ["color"] })).toBe("color:red");
  });
});

describe("Sanitize::Transformers::CSS", () => {
  it("CleanAttribute sanitizes a style attribute, and removes one left empty", () => {
    const transformer = new Transformers.CSS.CleanAttribute(Config.RELAXED);
    const clean = (html: string, isAllowlisted = false) => {
      const frag = HTML5.fragment(html);
      transformer.call({ node: frag.children.first()!, isAllowlisted });
      return frag.toHtml();
    };
    expect(clean('<p style="color:red;bogus:1">x</p>')).toBe('<p style="color:red;">x</p>');
    expect(clean('<p style="bogus:1">x</p>')).toBe("<p>x</p>");
    expect(clean('<p style="bogus:1">x</p>', true)).toBe('<p style="bogus:1">x</p>');
  });

  it("CleanElement sanitizes a <style> element, and removes one left empty", () => {
    const transformer = new Transformers.CSS.CleanElement(new CSS(Config.RELAXED));
    const clean = (html: string) => {
      const frag = HTML5.fragment(html);
      transformer.call({ node: frag.children.first()!, nodeName: "style" });
      return frag.toHtml();
    };
    expect(clean("<style>a{color:red;bogus:1}</style>")).toBe("<style>a{color:red;}</style>");
    expect(clean("<style>@import 'x';</style>")).toBe("");
  });

  it("CleanElement moves a <style> in an unsupported namespace into HTML", () => {
    for (const href of ["http://www.w3.org/1999/xhtml", "urn:x"]) {
      const style = HTML5.fragment("").document.createElement("style");
      style.addNamespaceDefinition(null, href);
      style.append(new XML.Text("a{font-family:'<b>'}", style.document));
      new Transformers.CSS.CleanElement(Config.RELAXED).call({ node: style, nodeName: "style" });
      expect(style.toHtml()).toBe("<style>a{font-family:'<b>'}</style>");
    }
  });

  it("CleanElement renames an uppercase <style> element so its CSS is not escaped", () => {
    const frag = HTML5.fragment("<div></div>");
    const style = frag.document.createElement("STYLE");
    style.append(new XML.Text("p{font-family:a <b}q{font-family:'</style>'}", frag.document));
    frag.children.first()!.append(style);
    new Transformers.CSS.CleanElement(Config.RELAXED).call({ node: style, nodeName: "style" });
    expect(frag.toHtml()).toBe(
      "<div><style>p{font-family:a <b}q{font-family:'<\\/style>'}</style></div>",
    );
  });
});
