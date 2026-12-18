import { describe, expect, it } from "vitest";
import { QRCode } from "../../lib/rqrcode-core.js";

describe("CharacterEncodingTest", () => {
  it("printable ascii uses byte mode", () => {
    const asciiString = Array.from({ length: 126 - 32 + 1 }, (_, i) =>
      String.fromCharCode(32 + i),
    ).join("");
    const qr = new QRCode(asciiString);

    expect(qr.mode()).toEqual("mode8bitByte");
  });

  it("control characters", () => {
    for (const input of [
      "line1\nline2",
      "line1\r\nline2",
      "line1\rline2",
      "field1\tfield2",
      "before\x00after",
      "test\x07data",
      "test\x1Bdata",
    ]) {
      const qr = new QRCode(input);
      expect(qr.modules).not.toBeNull();
    }
  });

  it("utf8 multibyte characters", () => {
    const samples = [
      "Café résumé naïve",
      "Привет мир",
      "你好世界",
      "こんにちは",
      "مرحبا بالعالم",
      "שלום עולם",
      "∑∫∂√∞≈≠±×÷",
      "$ € £ ¥ ₹ ₽",
      "Hello 👋 World 🌍",
      "Hello مرحبا 你好",
    ];

    for (const text of samples) {
      const qr = new QRCode(text);
      expect(qr.modules).not.toBeNull();
    }
  });

  it("complex emoji sequences", () => {
    for (const emoji of ["👋🏻👋🏾", "👨‍👩‍👧‍👦", "🏴󠁧󠁢󠁥󠁮󠁧󠁿"]) {
      const qr = new QRCode(emoji);
      expect(qr.modules).not.toBeNull();
    }
  });

  it("zero width and combining characters", () => {
    for (const text of ["test‍joiner", "test‌non-joiner", "test​space", "é"]) {
      const qr = new QRCode(text);
      expect(qr.modules).not.toBeNull();
    }
  });

  it("long utf8 string fits within max version", () => {
    const longUtf8 = "こんにちは世界".repeat(20);
    const qr = new QRCode(longUtf8, { level: "l" });

    expect(qr.version <= 40).toBeTruthy();
  });

  it("binary data non utf8", () => {
    const binary = "\xFF\xFE\xFD\xFC\xFB";

    const qr = new QRCode(binary);
    expect(qr.modules).not.toBeNull();
  });

  it("special unicode areas", () => {
    for (const text of ["﻿Hello World", "", "𐐀𐐁𐐂"]) {
      const qr = new QRCode(text);
      expect(qr.modules).not.toBeNull();
    }
  });

  // PERMANENT-SKIP: docs/porting/strings.md, "A String has no encoding tag either".
  it.skip("output maintains utf8 encoding", () => {
    const qr = new QRCode("Hello 世界");
    qr.toString();
  });
});
