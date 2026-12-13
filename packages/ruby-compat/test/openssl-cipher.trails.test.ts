import { describe, expect, it } from "vitest";
import { OpenSSL } from "../lib/openssl.js";

describe("OpenSSL::Cipher#iv_len=", () => {
  it("sets the length random_iv draws and iv= checks", () => {
    const cipher = new OpenSSL.Cipher("aes-256-gcm").encrypt();
    expect(cipher.ivLen).toBe(12);
    cipher.ivLen = 16;
    expect(cipher.ivLen).toBe(16);
    expect(cipher.randomIv()).toHaveLength(16);
    expect(() => (cipher.iv = new Uint8Array(12))).toThrow("iv must be 16 bytes");
  });

  it("refuses a cipher without AEAD and a length below one", () => {
    expect(() => (new OpenSSL.Cipher("aes-256-ctr").ivLen = 12)).toThrow(
      "cipher does not support AEAD",
    );
    expect(() => (new OpenSSL.Cipher("aes-256-gcm").ivLen = 0)).toThrow(
      /^unable to set IV length: invalid iv length$/,
    );
    expect(() => (new OpenSSL.Cipher("aes-256-gcm").ivLen = -1)).toThrow(
      /^unable to set IV length$/,
    );
  });
});
