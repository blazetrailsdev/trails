import { Cron, Duration, Fugit } from "@blazetrails/fugit";
import type { EoTime } from "@blazetrails/et-orbi";
import { describe, expectTypeOf, it } from "vitest";

describe("Fugit", () => {
  it("parses a cron or a duration, or answers nil", () => {
    expectTypeOf(Fugit.parseCron("0 0 1 jan *")).toEqualTypeOf<Cron | null>();
    expectTypeOf(Fugit.parseDuration("1y2M")).toEqualTypeOf<Duration | null>();
    expectTypeOf(Fugit.parse("every day at noon")).toEqualTypeOf<
      Cron | Cron[] | Duration | EoTime | null
    >();
  });

  it("raises instead of nil in the do_ forms", () => {
    expectTypeOf(Fugit.doParseCron("0 0 1 jan *")).toEqualTypeOf<Cron>();
    expectTypeOf(Fugit.doParseDuration("1y2M")).toEqualTypeOf<Duration>();
  });
});

describe("Cron", () => {
  it("answers the times around one", () => {
    const cron = Fugit.doParseCron("0 0 * * 0");
    expectTypeOf(cron.nextTime()).toEqualTypeOf<EoTime>();
    expectTypeOf(cron.previousTime()).toEqualTypeOf<EoTime>();
    expectTypeOf(cron.isMatch("2017-08-27")).toEqualTypeOf<boolean>();
    expectTypeOf(cron.toCronS()).toEqualTypeOf<string>();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'next_time' for nil
    Fugit.parseCron("nada").nextTime();
  });
});
