import { describe, expect, it } from "vitest";
import { QRCode, QRCodeArgumentError, QRCodeRunTimeError } from "../../lib/rqrcode-core.js";

describe("BoundaryTest", () => {
  it("empty string", () => {
    for (const level of ["l", "m", "q", "h"]) {
      const qr = new QRCode("", { level });
      expect(
        qr.version >= 1,
        `Empty string should produce valid QR code at level ${level}`,
      ).toBeTruthy();
      expect(
        qr.modules.length > 0,
        `Empty string should have modules at level ${level}`,
      ).toBeTruthy();
    }
  });

  it("single character", () => {
    const numericQr = new QRCode("0");
    const alphaQr = new QRCode("A");
    const byteQr = new QRCode("a");

    expect(numericQr.version, "Single digit should fit in version 1").toEqual(1);
    expect(alphaQr.version, "Single alpha should fit in version 1").toEqual(1);
    expect(byteQr.version, "Single byte should fit in version 1").toEqual(1);
  });

  it("all numeric digits", () => {
    const qr = new QRCode("0123456789");
    expect(qr.mode(), "All digits should use numeric mode").toEqual("modeNumber");
    expect(qr.modules.length > 0, "Should produce valid QR code").toBeTruthy();
  });

  it("all alphanumeric characters", () => {
    const alphaChars = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";
    const qr = new QRCode(alphaChars);
    expect(qr.mode(), "Valid alphanumeric chars should use alphanumeric mode").toEqual(
      "modeAlphaNumk",
    );
  });

  it("boundary between numeric and alphanumeric", () => {
    expect(new QRCode("123456").mode()).toEqual("modeNumber");

    expect(new QRCode("123456A").mode()).toEqual("modeAlphaNumk");

    expect(new QRCode("123 456").mode()).toEqual("modeAlphaNumk");
  });

  it("boundary between alphanumeric and byte", () => {
    expect(new QRCode("HELLO").mode()).toEqual("modeAlphaNumk");

    expect(new QRCode("Hello").mode()).toEqual("mode8bitByte");

    expect(new QRCode("HELLO-WORLD").mode()).toEqual("modeAlphaNumk");

    expect(new QRCode("HELLO_WORLD").mode()).toEqual("mode8bitByte");
  });

  it("maximum version 40", () => {
    const qr = new QRCode("test", { size: 40 });
    expect(qr.version, "Should support version 40").toEqual(40);
    expect(qr.moduleCount, "Version 40 should be 177x177 (40*4+17)").toEqual(177);
  });

  it("version boundary transitions", () => {
    expect(new QRCode("1".repeat(17), { level: "h" }).version).toEqual(1);
    expect(new QRCode("1".repeat(18), { level: "h" }).version).toEqual(2);

    expect(new QRCode("A".repeat(10), { level: "h" }).version).toEqual(1);
    expect(new QRCode("A".repeat(11), { level: "h" }).version).toEqual(2);

    expect(new QRCode("a".repeat(7), { level: "h" }).version).toEqual(1);
    expect(new QRCode("a".repeat(8), { level: "h" }).version).toEqual(2);
  });

  it("exact capacity for version 1 all levels", () => {
    expect(new QRCode("A".repeat(25), { level: "l" }).version).toEqual(1);

    expect(new QRCode("A".repeat(20), { level: "m" }).version).toEqual(1);

    expect(new QRCode("A".repeat(16), { level: "q" }).version).toEqual(1);

    expect(new QRCode("A".repeat(10), { level: "h" }).version).toEqual(1);
  });

  it("long numeric string", () => {
    const longNumeric = "1".repeat(500);
    const qr = new QRCode(longNumeric, { level: "l" });

    expect(qr.mode(), "Long numeric string should use numeric mode").toEqual("modeNumber");
    expect(qr.version < 15, "500 digits should fit in a reasonably small version").toBeTruthy();
  });

  it("long alphanumeric string", () => {
    const longAlpha = "A".repeat(300);
    const qr = new QRCode(longAlpha, { level: "l" });

    expect(qr.mode(), "Long alphanumeric string should use alphanumeric mode").toEqual(
      "modeAlphaNumk",
    );
    expect(
      qr.version < 20,
      "300 alphanumeric chars should fit in a reasonably small version",
    ).toBeTruthy();
  });

  it("long byte string", () => {
    const longByte = "a".repeat(200);
    const qr = new QRCode(longByte, { level: "l" });

    expect(qr.mode(), "Long byte string should use byte mode").toEqual("mode8bitByte");
    expect(qr.version < 15, "200 bytes should fit in a reasonably small version").toBeTruthy();
  });

  it("very long string automatically selects version", () => {
    const veryLong = "x".repeat(1000);
    const qr = new QRCode(veryLong, { level: "l" });

    expect(qr.version > 1, "Very long string should require version > 1").toBeTruthy();
    expect(qr.version <= 40, "Should not exceed maximum version 40").toBeTruthy();
  });

  it("minimum version parameter", () => {
    const shortData = "hi";
    const qr = new QRCode(shortData);

    expect(qr.version, "Short data should default to version 1").toEqual(1);
  });

  it("forced larger version", () => {
    const shortData = "hi";
    const qr = new QRCode(shortData, { size: 10 });

    expect(qr.version, "Should respect forced larger version").toEqual(10);
    expect(qr.moduleCount, "Version 10 should be 57x57").toEqual(57);
  });

  it("max size parameter", () => {
    const longData = "x".repeat(1000);

    const qrUnlimited = new QRCode(longData, { level: "l" });
    expect(qrUnlimited.version > 10, "Long data should need large version").toBeTruthy();

    const qrLimited = new QRCode(longData, { level: "l", maxSize: 30 });
    expect(qrLimited.version <= 30, "Should respect max_size limit").toBeTruthy();
  });

  it("data too long for max size raises error", () => {
    const veryLongData = "x".repeat(2000);

    expect(() => new QRCode(veryLongData, { level: "h", maxSize: 10 })).toThrow(QRCodeRunTimeError);
  });

  it("zero digit", () => {
    const qr = new QRCode("0");
    expect(qr.mode(), "Single zero should use numeric mode").toEqual("modeNumber");
    expect(qr.modules.length > 0, "Zero should produce valid QR code").toBeTruthy();
  });

  it("large numbers", () => {
    const largeNum = "9".repeat(100);
    const qr = new QRCode(largeNum);

    expect(qr.mode(), "Large numeric string should use numeric mode").toEqual("modeNumber");
    expect(qr.modules.length > 0, "Should produce valid QR code").toBeTruthy();
  });

  it("numeric with leading zeros", () => {
    const qr = new QRCode("00012345");
    expect(qr.mode(), "Numbers with leading zeros should use numeric mode").toEqual("modeNumber");
  });

  it("all zeros", () => {
    const qr = new QRCode("00000000");
    expect(qr.mode(), "All zeros should use numeric mode").toEqual("modeNumber");
    expect(qr.modules.length > 0, "Should produce valid QR code").toBeTruthy();
  });

  it("repeated characters", () => {
    const repeated = "A".repeat(100);
    const qr = new QRCode(repeated);

    expect(qr.modules.length > 0, "Repeated characters should produce valid QR code").toBeTruthy();
    expect(qr.version <= 40, "Should not exceed maximum version").toBeTruthy();
  });

  it("alternating characters", () => {
    const alternating = "AB".repeat(50);
    const qr = new QRCode(alternating);

    expect(
      qr.modules.length > 0,
      "Alternating characters should produce valid QR code",
    ).toBeTruthy();
  });

  it("checked with boundary coordinates", () => {
    const qr = new QRCode("test", { size: 5 });
    const max = qr.moduleCount - 1;

    qr.isChecked(0, 0);
    qr.isChecked(0, max);
    qr.isChecked(max, 0);
    qr.isChecked(max, max);

    expect(() => qr.isChecked(-1, 0)).toThrow(QRCodeRunTimeError);
    expect(() => qr.isChecked(0, -1)).toThrow(QRCodeRunTimeError);
    expect(() => qr.isChecked(qr.moduleCount, 0)).toThrow(QRCodeRunTimeError);
    expect(() => qr.isChecked(0, qr.moduleCount)).toThrow(QRCodeRunTimeError);
  });

  it("url maximum length", () => {
    const baseUrl = "https://example.com/path";

    const qrShort = new QRCode(baseUrl);
    expect(qrShort.modules.length > 0).toBeTruthy();

    const longUrl = baseUrl + "?" + "param=value&".repeat(50);
    const qrLong = new QRCode(longUrl, { level: "l" });
    expect(qrLong.modules.length > 0).toBeTruthy();
    expect(qrLong.version <= 40).toBeTruthy();
  });

  it("mode specification overrides auto detection", () => {
    const qr = new QRCode("12345", { mode: "alphanumeric" });
    expect(qr.mode(), "Should respect forced mode").toEqual("modeAlphaNumk");

    const qr2 = new QRCode("HELLO", { mode: "byte8bit" });
    expect(qr2.mode(), "Should respect forced byte mode").toEqual("mode8bitByte");
  });

  it("invalid mode for data raises error", () => {
    expect(() => new QRCode("hello", { mode: "alphanumeric" })).toThrow(QRCodeArgumentError);
  });

  it("numeric mode with non digits raises error", () => {
    expect(() => new QRCode("123abc", { mode: "number" })).toThrow(QRCodeArgumentError);
  });
});
