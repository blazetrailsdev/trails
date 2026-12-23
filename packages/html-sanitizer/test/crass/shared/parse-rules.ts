import { describe, expect, it } from "vitest";

import { Crass } from "../../../lib/crass.js";
import { Tokenizer as CT, type Node, type TokenizerOptions } from "../../../lib/crass/tokenizer.js";

const atRule = (pos: number, prelude: Node[], tokens: Node[], block?: Node[]) => ({
  node: "at_rule",
  name: "foo",
  prelude,
  ...(block && { block }),
  tokens: [{ node: "at_keyword", pos, raw: "@foo", value: "foo" }, ...tokens],
});

const styleRule = (value: string, tokens: Node[], children: Node[]) => ({
  node: "style_rule",
  selector: { node: "selector", value, tokens },
  children,
});

const property = ([pos, colonPos]: number[], name: string, value: string, children: Node[]) => ({
  node: "property",
  name,
  value,
  children,
  important: false,
  tokens: [
    { node: "ident", pos, raw: name, value: name },
    { node: "colon", pos: colonPos, raw: ":" },
    ...children,
  ],
});

const dimension = (pos: number, raw: string, repr: string) => ({
  node: "dimension",
  pos,
  raw,
  repr,
  type: "number",
  unit: "fa5f06927cafe55msonormal",
  value: 1.7976931348623157e308,
});

export function behavesLikeParsingAListOfRules(
  parse: (input: string, options?: TokenizerOptions) => Node[],
): void {
  it("should parse an empty stylesheet", () => {
    expect(parse("")).toEqual([]);
    expect(parse("foo")).toEqual([{ node: "error", value: "invalid" }]);
    expect(parse("foo 4")).toEqual([{ node: "error", value: "invalid" }]);
  });

  describe("should parse an at-rule", () => {
    describe("without a block", () => {
      const prelude = [
        { node: "whitespace", pos: 4, raw: " " },
        { node: "ident", pos: 5, raw: "bar", value: "bar" },
      ];
      const fooBar = atRule(0, prelude, [...prelude, { node: "semicolon", pos: 8, raw: ";" }]);

      it("without a prelude", () => {
        const tree = parse("@foo");

        expect(tree).toEqual([atRule(0, [], [])]);
      });

      it("with a prelude followed by a comment", () => {
        const tree = parse("@foo bar; \t/* comment */");

        expect(tree).toEqual([fooBar, { node: "whitespace", pos: 9, raw: " \t" }]);
      });

      it("with a prelude followed by a comment, when :preserve_comments == true", () => {
        const options = { preserveComments: true };
        const tree = parse("@foo bar; \t/* comment */", options);

        expect(tree).toEqual([
          fooBar,
          { node: "whitespace", pos: 9, raw: " \t" },
          { node: "comment", pos: 11, raw: "/* comment */", value: " comment " },
        ]);
      });

      it("with a prelude containing a simple block", () => {
        const tree = parse("@foo [ bar");

        const value = [
          { node: "whitespace", pos: 6, raw: " " },
          { node: "ident", pos: 7, raw: "bar", value: "bar" },
        ];
        const tokens = [{ node: "[", pos: 5, raw: "[" }, ...value];
        expect(tree).toEqual([
          atRule(
            0,
            [
              { node: "whitespace", pos: 4, raw: " " },
              { node: "simple_block", start: "[", end: "]", value, tokens },
            ],
            [{ node: "whitespace", pos: 4, raw: " " }, ...tokens],
          ),
        ]);
      });
    });

    describe("with a block", () => {
      const prelude = [
        { node: "whitespace", pos: 10, raw: " " },
        { node: "ident", pos: 11, raw: "bar", value: "bar" },
      ];
      const four = { node: "number", pos: 17, raw: "4", repr: "4", type: "integer", value: 4 };
      const tokens = [{ node: "(", pos: 16, raw: "(" }, four];
      const paren = { node: "simple_block", start: "(", end: ")", value: [four], tokens };
      const bracketTokens = [{ node: "[", pos: 15, raw: "[" }, ...tokens];
      const fooBar = atRule(
        6,
        prelude,
        [...prelude, { node: "{", pos: 14, raw: "{" }, ...bracketTokens],
        [{ node: "simple_block", start: "[", end: "]", value: [paren], tokens: bracketTokens }],
      );

      it("unclosed", () => {
        const tree = parse("@foo { bar");

        const block = [
          { node: "whitespace", pos: 6, raw: " " },
          { node: "ident", pos: 7, raw: "bar", value: "bar" },
        ];
        expect(tree).toEqual([
          atRule(
            0,
            [{ node: "whitespace", pos: 4, raw: " " }],
            [{ node: "whitespace", pos: 4, raw: " " }, { node: "{", pos: 5, raw: "{" }, ...block],
            block,
          ),
        ]);
      });

      it("unclosed, preceded by a comment", () => {
        const tree = parse(" /**/ @foo bar{[(4");

        expect(tree).toEqual([
          { node: "whitespace", pos: 0, raw: " " },
          { node: "whitespace", pos: 5, raw: " " },
          fooBar,
        ]);
      });

      it("unclosed, preceded by a comment, when :preserve_comments == true", () => {
        const options = { preserveComments: true };
        const tree = parse(" /**/ @foo bar{[(4", options);

        expect(tree).toEqual([
          { node: "whitespace", pos: 0, raw: " " },
          { node: "comment", pos: 1, raw: "/**/", value: "" },
          { node: "whitespace", pos: 5, raw: " " },
          fooBar,
        ]);
      });
    });
  });

  describe("should parse a style rule", () => {
    const children = [
      { node: "whitespace", pos: 22, raw: " " },
      { node: "hash", pos: 23, raw: "#aaa", type: "id", value: "aaa" },
    ];
    const divRule = styleRule(
      "div > p",
      [
        { node: "ident", pos: 6, raw: "div", value: "div" },
        { node: "whitespace", pos: 9, raw: " " },
        { node: "delim", pos: 10, raw: ">", value: ">" },
        { node: "whitespace", pos: 11, raw: " " },
        { node: "ident", pos: 12, raw: "p", value: "p" },
        { node: "whitespace", pos: 13, raw: " " },
      ],
      [
        { node: "whitespace", pos: 15, raw: " " },
        property([16, 21], "color", "#aaa", children),
        { node: "semicolon", pos: 27, raw: ";" },
        { node: "whitespace", pos: 28, raw: "  " },
      ],
    );

    it("with preceding comment, selector, block, comment", () => {
      const tree = parse(" /**/ div > p { color: #aaa;  } /**/ ");

      expect(tree).toEqual([
        { node: "whitespace", pos: 0, raw: " " },
        { node: "whitespace", pos: 5, raw: " " },
        divRule,
        { node: "whitespace", pos: 31, raw: " " },
        { node: "whitespace", pos: 36, raw: " " },
      ]);
    });

    it("with preceding comment, selector, block, comment, when :preserve_comments == true", () => {
      const options = { preserveComments: true };
      const tree = parse(" /**/ div > p { color: #aaa;  } /**/ ", options);

      expect(tree).toEqual([
        { node: "whitespace", pos: 0, raw: " " },
        { node: "comment", pos: 1, raw: "/**/", value: "" },
        { node: "whitespace", pos: 5, raw: " " },
        divRule,
        { node: "whitespace", pos: 31, raw: " " },
        { node: "comment", pos: 32, raw: "/**/", value: "" },
        { node: "whitespace", pos: 36, raw: " " },
      ]);
    });
  });

  const divTokens = [
    { node: "ident", pos: 0, raw: "div", value: "div" },
    { node: "whitespace", pos: 3, raw: " " },
  ];

  it("should limit number values to a maximum of `Float::MAX`", () => {
    const tree = parse("div { height: 5e99999 }");

    const value = 1.7976931348623157e308;
    const children = [
      { node: "whitespace", pos: 13, raw: " " },
      { node: "number", pos: 14, raw: "5e99999", repr: "5e99999", type: "number", value },
      { node: "whitespace", pos: 21, raw: " " },
    ];
    expect(tree).toEqual([
      styleRule("div", divTokens, [
        { node: "whitespace", pos: 5, raw: " " },
        property([6, 12], "height", "5e99999", children),
      ]),
    ]);
  });

  it("should limit number values to a minimum of `-Float::MAX`", () => {
    const tree = parse("div { margin: -5e99999 }");

    const value = -1.7976931348623157e308;
    const children = [
      { node: "whitespace", pos: 13, raw: " " },
      { node: "number", pos: 14, raw: "-5e99999", repr: "-5e99999", type: "number", value },
      { node: "whitespace", pos: 22, raw: " " },
    ];
    expect(tree).toEqual([
      styleRule("div", divTokens, [
        { node: "whitespace", pos: 5, raw: " " },
        property([6, 12], "margin", "-5e99999", children),
      ]),
    ]);
  });

  it("should saturate a huge positive exponent to `Float::MAX` without exponentiation", () => {
    const tokens = CT.tokenize("1e10000000000px");
    expect(tokens[0].node).toEqual("dimension");
    expect(tokens[0].value).toEqual(Number.MAX_VALUE);
  });

  it("should saturate a huge negative magnitude to `-Float::MAX` without exponentiation", () => {
    const tokens = CT.tokenize("-5e10000000000");
    expect(tokens[0].node).toEqual("number");
    expect(tokens[0].value).toEqual(-Number.MAX_VALUE);
  });

  it("should underflow a huge negative exponent to zero without exponentiation", () => {
    const tokens = CT.tokenize("1e-10000000000px");
    expect(tokens[0].node).toEqual("dimension");
    expect(tokens[0].value).toEqual(0.0);
  });

  it("should return zero for a zero mantissa with a huge exponent", () => {
    const tokens = CT.tokenize("0e10000000000");
    expect(tokens[0].node).toEqual("number");
    expect(tokens[0].value).toEqual(0.0);
  });

  it("should parse a compact exponent payload through the public API without exponentiation", () => {
    const tree = Crass.parseProperties("width:1e10000000000px");

    const property = tree.find((node) => node.node === "property")!;
    const dimension = (property.children as Node[]).find((node) => node.node === "dimension")!;

    expect(dimension.value).toEqual(Number.MAX_VALUE);
  });

  it("should parse a class selector that looks like an exponent", () => {
    const tree = parse("p.5e1367490fa5f06927cafe55msonormal {}");

    expect(tree).toEqual([
      styleRule(
        "p.5e1367490fa5f06927cafe55msonormal",
        [
          { node: "ident", pos: 0, raw: "p", value: "p" },
          dimension(1, ".5e1367490fa5f06927cafe55msonormal", ".5e1367490"),
          { node: "whitespace", pos: 35, raw: " " },
        ],
        [],
      ),
    ]);
  });

  it("should parse a property value that looks like an exponent", () => {
    const tree = parse("p { mso-style-name:5e1367490fa5f06927cafe55msonormal }");

    const children = [
      dimension(19, "5e1367490fa5f06927cafe55msonormal", "5e1367490"),
      { node: "whitespace", pos: 52, raw: " " },
    ];
    expect(tree).toEqual([
      styleRule(
        "p",
        [
          { node: "ident", pos: 0, raw: "p", value: "p" },
          { node: "whitespace", pos: 1, raw: " " },
        ],
        [
          { node: "whitespace", pos: 3, raw: " " },
          property([4, 18], "mso-style-name", "5e1367490fa5f06927cafe55msonormal", children),
        ],
      ),
    ]);
  });

  it("should parse property values containing functions", () => {
    const tree = parse('p:before { content: a\\ttr(data-foo) " "; }');

    const dataFoo = { node: "ident", pos: 26, raw: "data-foo", value: "data-foo" };
    const children = [
      { node: "whitespace", pos: 19, raw: " " },
      {
        node: "function",
        name: "attr",
        value: [dataFoo],
        tokens: [
          { node: "function", pos: 20, raw: "a\\ttr(", value: "attr" },
          dataFoo,
          { node: ")", pos: 34, raw: ")" },
        ],
      },
      { node: "whitespace", pos: 35, raw: " " },
      { node: "string", pos: 36, raw: '" "', value: " " },
    ];
    expect(tree).toEqual([
      styleRule(
        "p:before",
        [
          { node: "ident", pos: 0, raw: "p", value: "p" },
          { node: "colon", pos: 1, raw: ":" },
          { node: "ident", pos: 2, raw: "before", value: "before" },
          { node: "whitespace", pos: 8, raw: " " },
        ],
        [
          { node: "whitespace", pos: 10, raw: " " },
          property([11, 18], "content", 'attr(data-foo) " "', children),
          { node: "semicolon", pos: 39, raw: ";" },
          { node: "whitespace", pos: 40, raw: " " },
        ],
      ),
    ]);
  });

  it("should parse property values containing nested functions", () => {
    const tree = parse("div { width: e\\78 pression(alert(1)); }");

    const one = { node: "number", pos: 33, raw: "1", repr: "1", type: "integer", value: 1 };
    const alertTokens = [
      { node: "function", pos: 27, raw: "alert(", value: "alert" },
      one,
      { node: ")", pos: 34, raw: ")" },
    ];
    const children = [
      { node: "whitespace", pos: 12, raw: " " },
      {
        node: "function",
        name: "expression",
        value: [{ node: "function", name: "alert", value: [one], tokens: alertTokens }],
        tokens: [
          { node: "function", pos: 13, raw: "e\\78 pression(", value: "expression" },
          ...alertTokens,
          { node: ")", pos: 35, raw: ")" },
        ],
      },
    ];
    expect(tree).toEqual([
      styleRule("div", divTokens, [
        { node: "whitespace", pos: 5, raw: " " },
        property([6, 11], "width", "expression(alert(1))", children),
        { node: "semicolon", pos: 36, raw: ";" },
        { node: "whitespace", pos: 37, raw: " " },
      ]),
    ]);
  });
}
