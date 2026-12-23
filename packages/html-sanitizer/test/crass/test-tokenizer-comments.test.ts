import { describe, expect, it } from "vitest";

import { Crass } from "../../lib/crass.js";
import { Tokenizer } from "../../lib/crass/tokenizer.js";

const COMMENT_COUNT = 50_000;

describe("Crass::Tokenizer adjacent comment handling", () => {
  describe("with the default options (comments discarded)", () => {
    it("should not raise SystemStackError on a long run of adjacent comments", () => {
      const css = "/**/".repeat(COMMENT_COUNT);
      expect(Crass.parse(css)).not.toBeNull();
    });

    it("should produce no tokens for a long run of adjacent comments", () => {
      const css = "/**/".repeat(COMMENT_COUNT);
      expect(Tokenizer.tokenize(css)).toHaveLength(0);
    });

    it("should skip comments interleaved with real tokens", () => {
      const tokens = Tokenizer.tokenize("/**/a/**/b");

      expect(tokens.map((t) => t.node)).toEqual(["ident", "ident"]);
      expect(tokens.map((t) => t.value)).toEqual(["a", "b"]);
    });
  });

  describe("with :preserve_comments => true", () => {
    it("should not raise SystemStackError and should preserve every comment", () => {
      const css = "/**/".repeat(COMMENT_COUNT);
      const tokens = Tokenizer.tokenize(css, { preserveComments: true });

      expect(tokens.length).toEqual(COMMENT_COUNT);
      expect(tokens.every((t) => t.node === "comment")).toBeTruthy();
    });
  });
});
