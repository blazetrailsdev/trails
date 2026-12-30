import { describe, it, expect, afterEach } from "vitest";
import { Rational } from "@blazetrails/ruby-compat/rational";
import { BigDecimal } from "@blazetrails/ruby-compat/big-decimal";
import { cmp } from "@blazetrails/ruby-compat/comparable";
import { Range } from "@blazetrails/ruby-compat/range";
import { Date as RubyDate, DateTime as RubyDateTime, Time as RubyTime } from "@blazetrails/date";
import "../../lib/core-ext/date-time/calculations.js";
import * as DateExt from "../../lib/core-ext/date/calculations.js";
import { setZone } from "../../lib/time-zone-config.js";
import { Duration } from "../../lib/duration.js";
import { TimeZone } from "../../lib/values/time-zone.js";
import { TimeWithZone } from "../../lib/time-with-zone.js";

const pd = (year: number, month: number, day: number) => new Temporal.PlainDate(year, month, day);

describe("date calculations aliases", () => {
  afterEach(() => {
    setZone(null);
  });

  it("beginning_of_day aliases", () => {
    expect(DateExt.midnight).toBe(DateExt.beginningOfDay);
    expect(DateExt.atMidnight).toBe(DateExt.beginningOfDay);
    expect(DateExt.atBeginningOfDay).toBe(DateExt.beginningOfDay);
  });

  it("middle_of_day aliases", () => {
    expect(DateExt.midday).toBe(DateExt.middleOfDay);
    expect(DateExt.noon).toBe(DateExt.middleOfDay);
    expect(DateExt.atMidday).toBe(DateExt.middleOfDay);
    expect(DateExt.atNoon).toBe(DateExt.middleOfDay);
    expect(DateExt.atMiddleOfDay).toBe(DateExt.middleOfDay);
  });

  it("end_of_day alias", () => {
    expect(DateExt.atEndOfDay).toBe(DateExt.endOfDay);
  });

  it("in is an alias of since", () => {
    expect(DateExt.in).toBe(DateExt.since);
    expect(DateExt.in(pd(2005, 2, 21), 45).hour).toBe(0);
  });
});

describe("date calculations coercion arms", () => {
  it("plus_without_duration answers the day n days later", () => {
    expect(DateExt.plusWithoutDuration(pd(2005, 2, 21), 3)).toEqual(pd(2005, 2, 24));
  });

  it("minus_without_duration answers a day count against a date", () => {
    const days = DateExt.minusWithoutDuration(pd(2005, 2, 24), pd(2005, 2, 21)) as Rational;
    expect(days).toBeInstanceOf(Rational);
    expect(days.toI()).toBe(3);
    expect(days.denominator).toBe(1n);
    expect(DateExt.minusWithoutDuration(pd(2005, 2, 24), 3)).toEqual(pd(2005, 2, 21));
  });

  it("minus_with_duration subtracts a duration", () => {
    expect(DateExt.minusWithDuration(pd(2017, 1, 3), Duration.days(2))).toEqual(pd(2017, 1, 1));
  });

  it("plus_with_duration widens for a zero sub-day part and not for a zero day part", () => {
    expect(DateExt.plusWithDuration.call(pd(2017, 1, 1), Duration.seconds(0))).toBeInstanceOf(
      RubyTime,
    );
    expect(DateExt.plusWithDuration.call(pd(2017, 1, 1), Duration.minutes(0))).toBeInstanceOf(
      RubyTime,
    );
    expect(DateExt.plusWithDuration.call(pd(2017, 1, 1), Duration.hours(0))).toBeInstanceOf(
      RubyTime,
    );
    expect(DateExt.plusWithDuration.call(pd(2017, 1, 1), Duration.days(0))).toEqual(pd(2017, 1, 1));
    expect(DateExt.plusWithDuration.call(pd(2017, 1, 1), Duration.months(0))).toEqual(
      pd(2017, 1, 1),
    );
  });

  it("plus_with_duration drops the zeroes of a non-zero duration", () => {
    expect(
      DateExt.plusWithDuration.call(pd(2017, 1, 1), Duration.days(1).plus(Duration.seconds(0))),
    ).toEqual(pd(2017, 1, 2));
  });

  it("plus_with_duration applies the parts in merge order", () => {
    expect(
      DateExt.plusWithDuration.call(pd(2017, 1, 30), Duration.months(1).plus(Duration.days(1))),
    ).toEqual(pd(2017, 3, 1));
    expect(
      DateExt.plusWithDuration.call(pd(2017, 1, 30), Duration.days(1).plus(Duration.months(1))),
    ).toEqual(pd(2017, 2, 28));
  });

  it("plus_with_duration appends new keys in the other duration's own order", () => {
    const dayThenMonth = Duration.days(1).plus(Duration.months(1));
    const monthThenDay = Duration.months(1).plus(Duration.days(1));
    expect(DateExt.plusWithDuration.call(pd(2017, 1, 30), dayThenMonth)).toEqual(pd(2017, 2, 28));
    expect(DateExt.plusWithDuration.call(pd(2017, 1, 30), monthThenDay)).toEqual(pd(2017, 3, 1));
    expect(
      (
        DateExt.plusWithDuration.call(
          pd(2017, 1, 30),
          Duration.seconds(1).plus(dayThenMonth),
        ) as TimeWithZone
      ).toDate(),
    ).toEqual(pd(2017, 2, 28));
    expect(
      (
        DateExt.plusWithDuration.call(
          pd(2017, 1, 30),
          Duration.seconds(1).plus(monthThenDay),
        ) as TimeWithZone
      ).toDate(),
    ).toEqual(pd(2017, 3, 1));
  });

  it("compare_without_coercion orders two dates", () => {
    expect(DateExt.compareWithoutCoercion(pd(2005, 2, 21), pd(2005, 2, 22))).toBe(-1);
    expect(DateExt.compareWithoutCoercion(pd(2005, 2, 21), pd(2005, 2, 21))).toBe(0);
    expect(DateExt.compareWithoutCoercion(pd(2005, 2, 22), pd(2005, 2, 21))).toBe(1);
  });

  it("compare_with_coercion widens the day to midnight at offset 0", () => {
    const date = pd(2005, 2, 21);
    const midnight = date.toZonedDateTime("UTC").toInstant();
    expect(DateExt.compareWithCoercion(date, midnight.add({ hours: 1 }))).toBe(-1);
    expect(DateExt.compareWithCoercion(date, midnight)).toBe(0);
    expect(DateExt.compareWithCoercion(date, midnight.subtract({ hours: 1 }))).toBe(1);
    expect(DateExt.compareWithCoercion(date, new Date(midnight.epochMilliseconds))).toBe(0);
    expect(DateExt.compareWithCoercion(date, TimeZone.find("UTC")!.local(2005, 2, 21))).toBe(0);
  });
});

describe("find_beginning_of_week!", () => {
  it("renders the offending day the way Ruby interpolates it", () => {
    expect(() => DateExt.findBeginningOfWeekBang(":sundy")).toThrow(
      "Invalid beginning of week: sundy",
    );
    expect(() => DateExt.findBeginningOfWeekBang("monday")).toThrow(
      "Invalid beginning of week: monday",
    );
  });

  it("returns the week start it was given", () => {
    expect(DateExt.findBeginningOfWeekBang(":friday")).toBe(":friday");
  });
});

describe("Date#plus and #minus with a Duration", () => {
  it("accepts a Duration at the type level and dispatches to its since and ago", () => {
    const today = new RubyDate(2005, 2, 21);
    expect(today.plus(Duration.days(1))).toEqualRuby(new RubyDate(2005, 2, 22));
    expect(RubyDate.current().plus(Duration.days(1))).toEqualRuby(RubyDate.current().plus(1));
    expect(today.minus(Duration.days(1))).toEqualRuby(new RubyDate(2005, 2, 20));
  });
});

describe("Date#<=> across Time and Duration", () => {
  const time = RubyTime.utc(2020, 1, 2);
  const twz = new TimeWithZone(time, TimeZone.find("UTC")!);

  it("orders a Date or DateTime against a Time or TimeWithZone, in either order", () => {
    for (const date of [RubyDate.civil(2020, 1, 1), new RubyDateTime(2020, 1, 1)]) {
      for (const other of [time, twz]) {
        expect([cmp(date, other), cmp(other, date)]).toEqual([-1, 1]);
        expect(new Range<unknown>(date, other).end).toBe(other);
      }
    }
    expect(new RubyDate(2020, 1, 1).cmp(time)).toBe(-1);
  });

  it("orders an infinite Float against a Duration", () => {
    const duration = Duration.seconds(5);
    expect([cmp(-Infinity, duration), cmp(Infinity, duration)]).toEqual([-1, 1]);
    expect(new Range<unknown>(-Infinity, duration).end).toBe(duration);
  });

  it("Date#<=> compares a Numeric with its ajd and raises for a NaN", () => {
    const date = new Temporal.PlainDate(2020, 1, 1);
    expect(cmp(date, new Rational(1, 2))).toBe(1);
    expect(cmp(date, new BigDecimal("Infinity"))).toBe(-1);
    expect(cmp(-Infinity, date)).toBe(-1);
    expect(() => cmp(date, NaN)).toThrow("comparison of Rational with NaN failed");
    expect(() => cmp(new RubyDateTime(2020, 1, 1, 12), NaN)).toThrow(
      "comparison of Integer with NaN failed",
    );
    expect(() => cmp(date, new BigDecimal("NaN"))).toThrow(
      "comparison of Rational with BigDecimal failed",
    );
  });
});
