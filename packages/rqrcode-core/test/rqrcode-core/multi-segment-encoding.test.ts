import { describe, expect, it } from "vitest";
import { QRCode, QRCodeArgumentError, QRCodeRunTimeError } from "../../lib/rqrcode-core.js";

type Seg = { data: string; mode: string | null };
const newQRCode = (...args: unknown[]) => new (QRCode as new (...a: unknown[]) => QRCode)(...args);

describe("MultiSegmentEncodingTest", () => {
  it("creates valid qr code with multiple segments", () => {
    const segments: Seg[] = [
      { data: "123456789", mode: "number" },
      { data: "HELLO-WORLD", mode: "alphanumeric" },
      { data: "lower case text", mode: "byte8bit" },
    ];
    const qr = new QRCode(segments);

    expect(qr.isMultiSegment(), "Should be recognized as multi-segment").toBeTruthy();
    expect(qr.modules.length > 0, "Should produce valid QR code").toBeTruthy();
  });

  it("multi segment more efficient than single byte mode", () => {
    const numericData = "1".repeat(100);
    const alphaData = "A".repeat(100);

    const single = numericData + alphaData;
    const qrSingle = new QRCode(single, { level: "l" });

    const segments: Seg[] = [
      { data: numericData, mode: "number" },
      { data: alphaData, mode: "alphanumeric" },
    ];
    const qrMulti = new QRCode(segments, { level: "l" });

    expect(
      qrMulti.version <= qrSingle.version,
      "Multi-segment should be at least as efficient",
    ).toBeTruthy();
  });

  it("same segments produce identical output", () => {
    const segments: Seg[] = [
      { data: "123", mode: "number" },
      { data: "ABC", mode: "alphanumeric" },
      { data: "xyz", mode: "byte8bit" },
    ];

    const qr1 = new QRCode(segments, { size: 5, level: "m" });
    const qr2 = new QRCode(segments, { size: 5, level: "m" });

    expect(qr2.modules, "Same segments should produce identical output").toEqual(qr1.modules);
  });

  it("segment order affects output", () => {
    const segments1: Seg[] = [
      { data: "123", mode: "number" },
      { data: "ABC", mode: "alphanumeric" },
    ];

    const segments2: Seg[] = [
      { data: "ABC", mode: "alphanumeric" },
      { data: "123", mode: "number" },
    ];

    const qr1 = new QRCode(segments1, { size: 3, level: "m" });
    const qr2 = new QRCode(segments2, { size: 3, level: "m" });

    expect(qr2.modules, "Different segment order should produce different output").not.toEqual(
      qr1.modules,
    );
  });

  it("supports all error correction levels", () => {
    const segments: Seg[] = [
      { data: "12345", mode: "number" },
      { data: "ABCDE", mode: "alphanumeric" },
    ];

    for (const level of ["l", "m", "q", "h"]) {
      const qr = new QRCode(segments, { level });
      expect(
        qr.errorCorrectionLevel(),
        `Should use specified error correction level ${level}`,
      ).toEqual(level);
    }
  });

  it("respects forced version", () => {
    const segments: Seg[] = [
      { data: "123", mode: "number" },
      { data: "ABC", mode: "alphanumeric" },
    ];

    const qr = new QRCode(segments, { size: 10 });
    expect(qr.version, "Should respect forced version").toEqual(10);
  });

  it("respects max size constraint", () => {
    const segments: Seg[] = [
      { data: "1".repeat(100), mode: "number" },
      { data: "A".repeat(100), mode: "alphanumeric" },
    ];

    const qr = new QRCode(segments, { level: "l", maxSize: 20 });
    expect(qr.version <= 20, "Should respect max_size").toBeTruthy();
  });

  it("handles large multi segment data", () => {
    const segments: Seg[] = [
      { data: "1".repeat(200), mode: "number" },
      { data: "A".repeat(150), mode: "alphanumeric" },
      { data: "x".repeat(100), mode: "byte8bit" },
    ];
    const qr = new QRCode(segments, { level: "l" });

    expect(qr.version <= 40, "Should fit within maximum version").toBeTruthy();
  });

  it("larger segments require larger version", () => {
    const smallSegments: Seg[] = [
      { data: "123", mode: "number" },
      { data: "ABC", mode: "alphanumeric" },
    ];

    const largeSegments: Seg[] = [
      { data: "1".repeat(300), mode: "number" },
      { data: "A".repeat(200), mode: "alphanumeric" },
    ];

    const qrSmall = new QRCode(smallSegments, { level: "h" });
    const qrLarge = new QRCode(largeSegments, { level: "h" });

    expect(
      qrSmall.version < qrLarge.version,
      "Larger segments should require larger version",
    ).toBeTruthy();
  });

  it("handles empty segments", () => {
    const segments: Seg[] = [
      { data: "", mode: "byte8bit" },
      { data: "HELLO", mode: "alphanumeric" },
      { data: "", mode: "number" },
    ];
    const qr = new QRCode(segments);

    expect(qr.isMultiSegment(), "Should handle empty segments").toBeTruthy();
  });

  it("handles many small segments", () => {
    const segments: Seg[] = Array.from({ length: 10 }, (_, i) => ({
      data: `SEG${i}`,
      mode: "alphanumeric",
    }));
    const qr = new QRCode(segments);

    expect(qr.isMultiSegment(), "Should handle many segments").toBeTruthy();
  });

  it("single segment in array is still multi segment", () => {
    const segments: Seg[] = [{ data: "test", mode: "byte8bit" }];
    const qr = new QRCode(segments);

    expect(
      qr.isMultiSegment(),
      "Single segment in array should be recognized as multi-segment",
    ).toBeTruthy();
  });

  it("handles utf8 characters", () => {
    const segments: Seg[] = [
      { data: "Hello", mode: "byte8bit" },
      { data: "世界", mode: "byte8bit" },
    ];
    const qr = new QRCode(segments);

    expect(qr.modules.length > 0, "Should handle UTF-8 in segments").toBeTruthy();
  });

  it("handles emoji", () => {
    const segments: Seg[] = [
      { data: "Hello", mode: "byte8bit" },
      { data: "👋🌍", mode: "byte8bit" },
      { data: "123", mode: "number" },
    ];

    const qr = new QRCode(segments);
    expect(qr.modules.length > 0, "Should handle emoji in segments").toBeTruthy();
  });

  it("raises error for invalid mode", () => {
    const segments: Seg[] = [{ data: "hello", mode: "alphanumeric" }];

    expect(() => new QRCode(segments)).toThrow(QRCodeArgumentError);
  });

  it("raises error when data too large for max size", () => {
    const segments: Seg[] = [
      { data: "1".repeat(1000), mode: "number" },
      { data: "A".repeat(1000), mode: "alphanumeric" },
    ];

    expect(() => new QRCode(segments, { level: "h", maxSize: 10 })).toThrow(QRCodeRunTimeError);
  });

  it("raises error for missing mode key", () => {
    const invalidSegment = [{ data: "test" }];

    expect(() => newQRCode(invalidSegment)).toThrow(QRCodeArgumentError);
  });

  it("raises error for non hash in array", () => {
    const invalid = ["not a hash", { data: "test", mode: "byte8bit" }];

    expect(() => newQRCode(invalid)).toThrow(QRCodeArgumentError);
  });

  it("url broken into optimized segments", () => {
    const segments: Seg[] = [
      { data: "HTTPS://", mode: "alphanumeric" },
      { data: "example.com", mode: "byte8bit" },
      { data: "/PATH", mode: "alphanumeric" },
    ];

    const qr = new QRCode(segments);
    expect(qr.modules.length > 0, "Should handle URL as segments").toBeTruthy();
  });

  it("structured data like wifi config", () => {
    const segments: Seg[] = [
      { data: "WIFI:", mode: "alphanumeric" },
      { data: "T:WPA;S:", mode: "byte8bit" },
      { data: "MyNetwork", mode: "byte8bit" },
      { data: ";P:", mode: "byte8bit" },
      { data: "password123", mode: "byte8bit" },
      { data: ";;", mode: "byte8bit" },
    ];

    const qr = new QRCode(segments);
    expect(qr.modules.length > 0, "Should handle structured data segments").toBeTruthy();
  });
});
