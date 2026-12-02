import { describe, expect, it } from "vitest";
import { UnicodeNormalization } from "../lib/unicode-normalization.js";

describe("Addressable::UnicodeNormalization", () => {
  const limit = UnicodeNormalization.MAX_COMBINING_MARKS;

  function normalize(string: string, form: "nfc" | "nfkc" = "nfc"): string {
    return UnicodeNormalization.normalize(string, form);
  }

  it("normalizes text as String#unicode_normalize does", () => {
    expect(normalize("é")).toBe("é");
    expect(normalize("Ａ́", "nfkc")).toBe("Á");
    expect(normalize("각")).toBe("각");
  });

  it("normalizes a run of as many combining marks as the limit", () => {
    const string = "a" + "̣́".repeat(limit / 2);
    expect(normalize(string)).toBe(string.normalize("NFC"));
    expect(normalize(string)).not.toBe(string);
  });

  it("leaves a longer run of combining marks as it is", () => {
    const marks = "̣́".repeat(limit);
    expect(normalize("a" + marks)).toBe("a" + marks);
  });

  it("normalizes the text around a longer run of combining marks", () => {
    const marks = "́".repeat(limit + 1);
    expect(normalize(`é a${marks} é`)).toBe(`é a${marks} é`);
  });

  it("counts U+FF9E and U+FF9F, which NFKC maps to combining marks", () => {
    const marks = "ﾞ".repeat(limit + 1);
    expect(normalize(`カ${marks}`, "nfkc")).toBe(`カ${marks}`);
    expect(normalize("ｶﾞ", "nfkc")).toBe("ガ");
  });

  it("gives the same result when normalizing again", () => {
    const string = "é" + "̈́".repeat(limit) + "a" + "́".repeat(limit + 1);
    const once = normalize(string);
    expect(normalize(once)).toBe(once);
  });
});
