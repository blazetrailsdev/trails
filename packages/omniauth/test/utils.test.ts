import type {} from "@blazetrails/vitest-matchers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OmniAuth } from "../lib/omniauth.js";

describe("OmniAuth::Utils", () => {
  describe(".form_css", () => {
    it("returns a style tag with the configured form_css", () => {
      vi.spyOn(OmniAuth, "config").mockReturnValue({ formCss: "css.css" } as never);
      try {
        expect(OmniAuth.Utils.formCss()).toBe("<style type='text/css'>css.css</style>");
      } finally {
        vi.restoreAllMocks();
      }
    });
  });

  describe(".deep_merge", () => {
    it("combines hashes", () => {
      expect(OmniAuth.Utils.deepMerge({ abc: { def: 123 } }, { abc: { foo: "bar" } })).toEqual({
        abc: { def: 123, foo: "bar" },
      });
    });

    it("merges nested hashes recursively and adds new keys", () => {
      const hash = { a: { b: { c: 1, d: 2 } }, e: 3 };
      const otherHash = { a: { b: { c: 4 } }, f: 5 };
      expect(OmniAuth.Utils.deepMerge(hash, otherHash)).toEqual({
        a: { b: { c: 4, d: 2 } },
        e: 3,
        f: 5,
      });
    });

    it("replaces values unless both sides are hashes", () => {
      expect(OmniAuth.Utils.deepMerge({ a: 1, b: { c: 2 } }, { a: { d: 3 }, b: 4 })).toEqual({
        a: { d: 3 },
        b: 4,
      });
    });

    it("merges hash subclasses", () => {
      const hash = { a: new OmniAuth.KeyStore({ b: 1 }) };
      const otherHash = { a: new OmniAuth.KeyStore({ c: 2 }) };
      const merged = OmniAuth.Utils.deepMerge(hash, otherHash);
      expect(Object.fromEntries(merged.a)).toEqual({ b: 1, c: 2 });
    });

    it("does not modify its arguments", () => {
      const hash = { a: { b: 1 } };
      const otherHash = { a: { c: 2 }, d: 3 };
      OmniAuth.Utils.deepMerge(hash, otherHash);
      expect(hash).toEqual({ a: { b: 1 } });
      expect(otherHash).toEqual({ a: { c: 2 }, d: 3 });
    });
  });

  describe(".camelize", () => {
    let oldCamelizations: Record<string, string>;

    beforeEach(() => {
      oldCamelizations = OmniAuth.config().camelizations;
      OmniAuth.config().camelizations = { ...oldCamelizations };
    });

    afterEach(() => {
      OmniAuth.config().camelizations = oldCamelizations;
    });

    it("works on normal cases", () => {
      for (const [k, v] of Object.entries({
        some_word: "SomeWord",
        AnotherWord: "AnotherWord",
        one: "One",
        three_words_now: "ThreeWordsNow",
      })) {
        expect(OmniAuth.Utils.camelize(k)).toBe(v);
      }
    });

    it("works on symbols", () => {
      expect(OmniAuth.Utils.camelize("some_word")).toBe("SomeWord");
      expect(OmniAuth.Utils.camelize("some_word", false)).toBe("someWord");
    });

    it("works in special cases that have been added", () => {
      OmniAuth.config().addCamelization("oauth", "OAuth");
      expect(OmniAuth.Utils.camelize("oauth")).toBe("OAuth");
      expect(OmniAuth.Utils.camelize("oauth_two")).toBe("OauthTwo");
    });

    it("doesn't uppercase the first letter when passed false", () => {
      expect(OmniAuth.Utils.camelize("apple_jack", false)).toBe("appleJack");
    });

    it("returns an empty string for an empty word", () => {
      expect(OmniAuth.Utils.camelize("")).toBe("");
      expect(OmniAuth.Utils.camelize("", false)).toBe("");
    });

    it("replaces / with ::", () => {
      expect(OmniAuth.Utils.camelize("apple_jack/cereal")).toBe("AppleJack::Cereal");
      expect(OmniAuth.Utils.camelize("apple_jack/cereal", false)).toBe("appleJack::Cereal");
      expect(OmniAuth.Utils.camelize("a/b/c")).toBe("A::B::C");
      expect(OmniAuth.Utils.camelize("apple/")).toBe("Apple::");
    });
  });
});
