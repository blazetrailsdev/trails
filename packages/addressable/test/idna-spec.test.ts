import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { forceEncoding } from "@blazetrails/ruby-compat/string/force-encoding";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import type {} from "@blazetrails/vitest-matchers";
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

  for (const codePoint of [
    0x00ad,
    0x034f,
    0x1806,
    0x180b,
    0x180c,
    0x180d,
    0x200b,
    0x200c,
    0x200d,
    0x2060,
    ...Array.from({ length: 16 }, (_, i) => 0xfe00 + i),
    0xfeff,
  ]) {
    const character = String.fromCodePoint(codePoint);
    const name = `U+${codePoint.toString(16).toUpperCase().padStart(4, "0")}`;

    it(`should drop ${name}, which nameprep maps to nothing`, () => {
      expect(IDNA.toAscii(`a${character}b.example`)).toBe("ab.example");
      expect(IDNA.toAscii(`m\u00FCn${character}chen.example`)).toBe("xn--mnchen-3ya.example");
    });

    it(`should reject a label of only ${name}`, () => {
      expect(() => IDNA.toAscii(`${character}.example`)).toThrow(invalidLabelError);
    });
  }

  for (const input of [
    "\u200B",
    "a.\u00AD\u200D.example",
    "example.\uFEFF",
    "\u200B\u3002example",
    "\u200B\uFF0Eexample",
    "\u200B\uFF61example",
  ]) {
    it(`should reject ${rbInspect(input)}, which has a label of only characters nameprep maps to nothing`, () => {
      expect(() => IDNA.toAscii(input)).toThrow(invalidLabelError);
    });
  }

  for (const input of [
    "example\u05D0.test",
    "EXAMPLE\u05D0.test",
    "\u05D0a.test",
    "a\u05D0.test",
    "\u05D01.test",
    "1\u0634\u0631\u0643\u0629.23.test",
    "\u0627\u0628.a\u05D0",
  ]) {
    it(`should reject ${rbInspect(input)}, which has a label that breaks the bidi rule`, () => {
      expect(() => IDNA.toAscii(input)).toThrow(invalidLabelError);
    });
  }

  for (const [input, ascii] of Object.entries({
    "\u05D0\u05D1.test": "xn--4dbc.test",
    "\u0627\u0628.test": "xn--mgbc.test",
    "\u05E9\u05DC\u05D5\u05DD.example": "xn--9dbne9b.example",
    "\u05D01\u05D1.test": "xn--1-zhce.test",
    "\u05D0\u200D.test": "xn--4db.test",
  })) {
    it(`should convert "${input}", which keeps the bidi rule`, () => {
      expect(IDNA.toAscii(input)).toBe(ascii);
    });
  }

  it("should list each error it raises for a name it can't convert", () => {
    const inputs = [
      "\u200B.example",
      "a\uFFFD.example",
      "a\uE000.example",
      "xn--\u00E9.example",
      "\u4E00".repeat(300) + ".example",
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
    expect(errors).not.toBeEmpty();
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
    it(`should keep the empty labels in "${unicode}"`, () => {
      expect(IDNA.toAscii(unicode)).toBe(ascii);
    });
  }

  for (const host of ["internal.example\0x", "example\0", "\0example", "\0", "a.\0.b"]) {
    it(`should keep the label with a NUL in ${rbInspect(host)}`, () => {
      expect(IDNA.toAscii(host)).toBe(host);
    });
  }

  it("should keep a non-ASCII label with a NUL", () => {
    expect(IDNA.toAscii("café\0x.example")).toBe("café\0x.example");
  });

  for (const [unicode, ascii] of Object.entries({
    "paypal\u3002com": "paypal.com",
    "paypal\uFF0Ecom": "paypal.com",
    "paypal\uFF61com": "paypal.com",
    "b\u00FCcher\u3002example": "xn--bcher-kva.example",
    "b\u00FCcher\uFF61example\u3002": "xn--bcher-kva.example.",
  })) {
    it(`should treat each label separator in "${unicode}" as a dot`, () => {
      expect(IDNA.toAscii(unicode)).toBe(ascii);
    });
  }

  it("should read the bytes of a binary string as UTF-8", () => {
    expect(IDNA.toAscii(new TextEncoder().encode("bücher.example"))).toBe("xn--bcher-kva.example");
  });

  for (const name of ["binary", "ISO-8859-1", "UTF-8"]) {
    it(`should raise for bytes that aren't UTF-8 in a ${name} string`, () => {
      const input = forceEncoding(
        Uint8Array.from("caf\xE9.example", (c) => c.charCodeAt(0)),
        encoding,
      );
      expect(() => IDNA.toAscii(input)).toThrow(ArgumentError);
    });
  }
});
