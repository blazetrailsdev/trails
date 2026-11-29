import { describe, expect, it } from "vitest";
import { ArgumentError } from "../../lib/argument-error.js";
import { OpenSSL } from "../../lib/openssl.js";

const bin = (s: string): Uint8Array => Uint8Array.from(s, (c) => c.charCodeAt(0));

describe("OpenSSL::TestBN", () => {
  const e1 = new OpenSSL.BN(999);
  const e2 = new OpenSSL.BN(-999);
  const e3 = new OpenSSL.BN(2n ** 107n - 1n);
  const e4 = new OpenSSL.BN(-(2n ** 107n - 1n));

  it("new", () => {
    expect(() => new OpenSSL.BN()).toThrow(ArgumentError);
    expect(() => new OpenSSL.BN(null)).toThrow(ArgumentError);
    expect(() => new OpenSSL.BN(null, 2)).toThrow(ArgumentError);

    expect(new OpenSSL.BN("999").equals(e1)).toBe(true);
    expect(new OpenSSL.BN("999", 10).equals(e1)).toBe(true);
    expect(new OpenSSL.BN(bin("\x03\xE7"), 2).equals(e1)).toBe(true);
    expect(new OpenSSL.BN(bin("\x00\x00\x00\x02\x03\xE7"), 0).equals(e1)).toBe(true);
    expect(new OpenSSL.BN("-999").equals(e2)).toBe(true);
    expect(new OpenSSL.BN("-999", 10).equals(e2)).toBe(true);
    expect(new OpenSSL.BN(bin("\x00\x00\x00\x02\x83\xE7"), 0).equals(e2)).toBe(true);
    expect(new OpenSSL.BN((2n ** 107n - 1n).toString()).equals(e3)).toBe(true);
    expect(new OpenSSL.BN((2n ** 107n - 1n).toString(), 10).equals(e3)).toBe(true);
    expect(
      new OpenSSL.BN(bin("\x07\xFF\xFF\xFF\xFF\xFF\xFF\xFF\xFF\xFF\xFF\xFF\xFF\xFF"), 2).equals(e3),
    ).toBe(true);
    expect(new OpenSSL.BN("-" + (2n ** 107n - 1n).toString()).equals(e4)).toBe(true);

    const e1copy = new OpenSSL.BN(e1);
    expect(e1copy.equals(e1)).toBe(true);

    expect(new OpenSSL.BN(999).equals(e1)).toBe(true);
  });

  it("to str", () => {
    expect(e1.toS()).toBe("999");
    expect(e1.toS(10)).toBe("999");
    expect(e1.toS(2)).toEqual(bin("\x03\xE7"));
    expect(e1.toS(0)).toEqual(bin("\x00\x00\x00\x02\x03\xE7"));
    expect(e1.toS(16)).toBe("03E7");
    expect(e2.toS()).toBe("-999");
    expect(e2.toS(0)).toEqual(bin("\x00\x00\x00\x02\x83\xE7"));
    expect(e2.toS(16)).toBe("-03E7");
  });

  it("to int", () => {
    expect(e1.toI()).toBe(999n);
    expect(e3.toI()).toBe(2n ** 107n - 1n);
  });
});
