import { beforeEach, describe, expect, it } from "vitest";
import { DateTime as RubyDateTime, Time as RubyTime } from "@blazetrails/date";
import { Rational } from "@blazetrails/ruby-compat/rational";
import { TimeWithZone } from "../../lib/time-with-zone.js";
import { TimeZone } from "../../lib/values/time-zone.js";
import { toTime } from "../../lib/core-ext/date-time/compatibility.js";
import { toTime as stringToTime } from "../../lib/core-ext/string/conversions.js";
import { assertNotPredicate, assertPredicate } from "../../lib/testing/assertions.js";
import { withEnvTz } from "../../lib/time-zone-test-helpers.js";

function utcOffset(time: RubyTime | Temporal.ZonedDateTime): number {
  return time instanceof RubyTime ? time.utcOffset : Number(time.offsetNanoseconds) / 1_000_000_000;
}

function getutc(time: Temporal.ZonedDateTime): Temporal.ZonedDateTime {
  return time.withTimeZone("UTC");
}

describe("DateAndTimeCompatibilityTest", () => {
  let utcTime: RubyTime;
  let dateTime: Temporal.ZonedDateTime;
  const utcOffsetValue = 3600;
  let zone: TimeZone;

  beforeEach(() => {
    utcTime = RubyTime.utc(2016, 4, 23, 14, 11, 12);
    dateTime = Temporal.PlainDateTime.from("2016-04-23T14:11:12").toZonedDateTime("UTC");
    zone = TimeZone.find("London")!;
  });

  it("time to time preserves timezone", async () => {
    await withEnvTz("US/Eastern", () => {
      const source = new RubyTime(2016, 4, 23, 15, 11, 12, 3600);
      const time = source.toTime();

      expect(time).toBeInstanceOf(RubyTime);
      expect(getutc(time.toZonedDateTime()).epochNanoseconds).toEqual(
        utcTime.toZonedDateTime().epochNanoseconds,
      );
      expect(utcOffset(time)).toEqual(utcOffsetValue);
      expect(time).toBe(source);
    });
  });

  it("time to time frozen preserves timezone", async () => {
    await withEnvTz("US/Eastern", () => {
      const source = Object.freeze(new RubyTime(2016, 4, 23, 15, 11, 12, 3600)) as RubyTime;
      const time = source.toTime();

      expect(time).toBeInstanceOf(RubyTime);
      expect(getutc(time.toZonedDateTime()).epochNanoseconds).toEqual(
        utcTime.toZonedDateTime().epochNanoseconds,
      );
      expect(utcOffset(time)).toEqual(utcOffsetValue);
      expect(time).toBe(source);
      assertPredicate(time, (t) => Object.isFrozen(t));
    });
  });

  it("datetime to time preserves timezone", async () => {
    await withEnvTz("US/Eastern", () => {
      const source = new RubyDateTime(2016, 4, 23, 15, 11, 12, new Rational(1, 24));
      const time = toTime(source);

      expect(time).toBeInstanceOf(RubyTime);
      expect(getutc(time.toZonedDateTime()).epochNanoseconds).toEqual(
        utcTime.toZonedDateTime().epochNanoseconds,
      );
      expect(utcOffset(time)).toEqual(utcOffsetValue);
    });
  });

  it("datetime to time frozen preserves timezone", async () => {
    await withEnvTz("US/Eastern", () => {
      const source = Object.freeze(
        new RubyDateTime(2016, 4, 23, 15, 11, 12, new Rational(1, 24)),
      ) as RubyDateTime;
      const time = toTime(source);

      expect(time).toBeInstanceOf(RubyTime);
      expect(getutc(time.toZonedDateTime()).epochNanoseconds).toEqual(
        utcTime.toZonedDateTime().epochNanoseconds,
      );
      expect(utcOffset(time)).toEqual(utcOffsetValue);
      assertNotPredicate(time, (t) => Object.isFrozen(t));
    });
  });

  it("twz to time preserves timezone", async () => {
    await withEnvTz("US/Eastern", () => {
      let source = new TimeWithZone(utcTime.toZonedDateTime().toInstant(), zone);
      let time = source.toTime();

      expect(time).toBeInstanceOf(RubyTime);
      expect(time.getutc().toZonedDateTime().epochNanoseconds).toEqual(
        utcTime.toZonedDateTime().epochNanoseconds,
      );
      expect(time.getutc()).toBeInstanceOf(RubyTime);
      expect(utcOffset(time)).toEqual(utcOffsetValue);

      source = new TimeWithZone(dateTime.toInstant(), zone);
      time = source.toTime();

      expect(time).toBeInstanceOf(RubyTime);
      expect(time.getutc().toZonedDateTime().epochNanoseconds).toEqual(dateTime.epochNanoseconds);
      expect(time.getutc()).toBeInstanceOf(RubyTime);
      expect(utcOffset(time)).toEqual(utcOffsetValue);
    });
  });

  it("twz to time frozen preserves timezone", async () => {
    await withEnvTz("US/Eastern", () => {
      let source = new TimeWithZone(utcTime.toZonedDateTime().toInstant(), zone).freeze();
      let time = source.toTime();

      expect(time).toBeInstanceOf(RubyTime);
      expect(time.getutc().toZonedDateTime().epochNanoseconds).toEqual(
        utcTime.toZonedDateTime().epochNanoseconds,
      );
      expect(time.getutc()).toBeInstanceOf(RubyTime);
      expect(utcOffset(time)).toEqual(utcOffsetValue);
      assertNotPredicate(time, (t) => Object.isFrozen(t));

      source = new TimeWithZone(dateTime.toInstant(), zone).freeze();
      time = source.toTime();

      expect(time).toBeInstanceOf(RubyTime);
      expect(time.getutc().toZonedDateTime().epochNanoseconds).toEqual(dateTime.epochNanoseconds);
      expect(time.getutc()).toBeInstanceOf(RubyTime);
      expect(utcOffset(time)).toEqual(utcOffsetValue);
      assertNotPredicate(time, (t) => Object.isFrozen(t));
    });
  });

  it("string to time preserves timezone", async () => {
    await withEnvTz("US/Eastern", () => {
      const source = "2016-04-23T15:11:12+01:00";
      const time = stringToTime(source)!;

      expect(time).toBeInstanceOf(RubyTime);
      expect(getutc(time.toZonedDateTime()).epochNanoseconds).toEqual(
        utcTime.toZonedDateTime().epochNanoseconds,
      );
      expect(utcOffset(time)).toEqual(utcOffsetValue);
    });
  });

  it("string to time frozen preserves timezone", async () => {
    await withEnvTz("US/Eastern", () => {
      const source = "2016-04-23T15:11:12+01:00";
      const time = stringToTime(source)!;

      expect(time).toBeInstanceOf(RubyTime);
      expect(getutc(time.toZonedDateTime()).epochNanoseconds).toEqual(
        utcTime.toZonedDateTime().epochNanoseconds,
      );
      expect(utcOffset(time)).toEqual(utcOffsetValue);
      assertNotPredicate(time, (t) => Object.isFrozen(t));
    });
  });
});
