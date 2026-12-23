import { describe, expect, it } from "vitest";

import { Dir, getFs } from "@blazetrails/ruby-compat";
import { Crass } from "../../lib/crass.js";
import { Parser as CP } from "../../lib/crass/parser.js";
import { Tokenizer as CT } from "../../lib/crass/tokenizer.js";

const filepaths = await Dir.globAsync("vendor/crass/v1.0.10/test/support/serialization/*.css");
if (filepaths.length === 0) throw new Error("run `pnpm vendor:fetch --source crass`");

describe("Serialization", () => {
  for (const filepath of filepaths) {
    it(`should parse and serialize ${filepath}`, async () => {
      const input = await getFs().readFile(filepath, "utf8");

      const tree = Crass.parse(input, { preserveComments: true, preserveHacks: true });

      expect(CP.stringify(tree)).toBe(input);
    });
  }

  it("should not omit a trailing semicolon when serializing a `@charset` rule", () => {
    const css = '@charset "utf-8";';
    const tree = Crass.parse(css);

    expect(CP.stringify(tree)).toBe(css);
  });

  it("should reflect modifications made to the block of an `:at_rule`", () => {
    const tree = Crass.parse(
      `
      @media (screen) {
        .froggy { color: green; }
        .piggy { color: pink; }
      }
    `.trim(),
    );

    tree[0].block = CP.parseRules(".piggy { color: pink; }");

    expect(CP.stringify(tree)).toBe("@media (screen) {.piggy { color: pink; }}");
  });

  it("should serialize a @page rule", () => {
    const css = `
      @page { margin: 2cm }

      @page :right {
        @top-center { content: "Preliminary edition" }
        @bottom-center { content: counter(page) }
      }

      @page {
        size: 8.5in 11in;
        margin: 10%;

        @top-left {
          content: "Hamlet";
        }
        @top-right {
          content: "Page " counter(page);
        }
      }
    `.trim();

    const tree = Crass.parse(css);
    expect(CP.stringify(tree)).toBe(css);
  });

  it("should not fuse tokens that were separated by a discarded comment", () => {
    for (const css of [
      "background:u/**/rl(//evil.example/x)",
      "background:express/**/ion(alert(1))",
      "background:url/**/(x)",
      "background:image(u/**/rl(x))",
      "background:u\\72/**/ l(x)",
      'content:"x" //**/* "*/a"',
    ]) {
      expect(CP.stringify(Crass.parseProperties(css))).toBe(css);
    }

    for (const css of [
      "a/**/b{color:red}",
      '@im/**/port "x.css";',
      "@import u/**/rl(x);",
      "@media/**/screen{}",
      "</**/!--a{} <!/**/--b{} --/**/>c{}",
      "a{x:U+0/**/?;y:U/**/+abc;z:U+/**/abc;w:U+ff/**/(x);v:u+/**/.5;t:U+123456e3/**/%}",
      "@font-face{unicode-range:U+4/**/??,U+0/**/-7F,U+0u/**/+a,U+000000-000001U+4/**/??}",
      "@font-face{unicode-range:\\75+4/**/??,\\0055 +4/**/??,\\u+0/**/-7F,\\75/**/+4??}",
      "u+abcdef1/**/-{color:red}",
      "a{--x:u+a-/**/(x)}",
    ]) {
      expect(CP.stringify(Crass.parse(css))).toBe(css);
      expect(CP.stringify(Crass.parse(css, { preserveComments: true }))).toBe(css);
    }

    for (const css of [
      "a{x:U+0/**/?;y:U/**/+abc;z:U+/**/abc;w:U+ff/**/(x);v:u+/**/.5;t:U+123456e3/**/%}",
      "u+abcdef1/**/-{color:red}",
      "a{--x:u+a-/**/(x)}",
    ]) {
      expect(CP.stringify(Crass.parse(css, { unicodeRanges: true }))).toBe(css);
      expect(CP.stringify(Crass.parse(css, { preserveComments: true, unicodeRanges: true }))).toBe(
        css,
      );
    }
  });

  it("should not fuse tokens that were separated by an excluded comment", () => {
    let tree = Crass.parseProperties("background:u/* x */rl(x)", { preserveComments: true });
    expect(CP.stringify(tree, { excludeComments: true })).toBe("background:u/**/rl(x)");

    tree = Crass.parseProperties("color:red /* x */ !/* y */important", { preserveComments: true });
    expect(CP.stringify(tree, { excludeComments: true })).toBe("color:red  !important");

    tree = Crass.parse(
      "li:nth-child(2n/* x */+1){--a:10/* x */-5;--b:n/* x */-1;--c:1e/* x */+2}",
      { preserveComments: true },
    );
    expect(CP.stringify(tree, { excludeComments: true })).toBe(
      "li:nth-child(2n+1){--a:10-5;--b:n/**/-1;--c:1e/**/+2}",
    );
  });

  it("should not separate tokens that were adjacent in the original CSS", () => {
    for (const css of [
      "a:nth-child(2n+1),b:nth-child(-n+3){margin:1+2 ..5}",
      "a{--x:<!note;--y:1\\78(foo);--z:#\\61(b);--w:U+ff(x) u+-5}",
      "u+button,button+u{margin:0}",
      "a{--x:u+a-(x)}",
      '[title="blue"]+a{content:"blue"}body{color:blue}',
    ]) {
      expect(CP.stringify(Crass.parse(css))).toBe(css);
      expect(CP.stringify(Crass.parse(css, { unicodeRanges: true }))).toBe(css);
    }
  });

  it("should keep the newline after a bad string or `\\` delim if the whitespace node was removed", () => {
    for (const css of ["one\\\ntwo", '"one\ntwo']) {
      const tokens = CT.tokenize(css).filter((token) => token.node !== "whitespace");
      expect(CP.stringify(tokens)).toBe(css);
    }

    for (const css of ["\\\n", '"one\n']) {
      expect(CP.stringify(new CP(css).parseComponentValue())).toBe(css);
    }
  });

  it("should treat a token with empty raw text as removed", () => {
    const tokens = CT.tokenize("12 34");
    tokens[1].raw = "";
    expect(CP.stringify(tokens)).toBe("12/**/34");
  });

  it("should classify a delim by its raw text", () => {
    let tokens = CT.tokenize("!5");
    tokens[0].raw = ".";
    expect(CP.stringify(tokens)).toBe("./**/5");

    tokens = CT.tokenize("U!ABC", { unicodeRanges: true });
    tokens[1].raw = "+";
    expect(CP.stringify(tokens)).toBe("U/**/+ABC");

    tokens = CT.tokenize("U+4!");
    tokens.at(-1)!.raw = "?";
    expect(CP.stringify(tokens)).toBe("U+4/**/?");
  });

  it("should separate adjacent tokens from different inputs that would fuse", () => {
    let tokens = [...CT.tokenize("a:bu"), ...CT.tokenize("/**/rl(x)")];
    expect(CP.stringify(tokens)).toBe("a:bu/**/rl(x)");

    tokens = [...CT.tokenize("x\\"), ...CT.tokenize("blue")];
    expect(CP.stringify(tokens)).toBe("x\\fffd /**/blue");
    expect(CP.stringify(CT.tokenize("x\\"))).toBe("x\\");
  });

  it("should serialize caller-constructed nodes with non-string or non-UTF-8 values", () => {
    let tokens = [...CT.tokenize("é "), { node: "ident", raw: 945 }];
    expect(CP.stringify(tokens)).toBe("é α");

    const atRule = (name: string, ident: string) => ({
      node: "at_rule",
      name,
      prelude: [
        { node: "whitespace", raw: " " },
        { node: "ident", raw: ident },
      ],
    });
    expect(CP.stringify(atRule("café", "été"))).toBe("@café été;");
    expect(CP.stringify(atRule("café", "café"))).toBe("@café café;");
    expect(CP.stringify({ node: "ident", raw: "café" })).toBe("café");

    tokens = CT.tokenize("red blue").filter((token) => token.node !== "whitespace");
    expect(CP.stringify(tokens)).toBe("red/**/blue");

    const token = CT.tokenize("\\\n")[0];
    expect([...CP.stringify(token)].map((char) => char.codePointAt(0))).toEqual([92, 10]);

    tokens = CT.tokenize("a/**/b");
    expect(CP.stringify(tokens)).toBe("a/**/b");
  });

  it("should escape at-rule names that wouldn't otherwise be tokenized as names", () => {
    expect(CP.stringify(Crass.parse("@x\\{ } a{color:red}"))).toBe("@x\\{ } a{color:red}");

    expect(CP.stringify(Crass.parse('@\\69mport "x.css";@\\31 x;@\\-;@a\\ b;@a\\ab c;'))).toBe(
      '@import "x.css";@\\31 x;@\\-;@a\\ b;@a\\«c;',
    );
  });
});
