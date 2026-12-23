import { describe, expect, it } from "vitest";
import { ArgumentError } from "../lib/argument-error.js";
import { Base64 } from "../lib/base64.js";
import { binaryBytes } from "../lib/io.js";

describe("Base64", () => {
  it("encode64 breaks the line after every 60 encoded characters and at the end", () => {
    expect(Base64.encode64("lifo:world")).toBe("bGlmbzp3b3JsZA==\n");
    expect(Base64.encode64("a".repeat(50))).toBe(
      "YWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFh\nYWFhYWE=\n",
    );
  });

  it("decode64 answers the bytes, one code unit per byte", () => {
    expect(Base64.decode64("dXNlcjpwYXNz")).toEqual(binaryBytes("user:pass"));
    expect(Base64.decode64("AH+A/w==")).toEqual(binaryBytes("\x00\x7f\x80\xff"));
    expect(Base64.decode64("w6k=")).toEqual(binaryBytes("\xc3\xa9"));
    expect(Base64.decode64("")).toEqual(binaryBytes(""));
  });

  it("decode64 skips characters outside the alphabet", () => {
    expect(Base64.decode64("dXNl\ncjpw YXNz")).toEqual(binaryBytes("user:pass"));
    expect(Base64.decode64("dXNl\u00e9cjpw\u0141YXNz")).toEqual(binaryBytes("user:pass"));
  });

  it("decode64 stops at padding and keeps a short tail", () => {
    expect(Base64.decode64("dXNlcg==cjpw")).toEqual(binaryBytes("user"));
    expect(Base64.decode64("dXN")).toEqual(binaryBytes("us"));
  });

  it("decode64 round-trips strictEncode64", () => {
    expect(
      Base64.decode64(Base64.strictEncode64(Uint8Array.of(0x80, 0xff, 0x3a, 0x6f, 0x6b))),
    ).toEqual(binaryBytes("\x80\xff:ok"));
  });

  it("strict_decode64 decodes padded input and raises ArgumentError for malformed input", () => {
    expect(Base64.strictDecode64("dXNlcjpwYXNz")).toEqual(binaryBytes("user:pass"));
    expect(Base64.strictDecode64("AH+A/w==")).toEqual(binaryBytes("\x00\x7f\x80\xff"));
    expect(Base64.strictDecode64("w6k=")).toEqual(binaryBytes("\xc3\xa9"));
    expect(Base64.strictDecode64("")).toEqual(binaryBytes(""));
    for (const bad of [
      "=",
      "abc==",
      "a",
      "ab",
      "abc",
      "ab=c",
      "a===",
      "w6l=",
      "AB==",
      "a b=",
      "abc\u00e9",
      "abc\u0141",
    ]) {
      expect(() => Base64.strictDecode64(bad)).toThrow(ArgumentError);
    }
  });

  it("urlsafe_encode64 maps the URL-safe alphabet and drops padding on request", () => {
    expect(Base64.urlsafeEncode64(Uint8Array.of(0xfb, 0xef, 0xbe))).toBe("----");
    expect(Base64.urlsafeEncode64(Uint8Array.of(0xff, 0xff, 0xff))).toBe("____");
    expect(Base64.urlsafeEncode64("*")).toBe("Kg==");
    expect(Base64.urlsafeEncode64("*", { padding: false })).toBe("Kg");
    expect(Base64.urlsafeEncode64("12345", { padding: false })).toBe("MTIzNDU");
    expect(Base64.urlsafeEncode64("123", { padding: false })).toBe("MTIz");
    expect(Base64.urlsafeEncode64("12345")).toBe("MTIzNDU=");
    expect(Base64.urlsafeEncode64(Uint8Array.of(0x00, 0x7f, 0x80, 0xff))).toBe("AH-A_w==");
    expect(Base64.urlsafeEncode64(Uint8Array.of(0x00, 0x7f, 0x80, 0xff), { padding: false })).toBe(
      "AH-A_w",
    );
    expect(
      Base64.urlsafeEncode64(Uint8Array.of(0x80, 0xff, 0xfe, 0xfd, 0xfc), { padding: false }),
    ).toBe("gP_-_fw");
  });

  it("urlsafe_decode64 pads unpadded input and maps the URL-safe alphabet", () => {
    expect(Base64.urlsafeDecode64("AH-A_w")).toEqual(binaryBytes("\x00\x7f\x80\xff"));
    expect(Base64.urlsafeDecode64("AH-A_w==")).toEqual(binaryBytes("\x00\x7f\x80\xff"));
    expect(Base64.urlsafeDecode64("w6k")).toEqual(binaryBytes("\xc3\xa9"));
    for (const bad of ["=", "abc==", "a", "!!!!"]) {
      expect(() => Base64.urlsafeDecode64(bad)).toThrow(ArgumentError);
    }
  });
});
