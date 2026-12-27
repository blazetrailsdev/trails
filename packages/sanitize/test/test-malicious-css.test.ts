import { beforeEach, describe, expect, it } from "vitest";
import { Crass } from "@blazetrails/crass";
import { HTML5, Nokogiri, XML } from "@blazetrails/nokogiri";
import { Sanitize } from "@blazetrails/sanitize";

await Nokogiri.loadPath["nokogiri/extension"]();

describe("Malicious CSS", () => {
  let s: InstanceType<typeof Sanitize.CSS>;
  beforeEach(() => {
    s = new Sanitize.CSS(Sanitize.Config.RELAXED);
  });

  it("should not be possible to inject an expression by munging it with a comment", () => {
    expect(s.properties("width:expr/*XSS*/ession(alert('XSS'))")).toBe("");

    expect(s.properties('width:ex/*XSS*//*/*/pression(alert("XSS"))')).toBe("");
  });

  it("should not be possible to inject an expression by munging it with a newline", () => {
    expect(s.properties("width:\nexpression(alert('XSS'));")).toBe("");
  });

  it("should not allow the javascript protocol", () => {
    expect(s.properties("background-image:url(\"javascript:alert('XSS')\");")).toBe("");

    expect(
      Sanitize.fragment(
        "<div style=\"background-image: url(&#1;javascript:alert('XSS'))\">",
        Sanitize.Config.RELAXED,
      ),
    ).toBe("<div></div>");
  });

  it("should not allow behaviors", () => {
    expect(s.properties("behavior: url(xss.htc);")).toBe("");
  });

  describe("sanitization bypass via bad URL tokenization differential", () => {
    const bs = "\\";

    let config: object;
    beforeEach(() => {
      config = { css: { properties: ["color"], protocols: [] } };
    });

    it("should not allow declarations to be smuggled out of a [] block", () => {
      const css = `color:[url(x"${bs.repeat(2)})]; position:fixed; x:)`;
      const result = Sanitize.CSS.properties(css, config);

      expect(result).not.toContain("position");
      expect(result).not.toContain("url(");
    });

    it("should not allow declarations to be smuggled out of a () block", () => {
      const css = `color:(url(x"${bs.repeat(2)})); position:fixed; x:)`;
      const result = Sanitize.CSS.properties(css, config);

      expect(result).not.toContain("position");
      expect(result).not.toContain("url(");
    });

    it("should not allow declarations to be smuggled out of a style attribute", () => {
      const html = `<p style='color:[url(x"${bs.repeat(2)})]; position:fixed; x:)'>hi</p>`;
      const result = Sanitize.fragment(
        html,
        Sanitize.Config.merge(Sanitize.Config.RELAXED, config),
      );

      expect(result).not.toContain("position");
      expect(result).not.toContain("url(");
    });

    it("should not allow rules to be smuggled out of a selector", () => {
      const css = `a url(x"${bs.repeat(2)}){} *{position:fixed;background:url(https://example.com/x)} b){color:red}`;
      const result = Sanitize.CSS.stylesheet(css, config);

      expect(result).not.toContain("position");
      expect(result).not.toContain("url(");
    });

    it("should not allow rules to be smuggled out of a nested selector function", () => {
      const css = `a:not(url(x"${bs.repeat(2)})){} *{position:fixed} x)){color:red}`;
      const result = Sanitize.CSS.stylesheet(css, config);

      expect(result).not.toContain("position");
      expect(result).not.toContain("url(");
    });

    it("should not allow an @import to be smuggled out of a selector", () => {
      const css = `a url(x"${bs.repeat(2)}){} @import url(https://example.com/x.css); b){color:red}`;
      const result = Sanitize.CSS.stylesheet(css, Sanitize.Config.RELAXED);

      expect(result).not.toContain("@import");
      expect(result).not.toContain("url(");
    });

    it("should not allow rules to be smuggled out of an at-rule prelude", () => {
      const css = `@media url(x"${bs.repeat(2)}){} *{position:fixed} x){} a{color:red}`;
      const config = { css: { properties: ["color"], atRulesWithStyles: ["media"] } };
      const result = Sanitize.CSS.stylesheet(css, config);

      expect(result).not.toContain("position");
      expect(result).not.toContain("url(");
    });

    it("should validate URLs inside simple blocks", () => {
      expect(
        Sanitize.CSS.properties("color:[url(javascript:alert(1))]", Sanitize.Config.RELAXED),
      ).toBe("");
    });

    it("should allow simple blocks that don't contain bad URLs", () => {
      const css = "grid-template-columns:[full-start] 1fr [full-end]";
      expect(Sanitize.CSS.properties(css, Sanitize.Config.RELAXED)).toBe(css);
    });
  });

  describe("sanitization bypass via nested rule in property value", () => {
    let config: object;
    beforeEach(() => {
      config = { css: { properties: ["color"] } };
    });

    it("should not allow properties to be smuggled in a nested rule in a stylesheet", () => {
      const css = "p{color:hover{position:fixed;top:0}}";
      const result = Sanitize.CSS.stylesheet(css, config);

      expect(result).not.toContain("position");
      expect(result).toBe("p{}");
    });

    it("should not allow properties to be smuggled in a nested rule in a <style> element", () => {
      const html = "<style>p{color:hover{position:fixed;top:0}}</style>";
      const merged = Sanitize.Config.merge(Sanitize.Config.RELAXED, config);
      const result = Sanitize.fragment(html, merged);

      expect(result).not.toContain("position");
    });

    it("should not allow properties to be smuggled after a nested rule in a style attribute", () => {
      const html = "<p style='color:x{a:b} position:fixed'>hi</p>";
      const merged = Sanitize.Config.merge(Sanitize.Config.RELAXED, config);
      const result = Sanitize.fragment(html, merged);

      expect(result).not.toContain("position");
    });

    it("should not allow {} blocks nested inside other blocks or functions", () => {
      expect(Sanitize.CSS.properties("color:[{position:fixed}]", config)).toBe("");
      expect(Sanitize.CSS.properties("color:rgb({position:fixed})", config)).toBe("");
    });

    it("should not allow a property whose entire value is a {} block", () => {
      expect(Sanitize.CSS.properties("color:{position:fixed}", config)).toBe("");
    });
  });

  describe("sanitization bypass via at-rule in a list of declarations", () => {
    let config: object;
    beforeEach(() => {
      config = {
        css: {
          properties: ["color"],
          protocols: [],
          atRulesWithStyles: ["container", "media", "supports"],
        },
      };
    });

    it("should not allow properties to be smuggled in a nested @media rule", () => {
      const css = "p{@media all{position:fixed;top:0;background:url(https://example.com/x);a{}}}";
      const result = Sanitize.CSS.stylesheet(css, config);

      expect(result).not.toContain("position");
      expect(result).not.toContain("url(");
    });

    it("should not allow properties to be smuggled in a nested @supports rule in a <style> element", () => {
      const html = "<style>p{@supports (color:red){position:fixed;a{}}}</style>";
      const merged = Sanitize.Config.merge(Sanitize.Config.RELAXED, config);
      const result = Sanitize.fragment(html, merged);

      expect(result).not.toContain("position");
    });

    it("should not allow properties to be smuggled in multiple levels of nested at-rules", () => {
      const css = "p{@media all{@supports (x:y){@container (width>1px){position:fixed;a{}}}}}";
      const result = Sanitize.CSS.stylesheet(css, config);

      expect(result).not.toContain("position");
    });

    it("should sanitize declarations in nested at-rules", () => {
      const css = "p{color:blue;@media all{color:red;position:fixed}}";
      expect(Sanitize.CSS.stylesheet(css, config)).toBe("p{color:blue;@media all{color:red;}}");
    });

    it("should not allow properties to be smuggled in an at-rule in properties that may be embedded in a style rule", () => {
      const css = "color:red;@media all{position:fixed;a{}}";
      const result = Sanitize.CSS.properties(css, config);

      expect(result).not.toContain("position");
    });

    it("should not allow properties to be smuggled in an at-rule nested in an at-rule with properties", () => {
      const merged = Sanitize.Config.merge(config, {
        css: { atRulesWithProperties: ["font-face", "page"] },
      });

      for (const name of ["font-face", "page"]) {
        const result = Sanitize.CSS.stylesheet(`@${name}{@media all{position:fixed;a{}}}`, merged);
        expect(result).not.toContain("position");
      }
    });

    it("should not allow properties to be smuggled when a list of declarations is passed to tree!", () => {
      const tree = Crass.parseProperties("color:red;@media all{position:fixed;a{}}");
      Sanitize.CSS.treeBang(tree, config);

      expect(Crass.Parser.stringify(tree)).not.toContain("position");
    });

    it("should not allow style rules whose selectors contain semicolons", () => {
      expect(Sanitize.CSS.stylesheet("@media all{x;@import url(x.css);a{color:red}}", config)).toBe(
        "@media all{}",
      );
      expect(Sanitize.CSS.stylesheet("@media all{a:is(x;y){color:red}}", config)).toBe(
        "@media all{}",
      );
    });

    it("should still sanitize the blocks of top-level at-rules as rules", () => {
      const css = "@media all{a{color:red}}";
      expect(Sanitize.CSS.stylesheet(css, config)).toBe(css);
    });
  });

  describe("sanitization bypass via Crass maximum nesting depth", () => {
    let depth: number;
    beforeEach(() => {
      depth = Crass.Parser.DEFAULT_MAXIMUM_DEPTH;
    });

    it("should not allow a nested rule to be smuggled in a property value beyond the maximum depth", () => {
      const css =
        "@media all{".repeat(depth - 1) + "p{color:not(z){position:fixed}}" + "}".repeat(depth - 1);
      const config = { css: { properties: ["color"], atRulesWithStyles: ["media"] } };
      const result = Sanitize.CSS.stylesheet(css, config);

      expect(result).not.toContain("position");
    });

    it("should not allow a style rule beyond the maximum depth", () => {
      const css = "@media all{".repeat(depth) + "p{position:fixed}" + "}".repeat(depth);
      const config = { css: { properties: ["color"], atRulesWithStyles: ["media"] } };
      const result = Sanitize.CSS.stylesheet(css, config);

      expect(result).not.toContain("position");
    });

    it("should not allow a URL beyond the maximum depth to skip protocol validation", () => {
      const css =
        "background:" + "[".repeat(depth + 1) + "url(javascript:alert(1))" + "]".repeat(depth + 1);
      expect(Sanitize.CSS.properties(css, Sanitize.Config.RELAXED)).toBe("");
    });

    it("should not allow a bad URL beyond the maximum depth in a selector", () => {
      const css =
        "a" + "(".repeat(depth + 1) + 'url(x"\\\\)' + ")".repeat(depth + 1) + "{color:red}";
      const result = Sanitize.CSS.stylesheet(css, Sanitize.Config.RELAXED);

      expect(result).not.toContain("url(");
    });

    it("should not allow a bad URL beyond the maximum depth in an at-rule prelude", () => {
      const css =
        "@media " +
        "(".repeat(depth + 1) +
        'url(x"\\\\)' +
        ")".repeat(depth + 1) +
        "{a{color:red}}";
      const result = Sanitize.CSS.stylesheet(css, Sanitize.Config.RELAXED);

      expect(result).not.toContain("url(");
    });

    it("should allow properties nested up to the maximum depth", () => {
      const css = "color:" + "(".repeat(depth - 1) + "red" + ")".repeat(depth - 1);
      const config = { css: { properties: ["color"] } };

      expect(Sanitize.CSS.properties(css, config)).toBe(css);
    });
  });

  describe("sanitization bypass via CSS at-rule in HTML <style> element", () => {
    let s: Sanitize;
    beforeEach(() => {
      s = new Sanitize(Sanitize.Config.RELAXED);
    });

    it("is not possible to prematurely end a <style> element", () => {
      expect(
        s.fragment(
          "<style>@media</sty/**/le><iframe srcdoc='<script>alert(document.domain)</script>'></style>",
        ),
      ).toBe(
        "<style>@media</sty/**/le><iframe srcdoc='<script>alert(document.domain)</script>'>{}</style>",
      );
    });

    it("escapes `</style` case-insensitively", () => {
      const frag = HTML5.fragment("<style></style>");
      const style = frag.atCss("style")!;
      style.append(
        new XML.Text('a { content: "</StYlE><img src=x onerror=alert(1)>" }', frag.document),
      );
      s.nodeBang(frag);

      expect(frag.toHtml()).toBe(
        '<style>a { content: "<\\/StYlE><img src=x onerror=alert(1)>" }</style>',
      );
    });

    it("doesn't break a comment that follows a `<`", () => {
      const html =
        "<style>a { color: red</* } * { background: url(javascript:alert(1)) } */ }</style>";
      expect(s.fragment(html)).toBe(html);
    });
  });

  describe("sanitization bypass via tokens joined by a discarded comment", () => {
    let config: { css: object };
    let s: InstanceType<typeof Sanitize.CSS>;
    beforeEach(() => {
      config = {
        css: {
          allowComments: false,
          properties: ["background", "color", "font-family"],
          protocols: ["https"],
        },
      };

      s = new Sanitize.CSS(config);
    });

    it("should not join tokens into a URL function that bypasses URL validation", () => {
      for (const css of [
        "background: u/**/rl(//evil.example/x)",
        "background: U/**/R/**/L(//evil.example/x)",
        "background: url/**/(//evil.example/x)",
        'background: s/**/rc("//evil.example/x")',
        'background: image/**/-set("//evil.example/x" 1x)',
        'background: -webkit-image/**/-set("//evil.example/x" 1x)',
        'background: im/**/age("//evil.example/x")',
        "background: image-set(u/**/rl(//evil.example/x) 1x)",
      ]) {
        expect(s.properties(css)).toBe(css);
      }
    });

    it("should not join a hex escape and whitespace that follows it", () => {
      for (const css of [
        "background: u\\72/**/ l(//evil.example/x)",
        "background: u\\72/**/\tl(//evil.example/x)",
        "background: u\\72/**/\nl(//evil.example/x)",
        "background: u\\000072/**/ l(//evil.example/x)",
        "background: image-set(u\\72/**/ l(//evil.example/x) 1x)",
      ]) {
        expect(s.properties(css)).toBe(css);
      }

      const css = "@media u\\72/**/ l(//evil.example/x) { a { color: red } }";
      expect(Sanitize.CSS.stylesheet(css, Sanitize.Config.RELAXED)).toBe(css);

      const html = '<div style="background: u\\72/**/ l(//evil.example/x)">x</div>';
      expect(
        Sanitize.fragment(html, { ...config, elements: ["div"], attributes: { div: ["style"] } }),
      ).toBe(html);
    });

    it("should not separate whitespace from a token that doesn't end with a hex escape", () => {
      for (const css of [
        "font-family: u\\72  l(x)",
        "font-family: u\\\\72 l(x)",
        "font-family: u\\0000722 l(x)",
        "font-family: u\\72l l(x)",
      ]) {
        expect(s.properties(css)).toBe(css);
      }
    });

    it("should not join a `/` and a `*` into the start of a comment in properties", () => {
      const css = 'color: red //**/*; font-family: "*/; background: url(//evil.example/x); x:"';
      expect(s.properties(css)).toBe(css);
    });

    it("should not join a `/` and a `*` into the start of a comment in a stylesheet", () => {
      const css =
        'a { color: red //**/*; font-family: "*/} b { background: url(//evil.example/x) } c { x:"; }';
      expect(s.stylesheet(css)).toBe(css);
    });

    it("should not join a `/` and a `*=` into the start of a comment in a selector", () => {
      const css = "a[x//**/*=y] { color: red } b { color: blue }";
      expect(s.stylesheet(css)).toBe(css);
    });

    it("should not join a `/` and a `*` into the start of a comment in an at-rule prelude", () => {
      const css =
        '@media screen //**/* { a { font-family: "*/ { b { position: fixed; background: url(//evil.example/x) } } c { x: " } }';
      expect(Sanitize.CSS.stylesheet(css, Sanitize.Config.RELAXED)).toBe(css);
    });

    it("should not join a `/` and an IE `*` hack into the start of a comment", () => {
      let css =
        '@media //**/*x { a { font-family: "*/; @import url(//evil.example/x.css); a { color: red } x {" } }';
      expect(Sanitize.CSS.stylesheet(css, Sanitize.Config.RELAXED)).toBe(css);

      const html =
        '<style>@media //**/*x{}a{font-family:"*/;@import url(//evil.example/x.css);a{color:red}x{"}</style>';
      expect(Sanitize.fragment(html, Sanitize.Config.RELAXED)).toBe(html);

      const merged = Sanitize.Config.merge(config.css, { allowHacks: true });
      css = 'font-family: a //**/*b, "*/; background: url(//evil.example/x)"';
      expect(Sanitize.CSS.properties(css, merged)).toBe(css);

      css = 'font-family: a //**/*b(1), "*/; background: url(//evil.example/x)"';
      expect(Sanitize.CSS.properties(css, merged)).toBe(css);
    });

    it("should not join tokens in a sanitized tree", () => {
      const tree = Crass.parse("a { background: u/**/rl(//evil.example/x) }");
      Sanitize.CSS.treeBang(tree, config);

      expect(Crass.Parser.stringify(tree)).toBe("a { background: u/**/rl(//evil.example/x) }");
    });

    it("should not join tokens in a style attribute", () => {
      expect(
        Sanitize.fragment('<div style="background: u/**/rl(//evil.example/x)">x</div>', {
          ...config,
          elements: ["div"],
          attributes: { div: ["style"] },
        }),
      ).toBe('<div style="background: u/**/rl(//evil.example/x)">x</div>');
    });
  });
});
