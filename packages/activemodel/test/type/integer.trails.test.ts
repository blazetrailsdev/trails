import { describe, it, expect } from "vitest";
import { BigDecimal } from "@blazetrails/activesupport";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { Psych } from "@blazetrails/ruby-compat/psych";
import * as Types from "../../lib/index.js";

const type = new Types.IntegerType();

describe("IntegerType", () => {
  it("deserialize returns null for blank values", () => {
    expect(type.deserialize(null)).toBeNull();
    expect(type.deserialize(undefined)).toBeNull();
    expect(type.deserialize("")).toBeNull();
    expect(type.deserialize("   ")).toBeNull();
  });

  it("deserialize parses numeric strings", () => {
    expect(type.deserialize("123")).toBe(123);
    expect(type.deserialize("-45")).toBe(-45);
    expect(type.deserialize("0")).toBe(0);
  });

  it("deserialize passes numbers through truncated like Rails to_i", () => {
    expect(type.deserialize(42)).toBe(42);
    expect(type.deserialize(3.9)).toBe(3);
    expect(type.deserialize(-3.9)).toBe(-3);
  });

  it("deserialize on booleans bypasses Numeric helper (Rails to_i path)", () => {
    expect(type.deserialize(false)).toBeNull();
    expect(() => type.deserialize(true)).toThrow(NoMethodError);
  });

  it("casts a BigDecimal through its to_i", () => {
    expect(type.cast(new BigDecimal("15.0"))).toBe(15);
    expect(type.cast(new BigDecimal("7.9"))).toBe(7);
    expect(type.cast(new BigDecimal("-7.9"))).toBe(-7);
    expect(type.cast({ toString: () => "15" })).toBeNull();
  });

  it("casts to null when to_i raises", () => {
    expect(
      type.cast({
        toI() {
          throw new Error("boom");
        },
      }),
    ).toBeNull();
  });

  it("serialize truncates a fractional number toward zero", () => {
    expect(type.serialize(10.5)).toBe(10);
    expect(type.serialize(-10.5)).toBe(-10);
  });

  it("serialize honors a custom 1-byte limit", () => {
    const tinyType = new Types.IntegerType({ limit: 1 });
    expect(tinyType.serialize(127)).toBe(127);
    expect(tinyType.serialize(-128)).toBe(-128);
    expect(() => tinyType.serialize(128)).toThrowError(
      /out of range for ActiveModel::Type::Integer with limit 1 bytes/,
    );
    expect(() => tinyType.serialize(-129)).toThrowError(
      /out of range for ActiveModel::Type::Integer with limit 1 bytes/,
    );
  });

  it("serializable? checks an 8-byte column bound in BigInt space (2^63 exclusive)", () => {
    const int8 = new Types.IntegerType({ limit: 8 });
    expect(int8.isSerializable(2n ** 63n)).toBe(false);
    expect(int8.isSerializable(2n ** 63n - 1n)).toBe(true);
    expect(int8.isSerializable(-(2n ** 63n))).toBe(true);
    expect(int8.isSerializable(-(2n ** 63n) - 1n)).toBe(false);
  });

  it("serializable? casts before the range check, so nan and infinity are in range", () => {
    const type = new Types.IntegerType();
    expect(type.isSerializable(Infinity)).toBe(true);
    expect(type.isSerializable(-Infinity)).toBe(true);
    expect(type.isSerializable(NaN)).toBe(true);
    expect(type.isSerializable("abc")).toBe(true);
    expect(type.isSerializable(2 ** 40)).toBe(false);
  });

  it("isChanged returns true for a genuine numeric change — real value differs", () => {
    expect(type.isChanged(10, 5, "5")).toBe(true);
  });

  it("cast rescues the FloatDomainError a non-finite decimal raises", () => {
    expect(type.cast(BigDecimal.NAN)).toBeNull();
    expect(type.cast(BigDecimal.INFINITY)).toBeNull();
  });

  it("casts a 64-bit string exactly, as String#to_i does", () => {
    const bigint = new Types.IntegerType({ limit: 8 });
    expect(bigint.cast("9223372036854775807")).toBe(9223372036854775807n);
    expect(bigint.serialize("9223372036854775807")).toBe(9223372036854775807n);
    expect(() => bigint.serialize("9223372036854775808")).toThrow(
      "9223372036854775808 is out of range for ActiveModel::Type::Integer with limit 8 bytes",
    );
  });

  it("casts a safe bigint to a number and keeps a large one exact", () => {
    expect(type.cast(42n)).toBe(42);
    expect(new Types.IntegerType({ limit: 8 }).cast(9223372036854775807n)).toBe(
      9223372036854775807n,
    );
  });

  it("holds exact 64-bit endpoints in its @max and @min", () => {
    const bigint = new Types.IntegerType({ limit: 8 });
    expect(bigint.serialize(-9223372036854775808n)).toBe(-9223372036854775808n);
    expect(() => bigint.serialize(-9223372036854775809n)).toThrow(
      "-9223372036854775809 is out of range for ActiveModel::Type::Integer with limit 8 bytes",
    );
  });

  it("dumps and loads its @max and @min through YAML", () => {
    const yaml = Psych.dump(new Types.IntegerType());
    expect(yaml).toContain("max: 2147483648");
    expect(yaml).toContain("min: -2147483648");
    const loaded = Psych.unsafeLoad(yaml) as InstanceType<typeof Types.IntegerType>;
    expect(loaded.serialize(2147483647)).toBe(2147483647);
    expect(() => loaded.serialize(2147483648)).toThrow("out of range");
  });

  it.each([new Types.IntegerType(), new Types.BigIntegerType()])(
    "reads a binary String as Ruby's String arm does",
    (integer) => {
      const binary = (str: string) => new TextEncoder().encode(str);

      expect(integer.deserialize(binary("12"))).toBe(12);
      expect(integer.deserialize(binary(""))).toBeNull();
      expect(integer.cast(binary("12"))).toBe(12);
      expect(integer.cast(binary("1".repeat(17)))).toBe(1111111111111111);
      expect(integer.serialize(binary("12"))).toBe(12);
      expect(integer.serialize(binary("0"))).toBe(0);
      expect(integer.serialize(binary("abc"))).toBeNull();
    },
  );
});

describe("IntegerType and text that starts with a colon", () => {
  it("casts it as String#to_i does and serializes it as nil", () => {
    for (const text of [":abc", ":5"]) {
      expect(Number(new Types.IntegerType().cast(text))).toBe(0);
      expect(new Types.IntegerType().cast(text)).not.toBeNull();
      expect(new Types.IntegerType().serialize(text)).toBeNull();
    }
  });
});
