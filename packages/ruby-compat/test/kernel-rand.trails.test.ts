import { describe, expect, it } from "vitest";

import { BigDecimal } from "../lib/big-decimal.js";
import { Complex } from "../lib/complex.js";
import { Errno } from "../lib/errno.js";
import { FloatDomainError } from "../lib/float-domain-error.js";
import { Kernel } from "../lib/index.js";
import { rbToInt } from "../lib/kernel-integer.js";
import { kernelRand, kernelSrand } from "../lib/kernel-rand.js";
import { rbDbl2num } from "../lib/numeric.js";
import { Range } from "../lib/range.js";
import { Rational } from "../lib/rational.js";
import { rbEqual } from "../lib/rb-equal.js";
import { TypeError } from "../lib/type-error.js";

describe("Kernel.rand", () => {
  it("answers a Float in [0, 1) with no argument or a zero max", () => {
    for (const value of [kernelRand(), kernelRand(null), kernelRand(0), kernelRand(0n)]) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
      expect(Number.isInteger(value)).toBe(false);
    }
  });

  it("answers an Integer in 0...max for a positive Integer max", () => {
    for (let i = 0; i < 200; i++) {
      const value = kernelRand(10) as number;
      expect(Number.isInteger(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(10);
    }
  });

  it("draws over the magnitude of a negative max", () => {
    for (let i = 0; i < 200; i++) {
      const value = kernelRand(-10) as number;
      expect(Number.isInteger(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(10);
    }
  });

  it("converts max with rb_to_int", () => {
    expect(Number.isInteger(kernelRand(2.5))).toBe(true);
    expect(kernelRand(1.7)).toBe(0);
    expect(kernelRand(0.5)).toBeLessThan(1);
    expect(kernelRand({ toInt: () => 1 })).toBe(0);
    for (const max of ["5", {}, [], true, false]) {
      expect(() => kernelRand(max)).toThrow(TypeError);
    }
    expect(() => kernelRand("5")).toThrow("no implicit conversion of String into Integer");
    for (const max of [Infinity, NaN]) expect(() => kernelRand(max)).toThrow(FloatDomainError);
  });

  it("converts any Numeric through Numeric#to_int", () => {
    expect(kernelRand(new Rational(3, 2))).toBe(0);
    expect(kernelRand(new BigDecimal("1.5"))).toBe(0);
    expect(kernelRand(new Complex(1, 0))).toBe(0);
    expect(() => kernelRand(new Complex(1, 1))).toThrow("can't convert 1+1i into Integer");
    expect(() => rbToInt(null)).toThrow("no implicit conversion of nil into Integer");
    expect(() => rbToInt({ toInt: () => null })).toThrow("#to_int gives NilClass)");
  });

  it("draws from a Range what ruby 3.3.11 does", () => {
    const float = (n: number) => rbDbl2num(n);
    const draw = (range: unknown) => {
      kernelSrand(42);
      return Array.from({ length: 4 }, () => (kernelRand(range) as number).valueOf());
    };
    expect(draw(new Range(1, 10))).toEqual([7, 4, 8, 5]);
    expect(draw(new Range(1, 10, true))).toEqual([7, 4, 8, 5]);
    expect(draw(new Range(float(1), float(2)))).toEqual([
      1.3745401144950984, 1.950714311605188, 1.731993938512097, 1.5986584864083795,
    ]);
    expect(draw(new Range(float(1), float(2), true))).toEqual([
      1.3745401188473625, 1.9507143064099162, 1.731993941811405, 1.5986584841970366,
    ]);
    expect(draw(new Range(1n << 70n, 1n << 71n))).toEqual([
      2138913152069992289550n,
      2298406207319102772838n,
      1616873507499595335317n,
      2157713991275874937175n,
    ]);
    expect(draw(new Range(1n << 62n, (1n << 62n) + 5n))).toEqual([
      4611686018427387907n,
      4611686018427387908n,
      4611686018427387906n,
      4611686018427387908n,
    ]);
    expect(draw(new Range(float(-Number.MAX_VALUE), float(Number.MAX_VALUE)))).toEqual([
      -4.510767497455475e307, 1.6204920475136814e308, 8.341078211857337e307, 3.5471536742450176e307,
    ]);
    kernelSrand(42);
    expect(String(kernelRand(new Range<unknown>(new Rational(1, 2), 3)))).toBe("5/2");
    kernelSrand(42);
    const decimal = kernelRand(new Range<unknown>(new BigDecimal("1"), 3));
    expect(rbEqual(decimal, 3)).toBe(true);
  });

  it("answers nil for an empty Range and raises for one it cannot measure", () => {
    expect(kernelRand(new Range(5, 5))).toBe(5);
    expect(kernelRand(new Range(5, 1))).toBeNull();
    expect(kernelRand(new Range(rbDbl2num(2), rbDbl2num(2), true))).toBeNull();
    for (const range of [
      new Range(1, null),
      new Range(null, 1),
      new Range(rbDbl2num(0), Infinity),
    ]) {
      expect(() => kernelRand(range)).toThrow(Errno.EDOM);
    }
    expect(() => kernelRand(new Range("a", "b"))).toThrow(
      "no implicit conversion of Range into Integer",
    );
  });

  it("answers a BigInt when max is a BigInt, staying below the limit", () => {
    const limit = (1n << 128n) - 1n;
    for (let i = 0; i < 50; i++) {
      const value = kernelRand(limit) as bigint;
      expect(typeof value).toBe("bigint");
      expect(value).toBeGreaterThanOrEqual(0n);
      expect(value).toBeLessThan(limit);
    }
  });
});

describe("Kernel module rand", () => {
  it("Kernel.rand is rb_f_rand", () => {
    const value = Kernel.rand(10) as number;
    expect(Number.isInteger(value)).toBe(true);
    expect(value).toBeGreaterThanOrEqual(0);
    expect(value).toBeLessThan(10);
    expect(Kernel.rand()).toBeLessThan(1);
  });

  it("a stub of Kernel.rand replaces it for its callers", () => {
    const original = Object.getOwnPropertyDescriptor(Kernel, "rand")!;
    Object.defineProperty(Kernel, "rand", {
      configurable: true,
      writable: true,
      value: () => 0.25,
    });
    try {
      expect(Kernel.rand()).toBe(0.25);
    } finally {
      Object.defineProperty(Kernel, "rand", original);
    }
    expect(Kernel.rand()).not.toBe(0.25);
  });

  it("reproduces MRI's MT19937 sequence after srand", () => {
    kernelSrand(1234);
    expect([kernelRand(), kernelRand(), kernelRand(10), kernelRand(1000)]).toEqual([
      0.1915194503788923, 0.6221087710398319, 4, 664,
    ]);
    expect(kernelRand(2n ** 40n)).toBe(1072796827279n);
    expect(kernelRand(2n ** 70n)).toBe(908918905716530488553n);
    expect(kernelSrand(5)).toBe(1234n);
    for (const [seed, value] of [
      [2n ** 32n, 15576833789872009150n],
      [2n ** 100n + 7n, 7674613204002597521n],
      [-99n, 12401350425397713955n],
    ]) {
      kernelSrand(seed);
      expect(kernelRand(2n ** 64n)).toBe(value);
    }
  });
});
