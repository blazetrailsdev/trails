import { Time } from "@blazetrails/date";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { BigDecimal } from "@blazetrails/ruby-compat/big-decimal";
import { Complex } from "@blazetrails/ruby-compat/complex";
import { rbFSend, rbModName } from "@blazetrails/ruby-compat/object";
import { Range } from "@blazetrails/ruby-compat/range";
import { Rational } from "@blazetrails/ruby-compat/rational";
import { describe, expect, it } from "vitest";
import { Flipper } from "../../lib/flipper.js";

const { Expressions } = Flipper;

describe("Comparable", () => {
  const { Equal, GreaterThan, GreaterThanOrEqualTo, LessThan, LessThanOrEqualTo, NotEqual } =
    Expressions;

  it("orders like Ruby, never coercing an operand", () => {
    expect(LessThan.call("5", 10)).toBe(false);
    expect(LessThan.call("10", "9")).toBe(true);
    for (const klass of [GreaterThan, GreaterThanOrEqualTo, LessThan, LessThanOrEqualTo]) {
      for (const [left, right] of [
        [null, null],
        [null, 0],
        ["", 0],
        [true, 0],
        [false, true],
        [[1], [0]],
        [NaN, 1],
        [Time.at(1), 0],
      ]) {
        expect(klass.call(left, right)).toBe(false);
      }
    }
    const bytes = (string: string) => Uint8Array.from(string, (c) => c.charCodeAt(0));
    expect(GreaterThan.call(bytes("b"), bytes("a"))).toBe(true);
    expect(Equal.call("1", 1)).toBe(false);
    expect(Equal.call(null, null)).toBe(true);
    expect(NotEqual.call(null, 0)).toBe(true);
  });

  it("orders times as Time and versions through SemVer#<=>", () => {
    const earlier = Time.parse("2026-11-01T09:00:00+09:00");
    const later = Time.parse("2026-11-01T01:00:00Z");
    expect(LessThan.call(earlier, later)).toBe(true);
    expect(GreaterThanOrEqualTo.call(earlier, later)).toBe(false);

    const version = (value: unknown) => Expressions.SemVer.call(value);
    expect(GreaterThan.call(version("2.10.0"), version("2.9.0"))).toBe(true);
    expect(LessThan.call(version("1.0.0-beta.2"), version("1.0.0-beta.11"))).toBe(true);
    expect(LessThan.call(version("1.0.0-1"), version("1.0.0-alpha"))).toBe(true);
    expect(Equal.call(version("v1.0+a"), version("1.0.0+b"))).toBe(true);
    expect(GreaterThan.call(version("1.0.0"), "0.9.0")).toBe(false);
    expect(GreaterThan.call(version("99999999999999999999.0"), version("2"))).toBe(true);
    expect(() => rbFSend(version("1.0.0"), ">", "1.0.0")).toThrow(ArgumentError);
    expect(rbModName(Flipper.SemVer)).toBe("Flipper::SemVer");
  });
});

describe("arity", () => {
  it("raises ArgumentError for a wrong number of arguments", async () => {
    const { Boolean, FeatureEnabled, Number, Property, SemVer, String } = Expressions;
    const { Now, Percentage, PercentageOfActors, Random, Time } = Expressions;
    for (const klass of [Boolean, Number, Percentage, SemVer, String, Time]) {
      for (const args of [[], ["1", "2"]]) {
        expect(() => Reflect.apply(klass.call, klass, args)).toThrow(ArgumentError);
      }
    }
    for (const args of [[{ context: {} }], ["a", null, { context: {} }]]) {
      expect(() => Reflect.apply(Property.call, Property, args)).toThrow(ArgumentError);
      await expect(Reflect.apply(FeatureEnabled.call, FeatureEnabled, args)).rejects.toThrow(
        ArgumentError,
      );
    }
    expect(() => Reflect.apply(Now.call, Now, [1])).toThrow(ArgumentError);
    expect(() => Reflect.apply(Random.call, Random, [1, 2])).toThrow(ArgumentError);
    for (const args of [["a"], ["a", { context: {} }], ["a", 1, 2], ["a", 1, 2, { context: {} }]]) {
      expect(() => Reflect.apply(PercentageOfActors.call, PercentageOfActors, args)).toThrow(
        ArgumentError,
      );
    }
  });
});

describe("Time", () => {
  it("reads the Temporal values and JS Date that stand for a Ruby Time, Date or DateTime", () => {
    const instant = Temporal.Instant.from("2026-11-01T14:30:00Z");
    for (const value of [
      instant,
      instant.toZonedDateTimeISO("Asia/Tokyo"),
      new Date("2026-11-01T14:30:00Z"),
      new Temporal.PlainDateTime(2026, 11, 1, 14, 30),
    ]) {
      const result = Expressions.Time.call(value)!;
      expect(result).toEqualRuby(Time.utc(2026, 11, 1, 14, 30));
      expect(result.isUtc()).toBe(true);
    }
    expect(Expressions.Time.call(new BigDecimal("1.25"))!.toF()).toBe(1.25);
    expect(Expressions.Time.call(new Temporal.PlainDate(2026, 11, 1))).toEqualRuby(
      Time.utc(2026, 11, 1),
    );
  });
});

describe("PercentageOfActors", () => {
  it("buckets by the UTF-8 bytes, as the Ruby gem does", () => {
    const enabled = (percentage: number) =>
      Expressions.PercentageOfActors.call("Usér;日本", percentage, {
        context: { featureName: "search" },
      });
    expect([enabled(48.222), enabled(48.223)]).toEqual([false, true]);
  });

  it("buckets a binary actor and feature name by their bytes, and a name by Ruby truthiness", () => {
    const bytes = (string: string) => Uint8Array.from(string, (c) => c.charCodeAt(0));
    for (const [text, featureName, bucket] of [
      [bytes("a\xff"), undefined, 76052],
      ["x", bytes("a"), 35319],
      ["x", "a", 35319],
      ["x", 0, 41890],
      ["x", false, 33923],
      ["x", null, 33923],
    ] as const) {
      const enabled = (percentage: number) =>
        Expressions.PercentageOfActors.call(text, percentage, { context: { featureName } });
      expect([enabled(bucket / 1000), enabled((bucket + 1) / 1000)]).toEqual([false, true]);
    }
  });
});

describe("PercentageOfActors with a BigDecimal", () => {
  it("compares it as the Numeric it is", () => {
    const { PercentageOfActors } = Expressions;
    expect(PercentageOfActors.call("x", new BigDecimal("100"))).toBe(true);
    expect(PercentageOfActors.call("User;1", new BigDecimal("50.5"))).toBe(true);
    expect(PercentageOfActors.call("User;1", new BigDecimal("41.6"))).toBe(false);
    expect(PercentageOfActors.call("User;1", new BigDecimal("NaN"))).toBe(false);
  });
});

describe("Random", () => {
  it("takes any Numeric and a Range, as Kernel#rand does", () => {
    expect([0, 1]).toContain(Expressions.Random.call(new Rational(5, 2)));
    expect(Expressions.Random.call(new Range(5, 5))).toBe(5);
    expect(Expressions.Random.call(new Range("a", "b"))).toBeNull();
    expect(Expressions.Random.call(new Complex(1, 1))).toBeNull();
  });
});

describe("FeatureEnabled", () => {
  const { FeatureEnabled } = Expressions;

  const resolverFor = (dependencies: Record<string, string | boolean>) => {
    const calls: unknown[][] = [];
    const featureResolver = {
      async isEnabled(featureName: string, ...actors: unknown[]): Promise<boolean> {
        calls.push([featureName, ...actors]);
        await Promise.resolve();
        const dependency = dependencies[featureName];
        if (typeof dependency === "boolean") return dependency;
        return FeatureEnabled.call(dependency, {
          context: { featureName, actor: actors[0], featureResolver, flipperInstanceKey: "a" },
        });
      },
    };
    return { featureResolver, calls };
  };

  it("asks the resolver, passing the actor when there is one", async () => {
    const { featureResolver, calls } = resolverFor({ on: true, off: false });
    const context = { featureName: "search", featureResolver };
    expect(await FeatureEnabled.call("on", { context })).toBe(true);
    const withActor = { context: { ...context, actor: "User;1" } };
    expect(await FeatureEnabled.call("off", withActor)).toBe(false);
    expect(calls).toEqual([["on"], ["off", "User;1"]]);
  });

  it("answers false for a circular dependency", async () => {
    const { featureResolver, calls } = resolverFor({ a: "b", b: "c", c: "a", self: "self" });
    expect(await featureResolver.isEnabled("a")).toBe(false);
    expect(calls).toEqual([["a"], ["b"], ["c"]]);
    expect(await featureResolver.isEnabled("self")).toBe(false);
  });

  it("evaluates two dependent features concurrently without either seeing the other's entries", async () => {
    const { featureResolver } = resolverFor({ a: "b", b: "c", c: true });
    expect(
      await Promise.all([
        featureResolver.isEnabled("a"),
        featureResolver.isEnabled("b"),
        featureResolver.isEnabled("a"),
      ]),
    ).toEqual([true, true, true]);
  });
});
