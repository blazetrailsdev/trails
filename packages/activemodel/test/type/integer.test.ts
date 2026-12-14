import { describe, it, expect } from "vitest";
import { minutes, hours } from "@blazetrails/activesupport";
import { assertNil } from "@blazetrails/activesupport/testing/assertions";
import * as Types from "../../lib/index.js";
import { IntegerType as Integer } from "../../lib/type/integer.js";
import { RangeError } from "../../lib/errors.js";
import { Marshal } from "@blazetrails/ruby-compat/marshal";
import { toI } from "@blazetrails/ruby-compat/numeric";
import {
  rbFSend,
  rbObjIvarSet,
  rbObjRemoveInstanceVariable,
} from "@blazetrails/ruby-compat/object";
import { Range } from "@blazetrails/ruby-compat/range";

describe("IntegerTest", () => {
  it("simple values", () => {
    const type = new Types.IntegerType();
    assertNil(type.cast(""));
    expect(type.cast(1)).toBe(1);
    expect(type.cast("1")).toBe(1);
    expect(type.cast("1ignore")).toBe(1);
    expect(type.cast("bad1")).toBe(0);
    expect(type.cast("bad")).toBe(0);
    expect(type.cast(1.7)).toBe(1);
    expect(type.cast(false)).toBe(0);
    expect(type.cast(true)).toBe(1);
    assertNil(type.cast(null));
  });

  it("random objects cast to nil", () => {
    const type = new Types.IntegerType();
    assertNil(type.cast([1, 2]));
    assertNil(type.cast({ 1: 2 }));
    assertNil(type.cast(new Range(1, 2)));
  });

  it("casting objects without to_i", () => {
    const type = new Types.IntegerType();
    assertNil(type.cast(new Object()));
  });

  it("casting nan and infinity", () => {
    const type = new Types.IntegerType();
    assertNil(type.cast(Number.NaN));
    assertNil(type.cast(1.0 / 0.0));
  });

  it("casting booleans for database", () => {
    const type = new Types.IntegerType();
    expect(type.serialize(true)).toBe(1);
    expect(type.serialize(false)).toBe(0);
  });

  it("casting duration", () => {
    const type = new Types.IntegerType();
    expect(type.cast(minutes(30))).toBe(1800);
    expect(type.cast(hours(2))).toBe(7200);
  });

  it("casting string for database", () => {
    const type = new Types.IntegerType();
    assertNil(type.serialize("wibble"));
    expect(type.serialize("5wibble")).toBe(5);
    expect(type.serialize(" +5")).toBe(5);
    expect(type.serialize(" -5")).toBe(-5);
  });

  it("casting empty string", () => {
    const type = new Types.IntegerType();
    assertNil(type.cast(""));
    assertNil(type.serialize(""));
    assertNil(type.deserialize(""));
  });

  it("changed?", () => {
    const type = new Types.IntegerType();

    expect(type.isChanged(0, 0, "wibble")).toBeTruthy();
    expect(type.isChanged(5, 0, "wibble")).toBeTruthy();
    expect(type.isChanged(5, 5, "5wibble")).toBeFalsy();
    expect(type.isChanged(5, 5, "5")).toBeFalsy();
    expect(type.isChanged(5, 5, "5.0")).toBeFalsy();
    expect(type.isChanged(5, 5, "+5")).toBeFalsy();
    expect(type.isChanged(5, 5, "+5.0")).toBeFalsy();
    expect(type.isChanged(-5, -5, "-5")).toBeFalsy();
    expect(type.isChanged(-5, -5, "-5.0")).toBeFalsy();
    expect(type.isChanged(null, null, null)).toBeFalsy();
  });

  it("values below int min value are out of range", () => {
    expect(() => new Integer().serialize(-2147483649)).toThrow(RangeError);
  });

  it("values above int max value are out of range", () => {
    expect(() => new Integer().serialize(2147483648)).toThrow(RangeError);
  });

  it("very small numbers are out of range", () => {
    expect(() => new Integer().serialize(-9999999999999999999999999999999n)).toThrow(RangeError);
  });

  it("very large numbers are out of range", () => {
    expect(() => new Integer().serialize(9999999999999999999999999999999n)).toThrow(RangeError);
  });

  it("normal numbers are in range", () => {
    const type = new Integer();
    expect(type.serialize(0)).toBe(0);
    expect(type.serialize(-1)).toBe(-1);
    expect(type.serialize(1)).toBe(1);
  });

  it("int max value is in range", () => {
    expect(new Integer().serialize(2147483647)).toBe(2147483647);
  });

  it("int min value is in range", () => {
    expect(new Integer().serialize(-2147483648)).toBe(-2147483648);
  });

  it("columns with a larger limit have larger ranges", () => {
    const type = new Integer({ limit: 8 });

    expect(type.serialize(9223372036854775807n)).toBe(9223372036854775807n);
    expect(type.serialize(-9223372036854775808n)).toBe(-9223372036854775808n);
    expect(() => type.serialize(-9999999999999999999999999999999n)).toThrow(RangeError);
    expect(() => type.serialize(9999999999999999999999999999999n)).toThrow(RangeError);
  });

  it("serialize_cast_value enforces range", () => {
    const type = new Integer();

    expect(() => type.serializeCastValue(-2147483649)).toThrow(RangeError);

    expect(() => type.serializeCastValue(2147483648)).toThrow(RangeError);
  });

  it("deserialising type without @max/@min", () => {
    const type = new Integer();

    rbObjRemoveInstanceVariable(type, "@max");
    rbObjRemoveInstanceVariable(type, "@min");
    rbObjIvarSet(
      type,
      "@range",
      new Range(rbFSend(type, "minValue") as number, rbFSend(type, "maxValue") as number, true),
    );

    expect(type.serialize(42)).toEqual(42);
    expect(type.serialize(-1)).toEqual(-1);
    assertNil(type.serialize(null));

    expect(() => type.serialize(2 ** 31)).toThrow(RangeError);
  });

  it("long strings are truncated before being cast", () => {
    const type = new Types.IntegerType();
    expect(type.cast("1".repeat(17))).toEqual(toI("1".repeat(16)));
  });

  it("strings within the byte cap are cast normally", () => {
    const type = new Types.IntegerType();
    expect(type.cast("1234567890123456")).toEqual(1234567890123456);
    expect(type.cast("42-some-slug")).toEqual(42);
  });

  it("Marshal round-trip preserves behaviour", () => {
    const type = new Integer();
    const restored = Marshal.load(Marshal.dump(type)) as Integer;

    expect(restored.serialize(42)).toEqual(42);
    expect(restored.serialize(-1)).toEqual(-1);
    assertNil(restored.serialize(null));

    expect(() => restored.serialize(2 ** 31)).toThrow(RangeError);
  });
});
