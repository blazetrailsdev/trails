import { describe, expect, it } from "vitest";

import { Rational, ZeroDivisionError, rational } from "../lib/rational.js";

describe("Rational", () => {
  it("takes a Float on either side, as nurat_s_convert does", () => {
    expect(new Rational(0.5, 86400)).toEqual(new Rational(1, 172800));
    expect(new Rational(1.333, 1).numerator).toBe(6003298303284871n);
    expect(new Rational(1.333, 1).denominator).toBe(4503599627370496n);
    expect(new Rational(1, 0.5)).toEqual(new Rational(2, 1));
  });

  it("raises FloatDomainError for a non-finite Float, as float_decode_internal does", () => {
    expect(() => new Rational(Infinity, 1)).toThrow("Infinity");
    expect(() => new Rational(NaN, 1)).toThrow("NaN");
  });

  it("canonicalizes the sign onto the numerator, as nurat_s_canonicalize_internal does", () => {
    expect(new Rational(3, -4).numerator).toBe(-3n);
    expect(new Rational(3, -4).denominator).toBe(4n);
    expect(new Rational(3, -4).inspect()).toBe("(-3/4)");
    expect(new Rational(-3, -4).inspect()).toBe("(3/4)");
    expect(new Rational(1, -0.5).inspect()).toBe("(-2/1)");
  });
});

describe("Rational#* and Rational#/", () => {
  it("answer lowest terms with the sign on the numerator, as f_muldiv does", () => {
    expect(new Rational(3, 4).mul(-2)).toEqual(new Rational(-3, 2));
    expect(new Rational(3, 4).mul(new Rational(-2, 9))).toEqual(new Rational(-1, 6));
    expect(new Rational(3, 4).mul(0)).toEqual(new Rational(0, 1));
    expect(new Rational(3, 4).quo(-6)).toEqual(new Rational(-1, 8));
    expect(new Rational(-3, 4).quo(new Rational(-9, 2))).toEqual(new Rational(1, 6));
    expect(new Rational(1, 1).quo(new Rational(-2, 3))).toEqual(new Rational(-3, 2));
    expect(new Rational(0, 1).quo(-6)).toEqual(new Rational(0, 1));
    expect(new Rational(1n, 10n ** 30n).mul(10n ** 31n)).toEqual(new Rational(10, 1));
  });

  it("raise ZeroDivisionError on a zero divisor, as rb_rational_div does", () => {
    const error = new ZeroDivisionError("divided by 0");
    expect(() => new Rational(1, 2).quo(0)).toThrow(error);
    expect(() => new Rational(0, 1).quo(0)).toThrow(error);
    expect(() => new Rational(0, 1).quo(new Rational(0, 1))).toThrow(error);
    expect(new Rational(1, 2).quo(2)).toEqual(new Rational(1, 4));
  });
});

describe("Kernel#Rational()", () => {
  it('defaults the denominator to one, as rb_scan_args\'s "11" does', () => {
    expect(rational(6).inspect()).toBe("(6/1)");
  });

  it("keeps a denominator of one a Rational, as nurat_s_convert does", () => {
    expect(rational(6, 1)).toBeInstanceOf(Rational);
    expect(rational(9, 3).inspect()).toBe("(3/1)");
    expect(rational(6, 1)).toEqual(new Rational(6, 1));
  });

  it("raises ZeroDivisionError on a zero denominator, as rb_num_zerodiv does", () => {
    expect(() => rational(1, 0)).toThrow(ZeroDivisionError);
    expect(() => rational(1, 0)).toThrow("divided by 0");
  });

  it("divides rather than pairing when the numerator is a Rational, as nurat_convert does", () => {
    expect(rational(new Rational(999999999, 1000), 1000000).inspect()).toBe(
      "(999999999/1000000000)",
    );
  });

  it("returns a Rational numerator unchanged for an exact-one denominator", () => {
    const r = new Rational(3, 4);
    expect(rational(r)).toBe(r);
    expect(rational(r, 1)).toBe(r);
  });

  it("mod takes a Rational divisor, exactly past 2**53, flooring toward the divisor's sign", () => {
    expect(new Rational(1461369600123456789n, 1_000_000_000n).mod(new Rational(1, 1000))).toEqual(
      new Rational(456789, 1_000_000_000),
    );
    expect(new Rational(-7, 2).mod(new Rational(1, 3))).toEqual(new Rational(1, 6));
    expect(new Rational(7, 2).mod(2)).toEqual(new Rational(3, 2));
  });
});

describe("Kernel#Rational String arm", () => {
  it("parses a String as string_to_r_strict does", () => {
    expect(rational("0.")).toEqual(new Rational(0, 1));
    expect(rational("0.10")).toEqual(new Rational(1, 10));
    expect(rational(" 1_0.5e1 ")).toEqual(new Rational(105, 1));
    expect(rational("1.5/3")).toEqual(new Rational(1, 2));
    expect(rational("-3/4")).toEqual(new Rational(-3, 4));
    expect(rational(1, "2")).toEqual(new Rational(1, 2));
    expect(rational("2/4")).toEqual(new Rational(1, 2));
    expect(rational("1e-99999999999")).toEqual(new Rational(0, 1));
  });

  it("raises FloatDomainError where f_expt10 overflows to a Float", () => {
    expect(() => rational("1e99999999999")).toThrow("Infinity");
    expect(() => rational("1e20000000")).toThrow("Infinity");
    expect(rational("1e-20000000")).toEqual(new Rational(0, 1));
    expect(rational("1e-2")).toEqual(new Rational(1, 100));
    expect(rational("1.5e30").numerator).toBe(15n * 10n ** 29n);
  });

  it("raises ZeroDivisionError for a zero String denominator", () => {
    expect(() => rational(1, "0")).toThrow(ZeroDivisionError);
  });

  it("raises ArgumentError for a String parse_rat rejects", () => {
    for (const s of ["", "1/", "1e", "0x1", "1 /3"]) {
      expect(() => rational(s)).toThrow(`invalid value for convert(): "${s}"`);
    }
  });
});
