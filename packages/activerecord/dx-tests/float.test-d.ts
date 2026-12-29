import { describe, expectTypeOf, it } from "vitest";
import type { Base } from "@blazetrails/activerecord";
import { Duration } from "@blazetrails/activesupport";
import {
  distanceOfTimeInWords,
  numberToCurrency,
  numberToHuman,
  numberToHumanSize,
  numberToPercentage,
  numberToPhone,
  numberWithDelimiter,
  numberWithPrecision,
  pluralize,
} from "@blazetrails/actionview";
import { round, type Float } from "@blazetrails/ruby-compat/numeric";

declare const float: Float;
declare const record: Base;
declare const Model: typeof Base;

describe("a Float is a number to every helper that takes one", () => {
  it("in ruby-compat and activesupport", () => {
    expectTypeOf(round(float)).toEqualTypeOf<number>();
    expectTypeOf(round(float, 2)).toEqualTypeOf<number>();
    for (const unit of ["seconds", "minutes", "hours", "days", "weeks", "months", "years"] as const)
      expectTypeOf(Duration[unit](float)).toEqualTypeOf<Duration>();
    expectTypeOf(Duration.fortnights(float)).toEqualTypeOf<Duration>();
  });

  it("in actionview", () => {
    for (const helper of [
      numberToCurrency,
      numberToHuman,
      numberToHumanSize,
      numberToPercentage,
      numberToPhone,
      numberWithDelimiter,
      numberWithPrecision,
    ])
      helper(float);
    expectTypeOf(pluralize(float, "person")).toEqualTypeOf<string>();
    expectTypeOf(distanceOfTimeInWords(float, float)).toEqualTypeOf<string>();
  });

  it("in activerecord", () => {
    expectTypeOf(record.increment("score", float)).toEqualTypeOf<Base>();
    expectTypeOf(record.decrement("score", float)).toEqualTypeOf<Base>();
    expectTypeOf(record.incrementBang("score", float)).toEqualTypeOf<Promise<Base>>();
    expectTypeOf(record.decrementBang("score", float)).toEqualTypeOf<Promise<Base>>();
    expectTypeOf(Model.updateCounters(1, { score: float })).toEqualTypeOf<Promise<number>>();
    expectTypeOf(Model.incrementCounter("score", 1, { by: float })).toEqualTypeOf<
      Promise<number>
    >();
  });

  it("but a plain number is not a Float", () => {
    expectTypeOf<number>().not.toExtend<Float>();
    expectTypeOf<Float>().not.toExtend<number>();
  });
});
