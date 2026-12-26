import { Time } from "@blazetrails/date";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbFSend, rbModName } from "@blazetrails/ruby-compat/object";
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
    for (const klass of [Boolean, Number, SemVer, String]) {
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
        const [actor] = actors;
        return FeatureEnabled.call(dependency, {
          context: { featureName, actor, featureResolver, flipperInstanceKey: "a" },
        });
      },
    };
    return { featureResolver, calls };
  };

  it("asks the resolver, passing the actor when there is one", async () => {
    const { featureResolver, calls } = resolverFor({ on: true, off: false });
    const context = { featureName: "search", featureResolver };
    expect(await FeatureEnabled.call("on", { context })).toBe(true);
    expect(await FeatureEnabled.call("off", { context: { ...context, actor: "User;1" } })).toBe(
      false,
    );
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

  it("forgets the features under evaluation when the resolver raises", async () => {
    const context = {
      featureName: "a",
      featureResolver: { isEnabled: () => Promise.reject(new ArgumentError("down")) },
    };
    await expect(FeatureEnabled.call("b", { context })).rejects.toThrow("down");
    const { featureResolver } = resolverFor({ b: true });
    expect(await FeatureEnabled.call("b", { context: { ...context, featureResolver } })).toBe(true);
  });
});
