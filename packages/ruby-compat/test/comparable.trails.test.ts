import { describe, expect, it } from "vitest";
import "../lib/include.js";
import { forceEncoding } from "../lib/string/force-encoding.js";
import { Range } from "../lib/range.js";
import { Complex } from "../lib/complex.js";
import { Rational } from "../lib/rational.js";
import {
  clamp,
  cmp,
  equals,
  greaterThan,
  greaterThanOrEqual,
  isBetween,
  lessThan,
  lessThanOrEqual,
  max,
  min,
  rbObjCmp,
} from "../lib/comparable.js";

describe("<=>", () => {
  it("orders a binary String by its bytes, its length, then its encoding", () => {
    const [a, ab, e] = [[97], [97, 98], [0xc3, 0xa9]].map((bytes) => Uint8Array.from(bytes));
    const latin = forceEncoding(Uint8Array.from(e), "ISO-8859-1");
    expect([a, "a", "b", ab, 1].map((other) => cmp(a, other))).toEqual([0, 0, -1, -1, null]);
    expect([cmp("b", a), cmp("é", e), cmp(e, "é")]).toEqual([1, 1, -1]);
    expect([cmp(latin, "é"), cmp(latin, e)]).toEqual([1, 1]);
    expect(cmp(1, a)).toBeNull();
  });

  it("orders the Ruby types that define an ordering", () => {
    expect(cmp(1, 2)).toBe(-1);
    expect(cmp(2, 1)).toBe(1);
    expect(cmp(1, 1)).toBe(0);
    expect(cmp("a", "b")).toBe(-1);
  });

  it("orders Dates as epoch millis", () => {
    expect(cmp(new Date(0), new Date(1))).toBe(-1);
    expect(cmp(new Date(1), 1)).toBe(0);
  });

  it("places an infinite Float against a Date through Date#infinite?, as flo_cmp does", () => {
    const date = { year: 2012, month: 1, day: 2, [Symbol.toStringTag]: "Temporal.PlainDate" };
    expect(cmp(-Infinity, date)).toBe(-1);
    expect(cmp(Infinity, date)).toBe(1);
    expect(cmp(1.5, date)).toBeNull();
    expect(new Range<unknown>(-Infinity, Infinity).cover(date)).toBe(true);
  });

  it("compares a Date against a Numeric on its ajd, as cmp_gen does", () => {
    const date = { year: 2012, month: 1, day: 2, [Symbol.toStringTag]: "Temporal.PlainDate" };
    expect(cmp(date, 2455928.5)).toBe(0);
    expect(cmp(date, 2455929)).toBe(-1);
    expect(cmp(date, Infinity)).toBe(-1);
  });

  it("returns nil for an unrelated object, as Object#<=> does", () => {
    expect(cmp(null, 0)).toBeNull();
    expect(cmp(null, null)).toBe(0);
    expect(cmp({ a: 1 }, { a: 2 })).toBeNull();
    expect(cmp({ a: 1 }, { a: 1 })).toBe(0);
  });

  it("returns nil rather than ordering what Ruby leaves to Object#<=>", () => {
    expect(cmp(Number.NaN, 0)).toBeNull();
    expect(cmp(false, true)).toBeNull();
    expect(cmp(true, true)).toBe(0);
    expect(cmp(1, "a")).toBeNull();
    expect(cmp("a", 1)).toBeNull();
  });

  it("sends the receiver's own <=> under either trails spelling", () => {
    const receiver = { compareTo: (other: unknown) => (other === "x" ? 0 : null) };
    expect(cmp(receiver, "x")).toBe(0);
    expect(cmp(receiver, "y")).toBeNull();
    expect(cmp({ cmp: () => -1 }, 0)).toBe(-1);
  });
});

class Sign {
  constructor(readonly value: number) {}
  compareTo(other: unknown): number | null {
    return other instanceof Sign ? cmp(this.value, other.value) : null;
  }
  lessThan = lessThan;
  lessThanOrEqual = lessThanOrEqual;
  greaterThan = greaterThan;
  greaterThanOrEqual = greaterThanOrEqual;
  equals = equals;
  isBetween = isBetween;
}

describe("Comparable", () => {
  it("derives the operators from <=>", () => {
    const one = new Sign(1);
    const two = new Sign(2);
    expect(one.lessThan(two)).toBe(true);
    expect(one.lessThanOrEqual(one)).toBe(true);
    expect(two.greaterThan(one)).toBe(true);
    expect(two.greaterThanOrEqual(two)).toBe(true);
    expect(one.equals(new Sign(1))).toBe(true);
    expect(two.isBetween(one, new Sign(3))).toBe(true);
  });

  it("raises ArgumentError for an operand <=> cannot place", () => {
    expect(() => new Sign(1).lessThan("x")).toThrow("comparison of Sign with String failed");
  });

  it("names a special constant by inspect and a Bignum by class, as rb_cmperr does", () => {
    expect(() => new Sign(1).lessThan(2)).toThrow("comparison of Sign with 2 failed");
    expect(() => new Sign(1).lessThan(7n)).toThrow("comparison of Sign with 7 failed");
    expect(() => new Sign(1).lessThan(1n << 70n)).toThrow("comparison of Sign with Integer failed");
  });

  it("answers false rather than raising for ==, and true for an identical object", () => {
    expect(new Sign(1).equals("x")).toBe(false);
    const incomparable = { compareTo: () => null, equals };
    expect(incomparable.equals(incomparable)).toBe(true);
  });
});

function instant(epochNanoseconds: bigint): object {
  return { epochNanoseconds, [Symbol.toStringTag]: "Temporal.Instant" };
}

describe("Array#max", () => {
  it("returns nil for an empty array, as rb_ary_max does", () => {
    expect(max([])).toBeNull();
  });

  it("returns the only element of a one-element array", () => {
    expect(max([5])).toBe(5);
  });

  it("returns the largest element", () => {
    expect(max([1, 9, 3])).toBe(9);
    expect(max(["a", "c", "b"])).toBe("c");
  });

  it("orders the Time seat by its instant, as time_cmp does", () => {
    const early = instant(1n);
    const late = instant(2n);
    expect(max([early, late])).toBe(late);
    expect(max([late, early])).toBe(late);
  });

  it("hands a non-Time operand's <=> the inverted comparison, as time_cmp's rb_invcmp does", () => {
    const now = instant(5n);
    expect(cmp(now, { compareTo: () => 1 })).toBe(-1);
    expect(cmp(now, { compareTo: () => null })).toBeNull();
    expect(cmp(now, { cmp: () => -1 })).toBe(1);
    expect(cmp(now, {})).toBeNull();
  });

  it("raises rb_cmperr's ArgumentError when a nil reaches the comparison", () => {
    const now = instant(1n);
    expect(() => max([now, null])).toThrow("comparison of Time with nil failed");
    expect(() => max([null, now])).toThrow("comparison of NilClass with Time failed");
  });
});

describe("Array#max with a block", () => {
  it("returns the element the block ranks highest, the first of a tie", () => {
    const byLength = (a: string, b: string) => cmp(a.length, b.length);
    expect(max(["0", "000", "00", "abc"], byLength)).toBe("000");
    expect(max([] as string[], byLength)).toBeNull();
  });

  it("raises rb_cmperr's ArgumentError when the block answers nil", () => {
    expect(() => max([1, 2], () => null)).toThrow("comparison of Integer with 1 failed");
  });
});

describe("Array#min", () => {
  it("returns nil for an empty array, as rb_ary_min does", () => {
    expect(min([])).toBeNull();
  });

  it("returns the smallest element", () => {
    expect(min([5, 11])).toBe(5);
    expect(min(["b", "a", "c"])).toBe("a");
  });

  it("raises rb_cmperr's ArgumentError when the elements do not compare", () => {
    expect(() => min(["5", 11])).toThrow("comparison of String with 11 failed");
  });
});

describe("Array#<=>", () => {
  it("orders by the first element pair whose <=> is not 0, then by length", () => {
    expect(cmp(["a", 2], ["b", 1])).toBe(-1);
    expect(cmp(["a", 2], ["a", 1])).toBe(1);
    expect(cmp(["a"], ["a", 1])).toBe(-1);
    expect(cmp(["a", 1], ["a", 1])).toBe(0);
  });

  it("answers nil for a non-Array operand or an uncomparable element pair", () => {
    expect(cmp(["a"], "a")).toBeNull();
    expect(cmp(["a", 1], ["a", "x"])).toBeNull();
  });
});

describe("Float#<=>", () => {
  it("sends coerce to an operand that is not a Numeric and compares the pair it answers", () => {
    const twoSeconds = { coerce: (other: unknown) => [other, 2] };
    expect(cmp(1.5, twoSeconds)).toBe(-1);
    expect(cmp(2.5, twoSeconds)).toBe(1);
    expect(cmp(1.5, { coerce: () => null })).toBeNull();
    expect(cmp(1.5, {})).toBeNull();
    expect(() => cmp(1.5, { coerce: () => [1] })).toThrow("coerce must return [x, y]");
  });
});

describe("cmp against nil (trails)", () => {
  it("asks the receiver's <=> when only the argument is nil", () => {
    const always = { compareTo: (_other: unknown) => 1 };
    expect(cmp(always, null)).toBe(1);
    expect(cmp(null, always)).toBeNull();
    expect(cmp(null, undefined)).toBe(0);
    expect(cmp(1, null)).toBeNull();
  });
});

describe("Comparable#clamp", () => {
  it("clamps between two bounds", () => {
    expect(clamp.call(12 as never, 0, 10)).toBe(10);
    expect(clamp.call(-1 as never, 0, 10)).toBe(0);
    expect(clamp.call(5 as never, 0, 10)).toBe(5);
    expect(clamp.call(0 as never, 0, 10)).toBe(0);
  });

  it("clamps to a Range, beginless and endless included", () => {
    expect(clamp.call(12 as never, new Range(0, 10))).toBe(10);
    expect(clamp.call(-5 as never, new Range(0, null))).toBe(0);
    expect(clamp.call(50 as never, new Range(null, 10))).toBe(10);
  });

  it("raises as cmp_clamp does", () => {
    expect(() => clamp.call(1 as never, new Range(0, 10, true))).toThrow(
      "cannot clamp with an exclusive range",
    );
    expect(() => clamp.call(1 as never, 10, 0)).toThrow(
      "min argument must be less than or equal to max argument",
    );
    expect(() => clamp.call(1 as never, 5)).toThrow("wrong argument type Integer (expected Range)");
    expect(() => clamp.call(1 as never)).toThrow(
      "wrong number of arguments (given 0, expected 1..2)",
    );
  });

  it("is undefined on Complex", () => {
    expect((Complex.prototype as { clamp?: unknown }).clamp).toBeUndefined();
    expect((Rational.prototype as { clamp?: unknown }).clamp).toBe(clamp);
  });
});

describe("<=> spelled compare", () => {
  class Rec {
    constructor(private id: number) {}
    compare(other: unknown): number | null {
      return other instanceof Rec ? cmp(this.id, other.id) : rbObjCmp(this, other);
    }
  }

  it("is sent to the receiver", () => {
    const [a, b] = [new Rec(1), new Rec(2)];
    expect(cmp(a, b)).toBe(-1);
    expect(cmp(b, a)).toBe(1);
    expect(cmp(a, "x")).toBeNull();
    expect(cmp("x", a)).toBeNull();
    expect(cmp(a, null)).toBeNull();
  });
});
