import { describe, expect, it } from "vitest";
import { OpenSSL } from "../../lib/openssl.js";

const B = (s: string): Uint8Array => Uint8Array.from(s.match(/../g) ?? [], (h) => parseInt(h, 16));

describe("OpenSSL::TestKDF", () => {
  it("hkdf rfc5869 test case 1", () => {
    const hash = "sha256";
    const ikm = B("0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b");
    const salt = B("000102030405060708090a0b0c");
    const info = B("f0f1f2f3f4f5f6f7f8f9");
    const l = 42;

    const okm = B(
      "3cb25f25faacd57a90434f64d0362f2a" +
        "2d2d0a90cf1a5a4c5db02d56ecc4c5bf" +
        "34007208d5b887185865",
    );
    expect(OpenSSL.KDF.hkdf(ikm, { salt, info, length: l, hash })).toEqual(okm);
  });

  it("hkdf rfc5869 test case 3", () => {
    const hash = "sha256";
    const ikm = B("0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b");
    const salt = B("");
    const info = B("");
    const l = 42;

    const okm = B(
      "8da4e775a563c18f715f802a063c5a31" +
        "b8a11f5c5ee1879ec3454e5f3c738d2d" +
        "9d201395faa4b61a96c8",
    );
    expect(OpenSSL.KDF.hkdf(ikm, { salt, info, length: l, hash })).toEqual(okm);
  });

  it("hkdf rfc5869 test case 4", () => {
    const hash = "sha1";
    const ikm = B("0b0b0b0b0b0b0b0b0b0b0b");
    const salt = B("000102030405060708090a0b0c");
    const info = B("f0f1f2f3f4f5f6f7f8f9");
    const l = 42;

    const okm = B(
      "085a01ea1b10f36933068b56efa5ad81" +
        "a4f14b822f5b091568a9cdd4f155fda2" +
        "c22e422478d305f3f896",
    );
    expect(OpenSSL.KDF.hkdf(ikm, { salt, info, length: l, hash })).toEqual(okm);
  });
});
