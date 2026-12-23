import { describe, expect, it } from "vitest";

import { Parser as CP } from "../../lib/crass/parser.js";
import { Tokenizer as CT } from "../../lib/crass/tokenizer.js";

const TWO_BYTE = "\u00e9";
const THREE_BYTE = "\u20ac";
const FOUR_BYTE = "\u{1f600}";

describe("Crass::Tokenizer multi-byte input", () => {
  describe("token text (:raw and :value)", () => {
    it("should preserve multi-byte identifiers", () => {
      for (const char of [TWO_BYTE, THREE_BYTE, FOUR_BYTE]) {
        const ident = `${char}${char}`;
        const tokens = CT.tokenize(ident);

        expect(tokens.map((t) => t.node)).toEqual(["ident"]);
        expect(tokens[0].raw).toEqual(ident);
        expect(tokens[0].value).toEqual(ident);
      }
    });

    it("should preserve multi-byte string contents", () => {
      for (const char of [TWO_BYTE, THREE_BYTE, FOUR_BYTE]) {
        const css = `'${char}${char}'`;
        const tokens = CT.tokenize(css);

        expect(tokens.map((t) => t.node)).toEqual(["string"]);
        expect(tokens[0].raw).toEqual(css);
        expect(tokens[0].value).toEqual(`${char}${char}`);
      }
    });

    it("should preserve multi-byte property names and values", () => {
      const css = `${FOUR_BYTE}:${FOUR_BYTE}`;
      const tokens = CT.tokenize(css);

      expect(tokens.map((t) => t.node)).toEqual(["ident", "colon", "ident"]);
      expect(tokens.map((t) => t.raw)).toEqual([FOUR_BYTE, ":", FOUR_BYTE]);
    });
  });

  describe("character positions (:pos)", () => {
    it("should report character offsets, not byte offsets", () => {
      const tokens = CT.tokenize(`${TWO_BYTE}:${THREE_BYTE}`);

      expect(tokens.map((t) => t.node)).toEqual(["ident", "colon", "ident"]);
      expect(tokens.map((t) => t.pos)).toEqual([0, 1, 2]);
    });

    it("should report character offsets for four-byte characters", () => {
      const tokens = CT.tokenize(`${FOUR_BYTE} ${FOUR_BYTE}`);

      expect(tokens.map((t) => t.node)).toEqual(["ident", "whitespace", "ident"]);
      expect(tokens.map((t) => t.pos)).toEqual([0, 1, 2]);
    });
  });

  describe("lookahead across multi-byte boundaries", () => {
    it("should treat a leading hyphen plus multi-byte char as an identifier", () => {
      const tokens = CT.tokenize(`-${FOUR_BYTE}`);

      expect(tokens.map((t) => t.node)).toEqual(["ident"]);
      expect(tokens[0].raw).toEqual(`-${FOUR_BYTE}`);
      expect(tokens[0].value).toEqual(`-${FOUR_BYTE}`);
    });

    it("should unescape a multi-byte escaped code point", () => {
      const tokens = CT.tokenize(`\\${FOUR_BYTE}`);

      expect(tokens.map((t) => t.node)).toEqual(["ident"]);
      expect(tokens[0].raw).toEqual(`\\${FOUR_BYTE}`);
      expect(tokens[0].value).toEqual(FOUR_BYTE);
    });

    it("should not mistake a multi-byte char for a CDO", () => {
      const tokens = CT.tokenize(`<${FOUR_BYTE}`);

      expect(tokens.map((t) => t.node)).toEqual(["delim", "ident"]);
      expect(tokens.map((t) => t.raw)).toEqual(["<", FOUR_BYTE]);
    });
  });

  describe("round-trip fidelity", () => {
    it("should reconstruct multi-byte input by joining token :raw values", () => {
      const css = `.${TWO_BYTE} { content: '${THREE_BYTE}${FOUR_BYTE}'; width: 10%; }`;

      expect(
        CT.tokenize(css)
          .map((t) => t.raw)
          .join(""),
      ).toEqual(css);
    });
  });
});

describe("Crass::Tokenizer non-ASCII performance", () => {
  function bestTime(runs = 3, block: () => void): number {
    block();

    return Math.min(
      ...Array.from({ length: runs }, () => {
        const start = performance.now();
        block();
        return (performance.now() - start) / 1000;
      }),
    );
  }

  it("should tokenize non-ASCII input in time comparable to ASCII input", () => {
    const n = 10_000;

    const ascii = "a:b;".repeat(n);
    const utf8 = "\u{1f600}:\u{1f600};".repeat(n);

    const asciiTime = bestTime(undefined, () => CP.parseProperties(ascii));
    const utf8Time = bestTime(undefined, () => CP.parseProperties(utf8));

    expect(
      utf8Time,
      `non-ASCII tokenizing was ${(utf8Time / asciiTime).toFixed(1)}x slower ` +
        `than ASCII (ascii=${asciiTime.toFixed(4)}s, utf8=${utf8Time.toFixed(4)}s)`,
    ).toBeLessThanOrEqual(asciiTime * 5);
  });
});
