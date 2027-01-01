import { describe, expect, expectTypeOf, it } from "vitest";
import { Range } from "../lib/range.js";

describe("Range", () => {
  it("takes a bigint bound beside a number", () => {
    const endless = new Range(9007199254740993n, Infinity, true);
    const beginless = new Range(-Infinity, 9007199254740993n);
    const integers: Range<number | bigint> = new Range(1, 9007199254740993n);
    expect([endless.begin, endless.end, endless.excludeEnd]).toEqual([
      9007199254740993n,
      Infinity,
      true,
    ]);
    expect(beginless.cover(5)).toBe(true);
    expect(integers.cover(9007199254740994n)).toBe(false);
  });

  it("infers its type from two bounds of one type", () => {
    expectTypeOf(new Range(1, 2)).toEqualTypeOf<Range<number>>();
    expectTypeOf(new Range(1n, null)).toEqualTypeOf<Range<bigint>>();
    expectTypeOf(new Range("a", "b")).toEqualTypeOf<Range<string>>();
    expectTypeOf(new Range<number | bigint>(1n, 2).begin).toEqualTypeOf<number | bigint | null>();
    // @ts-expect-error a String and a number have no one type
    expect(() => new Range("a", 1)).toThrow("bad value for range");
    // @ts-expect-error a mixed Range is no Range of strings
    expect(new Range<string>(1, 2n).end).toBe(2n);
  });
});
