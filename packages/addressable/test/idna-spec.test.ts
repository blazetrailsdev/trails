import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { describe, expect, it } from "vitest";
import { IDNA } from "../lib/idna/pure.js";

describe("when using the pure-Ruby implementation", () => {
  const invalidLabelError = IDNA.InvalidLabel;

  it("should convert 'www.google.com' correctly", () => {
    expect(IDNA.toAscii("www.google.com")).toBe("www.google.com");
  });

  const long = "AcinusFallumTrompetumNullunCreditumVisumEstAtCuadLongumEtCefallum.com";
  it(`should convert '${long}' correctly`, () => {
    expect(IDNA.toAscii(long)).toBe(long);
  });

  it("should convert 'www.詹姆斯.com' correctly", () => {
    expect(IDNA.toAscii("www.詹姆斯.com")).toBe("www.xn--8ws00zhy3a.com");
  });

  it("also accepts unicode strings encoded as ascii-8bit", () => {
    expect(IDNA.toAscii(new TextEncoder().encode("www.詹姆斯.com"))).toBe("www.xn--8ws00zhy3a.com");
  });

  it("should convert 'www.Iñtërnâtiônàlizætiøn.com' correctly", () => {
    expect(IDNA.toAscii("www.Iñtërnâtiônàlizætiøn.com")).toBe(
      "www.xn--itrntinliztin-vdb0a5exd8ewcye.com",
    );
  });

  it("should convert 'www.Iñtërnâtiônàlizætiøn.com' correctly", () => {
    expect(IDNA.toAscii("www.Iñtërnâtiônàlizætiøn.com")).toBe(
      "www.xn--itrntinliztin-vdb0a5exd8ewcye.com",
    );
  });

  const domain =
    "www.ほんとうにながいわけのわからないどめいんめいのらべるまだながくしないとたりない.w3.mag.keio.ac.jp";
  const ascii =
    "www.xn--n8jaaaaai5bhf7as8fsfk3jnknefdde3fg11amb5gzdb4wi9bya3kc6lra.w3.mag.keio.ac.jp";
  it("should convert 'www.ほんとうにながいわけのわからないどめいんめいのらべるまだながくしないとたりない.w3.mag.keio.ac.jp' correctly", () => {
    expect(IDNA.toAscii(domain)).toBe(ascii);
  });

  it("should convert 'www.ほんとうにながいわけのわからないどめいんめいのらべるまだながくしないとたりない.w3.mag.keio.ac.jp' correctly", () => {
    expect(IDNA.toAscii(domain.normalize("NFD"))).toBe(ascii);
  });

  it("should convert '点心和烤鸭.w3.mag.keio.ac.jp' correctly", () => {
    expect(IDNA.toAscii("点心和烤鸭.w3.mag.keio.ac.jp")).toBe(
      "xn--0trv4xfvn8el34t.w3.mag.keio.ac.jp",
    );
  });

  it("should convert '가각갂갃간갅갆갇갈갉힢힣.com' correctly", () => {
    expect(IDNA.toAscii("가각갂갃간갅갆갇갈갉힢힣.com")).toBe("xn--o39acdefghijk5883jma.com");
  });

  it("should convert '碼標準萬國碼.com' correctly", () => {
    expect(IDNA.toAscii("碼標準萬國碼.com")).toBe("xn--9cs565brid46mda086o.com");
  });

  it("should convert 'ﾘ宠퐱〹.com' correctly", () => {
    expect(IDNA.toAscii("ﾘ宠퐱〹.com")).toBe("xn--eek174hoxfpr4k.com");
  });

  it("should convert 'リ宠퐱卄.com' correctly", () => {
    expect(IDNA.toAscii("リ宠퐱卄.com")).toBe("xn--eek174hoxfpr4k.com");
  });

  it("should convert 'ᆵ' correctly", () => {
    expect(IDNA.toAscii("ᆵ")).toBe("xn--4ud");
  });

  it("should convert 'ﾯ' correctly", () => {
    expect(IDNA.toAscii("ﾯ")).toBe("xn--4ud");
  });

  it("should convert '🌹🌹🌹.ws' correctly", () => {
    expect(IDNA.toAscii("🌹🌹🌹.ws")).toBe("xn--2h8haa.ws");
  });

  it("should handle two adjacent '.'s correctly", () => {
    expect(IDNA.toAscii("example..host")).toBe("example..host");
  });

  for (const input of ["​", "a.­‍.example", "example.﻿", "​。example", "​．example", "​｡example"]) {
    it(`should reject ${rbInspect(input)}, which has a label of only characters nameprep maps to nothing`, () => {
      expect(() => IDNA.toAscii(input)).toThrow(invalidLabelError);
    });
  }

  for (const input of [
    "exampleא.test",
    "EXAMPLEא.test",
    "אa.test",
    "aא.test",
    "א1.test",
    "1شركة.23.test",
    "اب.aא",
  ]) {
    it(`should reject ${rbInspect(input)}, which has a label that breaks the bidi rule`, () => {
      expect(() => IDNA.toAscii(input)).toThrow(invalidLabelError);
    });
  }

  it("should list each error it raises for a name it can't convert", () => {
    const inputs = [
      "​.example",
      "a�.example",
      "a.example",
      "xn--é.example",
      "一".repeat(300) + ".example",
    ];
    const errors = inputs
      .map((input) => {
        try {
          IDNA.toAscii(input);
          return null;
        } catch (error) {
          if (!(error instanceof StandardError)) throw error;
          return error;
        }
      })
      .filter((error) => error != null);
    expect(errors).not.toEqual([]);
    for (const error of errors) {
      expect(IDNA.CONVERSION_ERRORS.some((c) => error instanceof c)).toBe(true);
    }
  });

  for (const [unicode, ascii] of Object.entries({
    "bücher.example.": "xn--bcher-kva.example.",
    "bücher.example..": "xn--bcher-kva.example..",
    "ü.": "xn--tda.",
    ".bücher": ".xn--bcher-kva",
    "bücher..example": "xn--bcher-kva..example",
    ".": ".",
    "..": "..",
    "": "",
  })) {
    it(`should keep the empty labels in ${rbInspect(unicode)}`, () => {
      expect(IDNA.toAscii(unicode)).toBe(ascii);
    });
  }

  it("should keep a non-ASCII label with a NUL", () => {
    expect(IDNA.toAscii("café\0x.example")).toBe("café\0x.example");
  });

  it("should read the bytes of a binary string as UTF-8", () => {
    expect(IDNA.toAscii(new TextEncoder().encode("bücher.example"))).toBe("xn--bcher-kva.example");
  });

  it("should raise for bytes that aren't UTF-8 in a binary string", () => {
    const input = Uint8Array.from("caf\xE9.example", (c) => c.charCodeAt(0));
    expect(() => IDNA.toAscii(input)).toThrow(ArgumentError);
  });
});
