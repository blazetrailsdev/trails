import { describe, expect, expectTypeOf, it } from "vitest";
import { Hash } from "../lib/hash.js";
import { rbEql, rbEqual } from "../lib/rb-equal.js";
import { rbHash } from "../lib/rb-hash.js";
import { Range } from "../lib/range.js";
import { Set } from "../lib/set.js";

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

describe("Range#eql? and Range#hash", () => {
  const float = (n: number): number => new Number(n) as number;
  const builders: [string, () => Range<unknown>][] = [
    ["Integer", () => new Range<unknown>(1, 2)],
    ["Float", () => new Range<unknown>(float(1), float(2))],
    ["fractional Float", () => new Range<unknown>(1.5, 2.5)],
    ["String", () => new Range<unknown>("a", "b")],
    ["endless", () => new Range<unknown>(1, null)],
  ];

  it.each(builders)("makes two equal %s ranges one Set member and one Hash key", (_, build) => {
    expect(build().eql(build())).toBe(true);
    expect(rbHash(build())).toBe(rbHash(build()));
    expect(new Set([build(), build()]).size).toBe(1);
    const hash = new Hash<unknown, number>().set(build(), 1).set(build(), 2);
    expect([...hash.values()]).toEqual([2]);
  });

  it("tells an exclusive range from an inclusive one, and an Integer range from a Float one", () => {
    const integers = new Range<unknown>(1, 2);
    const floats = new Range<unknown>(float(1), float(2));
    expect(new Set([integers, new Range<unknown>(1, 2, true), floats]).size).toBe(3);
    expect(rbEql(integers, floats)).toBe(false);
    expect(rbEqual(integers, floats)).toBe(true);
    expect(integers.eql([1, 2])).toBe(false);
  });
});
