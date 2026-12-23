import { describe, expect, it } from "vitest";

import { Parser } from "../../lib/crass/parser.js";
import { Tokenizer } from "../../lib/crass/tokenizer.js";

describe("Crass::Tokenizer", () => {
  it("marks a \\ that starts no valid escape as an error delim, as tokenizer.rb does", () => {
    expect(Tokenizer.tokenize("a\\\nx")[1]).toEqual({
      node: "delim",
      pos: 1,
      raw: "\\",
      error: true,
      value: "\\",
    });
  });

  it("reads a bad url as consume_url / consume_bad_url do", () => {
    expect(Tokenizer.tokenize('url(a b"c)')[0]).toMatchObject({ error: true, value: "a bc" });
    expect(Tokenizer.tokenize('url(\\41 "x)')[0]).toMatchObject({ error: true, value: "Ax" });
    const bad = Tokenizer.tokenize("url(a b\\41 c)")[0];
    expect(bad).toMatchObject({ node: "bad_url", value: "abAc" });
    expect(bad).not.toHaveProperty("error");
  });

  it("keeps the IE * hack on a function token", () => {
    expect(Tokenizer.tokenize("*zoom(", { preserveHacks: true })[0]).toEqual({
      node: "function",
      pos: 0,
      raw: "*zoom(",
      value: "zoom",
    });
  });

  it("reads digits and url after a non-ASCII code point as one name, as consume_name does", () => {
    expect(Tokenizer.tokenize("\u00d71")).toEqual([
      { node: "ident", pos: 0, raw: "\u00d71", value: "\u00d71" },
    ]);
    expect(Tokenizer.tokenize("\u00d7url(x)")).toEqual([
      { node: "function", pos: 0, raw: "\u00d7url(", value: "\u00d7url" },
      { node: "ident", pos: 5, raw: "x", value: "x" },
      { node: ")", pos: 6, raw: ")" },
    ]);
  });

  it("ends a non-ASCII name at a *, as consume_name does", () => {
    expect(Tokenizer.tokenize("\u00d7*x", { preserveHacks: true })).toEqual([
      { node: "ident", pos: 0, raw: "\u00d7", value: "\u00d7" },
      { node: "ident", pos: 1, raw: "*x", value: "x" },
    ]);
  });

  it("keeps its scanner in step past a bad url and a non-ASCII ident with an escape", () => {
    expect(Tokenizer.tokenize("url(a b\\)c) x")).toEqual([
      { node: "bad_url", pos: 0, raw: "url(a b\\)c)", value: "ab)c" },
      { node: "whitespace", pos: 11, raw: " " },
      { node: "ident", pos: 12, raw: "x", value: "x" },
    ]);
    expect(Tokenizer.tokenize('a:url(a"b) é\\41 c')).toEqual([
      { node: "ident", pos: 0, raw: "a", value: "a" },
      { node: "colon", pos: 1, raw: ":" },
      { node: "bad_url", pos: 2, raw: 'url(a"b)', error: true, value: "ab" },
      { node: "whitespace", pos: 10, raw: " " },
      { node: "ident", pos: 11, raw: "é\\41 c", value: "éAc" },
    ]);
  });

  it("reads a zero mantissa as a signed 0.0 and an integer zero as 0, as convert_string_to_number and to_i do", () => {
    const values = Tokenizer.tokenize("-0.0 -0e5 -.0 -0").map((token) => token.value);
    expect(
      values.filter((value) => value !== undefined).map((value) => Object.is(value, -0)),
    ).toEqual([true, true, true, false]);
  });

  it("replaces a lone surrogate with U+FFFD, as preprocess's encode does", () => {
    expect(Tokenizer.tokenize("a\ud800b")[0]).toEqual({
      node: "ident",
      pos: 0,
      raw: "a\ufffdb",
      value: "a\ufffdb",
    });
  });

  it("ends a bad url at the ) after an escaped backslash, as consume_bad_url does", () => {
    expect(Tokenizer.tokenize('url(x"\\\\)after').map((token) => token.raw)).toEqual([
      'url(x"\\\\)',
      "after",
    ]);
  });

  it("discards a block nested past :maximum_depth, as discard_block does", () => {
    const [property] = Parser.parseProperties("a:((b))c", { maximumDepth: 1 });
    expect(property.children[0].value[0].value).toBe("maximum-depth-exceeded");
    expect(property.children[1].value).toBe("c");
    expect(Parser.stringify(property)).toBe("a:((b))c");
  });

  it("skips a long run of adjacent comments without recursing, as consume does", () => {
    expect(Tokenizer.tokenize("/**/".repeat(50_000))).toHaveLength(0);
  });

  it("separates a range tail whose window cuts a surrogate pair, as range_fuses? does", () => {
    for (const pad of ["", "a"]) {
      const css = `b:"${"😀".repeat(40)}${pad}"U+4/**/?`;
      expect(Parser.stringify(Parser.parseProperties(css))).toBe(css);
    }
  });

  it("clamps a huge exponent without exponentiation, as convert_string_to_number does", () => {
    const values = ["1e10000000000px", "-5e10000000000", "1e-10000000000px", "0e10000000000"].map(
      (css) => Tokenizer.tokenize(css)[0].value,
    );
    expect(values).toEqual([Number.MAX_VALUE, -Number.MAX_VALUE, 0, 0]);
  });
});
