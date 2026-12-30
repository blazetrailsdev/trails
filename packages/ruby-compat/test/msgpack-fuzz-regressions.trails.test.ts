import { describe, expect, it } from "vitest";
import { pack, zip } from "../lib/array.js";
import { BigDecimal } from "../lib/big-decimal.js";
import { cmp } from "../lib/comparable.js";
import { Complex, complex } from "../lib/complex.js";
import { Hash } from "../lib/hash.js";
import { IPAddr } from "../lib/ipaddr.js";
import { NoMethodError } from "../lib/no-method-error.js";
import { numericMul, rbDbl2num, rbNumZeroP, rbPlus, toF } from "../lib/numeric.js";
import { rbInspect, rbMethodCheck, rbModName } from "../lib/object.js";
import { Pathname } from "../lib/pathname.js";
import { Range } from "../lib/range.js";
import { Rational, rational } from "../lib/rational.js";
import { rbEql, rbEqual } from "../lib/rb-equal.js";
import { rbHash } from "../lib/rb-hash.js";
import { Set as RbSet } from "../lib/set.js";
import { rbStrDump } from "../lib/string/convert.js";
import { num2int } from "../lib/string/support.js";
import { stringSuperclass } from "../lib/string/method-table.js";
import { constGet } from "../lib/variable.js";
import { URI } from "../lib/uri/common.js";

class Name extends stringSuperclass("eql", "hash") {}

describe("msgpack fuzz regressions", () => {
  it("finds a Rational, Complex or Pathname key by eql?", () => {
    const keys: [unknown, unknown][] = [
      [new Rational(1, 2), new Rational(1, 2)],
      [new Complex(1, 2), new Complex(1, 2)],
      [new Pathname("a/b"), new Pathname("a/b")],
    ];
    for (const [stored, equal] of keys) {
      expect(rbEql(stored, equal)).toBe(true);
      expect(rbHash(stored)).toBe(rbHash(equal));
      const hash = new Hash<unknown, number>();
      hash.set(stored, 1).set(equal, 2);
      expect(hash.size).toBe(1);
      expect(hash.get(equal)).toBe(2);
    }
    expect(rbEql(new Complex(1, 2), new Complex(rbDbl2num(1), 2))).toBe(false);
    expect([rbEql(new Rational(1, 1), 1), rbEql(1, new Rational(1, 1))]).toEqual([false, false]);
    expect([rbEql(new Complex(1, 0), 1), rbEql(1, new Complex(1, 0))]).toEqual([false, false]);
    expect(rbEql(new Pathname("a"), new Pathname("a/"))).toBe(false);
  });

  it("finds a Rational, Complex or Pathname Set member by eql?", () => {
    for (const member of [
      () => new Rational(1, 2),
      () => new Complex(1, 2),
      () => new Pathname("a/b"),
    ]) {
      const set = new RbSet([member(), member()]);
      expect(set.size).toBe(1);
      expect(set.has(member())).toBe(true);
    }
    expect(new RbSet<unknown>([new Pathname("a"), new Pathname("a/"), "a"]).size).toBe(3);
    expect(new RbSet<unknown>([new Rational(1, 1), 1]).size).toBe(2);
  });

  it("finds a String key by a String subclass instance, in either order", () => {
    expect(rbEqual("a", new Name("a"))).toBe(true);
    expect(rbEqual(new Name("a"), "a")).toBe(true);
    const first = new Hash<unknown, number>();
    first.set("a", 1).set(new Name("a"), 2);
    expect([...first]).toEqual([["a", 2]]);
    const second = new Hash<unknown, number>();
    second.set(new Name("a"), 1).set("a", 2);
    expect(second.size).toBe(1);
    expect(second.get("a")).toBe(2);
  });

  it("finds an ASCII binary String key by an equal String subclass instance, in either order", () => {
    const binary = Uint8Array.of(97);
    for (const [stored, equal] of [
      [binary, new Name("a")],
      [new Name("a"), binary],
    ]) {
      expect(rbEql(stored, equal)).toBe(true);
      const hash = new Hash<unknown, number>();
      hash.set(stored, 1).set(equal, 2);
      expect(hash.size).toBe(1);
      expect(hash.get(equal)).toBe(2);
    }
  });

  it("Range.new raises for ends that do not compare", () => {
    expect(() => new Range<unknown>(1, "a")).toThrow("bad value for range");
    expect(() => new Range<unknown>([], 1)).toThrow("bad value for range");
    expect(() => new Range(0, NaN)).toThrow("bad value for range");
    expect(new Range(null, 1).end).toBe(1);
    expect(new Range("a", null).begin).toBe("a");
    expect(new Range<unknown>(null, null).excludeEnd).toBe(false);
  });

  it("Range.new reads exclude_end by Ruby truthiness", () => {
    expect(new Range(1, 2, 0 as never).excludeEnd).toBe(true);
    expect(new Range(1, 2, null as never).excludeEnd).toBe(false);
  });

  it("Rational#<=> answers nil for what is not a number", () => {
    expect(new Rational(1, 2).cmp("a")).toBeNull();
    expect(new Rational(1, 2).cmp(toF(1))).toBe(-1);
  });

  it("Rational() names what it cannot convert", () => {
    expect(() => rational(null as never, 1)).toThrow("can't convert nil into Rational");
    expect(() => rational(true as never)).toThrow("can't convert true into Rational");
    expect(() => rational(true as never, 1)).toThrow("not an integer");
    expect(() => rational("::", 1)).toThrow('invalid value for convert(): "::"');
    expect(() => rational(Uint8Array.of(0xd4) as never, 1)).toThrow(
      'invalid value for convert(): "\\xD4"',
    );
  });

  it("Complex() reads a String and refuses what is not real", () => {
    expect(complex("1+2i").equals(new Complex(1, 2))).toBe(true);
    expect(() => complex("a")).toThrow('invalid value for convert(): "a"');
    expect(() => complex(null)).toThrow("can't convert nil into Complex");
    expect(() => complex([], 1)).toThrow("not a real");
  });

  it("Complex() skips ASCII whitespace only", () => {
    expect(complex("\v1\f").equals(new Complex(1, 0))).toBe(true);
    for (const space of ["\u00a0", "\ufeff", "\u2003"]) {
      expect(() => complex(`${space}1`)).toThrow("invalid value for convert()");
      expect(() => rational(`${space}1`)).toThrow("invalid value for convert()");
    }
  });

  it("Complex.polar and Complex.rect refuse what is not real", () => {
    expect(Complex.polar(1, rbDbl2num(Math.PI)).real).toBe(-1);
    expect(Complex.polar(3).inspect()).toBe("(3+0.0i)");
    expect(Complex.rect(new Complex(1, 0), 2).inspect()).toBe("(1+2i)");
    expect(() => Complex.rect(new Complex(1, 1))).toThrow("not a real");
    expect(() => Complex.polar("1", 2)).toThrow("not a real");
  });

  it("Set.new refuses a String", () => {
    expect(() => new RbSet("ab" as never)).toThrow("value must be enumerable");
    expect(() => new RbSet(Uint8Array.of(1))).toThrow("value must be enumerable");
    expect(new RbSet({ a: 1 } as never).size).toBe(1);
    expect(new RbSet(["a", "b"]).size).toBe(2);
  });

  it("BigDecimal._load refuses a null byte", () => {
    expect(() => BigDecimal._load("18:0.1e1\0")).toThrow("string contains null byte");
    expect(() => new BigDecimal("1\0")).toThrow("string contains null byte");
  });

  it("BigDecimal() overflows to Infinity and underflows to 0 past a 64-bit exponent", () => {
    expect(new BigDecimal("-1e99999999999999999999").toString()).toBe("-Infinity");
    expect(new BigDecimal("1e-99999999999999999999").toString()).toBe("0.0");
    expect(new BigDecimal("-1e-99999999999999999999").toString()).toBe("-0.0");
    expect(new BigDecimal("1e999999999999").toString()).toBe("0.1e1000000000000");
  });

  it("BigDecimal() draws the 64-bit exponent limit where VpCtoV does", () => {
    const limits: [string, string, string][] = [
      ["1e", "1024819115206086200", "1024819115206086201"],
      ["1e", "-1024819115206086200", "-1024819115206086201"],
      ["100e", "1024819115206086200", "1024819115206086201"],
      ["100e", "-1024819115206086200", "-1024819115206086201"],
      ["0.001e", "1024819115206086200", "1024819115206086201"],
      ["0.001e", "-1024819115206086200", "-1024819115206086201"],
    ];
    for (const [digits, finite, past] of limits) {
      expect(new BigDecimal(digits + finite).toString()).toMatch(/^0\.1e/);
      expect(new BigDecimal(digits + past).toString()).toMatch(/^(Infinity|0\.0)$/);
    }
  });

  it("num2int names an Integer past 2**53 in full", () => {
    expect(() => num2int(1680150660867018085n)).toThrow(
      "integer 1680150660867018085 too big to convert to `int'",
    );
  });

  it("rbPlus names false as MRI does, and BigDecimal() reads a d exponent", () => {
    expect(() => rbPlus(false, 1)).toThrow("undefined method '+' for false");
    expect(new BigDecimal("1.5d3").equals(new BigDecimal("1500"))).toBe(true);
    expect(() => new BigDecimal("1d")).toThrow('invalid value for BigDecimal(): "1d"');
  });

  it("Rational() and Complex() read a Complex with a 0.0 imaginary part as nurat_convert and nucomp_convert do", () => {
    const c = new Complex(1, rbDbl2num(0));
    expect(rbInspect(rational(2.5, c))).toBe("(5/2)");
    expect(rbInspect(rational(1, c))).toBe("(1.0+0.0i)");
    expect(() => rational(c)).toThrow("can't convert 1+0.0i into Rational");
    expect(rbInspect(complex(1, c))).toBe("(1+1i)");
    expect(rbInspect(complex(c, 1))).toBe("(1+1i)");
    expect(rbInspect(complex(c))).toBe("(1+0.0i)");
  });

  it("Complex#<=> orders two Complexes on the real axis", () => {
    expect(new Complex(1, 0).cmp(new Complex(3, 0))).toBe(-1);
    expect(new Complex(3, 0).cmp(1)).toBe(1);
    expect(new Complex(1, 2).cmp(1)).toBeNull();
    expect(new Complex(1, 0).cmp(new Complex(1, 2))).toBeNull();
    expect(new Complex(1, 0).cmp("a")).toBeNull();
  });

  it("Complex#infinite? orders a Complex against an infinite Float", () => {
    expect(new Complex(1, 2).isInfinite()).toBeNull();
    expect(new Complex(NaN, 1).isInfinite()).toBeNull();
    expect(new Complex(-Infinity, 1).isInfinite()).toBe(1);
    expect(new Complex(1, new BigDecimal("Infinity")).isInfinite()).toBe(1);
    expect([cmp(Infinity, new Complex(1, 2)), cmp(-Infinity, new Complex(1, 2))]).toEqual([1, -1]);
    expect(new Range<unknown>(-Infinity, new Complex(1, 2)).begin).toBe(-Infinity);
  });

  it("<=> coerces across Rational, BigDecimal, Complex and Float, and a NaN does not compare", () => {
    const half = new Rational(1, 2);
    const big = new BigDecimal("1.5");
    const nan = new BigDecimal("NaN");
    expect([cmp(half, big), cmp(big, half)]).toEqual([-1, 1]);
    expect([cmp(half, new Complex(1, 0)), cmp(big, new Complex(1, 0))]).toEqual([-1, 1]);
    expect([cmp(half, NaN), cmp(half, nan), cmp(big, NaN), cmp(nan, half)]).toEqual(
      Array(4).fill(null),
    );
    expect(cmp(Infinity, new BigDecimal("Infinity"))).toBe(0);
    expect(() => new Range<unknown>(half, NaN)).toThrow("bad value for range");
    expect(new Range<unknown>(half, big).end).toBe(big);
  });

  it("BigDecimal() refuses a point with no digit after it", () => {
    for (const str of ["0.", "1. ", "1.e2"]) {
      expect(() => new BigDecimal(str), str).toThrow("invalid value for BigDecimal()");
    }
  });

  it("BigDecimal() reads an underscore between digits, or after an Integer's last", () => {
    for (const [str, expected] of [
      ["1_0", "0.1e2"],
      ["1.5_5", "0.155e1"],
      ["1e1_0", "0.1e11"],
      ["-1_", "-0.1e1"],
    ]) {
      expect(String(new BigDecimal(str)), str).toBe(expected);
    }
    for (const str of ["1__0", "_1", "1_.5", "1._5", "1.5_", "1e1_"]) {
      expect(() => new BigDecimal(str), str).toThrow("invalid value for BigDecimal()");
    }
  });

  it("Complex#quo and Rational() divide a Complex", () => {
    const cases: [unknown, string][] = [
      [new Complex(1, 2).quo(3), "1/3+2/3i"],
      [new Complex(4, 2).quo(2), "2+1i"],
      [new Complex(1, 2).quo(new Complex(3, 4)), "11/25+2/25i"],
      [new Complex(1, 2).quo(new Complex(4, 3)), "2/5+1/5i"],
      [rational(new Complex(1, 2), 3), "1/3+2/3i"],
      [rational(1, new Complex(1, 2)), "1/5-2/5i"],
    ];
    for (const [value, expected] of cases) expect((value as Complex).toS()).toBe(expected);
    expect(() => new Complex(1, 2).quo(0)).toThrow("divided by 0");
    expect(() => rational(new Complex(1, 2))).toThrow("can't convert 1+2i into Rational");
    expect(rational(new Complex(3, 0), 2)).toEqual(new Rational(3, 2));
  });

  it("Complex#quo and Rational() divide by and into a BigDecimal", () => {
    const [half, two, three] = ["1.5", "2", "3"].map((v) => new BigDecimal(v));
    const cases: [unknown, string][] = [
      [rational(1, two), "0.5e0"],
      [rational(1.5, two), "0.75e0"],
      [rational(new Rational(1, 3), two), "0.1666666665e0"],
      [rational(two, three), "0.666666666666666666666666666666666667e0"],
      [new Complex(1, 2).quo(two), "0.5e0+0.1e1i"],
      [rational(new Complex(1, 2), two), "0.5e0+0.1e1i"],
      [new Complex(half, 1).quo(-3), "-0.5e0-1/3i"],
      [complex(two, new Complex(1, 2)), "0.0+1i"],
      [numericMul(3, new Complex(new Rational(1, 3), two)), "1/1+0.6e1i"],
    ];
    for (const [value, expected] of cases) {
      expect(value instanceof Complex ? value.toS() : String(value)).toBe(expected);
    }
  });

  it("BigDecimal#quo rounds, and answers an Infinity or NaN for a zero divisor", () => {
    const quo = (a: string, b: string): string => String(new BigDecimal(a).quo(new BigDecimal(b)));
    expect(quo("1e-20", "3")).toBe("0.3333333333333333333333333333333333333333333333333333e-20");
    expect(quo("1", "0")).toBe("Infinity");
    expect(quo("0", "0")).toBe("NaN");
    expect(quo("-1", "Infinity")).toBe("-0.0");
    expect(new BigDecimal("1").quo(new BigDecimal("3"))._dump()).toBe(
      "54:0.333333333333333333333333333333333333e0",
    );
    expect(() => new BigDecimal("1").quo(null)).toThrow("nil can't be coerced into BigDecimal");
  });

  it("BigDecimal#+, #- and #* coerce a Complex", () => {
    const value = new BigDecimal("1.5");
    const other = new Complex(1, 2);
    expect((value.plus(other) as Complex).toS()).toBe("0.25e1+2i");
    expect((value.minus(other) as Complex).toS()).toBe("0.5e0-2i");
    expect((value.mult(other) as Complex).toS()).toBe("0.15e1+0.3e1i");
    expect(() => value.mult("a")).toThrow("String can't be coerced into BigDecimal");
    expect(String(new BigDecimal("-0").minus(0))).toBe("-0.0");
  });

  it("BigDecimal.interpret_loosely scans a number as VpAlloc does", () => {
    const cases: [string, string][] = [
      ["1.", "18:0.1e1"],
      ["-1.e5", "18:-0.1e6"],
      ["1.5d3x", "18:0.15e4"],
      ["#1_0.5_0_", "18:0.105e2"],
      ["1_.5", "18:0.1e1"],
      ["-_1", "0:0.0"],
      ["-x", "9:-0.0"],
    ];
    for (const [str, dumped] of cases) {
      expect(BigDecimal.interpretLoosely(str)._dump(), str).toBe(dumped);
    }
    expect(String(new BigDecimal("#1.5"))).toBe("0.15e1");
  });

  it("pack reads any Numeric as a Float", () => {
    expect(pack([new Rational(1, 2)], "G")).toEqual(pack([0.5], "G"));
    expect(pack([new BigDecimal("1.5")], "e")).toEqual(pack([1.5], "e"));
    expect(pack([new Complex(1, 0)], "E")).toEqual(pack([1], "E"));
    expect(() => pack([new Complex(1, 2)], "E")).toThrow("can't convert 1+2i into Float");
    expect(() => pack(["1"], "E")).toThrow("can't convert String into Float");
  });

  it("URI.parse reads an empty userinfo as no user", () => {
    const uri = URI.parse("http://@example.com/");
    expect(uri.user).toBeNull();
    expect(uri.toString()).toBe("http://example.com/");
  });

  it("URI.parse quotes the bytes of a binary String", () => {
    expect(() => URI.parse(Uint8Array.of(0xc3, 0xa9))).toThrow(
      'URI must be ascii only "\\xC3\\xA9"',
    );
    expect(rbStrDump(Uint8Array.of(0xc3, 0xa9))).toBe('"\\xC3\\xA9"');
    expect(rbStrDump("\u00e9")).toBe('"\\u00E9"');
  });

  it("const_get refuses a name that is not a String", () => {
    expect(() => constGet(Object, [] as never)).toThrow(
      "no implicit conversion of Array into String",
    );
    expect(() => constGet(Object, null as never)).toThrow(
      "no implicit conversion of nil into String",
    );
  });

  it("const_get checks and resolves each segment in turn", () => {
    const errors: [string, string][] = [
      ["ConstGetNone::bar", "uninitialized constant ConstGetNone"],
      ["ConstGetNone::::B", "uninitialized constant ConstGetNone"],
      ["Array::bar", "wrong constant name bar"],
      ["Array::bar::Baz", "wrong constant name bar"],
      ["ConstGetNone::", "wrong constant name ConstGetNone::"],
      ["Array:::B", "wrong constant name Array:::B"],
      ["A:B", "wrong constant name A:B"],
    ];
    for (const [name, message] of errors) {
      expect(() => constGet(Object, name), name).toThrow(message);
    }
  });

  it("names IPAddr's error classes by path", () => {
    expect(rbModName(IPAddr.Error)).toBe("IPAddr::Error");
    expect(rbModName(IPAddr.InvalidAddressError)).toBe("IPAddr::InvalidAddressError");
    expect(rbModName(IPAddr.AddressFamilyError)).toBe("IPAddr::AddressFamilyError");
    expect(rbModName(IPAddr.InvalidPrefixError)).toBe("IPAddr::InvalidPrefixError");
  });

  it("packs a whole Float as a Float", () => {
    expect(pack([toF(1)], "E")).toEqual(pack([1], "E"));
  });

  it("zips the pairs of a Hash", () => {
    expect(zip(["a", "b"], {})).toEqual([
      ["a", null],
      ["b", null],
    ]);
    expect(zip(["a"], { k: 1 })).toEqual([["a", ["k", 1]]]);
  });

  it("rbPlus adds a binary String as one", () => {
    expect(rbPlus(Uint8Array.of(1), "a")).toEqual(Uint8Array.of(1, 0x61));
    expect(() => rbPlus(Uint8Array.of(1), new Rational(1, 2))).toThrow(
      "no implicit conversion of Rational into String",
    );
  });

  it("rbMethodCheck answers a receiver with the method and raises for one without", () => {
    const receiver = { read: () => 1 };
    expect(rbMethodCheck(receiver, "read").read()).toBe(1);
    expect(() => rbMethodCheck(null, "read")).toThrow(NoMethodError);
    expect(() => rbMethodCheck(null, "read")).toThrow("undefined method 'read' for nil");
    expect(() => rbMethodCheck("", "read")).toThrow(
      "undefined method 'read' for an instance of String",
    );
  });

  it("rbNumZeroP asks the receiver's own zero?", () => {
    expect([0, 0n, toF(0), -0, new Rational(0, 1)].map(rbNumZeroP)).toEqual(Array(5).fill(true));
    expect([1, 1n, toF(1), NaN, new Rational(1, 2)].map(rbNumZeroP)).toEqual(Array(5).fill(false));
    expect(() => rbNumZeroP("0")).toThrow("undefined method 'zero?' for an instance of String");
  });
});
