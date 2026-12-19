import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { forceEncoding } from "@blazetrails/ruby-compat/string/force-encoding";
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

  it("should convert '\\347\\242\\274\\346\\250\\231\\346\\272\\226\\350\\220\\254\\345\\234\\213\\347\\242\\274.com' correctly", () => {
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
    it(`should reject ${JSON.stringify(input)}, which has a label of only characters nameprep maps to nothing`, () => {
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
    it(`should reject ${JSON.stringify(input)}, which has a label that breaks the bidi rule`, () => {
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
    it(`should keep the label with a NUL in ${JSON.stringify(host)}`, () => {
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
        name,
      );
      expect(() => IDNA.toAscii(input)).toThrow(ArgumentError);
    });
  }

  it(`should convert '${long}' correctly`, () => {
    expect(IDNA.toUnicode(long)).toBe(long);
  });

  it("should return the identity conversion when punycode decode fails", () => {
    expect(IDNA.toUnicode("xn--zckp1cyg1.sblo.jp")).toBe("xn--zckp1cyg1.sblo.jp");
  });

  for (const label of ["xn--kba", "xn--zug", "xn--1ug", "xn--v86c", "xn--qg7c", "xn--zuga"]) {
    it(`should leave '${label}' unchanged`, () => {
      expect(IDNA.toUnicode(label)).toBe(label);
      expect(IDNA.toUnicode(`a.${label}.example`)).toBe(`a.${label}.example`);
    });
  }

  it("should return the identity conversion when the ACE prefix has no suffix", () => {
    expect(IDNA.toUnicode("xn--...-")).toBe("xn--...-");
  });

  it("should return the identity conversion when a Punycode digit isn't alphanumeric", () => {
    const labels = [
      "xn--:",
      "xn--bcher-k:a",
      "xn--bcher-k_a",
      "xn--rp3=",
      "xn--440gp_b",
      "xn--swi0s8>1l",
      "xn--9xiZ<b9",
      "xn--bi1rwuP_",
    ];
    for (const label of labels) {
      expect(IDNA.toUnicode(label)).toBe(label);
      expect(IDNA.toUnicode(`${label}.example`)).toBe(`${label}.example`);
    }
  });

  it("should convert 'www.google.com' correctly", () => {
    expect(IDNA.toUnicode("www.google.com")).toBe("www.google.com");
  });

  it("should convert 'www.詹姆斯.com' correctly", () => {
    expect(IDNA.toUnicode("www.xn--8ws00zhy3a.com")).toBe("www.詹姆斯.com");
  });

  it("should convert '詹姆斯.com' correctly", () => {
    expect(IDNA.toUnicode("xn--8ws00zhy3a.com")).toBe("詹姆斯.com");
  });

  it("should convert 'www.iñtërnâtiônàlizætiøn.com' correctly", () => {
    expect(IDNA.toUnicode("www.xn--itrntinliztin-vdb0a5exd8ewcye.com")).toBe(
      "www.iñtërnâtiônàlizætiøn.com",
    );
  });

  it("should convert 'iñtërnâtiônàlizætiøn.com' correctly", () => {
    expect(IDNA.toUnicode("xn--itrntinliztin-vdb0a5exd8ewcye.com")).toBe(
      "iñtërnâtiônàlizætiøn.com",
    );
  });

  it("should convert 'www.ほんとうにながいわけのわからないどめいんめいのらべるまだながくしないとたりない.w3.mag.keio.ac.jp' correctly", () => {
    expect(
      IDNA.toUnicode(
        "www.xn--n8jaaaaai5bhf7as8fsfk3jnknefdde3" + "fg11amb5gzdb4wi9bya3kc6lra.w3.mag.keio.ac.jp",
      ),
    ).toBe(domain);
  });

  it("should convert '点心和烤鸭.w3.mag.keio.ac.jp' correctly", () => {
    expect(IDNA.toUnicode("xn--0trv4xfvn8el34t.w3.mag.keio.ac.jp")).toBe(
      "点心和烤鸭.w3.mag.keio.ac.jp",
    );
  });

  it("should convert '가각갂갃간갅갆갇갈갉힢힣.com' correctly", () => {
    expect(IDNA.toUnicode("xn--o39acdefghijk5883jma.com")).toBe("가각갂갃간갅갆갇갈갉힢힣.com");
  });

  it("should convert '\\347\\242\\274\\346\\250\\231\\346\\272\\226\\350\\220\\254\\345\\234\\213\\347\\242\\274.com' correctly", () => {
    expect(IDNA.toUnicode("xn--9cs565brid46mda086o.com")).toBe("碼標準萬國碼.com");
  });

  it("should convert 'リ宠퐱卄.com' correctly", () => {
    expect(IDNA.toUnicode("xn--eek174hoxfpr4k.com")).toBe("リ宠퐱卄.com");
  });

  it("should convert 'ﾯ' correctly", () => {
    expect(IDNA.toUnicode("xn--4ud")).toBe("\u11B5");
  });

  it("should convert '🌹🌹🌹.ws' correctly", () => {
    expect(IDNA.toUnicode("xn--2h8haa.ws")).toBe("🌹🌹🌹.ws");
  });

  it("should handle two adjacent '.'s correctly", () => {
    expect(IDNA.toUnicode("example..host")).toBe("example..host");
  });

  for (const [description, label] of Object.entries({
    "a label too long to decode": "xn--" + "a".repeat(600),
    "a label that overflows the decoder": "xn--" + "9".repeat(20),
    "a label that decodes past U+10FFFF": "xn--99999999999a",
  })) {
    it(`should return the identity conversion for ${description}`, () => {
      expect(IDNA.toUnicode(label)).toBe(label);
      expect(IDNA.toUnicode(`www.${label}.com`)).toBe(`www.${label}.com`);
    });
  }

  it("should convert the other labels when one label can't be decoded", () => {
    const label = "xn--" + "9".repeat(20);
    expect(IDNA.toUnicode(`xn--bcher-kva.${label}.com`)).toBe(`b\u00FCcher.${label}.com`);
  });

  it("leaves malformed A-label in place on to_unicode (toUnicode never-fails)", () => {
    expect(IDNA.toUnicode("xn--google-.example.org")).toBe("xn--google-.example.org");
  });

  it("leaves bare malformed A-label in place on to_unicode", () => {
    expect(IDNA.toUnicode("xn--example-")).toBe("xn--example-");
  });

  for (const [description, label] of Object.entries({
    "a label that decodes to ASCII after its basic code points": "xn--mnchen-3ya-",
    "a label with a decomposed character": "xn--munchen-gie",
    "a label with a compatibility character": "xn--le-1b1n",
    "a label with a fullwidth character": "xn--oo-yka3051x",
    "a label with a fullwidth full stop": "xn--paypalcom-b854c",
    "a label with a halfwidth ideographic full stop": "xn--paypalcom-0w64c",
    "a label with an uppercase non-ASCII character": "xn--Mnchen-psa",
    "a label that decodes to surrogate code points": "xn--8b9bscx9u",
  })) {
    it(`should return the identity conversion for ${description}`, () => {
      expect(IDNA.toUnicode(label)).toBe(label);
      expect(IDNA.toUnicode(`www.${label}.com`)).toBe(`www.${label}.com`);
    });
  }

  it("should convert a label with uppercase ASCII letters", () => {
    expect(IDNA.toUnicode("xn--Mnchen-3ya.de")).toBe("M\u00FCnchen.de");
    expect(IDNA.toUnicode("xn--MNCHEN-3YA.de")).toBe("M\u00FCNCHEN.de");
  });

  for (const [description, label] of Object.entries({
    "a right-to-left override (U+202E)": "xn--mnchen-3ya3005d",
    "a left-to-right mark (U+200E)": "xn--mnchen-3ya7474d",
    "a right-to-left mark (U+200F)": "xn--mnchen-3ya5574d",
    "a left-to-right embedding (U+202A)": "xn--mnchen-3ya1794d",
    "a deprecated format character (U+206A)": "xn--mnchen-3ya3845d",
    "a tag character (U+E0041)": "xn--mnchen-3ya156944e",
    "a language tag (U+E0001)": "xn--mnchen-3ya931944e",
    "a C1 control character (U+0085)": "xn--mnchen-cba46g",
    "a line separator (U+2028)": "xn--mnchen-3ya5594d",
    "an invisible function application (U+2061)": "xn--mnchen-3ya1145d",
    "an interlinear annotation anchor (U+FFF9)": "xn--mnchen-3ya13333c",
    "a musical format character (U+1D173)": "xn--mnchen-3ya93326g",
    "an Arabic end of ayah (U+06DD)": "xn--mnchen-3ya551j",
    "an ogham space mark (U+1680)": "xn--mnchen-3ya9715b",
    "a private use character (U+E000)": "xn--mnchen-3ya15876b",
    "a supplementary private use character (U+F0000)": "xn--mnchen-3ya914379e",
    "a noncharacter (U+FDD0)": "xn--mnchen-3ya70982c",
    "a supplementary noncharacter (U+10FFFF)": "xn--mnchen-3ya789120g",
    "a replacement character (U+FFFD)": "xn--mnchen-3ya36333c",
    "an ideographic description character (U+2FF0)": "xn--mnchen-3ya5727g",
    "a soft hyphen (U+00AD)": "xn--mnchen-cja44d",
    "a zero width space (U+200B)": "xn--mnchen-3ya3274d",
    "a zero width joiner (U+200D)": "xn--mnchen-3ya9374d",
    "a variation selector (U+FE0F)": "xn--mnchen-3ya11492c",
    "a zero width no-break space (U+FEFF)": "xn--mnchen-3ya13313c",
    "a combining grapheme joiner (U+034F)": "xn--mnchen-3ya578b",
    "a Mongolian free variation selector (U+180B)": "xn--mnchen-3ya9338b",
    "a Mongolian todo soft hyphen (U+1806)": "xn--mnchen-3ya9928b",
  })) {
    it(`should return the identity conversion for a label with ${description}`, () => {
      expect(IDNA.toUnicode(label)).toBe(label);
      expect(IDNA.toUnicode(`www.${label}.com`)).toBe(`www.${label}.com`);
    });
  }

  for (const [description, label] of Object.entries({
    "an Arabic letter mark (U+061C)": "xn--mnchen-3ya116h",
    "a left-to-right isolate (U+2066)": "xn--mnchen-3ya1545d",
    "a right-to-left isolate (U+2067)": "xn--mnchen-3ya9545d",
    "a first strong isolate (U+2068)": "xn--mnchen-3ya7645d",
    "a pop directional isolate (U+2069)": "xn--mnchen-3ya5745d",
    "a control character (U+0001)": "xn--mn\u0001chen-n2a",
    "a tab (U+0009)": "xn--mn\tchen-n2a",
    "a line feed (U+000A)": "xn--mn\nchen-n2a",
    "a carriage return (U+000D)": "xn--mn\rchen-n2a",
    "a delete character (U+007F)": "xn--mn\u007Fchen-n2a",
    "an invisible plus (U+2064)": "xn--mnchen-3ya5345d",
    "an Arabic number sign (U+0600)": "xn--mnchen-3ya783h",
    "a Hangul filler (U+115F)": "xn--mnchen-3ya5764a",
    "a shorthand format control (U+1BCA0)": "xn--mnchen-3ya19691g",
    "a reserved default ignorable code point (U+E0002)": "xn--mnchen-3ya741944e",
  })) {
    it(`should return the identity conversion for a label with ${description}`, () => {
      expect(IDNA.toUnicode(label)).toBe(label);
      expect(IDNA.toUnicode(`www.${label}.com`)).toBe(`www.${label}.com`);
    });
  }

  for (const [description, label] of Object.entries({
    "a Latin label with a Syriac sublinear full stop (U+0702)": "xn--paypalcom-gvn",
    "a Latin label that ends with a Hebrew letter": "xn--paypal-g1h",
    "a Latin label that starts with a Hebrew letter": "xn--paypal-90h",
    "a Hebrew label with a Latin letter": "xn--a-zhce",
    "an Arabic label that ends with a digit": "xn--1-ymc",
    "an Arabic label that starts with a digit": "xn--1-zmc",
  })) {
    it(`should return the identity conversion for ${description}`, () => {
      expect(IDNA.toUnicode(label)).toBe(label);
      expect(IDNA.toUnicode(`www.${label}.com`)).toBe(`www.${label}.com`);
    });
  }

  for (const [label, decoded] of Object.entries({
    "xn--1-ymce": "ا1ب",
    "xn--mgbc4o": "ا١ب",
    "xn--9dbne9b": "שלום",
  })) {
    it(`should convert the right-to-left label '${label}' correctly`, () => {
      expect(IDNA.toUnicode(`${label}.example`)).toBe(`${decoded}.example`);
    });
  }

  for (const [description, label] of Object.entries({
    "an ideographic full stop (U+3002)": "xn--paypalcom-bk3h",
    "a fullwidth full stop (U+FF0E)": "xn--paypalcom-b854c",
    "a halfwidth ideographic full stop (U+FF61)": "xn--paypalcom-0w64c",
    "only an ideographic full stop (U+3002)": "xn--r6j",
  })) {
    it(`should return the identity conversion for a label with ${description}`, () => {
      expect(IDNA.toUnicode(label)).toBe(label);
      expect(IDNA.toUnicode(`www.${label}.com`)).toBe(`www.${label}.com`);
    });
  }

  for (const [description, label] of Object.entries({
    "a space (U+0020)": "xn--mn chen-n2a",
    "an exclamation mark (U+0021)": "xn--mn!chen-n2a",
    "a quotation mark (U+0022)": 'xn--mn"chen-n2a',
    "a number sign (U+0023)": "xn--mn#chen-n2a",
    "a dollar sign (U+0024)": "xn--mn$chen-n2a",
    "a percent sign (U+0025)": "xn--mn%chen-n2a",
    "an ampersand (U+0026)": "xn--mn&chen-n2a",
    "an apostrophe (U+0027)": "xn--mn'chen-n2a",
    "a left parenthesis (U+0028)": "xn--mn(chen-n2a",
    "a right parenthesis (U+0029)": "xn--mn)chen-n2a",
    "an asterisk (U+002A)": "xn--mn*chen-n2a",
    "a plus sign (U+002B)": "xn--mn+chen-n2a",
    "a comma (U+002C)": "xn--mn,chen-n2a",
    "a slash (U+002F)": "xn--mn/chen-n2a",
    "a colon (U+003A)": "xn--mn:chen-n2a",
    "a semicolon (U+003B)": "xn--mn;chen-n2a",
    "a less-than sign (U+003C)": "xn--mn<chen-n2a",
    "an equals sign (U+003D)": "xn--mn=chen-n2a",
    "a greater-than sign (U+003E)": "xn--mn>chen-n2a",
    "a question mark (U+003F)": "xn--mn?chen-n2a",
    "an at sign (U+0040)": "xn--mn@chen-n2a",
    "a left square bracket (U+005B)": "xn--mn[chen-n2a",
    "a backslash (U+005C)": "xn--mn\\chen-n2a",
    "a right square bracket (U+005D)": "xn--mn]chen-n2a",
    "a circumflex accent (U+005E)": "xn--mn^chen-n2a",
    "an underscore (U+005F)": "xn--mn_chen-n2a",
    "a grave accent (U+0060)": "xn--mn`chen-n2a",
    "a left curly bracket (U+007B)": "xn--mn{chen-n2a",
    "a vertical line (U+007C)": "xn--mn|chen-n2a",
    "a right curly bracket (U+007D)": "xn--mn}chen-n2a",
    "a tilde (U+007E)": "xn--mn~chen-n2a",
    "a leading hyphen": "xn---mn-ioa",
    "a trailing hyphen": "xn--mn--hoa",
  })) {
    it(`should return the identity conversion for a label with ${description}`, () => {
      expect(IDNA.toUnicode(label)).toBe(label);
      expect(IDNA.toUnicode(`www.${label}.com`)).toBe(`www.${label}.com`);
    });
  }

  for (const [label, decoded] of Object.entries({
    "xn--mgbh0fb": "مثال",
    "xn--4dbrk0ce": "ישראל",
    "xn--n3h": "☃",
  })) {
    it(`should convert '${label}' correctly`, () => {
      expect(IDNA.toUnicode(`${label}.example`)).toBe(`${decoded}.example`);
    });
  }

  for (const [ascii, unicode] of Object.entries({
    "xn--bcher-kva.example.": "bücher.example.",
    "xn--bcher-kva.example..": "bücher.example..",
    "xn--tda.": "ü.",
    ".xn--tda": ".ü",
    "xn--tda..xn--tda": "ü..ü",
    "example.com.": "example.com.",
    ".": ".",
    "..": "..",
    "": "",
  })) {
    it(`should keep the empty labels in ${JSON.stringify(ascii)}`, () => {
      expect(IDNA.toUnicode(ascii)).toBe(unicode);
    });
  }

  for (const host of ["xn--a\0b.example", "xn--caf-dma\0x.example", "a.xn--\0", "\0"]) {
    it(`should keep the label with a NUL in ${JSON.stringify(host)}`, () => {
      expect(IDNA.toUnicode(host)).toBe(host);
    });
  }

  it("should convert the other labels of a host with a NUL", () => {
    expect(IDNA.toUnicode("xn--bcher-kva.a\0b")).toBe("b\u00FCcher.a\0b");
  });

  it("should return any label with a Punycode digit that isn't alphanumeric", () => {
    let seed = 614;
    const random = {
      rand(max?: number): number {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        const f = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        return max === undefined ? f : Math.floor(f * max);
      },
    };
    const ascii = Array.from({ length: 128 }, (_, i) => String.fromCharCode(i)).filter(
      (c) => c !== "." && c !== "-",
    );
    const alphanumeric = [..."abcdefghijklmnopqrstuvwxyz0123456789"];
    const failures: [string, unknown][] = [];
    for (let n = 0; n < 5000; n++) {
      const digits = Array.from({ length: 1 + random.rand(12) }, () =>
        random.rand() < 0.8
          ? alphanumeric[random.rand(alphanumeric.length)]
          : ascii[random.rand(ascii.length)],
      ).join("");
      if (/^[a-zA-Z0-9]*$/.test(digits)) continue;
      const label = `xn--${digits}`;
      let result: unknown;
      try {
        result = IDNA.toUnicode(label);
      } catch (error) {
        result = (error as object).constructor;
      }
      if (result !== label) failures.push([label, result]);
    }
    expect(failures.slice(0, 5)).toEqual([]);
  });
});
