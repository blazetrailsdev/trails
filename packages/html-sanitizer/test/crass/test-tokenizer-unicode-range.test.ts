import { describe, expect, it } from "vitest";

import { Crass } from "../../lib/crass.js";
import { Tokenizer as CT, type Node } from "../../lib/crass/tokenizer.js";

const nodes = (tokens: Node[]) => tokens.map((token) => token.node);

describe("Crass::Tokenizer unicode ranges", () => {
  it("should not tokenize unicode ranges by default", () => {
    expect(nodes(CT.tokenize("u+expression(x) u+button U+0-7F"))).toEqual(
      "ident delim function ident ) whitespace ident delim ident whitespace ident number dimension".split(
        " ",
      ),
    );
  });

  it("should tokenize unicode ranges when :unicode_ranges is true", () => {
    const tokens = CT.tokenize("u+expression(x) U+0-7F U+4??", { unicodeRanges: true });

    expect(nodes(tokens)).toEqual(
      "unicode_range function ident ) whitespace unicode_range whitespace unicode_range".split(" "),
    );

    expect(
      tokens.filter((token) => token.node === "unicode_range").map((t) => [t.start, t.end]),
    ).toEqual([
      [14, 14],
      [0, 127],
      [1024, 1279],
    ]);
  });

  it("should pass :unicode_ranges through the parser", () => {
    let tree = Crass.parseProperties("unicode-range: U+0-7F", { unicodeRanges: true });
    expect(nodes(tree[0].children)).toEqual(["whitespace", "unicode_range"]);

    tree = Crass.parseProperties("unicode-range: U+0-7F");
    expect(nodes(tree[0].children)).toEqual(["whitespace", "ident", "number", "dimension"]);
  });
});
