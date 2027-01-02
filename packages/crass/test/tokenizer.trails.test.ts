import { describe, expect, it } from "vitest";

import { Parser } from "../lib/parser.js";
import { Tokenizer } from "../lib/tokenizer.js";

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

  it("reads unicodeRanges with Ruby truthiness", () => {
    const options = { unicodeRanges: 0 as unknown as boolean };
    expect(Tokenizer.tokenize("U+26", options)[0].node).toBe("unicode_range");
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

  it("separates a range tail whose window cuts a surrogate pair, as range_fuses? does", () => {
    for (const pad of ["", "a"]) {
      const css = `b:"${"😀".repeat(40)}${pad}"U+4/**/?`;
      expect(Parser.stringify(Parser.parseProperties(css))).toBe(css);
    }
  });
});

describe("Crass::Parser", () => {
  it("reads excludeComments with Ruby truthiness", () => {
    const nodes = Parser.parseProperties("a:b/*c*/", { preserveComments: true });
    expect(Parser.stringify(nodes, { excludeComments: 0 as unknown as boolean })).toBe("a:b");
  });

  it("reads strict with Ruby truthiness", () => {
    const parser = new Parser("a:b; ");
    const nodes = parser.consumeDeclarations(parser.tokens, { strict: 0 as unknown as boolean });
    expect(nodes.map(({ node }) => node)).toEqual(["declaration"]);
  });

  it("takes the default maximumDepth for false and keeps 0", () => {
    const maximumDepth = (value: unknown) =>
      new Parser("", { maximumDepth: value as number })["_maximumDepth"];
    for (const value of [false, null, undefined])
      expect(maximumDepth(value)).toBe(Parser.DEFAULT_MAXIMUM_DEPTH);
    expect(maximumDepth(0)).toBe(0);
  });

  it("parses a missing block as empty input, as nil.to_s does", () => {
    expect(Parser.parseProperties(undefined)).toEqual([]);
    expect(Parser.parseRules(null)).toEqual([]);
    expect(Tokenizer.tokenize(null)).toEqual([]);
  });
});
