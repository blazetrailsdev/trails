import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { beforeEach, expect, it } from "vitest";
import type { DSL } from "../lib/dsl.js";
import type { Feature } from "../lib/feature.js";
import { Flipper } from "../lib/flipper.js";

beforeEach(() => {
  Flipper.unregisterGroups();
  Flipper.configuration = null;
});

type PercentageClass = new (value: unknown) => { value: number | bigint };

export function itShouldBehaveLikeAPercentage(describedClass: PercentageClass): void {
  it("initializes with value", () => {
    const percentage = new describedClass(12);
    expect(percentage.constructor).toBe(describedClass);
  });

  it("converts string values to integers when initializing", () => {
    const percentage = new describedClass("15");
    expect(percentage.value).toEqual(15);
  });

  it("has a value", () => {
    const percentage = new describedClass(19);
    expect(percentage.value).toEqual(19);
  });

  it("raises exception for value higher than 100", () => {
    expect(() => new describedClass(101)).toThrow(
      new ArgumentError("value must be a positive number less than or equal to 100, but was 101"),
    );
  });

  it("raises exception for negative value", () => {
    expect(() => new describedClass(-1)).toThrow(
      new ArgumentError("value must be a positive number less than or equal to 100, but was -1"),
    );
  });
}

export function aDslFeature(newDsl: () => DSL, methodName: "feature" | "get"): void {
  let dsl: DSL;
  let feature: Feature;

  beforeEach(() => {
    dsl = newDsl();
    feature = dsl[methodName]("stats");
  });

  it("returns instance of feature", () => {
    expect(feature).toBeInstanceOf(Flipper.Feature);
  });

  it("sets name", () => {
    expect(feature.name).toEqual("stats");
  });

  it("sets adapter", () => {
    expect(feature.adapter.name).toEqual(dsl.adapter.name);
  });

  it("sets instrumenter", () => {
    expect(feature.instrumenter).toEqualRuby(dsl.instrumenter);
  });

  it("memoizes the feature", () => {
    expect(dsl[methodName]("stats")).toBe(feature);
  });

  it("raises argument error if not string or symbol", () => {
    expect(() => dsl[methodName]({} as never)).toThrow(
      expect.objectContaining({
        name: "ArgumentError",
        message: expect.stringMatching(/must be a String or Symbol/),
      }),
    );
  });
}
