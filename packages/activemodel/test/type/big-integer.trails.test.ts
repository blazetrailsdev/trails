import { describe, it, expect } from "vitest";
import * as Types from "../../lib/index.js";
import { BigIntegerType, IntegerType } from "../../lib/index.js";

describe("BigIntegerType", () => {
  it("string with no leading digits casts to 0, following String#to_i", () => {
    const type = new BigIntegerType();
    expect(type.cast("bad")).toBe(0);
    expect(type.cast("bad1")).toBe(0);
    expect(new IntegerType().cast("bad")).toBe(0);
  });

  it("a number past the safe-integer range casts to a bigint, following Float#to_i", () => {
    const type = new BigIntegerType();
    expect(type.cast(2 ** 62)).toBe(2n ** 62n);
    expect(type.cast(-(2 ** 62))).toBe(-(2n ** 62n));
    expect(type.cast(2 ** 53 - 1)).toBe(2 ** 53 - 1);
  });

  it("serialize answers null for a non-numeric string, via Integer#serialize", () => {
    const type = new BigIntegerType();
    expect(type.serialize("bad")).toBeNull();
  });
});

describe("BigIntegerType cast and serialize coverage", () => {
  it("BigInteger small values", () => {
    const type = Types.Type.lookup("big_integer");
    expect(type.cast("0")).toBe(0);
    expect(type.cast("1")).toBe(1);
    expect(type.cast("-1")).toBe(-1);
  });

  it("BigInteger large values", () => {
    const type = Types.Type.lookup("big_integer");
    const large = "9999999999999999999999";
    expect(type.deserialize(large)).toBe(BigInt(large));
    expect(type.serialize(large)).toBe(BigInt(large));
  });

  it("inherits from IntegerType", () => {
    expect(new BigIntegerType()).toBeInstanceOf(IntegerType);
  });

  it("plain object {} casts to null (non-numeric string path)", () => {
    const type = new BigIntegerType();
    expect(type.cast({})).toBeNull();
  });

  it("a string past the 16-byte cap is truncated before it is cast", () => {
    const type = new BigIntegerType();
    const large = "99999999999999999999";
    expect(type.cast(large)).toBe(9999999999999999n);
    expect(new BigIntegerType({ limit: 8 }).cast(large)).toBe(BigInt(large));
  });

  it("leading + in numeric string casts to bigint (Rails to_i accepts leading +)", () => {
    const type = new BigIntegerType({ limit: 8 });
    expect(type.cast("+42")).toBe(42);
    expect(type.cast("+99999999999999999999")).toBe(BigInt("99999999999999999999"));
  });

  it("numeric string with trailing characters extracts leading digits (Rails to_i)", () => {
    const type = new BigIntegerType({ limit: 8 });
    expect(type.cast("123abc")).toBe(123);
    expect(type.cast("99999999999999999999trailing")).toBe(BigInt("99999999999999999999"));
  });

  it("numeric string in safe range casts to number", () => {
    const type = new BigIntegerType();
    expect(type.cast("42")).toBe(42);
    expect(typeof type.cast("42")).toBe("number");
  });

  it("serialize returns numeric (number or bigint), never string", () => {
    const type = new BigIntegerType();
    const BIG = 2n ** 62n;
    expect(type.serialize(42n)).toBe(42);
    expect(type.serialize("42")).toBe(42);
    expect(typeof type.serialize(BIG)).toBe("bigint");
    expect(type.serialize(BIG)).toBe(BIG);
  });

  it("maxValue returns Infinity", () => {
    const type = new BigIntegerType();
    expect((type as unknown as { maxValue(): number }).maxValue()).toBe(Number.POSITIVE_INFINITY);
  });

  it("no range error for absurdly large values", () => {
    const type = new BigIntegerType();
    const huge = BigInt("9".repeat(100));
    expect(() => type.serialize(huge)).not.toThrow();
  });

  it("no range error for values outside int8 range even when limit is set", () => {
    const type = new BigIntegerType({ limit: 8 });
    expect(() => type.serialize(9223372036854775808n)).not.toThrow();
    expect(type.isSerializable(BigInt("9".repeat(100)))).toBe(true);
  });

  it("blank string casts to null", () => {
    const type = new BigIntegerType();
    expect(type.cast("")).toBeNull();
    expect(type.cast("   ")).toBeNull();
  });
});

describe("BigIntegerType and text that starts with a colon", () => {
  it("casts it as String#to_i does and serializes it as nil", () => {
    for (const text of [":abc", ":5"]) {
      expect(Number(new Types.BigIntegerType().cast(text))).toBe(0);
      expect(new Types.BigIntegerType().cast(text)).not.toBeNull();
      expect(new Types.BigIntegerType().serialize(text)).toBeNull();
    }
  });
});
