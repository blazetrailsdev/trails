import { SafeBuffer } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { BigDecimal } from "@blazetrails/ruby-compat/big-decimal";
import { Complex } from "@blazetrails/ruby-compat/complex";
import { NameError } from "@blazetrails/ruby-compat/name-error";
import { rbModName } from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { rbHash } from "@blazetrails/ruby-compat/rb-hash";
import { describe, expect, it } from "vitest";
import { Flipper } from "../../lib/flipper.js";

type Expression = typeof Flipper.Expression.prototype;

const build = (object: unknown) => Flipper.Expression.build(object) as Expression;

describe("Expression", () => {
  it("builds, evaluates and prunes a nested expression", async () => {
    const expression = build({
      All: [
        { Any: [] },
        { All: [] },
        { GreaterThanOrEqualTo: [{ Property: "age" }, 21] },
        { Any: [{ Equal: [{ Property: ["plan"] }, "pro"] }, { Any: [] }] },
      ],
    });
    expect(expression.isEmptyGroups()).toBe(true);
    expect(expression.isAlwaysTrue()).toBe(false);
    expect(await expression.evaluate({ properties: { age: 21, plan: "pro" } })).toBe(false);
    expect(expression.pruneEmptyGroups()!.value).toEqual({
      All: [
        { Any: [] },
        { GreaterThanOrEqualTo: [{ Property: ["age"] }, 21] },
        { Any: [{ Equal: [{ Property: ["plan"] }, "pro"] }] },
      ],
    });

    const pruned = build(expression.remove(build({ Any: [] })).pruneEmptyGroups());
    expect(pruned.isEmptyGroups()).toBe(false);
    expect(await pruned.evaluate({ properties: { age: 21, plan: "pro" } })).toBe(true);
    expect(await pruned.evaluate({ properties: { age: 20, plan: "pro" } })).toBe(false);

    expect(build({ Any: [] }).pruneEmptyGroups()).toBeNull();
    expect(build({ Any: [{ Any: [] }, { All: [] }] }).isAlwaysTrue()).toBe(true);
  });

  it("finds functions in the Expressions namespace only", () => {
    const names = ["constructor", "toString", "__proto__", "hasOwnProperty", "Object", "Flipper"];
    for (const name of [...names, "Flipper::Expressions::Equal", "Expressions"]) {
      const object = JSON.parse(`{${JSON.stringify(name)}:[]}`) as object;
      let error: unknown;
      try {
        build(object);
      } catch (e) {
        error = e;
      }
      expect(error).toBeInstanceOf(Flipper.Expression.UnknownFunction);
      expect(error).toBeInstanceOf(NameError);
      expect((error as NameError).message).toBe(
        `uninitialized constant Flipper::Expressions::${name}`,
      );
      expect((error as NameError).constantName).toBe(name);
    }
  });

  it("reads a binary function name as text", () => {
    const bytes = (name: string) => new TextEncoder().encode(name);
    const expression = build(new Map([[bytes("Any"), [1]]]));
    expect(expression.eql(build({ Any: [1] }))).toBe(true);
    expect(expression.value).toEqual({ Any: [1] });
    expect(expression.isAny()).toBe(true);
    for (const name of ["Nope", ":Any"]) {
      expect(() => build(new Map([[bytes(name), []]]))).toThrow(
        new Flipper.Expression.UnknownFunction(
          `uninitialized constant Flipper::Expressions::${name}`,
        ),
      );
    }
  });

  it("builds a Hash, a constant and a Symbol, and raises for anything else", () => {
    expect(build(new Map([["Property", "age"]])).value).toEqual({ Property: ["age"] });
    expect(build(new Map([[Symbol.for("Any"), [1]]])).value).toEqual({ Any: [1] });
    expect(build({ Now: null }).args).toEqual([]);
    for (const value of ["a", ":a", "", 0, 1.5, 2n, true, false]) {
      expect(build(value)).toBeInstanceOf(Flipper.Expression.Constant);
      expect(build(value).value).toBe(value);
    }
    expect(build(Symbol.for("age")).value).toBe("age");
    for (const value of [new SafeBuffer("a"), Uint8Array.of(97, 255)]) {
      expect(build(value)).toBeInstanceOf(Flipper.Expression.Constant);
      expect(build(value).value).toBe(value);
    }
    const expression = build({ Random: 1 });
    expect(build(expression)).toBe(expression);
    for (const [object, inspected] of [
      [{}, "{}"],
      [null, "nil"],
      [[1], "[1]"],
      [new Map([[null, 1]]), "{nil=>1}"],
    ] as const) {
      expect(() => build(object)).toThrow(
        new ArgumentError(`${inspected} cannot be converted into an expression`),
      );
    }
    expect(rbModName(Flipper.Expression.UnknownFunction)).toBe(
      "Flipper::Expression::UnknownFunction",
    );
  });

  it("awaits FeatureEnabled before All, Any and Equal read it", async () => {
    const context = {
      featureName: "search",
      featureResolver: { isEnabled: async (name: string) => name === "on" },
    };
    const on = build({ FeatureEnabled: ["on"] });
    const off = build({ FeatureEnabled: ["off"] });
    for (const [expression, expected] of [
      [on.all(), true],
      [off.all(), false],
      [on.any(), true],
      [off.any(), false],
      [on.eq(true), true],
      [off.eq(false), true],
      [on.eq(false), false],
      [off.any().all(), false],
    ] as const) {
      expect(await expression.evaluate(context)).toBe(expected);
    }
  });

  it("passes the context only to a function that takes it, and raises for a missing argument", async () => {
    const context = { featureName: "a", properties: { text: "x" } };
    const actors = build({ Property: "text" }).percentageOfActors(35.32);
    expect(await actors.evaluate(context)).toBe(true);
    expect(await actors.evaluate({ ...context, featureName: "b" })).toBe(
      Flipper.Expressions.PercentageOfActors.call("x", 35.32, { context: { featureName: "b" } }),
    );
    expect(await build({ String: { Number: "1" } }).evaluate(context)).toBe("1");
    const missing = { Property: "missing" };
    for (const [object, message] of [
      [{ Property: [] }, "(given 0, expected 1; required keyword: context)"],
      [{ Property: ["a", missing] }, "(given 2, expected 1; required keyword: context)"],
      [{ FeatureEnabled: ["a", missing] }, "(given 2, expected 1; required keyword: context)"],
      [{ PercentageOfActors: ["a"] }, "(given 1, expected 2)"],
      [{ PercentageOfActors: ["a", 1, missing] }, "(given 3, expected 2)"],
      [{ String: ["a", missing] }, "(given 2, expected 1)"],
    ] as const) {
      await expect(build(object).evaluate(context)).rejects.toThrow(
        new ArgumentError(`wrong number of arguments ${message}`),
      );
    }
  });

  it("compares and hashes by function and arguments", () => {
    const object = { All: [{ Equal: [{ Property: "age" }, 21] }, "a"] };
    const expression = build(object);
    expect(rbEqual(expression, build(object))).toBe(true);
    expect(rbHash(expression)).toBe(rbHash(build(object)));
    expect(rbEqual(expression, build({ Any: object.All }))).toBe(false);
    expect(rbEqual(expression, build({ All: ["a"] }))).toBe(false);
    expect(rbEqual(build(1), 1)).toBe(false);

    expect(rbEqual(build(1), build(new Number(1)))).toBe(true);
    for (const value of [new Number(1), 1n, new BigDecimal("1")]) {
      expect(rbHash(build(value))).toBe(rbHash(build(1)));
    }
    expect(rbHash(build(new Complex(1, 0)))).not.toBe(rbHash(build(1)));
    expect(rbHash(build("1"))).not.toBe(rbHash(build(1)));
  });

  it("adds to and removes from a group, flattening what it is given", () => {
    const [age, plan] = [build({ Property: "age" }), build({ Property: "plan" })];
    expect(age.add([plan, [1]]).value).toEqual({ Any: [age.value, plan.value, 1] });
    const all = age.all().add(plan, 1);
    expect(all.remove([build({ Property: "age" })], build(1)).value).toEqual({
      All: [plan.value],
    });
    expect(all.remove(1).value).toEqual(all.value);
    expect(age.remove(age).value).toEqual({ Any: [] });
  });
});
