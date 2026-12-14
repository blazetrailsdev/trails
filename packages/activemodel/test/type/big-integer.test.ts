import { describe, it, expect } from "vitest";
import { BigIntegerType } from "../../lib/index.js";

describe("BigIntegerTest", () => {
  class CustomNumber {
    readonly num: number | bigint;

    constructor(num: number | bigint) {
      this.num = num;
    }

    toI(): number | bigint {
      return this.num;
    }
  }

  it("type cast big integer", () => {
    const type = new BigIntegerType();
    expect(type.cast(1)).toEqual(1);
    expect(type.cast("1")).toEqual(1);
  });

  it("integer like classes that are greater than 4 bytes still serialize", () => {
    const type = new BigIntegerType();
    const largeNumber = 9999999999999999999999999999999n;

    expect(type.serialize(new CustomNumber(largeNumber))).toEqual(largeNumber);
  });

  it("serialize_cast_value is equivalent to serialize after cast", () => {
    const type = new BigIntegerType();
    const value = type.cast(9999999999999999999999999999999n);

    expect(type.serializeCastValue(value)).toEqual(type.serialize(value));
    expect(type.serializeCastValue(-value!)).toEqual(type.serialize(-value!));
  });

  it("small values", () => {
    const type = new BigIntegerType();
    expect(type.serialize(-9999999999999999999999999999999n)).toEqual(
      -9999999999999999999999999999999n,
    );
  });

  it("large values", () => {
    const type = new BigIntegerType();
    expect(type.serialize(9999999999999999999999999999999n)).toEqual(
      9999999999999999999999999999999n,
    );
  });
});
