import { describe, expect, it } from "vitest";
import { QRCode, QRCodeArgumentError, QRCodeRunTimeError, QRUtil } from "../../lib/rqrcode-core.js";
import {
  MATRIX_10_H,
  MATRIX_1_H,
  MATRIX_1_L,
  MATRIX_1_M,
  MATRIX_1_Q,
  MATRIX_3_H,
  MATRIX_4_H,
  MATRIX_4_L,
  MATRIX_4_M,
  MATRIX_4_Q,
  MATRIX_5_H,
  MATRIX_UTF8_RU_TEST,
} from "./data.js";

const newQRCode = (...args: unknown[]) => new (QRCode as new (...a: unknown[]) => QRCode)(...args);

describe("RQRCodeCore::BaseTest", () => {
  it("qrcode argument error", () => {
    let error: Error | null;
    error = null;
    expect(() => {
      try {
        newQRCode({ size: 1, level: "h" });
      } catch (e) {
        error = e as Error;
        throw e;
      }
    }).toThrow(QRCodeArgumentError);
    expect(error!.message).toEqual("data must be a String, QRSegment, or an Array");

    error = null;
    expect(() => {
      try {
        newQRCode(null);
      } catch (e) {
        error = e as Error;
        throw e;
      }
    }).toThrow(QRCodeArgumentError);
    expect(error!.message).toEqual("data must be a String, QRSegment, or an Array");

    error = null;
    expect(() => {
      try {
        newQRCode({});
      } catch (e) {
        error = e as Error;
        throw e;
      }
    }).toThrow(QRCodeArgumentError);
    expect(error!.message).toEqual("data must be a String, QRSegment, or an Array");

    error = null;
    expect(() => {
      try {
        newQRCode(123);
      } catch (e) {
        error = e as Error;
        throw e;
      }
    }).toThrow(QRCodeArgumentError);
    expect(error!.message).toEqual("data must be a String, QRSegment, or an Array");

    error = null;
    expect(() => {
      try {
        expect(new QRCode("10000000000000000000", { size: 41, level: "h" })).toBeTruthy();
      } catch (e) {
        error = e as Error;
        throw e;
      }
    }).toThrow(QRCodeArgumentError);
    expect(error!.message).toEqual("Given size greater than maximum possible size of 40");

    error = null;
    expect(() => {
      try {
        expect(new QRCode("hello", { size: 1, level: "a" })).toBeTruthy();
      } catch (e) {
        error = e as Error;
        throw e;
      }
    }).toThrow(QRCodeArgumentError);
    expect(error!.message).toEqual("Unknown error correction level `:a`");
  });

  it("qrcode runtime error", () => {
    let error: Error | null;
    error = null;
    expect(() => {
      try {
        new QRCode("duncan").isChecked(0, 999999);
      } catch (e) {
        error = e as Error;
        throw e;
      }
    }).toThrow(QRCodeRunTimeError);
    expect(error!.message).toEqual("Invalid row/column pair: 0, 999999");

    error = null;
    expect(() => {
      try {
        expect(new QRCode("10000000000000000000", { size: 1, level: "h" })).toBeTruthy();
      } catch (e) {
        error = e as Error;
        throw e;
      }
    }).toThrow(QRCodeRunTimeError);
    expect(error!.message).toEqual("code length overflow. (81>72). (Try a larger size!)");

    error = null;
    expect(() => {
      try {
        expect(QRUtil.getMask(9, 1, 2)).toBeTruthy();
      } catch (e) {
        error = e as Error;
        throw e;
      }
    }).toThrow(QRCodeRunTimeError);
    expect(error!.message).toEqual("bad mask_pattern: 9");

    error = null;
    expect(() => {
      try {
        expect(QRUtil.getLengthInBits("duncan" as unknown as number, 1)).toBeTruthy();
      } catch (e) {
        error = e as Error;
        throw e;
      }
    }).toThrow(QRCodeRunTimeError);
    expect(error!.message).toEqual("Unknown mode: duncan");

    error = null;
    expect(() => {
      try {
        expect(QRUtil.getLengthInBits(1 << 0, 41)).toBeTruthy();
      } catch (e) {
        error = e as Error;
        throw e;
      }
    }).toThrow(QRCodeRunTimeError);
    expect(error!.message).toEqual("Unknown version: 41");
  });

  it("H ", () => {
    let qr = new QRCode("duncan", { size: 1 });

    expect(qr.modules.length).toEqual(21);
    expect(qr.modules).toEqual(MATRIX_1_H);

    qr = new QRCode("duncan", { size: 1 });
    expect(qr.modules).toEqual(MATRIX_1_H);
    qr = new QRCode("duncan", { size: 1, level: "l" });
    expect(qr.modules).toEqual(MATRIX_1_L);
    qr = new QRCode("duncan", { size: 1, level: "m" });
    expect(qr.modules).toEqual(MATRIX_1_M);
    qr = new QRCode("duncan", { size: 1, level: "q" });
    expect(qr.modules).toEqual(MATRIX_1_Q);
  });

  it("3 H ", () => {
    const qr = new QRCode("duncan", { size: 3 });

    expect(qr.modules.length).toEqual(29);
    expect(qr.modules).toEqual(MATRIX_3_H);
  });

  it("5 H ", () => {
    const qr = new QRCode("duncan", { size: 5 });

    expect(qr.modules.length).toEqual(37);
    expect(qr.modules).toEqual(MATRIX_5_H);
  });

  it("10 H ", () => {
    const qr = new QRCode("duncan", { size: 10 });

    expect(qr.modules.length).toEqual(57);
    expect(qr.modules).toEqual(MATRIX_10_H);
  });

  it("4 H ", () => {
    let qr = new QRCode("www.bbc.co.uk/programmes/b0090blw", { level: "l", size: 4 });
    expect(qr.modules).toEqual(MATRIX_4_L);
    qr = new QRCode("www.bbc.co.uk/programmes/b0090blw", { level: "m", size: 4 });
    expect(qr.modules).toEqual(MATRIX_4_M);
    qr = new QRCode("www.bbc.co.uk/programmes/b0090blw", { level: "q", size: 4 });
    expect(qr.modules).toEqual(MATRIX_4_Q);

    qr = new QRCode("www.bbc.co.uk/programmes/b0090blw");
    expect(qr.modules.length).toEqual(33);
    expect(qr.modules).toEqual(MATRIX_4_H);
  });

  it("to s", () => {
    const qr = new QRCode("duncan", { size: 1 });
    expect(qr.toString().slice(0, 22)).toEqual("xxxxxxx xx x  xxxxxxx\n");
    expect(qr.toString({ dark: "q", light: "n" }).slice(0, 22)).toEqual("qqqqqqqnqqnqnnqqqqqqq\n");
    expect(qr.toString({ dark: "@" }).slice(0, 22)).toEqual("@@@@@@@ @@ @  @@@@@@@\n");
  });

  it("auto alphanumeric", () => {
    expect(new QRCode("1234567890", { size: 1, level: "h" })).toBeTruthy();

    const qr = new QRCode("DUNCAN", { size: 1, level: "h" });
    expect(qr.toString().slice(0, 22)).toEqual("xxxxxxx xxx   xxxxxxx\n");
  });

  it("manual alphanumeric", () => {
    expect(new QRCode("DUNCAN", { mode: "alphanumeric" }).mode()).toEqual("modeAlphaNumk");

    expect(() => new QRCode("Duncan", { mode: "alphanumeric" })).toThrow(QRCodeArgumentError);
  });

  it("auto numeric", () => {
    const digits = new QRCode("1".repeat(17));
    expect(digits.version).toEqual(1);
    expect(digits.mode()).toEqual("modeNumber");
    expect(digits.errorCorrectionLevel()).toEqual("h");
    const alpha = new QRCode("X".repeat(10));
    expect(alpha.version).toEqual(1);
    expect(alpha.mode()).toEqual("modeAlphaNumk");
    expect(alpha.errorCorrectionLevel()).toEqual("h");
    const binary = new QRCode("x".repeat(7));
    expect(binary.version).toEqual(1);
    expect(binary.mode()).toEqual("mode8bitByte");
    expect(binary.errorCorrectionLevel()).toEqual("h");
  });

  it("numeric 2 M", () => {
    const data = "279042272585972554922067893753871413584876543211601021503002";

    const qr = new QRCode(data, { size: 2, level: "m", mode: "number" });
    expect(qr.toString().slice(0, 26)).toEqual("xxxxxxx   x x x   xxxxxxx\n");
  });

  it("rszf error not thrown", () => {
    expect(new QRCode("2 1058 657682")).toBeTruthy();
    expect(new QRCode("40952", { size: 1, level: "h" })).toBeTruthy();
    expect(new QRCode("40932", { size: 1, level: "h" })).toBeTruthy();
    expect(new QRCode("", { size: 1, level: "h" })).toBeTruthy();
    expect(new QRCode("0", { size: 1, level: "h" })).toBeTruthy();
  });

  it("exceed max size", () => {
    expect(() => new QRCode("duncan", { size: 41 })).toThrow(QRCodeArgumentError);
  });

  it("error correction level", () => {
    expect(new QRCode("a", { level: "h" }).errorCorrectionLevel()).toEqual("h");
  });

  it("version table", () => {
    expect(new QRCode("1".repeat(289), { level: "h", mode: "number" }).version).toEqual(11);
    expect(new QRCode("A".repeat(175), { level: "h", mode: "alphanumeric" }).version).toEqual(11);
    expect(new QRCode("a".repeat(383), { level: "h", mode: "byte8bit" }).version).toEqual(21);
  });

  it("levels", () => {
    expect(new QRCode("duncan", { level: "l" })).toBeTruthy();
    expect(new QRCode("duncan", { level: "m" })).toBeTruthy();
    expect(new QRCode("duncan", { level: "q" })).toBeTruthy();
    expect(new QRCode("duncan", { level: "h" })).toBeTruthy();

    for (const ltr of "a b c d e f g i j k n o p r s t u v w x y z".split(" ")) {
      expect(() => new QRCode("duncan", { level: ltr })).toThrow(QRCodeArgumentError);
    }
  });

  it("utf8", () => {
    const qr = new QRCode("тест");
    expect(qr.modules).toEqual(MATRIX_UTF8_RU_TEST);
  });

  it("large integer", () => {
    try {
      new QRCode((1n << 64n).toString(), { mode: "number" });
      new QRCode(((1n << 64n) + 1n).toString(), { mode: "number" });
    } catch (e) {
      // eslint-disable-next-line vitest/no-conditional-expect -- mirrors the test's method-level `rescue => e; flunk(e)` (rqrcode_test.rb:210)
      expect.unreachable(String(e));
    }
  });
});
