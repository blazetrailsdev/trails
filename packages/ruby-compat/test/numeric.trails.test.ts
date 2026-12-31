import { b } from "../lib/string/b.js";
import { describe, it, expect } from "vitest";
import { BigDecimal } from "../lib/big-decimal.js";
import { Complex } from "../lib/complex.js";
import { FloatDomainError } from "../lib/float-domain-error.js";
import { NoMethodError } from "../lib/no-method-error.js";
import { NameError } from "../lib/name-error.js";
import { RangeError } from "../lib/range-error.js";
import { TypeError } from "../lib/type-error.js";
import { ArgumentError } from "../lib/argument-error.js";
import {
  intDigits,
  MathDomainError,
  intXor,
  anybits,
  fixDiv,
  fixMod,
  isFinite,
  isNan,
  isReal,
  num2uint,
  num2ulong,
  numStep,
  numericAbs,
  numericDiv,
  numericMinus,
  numericFloor,
  numericModulo,
  numericMul,
  numericPlus,
  numericPow,
  numericUminus,
  rbDbl2num,
  rbFloatTypeP,
  round,
  toF,
  toI,
} from "../lib/numeric.js";
import { Rational, ZeroDivisionError } from "../lib/rational.js";

describe("Float#round", () => {
  it("rounds to the given number of digits", () => {
    expect(round(1.25, 1)).toBe(1.3);
    expect(round(0, 1)).toBe(0);
  });

  it("rounds half away from zero, where Math.round rounds up", () => {
    expect(round(-0.5)).toBe(-1);
    expect(Math.round(-0.5)).toBe(-0);
  });

  it("rounds to an integer with no argument", () => {
    expect(round(10.4)).toBe(10);
    expect(round(10.5)).toBe(11);
  });
});

describe("anybits", () => {
  it("returns true if and only if any of the bits of the argument are set in the receiver", () => {
    expect(anybits(42, 42)).toBe(true);
    expect(anybits(0b1010_1010, 0b1000_0010)).toBe(true);
    expect(anybits(0b1010_1010, 0b1000_0001)).toBe(true);
    expect(anybits(0b1000_0010, 0b0010_1100)).toBe(false);
  });

  it("reads bits past the 32-bit window JS `&` truncates to", () => {
    expect(anybits(2 ** 40, 2 ** 40)).toBe(true);
    expect(anybits(2 ** 40, 2 ** 41)).toBe(false);
    expect(anybits(1n << 200n, 1n << 200n)).toBe(true);
  });

  it("handles negative values using two's complement notation", () => {
    expect(anybits(~42, 42)).toBe(false);
    expect(anybits(-42, -42)).toBe(true);
    expect(anybits(~0b100, ~0b1)).toBe(true);
  });
});

describe("Float#round past the double's own digits", () => {
  it("answers the receiver once ndigits overflows it, and zero once it underflows", () => {
    expect(round(1.5, 400)).toBe(1.5);
    expect(round(1.0e-320, 3)).toEqual(new Number(0));
  });

  it("rounds the exact Rational past 14 digits, and half up below them", () => {
    expect(round(0.1, 16)).toBe(0.1);
    expect(round(0.1234567890123449, 15)).toBe(0.123456789012345);
    expect(round(1.005, 2)).toBe(1.01);
    expect(round(-2.675, 2)).toBe(-2.68);
  });

  it("rounds the truncated Integer for a negative ndigits", () => {
    expect(round(15.5, -1)).toBe(20);
    expect(round(-15.5, -1)).toBe(-20);
    expect(round(14.9, -1)).toBe(10);
    expect(round(1234.5, -400)).toBe(0);
    expect(Object.is(round(-0, -1), 0)).toBe(true);
    expect(Object.is(round(-0, 1), -0)).toBe(true);
  });
});

describe("Numeric#*", () => {
  it("multiplies across the Integer, Float and Rational seats", () => {
    expect(numericMul(3, 4)).toBe(12);
    expect(numericMul(0.5, 3)).toBe(1.5);
    expect(numericMul(new Rational(1, 4), 1_000_000)).toEqual(new Rational(250_000, 1));
    expect(numericMul(2n ** 60n, 4)).toBe(2n ** 62n);
    expect(toI(numericMul(0.5, 1_000_000))).toBe(500000);
    expect(() => numericMul(1, "a")).toThrow("String can't be coerced into Integer");
  });
});

describe("Numeric#-", () => {
  it("subtracts across the Integer, Float and Rational seats", () => {
    expect(numericMinus(9, 3)).toBe(6);
    expect(numericMinus(9, 3.5)).toBe(5.5);
    expect(numericMinus(2n ** 60n, 1)).toBe(2n ** 60n - 1n);
    expect(numericMinus(7, new Rational(1, 2))).toEqual(new Rational(13, 2));
    expect(numericMinus(123456789, 127960.2534332159)).toBe(123328828.74656679);
    expect(() => numericMinus(1, "a")).toThrow("String can't be coerced into Integer");
  });
});

describe("Numeric#/", () => {
  it("floors two Integers and divides as doubles once a Float is involved", () => {
    expect(numericDiv(7, 2)).toBe(3);
    expect(numericDiv(-7, 2)).toBe(-4);
    expect(numericDiv(2n ** 64n, 2)).toBe(2n ** 63n);
    expect(numericDiv(7, 2.0 + 0.5)).toBe(2.8);
    expect(() => numericDiv(1, 0)).toThrow(ZeroDivisionError);
  });
});

describe("Numeric#-@ and #abs", () => {
  it("keeps a whole Float a Float", () => {
    expect(numericUminus(5)).toBe(-5);
    expect(numericUminus(0)).toBe(0);
    expect(numericUminus(2n ** 60n)).toBe(-(2n ** 60n));
    expect(rbFloatTypeP(numericUminus(toF(5)))).toBe(true);
    expect(numericAbs(-5)).toBe(5);
    expect(rbFloatTypeP(numericAbs(numericUminus(toF(5))))).toBe(true);
    expect(Number(numericAbs(toF(-5)))).toBe(5);
    expect(() => numericAbs("a")).toThrow(NoMethodError);
  });
});

describe("Numeric#%", () => {
  it("numericFloor answers the greatest Integer not above the receiver", () => {
    expect([1.5, -1.5, 1e-7, -0.5, 7].map((n) => numericFloor(n))).toEqual([1, -2, 0, -1, 7]);
    expect(numericFloor(toF(1e20))).toBe(100000000000000000000n);
    expect(numericFloor(new Rational(-3, 2))).toBe(-2);
    expect(numericFloor(new BigDecimal("-1.5"))).toBe(-2);
    expect(numericFloor(new BigDecimal("1.5"))).toBe(1);
    expect(() => numericFloor(NaN)).toThrow(FloatDomainError);
    expect(() => numericFloor("1")).toThrow(NoMethodError);
  });

  it("takes the divisor's sign across the Integer, Float and Rational seats", () => {
    expect(numericModulo(-7, 3)).toBe(2);
    expect(numericModulo(-7, 2.5)).toBe(0.5);
    expect(numericModulo(123456789, new Rational(1, 1000))).toEqual(new Rational(0, 1));
    expect(numericModulo(5.5, new Rational(1, 3))).toBe(0.16666666666666696);
    expect(() => numericModulo(5, 0)).toThrow("divided by 0");
    expect(() => numericModulo(5.5, 0)).toThrow("divided by 0");
  });

  it("answers a BigDecimal when either side is one", () => {
    const rows: [unknown, unknown, string][] = [
      [new BigDecimal("1.21"), 1, "0.21e0"],
      [new BigDecimal("-1.5"), 1, "0.5e0"],
      [new BigDecimal("21"), 10, "0.1e1"],
      [21, new BigDecimal("10"), "0.1e1"],
      [1.21, new BigDecimal("1"), "0.21e0"],
      [new Rational(1, 4), new BigDecimal("0.2"), "0.5e-1"],
      [new BigDecimal("-21"), 10, "0.9e1"],
      [new BigDecimal("5.5"), -2, "-0.5e0"],
      [new BigDecimal("1.21"), 0.5, "0.21e0"],
      [new BigDecimal("5"), new BigDecimal("Infinity"), "0.5e1"],
      [new BigDecimal("NaN"), 1, "NaN"],
      [new BigDecimal("Infinity"), 1, "NaN"],
      [new BigDecimal("0"), 3, "0.0"],
      [new BigDecimal("1e-7"), 1, "0.1e-6"],
      [new BigDecimal("-6"), 3, "0.0"],
      [10n ** 30n, new BigDecimal("7"), "0.1e1"],
    ];
    expect(rows.map(([x, y]) => String(numericModulo(x, y)))).toEqual(rows.map((row) => row[2]));
    for (const zero of [0, 0.0, new BigDecimal("0")]) {
      expect(() => numericModulo(new BigDecimal("1"), zero)).toThrow(ZeroDivisionError);
    }
    expect(() => numericModulo(new BigDecimal("1"), "1")).toThrow(
      "String can't be coerced into BigDecimal",
    );
  });
});

describe("Numeric#**", () => {
  it("answers an Integer, a Rational for a negative Integer exponent, else a Float", () => {
    expect(numericPow(10, 9)).toBe(1_000_000_000);
    expect(numericPow(10, 30)).toBe(10n ** 30n);
    expect(numericPow(10, -1)).toEqual(new Rational(1, 10));
    expect(numericPow(10, 5.5)).toBe(316227.7660168379);
    expect(numericPow(0.5, 2)).toBe(0.25);
    expect(numericPow(1, -2)).toBe(1);
    expect(numericPow(10, new Rational(3, 1))).toEqual(new Rational(1000, 1));
    expect(numericPow(10, new Rational(-2, 1))).toEqual(new Rational(1, 100));
    expect(numericPow(10, new Rational(1, 2))).toBe(3.1622776601683795);
    expect(numericPow(2.5, new Rational(3, 1))).toBe(15.625);
    expect(numericPow(new Rational(2, 3), -2)).toEqual(new Rational(9, 4));
    expect(numericPow(new Rational(0, 1), new Rational(0, 1))).toEqual(new Rational(1, 1));
    expect(numericPow(0, new Rational(0, 1))).toEqual(new Rational(1, 1));
    expect(numericPow(new Rational(0, 1), 0)).toEqual(new Rational(1, 1));
    expect(numericPow(new Rational(-1, 1), 3)).toEqual(new Rational(-1, 1));
    expect(numericPow(new Rational(1, 4), 0.5)).toBe(0.5);
    expect(() => numericPow(0, new Rational(-2, 1))).toThrow("divided by 0");
    expect(Number(numericPow(1, NaN))).toBe(1);
    expect(Number(numericPow(new Number(1), NaN))).toBe(1);
    expect(Number(numericPow(2, new Number(0)))).toBe(1);
    expect(numericPow(0, -0.5)).toBe(Infinity);
    const parts = (c: unknown): number[] => [
      Number((c as Complex).real),
      Number((c as Complex).imaginary),
    ];
    expect(parts(numericPow(-8, 0.5))).toEqual([0, 2.8284271247461903]);
    expect(parts(numericPow(-8.5, 0.5))).toEqual([0, 2.9154759474226504]);
    expect(parts(numericPow(-8, 1.5))).toEqual([0, -22.627416997969522]);
    const [real, imag] = parts(numericPow(-8, 0.25));
    expect(real).toBeCloseTo(1.189207115002721, 12);
    expect(imag).toBeCloseTo(1.1892071150027208, 12);
  });
});

describe("#to_f", () => {
  it("dispatches on the receiver the way a Ruby send does", () => {
    expect(toF(null).valueOf()).toBe(0);
    expect(toF(1.5)).toBe(1.5);
    expect(toF("12.5abc")).toBe(12.5);
    expect(toF("abc").valueOf()).toBe(0);
    expect(toF(b("12.5abc"))).toBe(12.5);
    expect(toI(b("12abc"))).toBe(12);
    expect(toI(new Uint8Array([0xff]))).toBe(0);
    expect(toF({ toF: () => 2.5 })).toBe(2.5);
  });

  it("seats a whole-valued answer as a Float", () => {
    expect(toF(3)).toBeInstanceOf(Number);
    expect(toF(2n).valueOf()).toBe(2);
    expect(toF("7")).toBeInstanceOf(Number);
    const boxed = new Number(4) as unknown as number;
    expect(toF(boxed)).toBe(boxed);
  });

  it("raises where Ruby raises", () => {
    expect(() => toF({})).toThrow(NoMethodError);
    expect(() => toF(Symbol.for("false"))).toThrow(
      "undefined method 'to_f' for an instance of Symbol",
    );
  });
});

describe("#nan?", () => {
  it("dispatches on the receiver the way a Ruby send does", () => {
    expect(isNan(NaN)).toBe(true);
    expect(isNan(new Number(1))).toBe(false);
    expect(isNan({ isNan: () => true })).toBe(true);
    expect(() => isNan(null)).toThrow("undefined method 'nan?' for an instance of NilClass");
  });
});

describe("#finite?", () => {
  it("dispatches on the receiver the way a Ruby send does", () => {
    expect(isFinite(1.5)).toBe(true);
    expect(isFinite(Infinity)).toBe(false);
    expect(isFinite(NaN)).toBe(false);
    expect(isFinite(3n)).toBe(true);
    expect(isFinite({ isFinite: () => false })).toBe(false);
    expect(() => isFinite("1")).toThrow("undefined method 'finite?' for an instance of String");
  });
});

describe("#-", () => {
  it("raises NoMethodError for a receiver that is not Numeric", () => {
    expect(() => numericMinus("asdf", 1)).toThrow("undefined method '-' for an instance of String");
  });
});

describe("#to_i", () => {
  it("dispatches on the receiver the way a Ruby send does", () => {
    expect(toI(null)).toBe(0);
    expect(toI(3.9)).toBe(3);
    expect(toI(-3.9)).toBe(-3);
    expect(toI(2 ** 62)).toBe(2n ** 62n);
    expect(toI(-(2 ** 62))).toBe(-(2n ** 62n));
    expect(toI(2 ** 53 - 1)).toBe(2 ** 53 - 1);
    expect(toI(-1e20)).toBe(-100000000000000000000n);
    expect(toI(new Number(3.9))).toBe(3);
    expect(toI(new Number(1e20))).toBe(100000000000000000000n);
    expect(toI("12abc")).toBe(12);
    expect(toI("abc")).toBe(0);
    expect(toI(2n ** 70n)).toBe(2n ** 70n);
    expect(toI({ toI: () => 7 })).toBe(7);
  });

  it("raises where Ruby raises", () => {
    expect(() => toI(NaN)).toThrow(FloatDomainError);
    expect(() => toI({})).toThrow(NoMethodError);
    expect(() => toI(Symbol.for("false"))).toThrow(
      "undefined method 'to_i' for an instance of Symbol",
    );
  });
});

describe("Integer#/ and Integer#%", () => {
  it("floors the quotient and gives the remainder the divisor's sign", () => {
    expect([fixDiv(4, 3), fixDiv(4, -3), fixDiv(-4, 3), fixDiv(-4, -3)]).toEqual([1, -2, -2, 1]);
    expect([fixMod(10, 3), fixMod(10, -3), fixMod(-10, 3), fixMod(10, 2)]).toEqual([1, -2, 2, 0]);
  });

  it("answers 0, never -0, for an exact division", () => {
    expect(Object.is(fixMod(-4, 2), 0)).toBe(true);
    expect(Object.is(fixMod(4, -2), 0)).toBe(true);
    expect(Object.is(fixDiv(0, -3), 0)).toBe(true);
  });

  it("raises ZeroDivisionError for a zero divisor", () => {
    expect(() => fixDiv(1, 0)).toThrow(new ZeroDivisionError("divided by 0"));
    expect(() => fixMod(1, 0)).toThrow(new ZeroDivisionError("divided by 0"));
  });
});

describe("intXor", () => {
  it("is the bitwise exclusive OR of two Integers", () => {
    expect(intXor(0b1100, 0b1010)).toBe(0b0110);
    expect(intXor(2 ** 40, 1)).toBe(2 ** 40 + 1);
  });

  it("raises TypeError naming an operand that cannot be coerced", () => {
    expect(() => intXor(1, null)).toThrow(new TypeError("nil can't be coerced into Integer"));
    expect(() => intXor(1, true)).toThrow(new TypeError("true can't be coerced into Integer"));
    expect(() => intXor(1, 1.5)).toThrow(new TypeError("1.5 can't be coerced into Integer"));
    expect(() => intXor(1, "a")).toThrow(new TypeError("String can't be coerced into Integer"));
    expect(() => intXor(1, {})).toThrow(new TypeError("Hash can't be coerced into Integer"));
  });

  it("XORs the pair an operand's coerce answers", () => {
    expect(intXor(3, { coerce: (x: unknown) => [x, 6] })).toBe(5);
  });

  it("sends ^ to the first member of the coerced pair", () => {
    const operand = {
      coerce(x: unknown): unknown {
        return [this, x];
      },
      "^"(y: unknown): string {
        return `mine ${String(y)}`;
      },
    };
    expect(intXor(3, operand)).toBe("mine 3");
  });

  it("raises NameError when the coerced pair recurses", () => {
    class Operand {
      coerce(x: unknown): unknown {
        return [x, this];
      }
      toString(): string {
        return "operand";
      }
    }
    expect(() => intXor(3, new Operand())).toThrow(new NameError("3^operand", "^"));
  });

  it("raises when coerce answers a pair whose first member has no ^, or no pair", () => {
    class Operand {
      constructor(private readonly ary: unknown) {}
      coerce(): unknown {
        return this.ary;
      }
    }
    expect(() => intXor(3, new Operand([1.5, 2]))).toThrow(
      new TypeError("Operand can't be coerced into Integer"),
    );
    expect(() => intXor(3, new Operand(5))).toThrow(new TypeError("coerce must return [x, y]"));
  });
});

describe("numStep", () => {
  function steps(from: number, to: number, step: number): number[] {
    const r: number[] = [];
    const stop = new Error("break");
    try {
      numStep(from, to, step, (v) => {
        r.push(v);
        if (r.length > 5) throw stop;
      });
    } catch (e) {
      if (e !== stop) throw e;
    }
    return r;
  }

  it("steps an Integer range up and down, inclusive", () => {
    expect(steps(1, 5, 2)).toEqual([1, 3, 5]);
    expect(steps(5, 1, -2)).toEqual([5, 3, 1]);
  });

  it("loops forever toward an infinite bound in the step's direction", () => {
    expect(steps(1, Infinity, 1)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(steps(1, -Infinity, -1)).toEqual([1, 0, -1, -2, -3, -4]);
    expect(steps(1, Infinity, -1)).toEqual([]);
  });

  it("takes ruby_float_step for a Float bound or step", () => {
    expect(steps(1.5, 2.5, 0.5)).toEqual([1.5, 2, 2.5]);
    expect(steps(1, 2, 0.3)).toEqual([1, 1.3, 1.6, 1 + 3 * 0.3]);
    expect(steps(0.1, 0.3, 0.1)).toEqual([0.1, 0.2, 0.3]);
    expect(steps(1, 3, Infinity)).toEqual([1]);
  });

  it("yields nothing for an infinite or NaN span", () => {
    expect(steps(-Infinity, -Infinity, -1)).toEqual([]);
    expect(steps(NaN, 3, 1)).toEqual([]);
  });

  it("raises for a zero step", () => {
    expect(() => numStep(1, 3, 0, () => {})).toThrow("step can't be 0");
  });
});

describe("round with positive ndigits", () => {
  it("answers an Integer receiver itself and keeps a Float zero a Float", () => {
    expect(round(5, 2)).toBe(5);
    expect(round(0, 2)).toBe(0);
    expect(round(new Number(0) as number, 2)).toEqual(new Number(0));
  });
});

describe("Integer#digits", () => {
  it("digits", () => {
    expect(intDigits(0)).toEqual([0]);
    expect(intDigits(1)).toEqual([1]);
    expect(intDigits(1234567890)).toEqual([0, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
    expect(intDigits(1234567890, 100)).toEqual([90, 78, 56, 34, 12]);
    expect(intDigits(1234567890, 13)).toEqual([10, 5, 6, 8, 0, 10, 8, 6, 1]);
  });

  it("digits for negative numbers", () => {
    expect(() => intDigits(-1)).toThrow(MathDomainError);
    expect(() => intDigits(-1234567890)).toThrow(MathDomainError);
    expect(() => intDigits(-1234567890, 100)).toThrow(MathDomainError);
    expect(() => intDigits(-1234567890, 13)).toThrow(MathDomainError);
  });

  it("digits for invalid base numbers", () => {
    expect(() => intDigits(10, -1)).toThrow(ArgumentError);
    expect(() => intDigits(10, 0)).toThrow(ArgumentError);
    expect(() => intDigits(10, 1)).toThrow(ArgumentError);
  });
});

describe("round (trails)", () => {
  it("rounds a negative value to an Integer zero, not -0", () => {
    expect(Object.is(round(-0.3), 0)).toBe(true);
  });
});

describe("round with digits (trails)", () => {
  it("keeps a negative Float zero when rounding to digits", () => {
    expect(Object.is(Number(round(-0.004, 2)), -0)).toBe(true);
  });
});

describe("Complex and BigDecimal operands", () => {
  it("multiplies and subtracts a Complex as Ruby does", () => {
    for (const [actual, expected] of [
      [numericMul(2, new Complex(1, 2)), "2+4i"],
      [numericMul(new Complex(1, 2), new Complex(3, 4)), "-5+10i"],
      [numericMul(new Complex(1, 2), new Complex(rbDbl2num(3), 4)), "-5.0+10.0i"],
      [numericMul(new Complex(1, 2), 2.5), "2.5+5.0i"],
      [numericMinus(3, new Complex(1, 0)), "2+0i"],
      [numericMinus(new Complex(1, 2), new Complex(3, 4)), "-2-2i"],
      [numericMinus(new Complex(1, 2), 1), "0+2i"],
    ] as const) {
      expect((actual as Complex).toS()).toBe(expected);
    }
    expect(() => numericMul(new Complex(1, 2), "a")).toThrow(
      "String can't be coerced into Complex",
    );
    expect(() => numericMinus(new Complex(1, 2), "a")).toThrow(TypeError);
  });

  it("mixes a Complex and a BigDecimal as Ruby does", () => {
    const [c, o] = [new Complex(1, 2), new BigDecimal("1.5")];
    for (const [actual, expected] of [
      [numericMul(c, o), "0.15e1+0.3e1i"],
      [numericMul(o, c), "0.15e1+0.3e1i"],
      [numericMinus(c, o), "-0.5e0+2i"],
      [numericMinus(o, c), "0.5e0-2i"],
      [numericPlus(c, o), "0.25e1+2i"],
      [numericPlus(o, c), "0.25e1+2i"],
      [numericMul(new Complex(o, 1), 2), "0.3e1+2i"],
      [numericMul(new Complex(o, 1), new Complex(2, 3)), "0.0+0.65e1i"],
      [numericMinus(new Complex(o, 1), new Complex(2, 3)), "-0.5e0-2i"],
      [numericMul(c, new Complex(o, 3)), "-0.45e1+0.6e1i"],
      [numericMinus(c, new Complex(o, 3)), "-0.5e0-1i"],
      [numericMul(new Complex(1.5, new Rational(1, 2)), o), "0.225e1+0.75e0i"],
    ] as const) {
      expect((actual as Complex).toS()).toBe(expected);
    }
    expect(new Complex(1, new BigDecimal("-3")).toS()).toBe("1-0.3e1i");
    expect(new Complex(o, 0).toR().toString()).toBe("3/2");
    expect(new Complex(1, new BigDecimal("0")).toR().toString()).toBe("1/1");
  });

  it("answers to_r", () => {
    const decimal = (value: string) => new BigDecimal(value).toR().toString();
    expect(["1.25", "-1.5e3", "0", "1e-30"].map(decimal)).toEqual([
      "5/4",
      "-1500/1",
      "0/1",
      `1/${10n ** 30n}`,
    ]);
    expect(() => new BigDecimal("NaN").toR()).toThrow(
      "Computation results in 'NaN' (Not a Number)",
    );
    expect(new Complex(5.5, new Rational(0, 1)).toR().toString()).toBe("11/2");
    expect(() => new Complex(1, rbDbl2num(0)).toR()).toThrow("can't convert 1+0.0i into Rational");
  });
});

describe("isReal", () => {
  it("answers true for every Numeric but a Complex, and raises for anything else", () => {
    for (const value of [1, 1.5, 2n, new Number(1), new BigDecimal("1"), new Rational(1, 2)]) {
      expect(isReal(value)).toBe(true);
    }
    expect(isReal(new Complex(1, 0))).toBe(false);
    expect(() => isReal("1")).toThrow(NoMethodError);
  });
});

describe("num2ulong and num2uint", () => {
  it("wrap a negative value and truncate a Float", () => {
    expect(num2ulong(-1)).toBe(2n ** 64n - 1n);
    expect(num2ulong(-(2n ** 63n))).toBe(2n ** 63n);
    expect(num2ulong(rbDbl2num(2 ** 63))).toBe(2n ** 63n);
    expect(num2ulong({ toInt: () => 2n ** 64n - 1n })).toBe(2n ** 64n - 1n);
    expect(num2uint(2 ** 32 - 1)).toBe(2 ** 32 - 1);
    expect(num2uint(-1)).toBe(2 ** 32 - 1);
    expect(num2uint(-(2 ** 31))).toBe(2 ** 31);
    expect(num2uint(1.9)).toBe(1);
    expect(num2uint(-0.5)).toBe(0);
    expect(num2uint(-1.5)).toBe(2 ** 32 - 1);
  });

  it("raise MRI's errors", () => {
    for (const convert of [num2ulong, num2uint]) {
      for (const [value, error] of [
        [2n ** 64n, new RangeError("bignum too big to convert into `unsigned long'")],
        [-(2n ** 64n), new RangeError("bignum too big to convert into `unsigned long'")],
        [-(2n ** 64n) + 1n, new RangeError("bignum out of range of unsigned long")],
        [-(2n ** 63n) - 1n, new RangeError("bignum out of range of unsigned long")],
        [rbDbl2num(1e30), new RangeError("float 1e+30 out of range of integer")],
        [rbDbl2num(-(2 ** 64)), new RangeError("float -1.844674407e+19 out of range of integer")],
        [NaN, new RangeError("float NaN out of range of integer")],
        [Infinity, new RangeError("float Inf out of range of integer")],
        [null, new TypeError("no implicit conversion of nil into Integer")],
        ["x", new TypeError("no implicit conversion of String into Integer")],
      ] as const) {
        expect(() => convert(value)).toThrow(error);
      }
    }
    for (const [value, size] of [
      [2n ** 64n - 1n, "18446744073709551615 too big"],
      [2n ** 63n, "9223372036854775808 too big"],
      [2 ** 32, "4294967296 too big"],
      [-(2 ** 31) - 1, "-2147483649 too small"],
      [-(2n ** 63n), "-9223372036854775808 too small"],
    ] as const) {
      expect(() => num2uint(value)).toThrow(
        new RangeError(`integer ${size} to convert to \`unsigned int'`),
      );
    }
  });
});
