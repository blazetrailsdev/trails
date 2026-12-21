import { describe, expect, it } from "vitest";
import { DateTime, Time } from "@blazetrails/date";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Rational } from "@blazetrails/ruby-compat/rational";
import {
  DateTimeWithOffset,
  TimeWithOffset,
  Timestamp,
  TimestampWithOffset,
  TimezoneOffset,
} from "../lib/index.js";
import { assertEqualWithOffset, assertRaises } from "./support/test-utils.js";

const R = (n: number, d: number) => new Rational(n, d);

type Offset = number | "utc" | null;

function newTimestamp<K extends typeof Timestamp = typeof Timestamp>(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number | Rational,
  offset: Offset,
  klass: K = Timestamp as K,
): InstanceType<K> {
  const time = Time.new(year, month, day, hour, minute, second, offset === "utc" ? 0 : offset);
  const subsec = time.subsec;
  return new klass(
    time.toI(),
    subsec instanceof Rational ? subsec : subsec === 0 ? 0 : R(subsec, 1),
    offset,
  ) as InstanceType<K>;
}

function timestampWithOffset(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number | Rational,
  tzOffset: TimezoneOffset,
): TimestampWithOffset {
  return newTimestamp(
    year,
    month,
    day,
    hour,
    minute,
    second,
    tzOffset.observedUtcOffset,
    TimestampWithOffset,
  ).setTimezoneOffset(tzOffset);
}

describe("TCTimestampWithOffset", () => {
  it("class set timezone offset", () => {
    const o = new TimezoneOffset(7200, 0, "TEST");
    for (const t of [
      newTimestamp(2017, 1, 15, 23, 0, 0, null),
      newTimestamp(2017, 1, 15, 23, 0, 0, "utc"),
      newTimestamp(2017, 1, 15, 23, 0, 0, 0),
      newTimestamp(2017, 1, 15, 23, 0, R(11, 10), 0),
      newTimestamp(2017, 1, 15, 23, 0, R(11, 10), 3600),
    ]) {
      const two = TimestampWithOffset.setTimezoneOffset(t, o);
      expect(two).toBeInstanceOf(TimestampWithOffset);
      expect(two.value).toBe(t.value);
      expect(two.subSecond).toEqual(t.subSecond);
      expect(two.utcOffset).toBe(7200);
      expect(two.timezoneOffset).toBe(o);
    }
  });

  it("class set timezone offset timestamp nil", () => {
    const o = new TimezoneOffset(7200, 0, "TEST");
    const error = assertRaises(ArgumentError, () => TimestampWithOffset.setTimezoneOffset(null, o));
    expect(error.message).toMatch(/\btimestamp\b/);
  });

  it("class set timezone offset timezone offset nil", () => {
    const t = newTimestamp(2017, 1, 15, 23, 0, 0, 0);
    const error = assertRaises(ArgumentError, () => TimestampWithOffset.setTimezoneOffset(t, null));
    expect(error.message).toMatch(/\btimezone_offset\b/);
  });

  it("set timezone offset", () => {
    for (const two of [
      newTimestamp(2017, 1, 15, 23, 0, R(11, 10), 0, TimestampWithOffset),
      newTimestamp(2017, 1, 15, 23, 0, R(11, 10), 3600, TimestampWithOffset),
    ]) {
      const o1 = new TimezoneOffset(two.utcOffset!, 0, "TEST");
      const o2 = new TimezoneOffset(0, two.utcOffset!, "TEST");
      expect(two.timezoneOffset).toBeNull();
      expect(two.setTimezoneOffset(o1)).toBe(two);
      expect(two.timezoneOffset).toBe(o1);
      expect(two.setTimezoneOffset(o2)).toBe(two);
      expect(two.timezoneOffset).toBe(o2);
    }
  });

  it("set timezone offset utc", () => {
    const two = TimestampWithOffset.create(
      2017,
      1,
      15,
      23,
      0,
      1,
      R(1, 10),
      "utc",
    ) as TimestampWithOffset;
    const o = new TimezoneOffset(0, 0, "TEST");
    const error = assertRaises(ArgumentError, () => two.setTimezoneOffset(o));
    expect(error.message).toMatch(/\bmatch\b/);
  });

  it("set timezone offset unspecified offset", () => {
    const two = TimestampWithOffset.create(2017, 1, 15, 23, 0, 1, R(1, 10)) as TimestampWithOffset;
    const o = new TimezoneOffset(0, 0, "TEST");
    const error = assertRaises(ArgumentError, () => two.setTimezoneOffset(o));
    expect(error.message).toMatch(/\bmatch\b/);
  });

  it("set timezone offset offset mismatch", () => {
    const two1 = newTimestamp(2017, 1, 15, 23, 0, R(11, 10), 0, TimestampWithOffset);
    const o1a = new TimezoneOffset(3600, 0, "TEST");
    const o1b = new TimezoneOffset(0, 3600, "TEST");
    const two2 = newTimestamp(2017, 1, 15, 23, 0, R(11, 10), 3600, TimestampWithOffset);
    const o2a = new TimezoneOffset(3600, 3600, "TEST");
    const o2b = new TimezoneOffset(0, 0, "TEST");

    for (const [two, offsets] of [
      [two1, [o1a, o1b]],
      [two2, [o2a, o2b]],
    ] as const) {
      for (const o of offsets) {
        const error = assertRaises(ArgumentError, () => two.setTimezoneOffset(o));
        expect(error.message).toMatch(/\bmatch\b/);
      }
    }
  });

  it("set timezone offset nil timezone offset", () => {
    const two = newTimestamp(2017, 1, 15, 23, 0, R(11, 10), 0, TimestampWithOffset);
    const error = assertRaises(ArgumentError, () => two.setTimezoneOffset(null));
    expect(error.message).toMatch(/\btimezone_offset\b/);
  });

  it("strftime", () => {
    const two = timestampWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 3600, "TEST"));
    expect(two.strftime("%H:%M:%S %Z")).toBe("23:00:01 TEST");
    expect(two.strftime("%Z")).toBe("TEST");
    expect(two.strftime("%%Z%Z")).toBe("%ZTEST");
    expect(two.strftime("%Z %Z")).toBe("TEST TEST");
    expect(two.strftime("%Z %%Z %%%Z %%%%Z %%%%%Z")).toBe("TEST %Z %TEST %%Z %%TEST");
  });

  it("strftime handles percent in abbreviation", () => {
    const two = timestampWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 0, "%H:%M:%S"));
    expect(two.strftime("%Z")).toBe("%H:%M:%S");
  });

  it("strftime nil timezone offset", () => {
    const t = newTimestamp(2017, 1, 15, 23, 0, 1, 3600);
    const two = newTimestamp(2017, 1, 15, 23, 0, 1, 3600, TimestampWithOffset);
    expect(two.timezoneOffset).toBeNull();
    expect(two.strftime("%Z")).toBe(t.strftime("%Z"));
  });

  it("strftime nil format", () => {
    const two = timestampWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 3600, "TEST"));
    const error = assertRaises(ArgumentError, () => two.strftime(null));
    expect(error.message).toMatch(/\bformat\b/);
  });

  it("utc", () => {
    const two = timestampWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 0, "TEST"));
    expect(two.utc().constructor).toBe(Timestamp);
  });

  it("to time", () => {
    const o = new TimezoneOffset(0, 3600, "TEST");
    const two = timestampWithOffset(2017, 1, 15, 23, 0, R(11, 10), o);
    const t = two.toTime();
    expect(t).toBeInstanceOf(TimeWithOffset);
    expect((t as TimeWithOffset).timezoneOffset).toBe(o);
    assertEqualWithOffset(Time.new(2017, 1, 15, 23, 0, R(11, 10), 3600), t);
  });

  it("to time nil timezone offset", () => {
    const two = newTimestamp(2017, 1, 15, 23, 0, R(11, 10), 3600, TimestampWithOffset);
    expect(two.timezoneOffset).toBeNull();
    const t = two.toTime();
    expect(t.constructor).toBe(Time);
    assertEqualWithOffset(Time.new(2017, 1, 15, 23, 0, R(11, 10), 3600), t);
  });

  it("to datetime", () => {
    const o = new TimezoneOffset(0, 3600, "TEST");
    const two = timestampWithOffset(2017, 1, 15, 23, 0, R(11, 10), o);
    const dt = two.toDatetime();
    expect(dt).toBeInstanceOf(DateTimeWithOffset);
    expect((dt as DateTimeWithOffset).timezoneOffset).toBe(o);
    assertEqualWithOffset(new DateTime(2017, 1, 15, 23, 0, R(11, 10), R(1, 24)), dt);
  });

  it("to datetime nil timezone offset", () => {
    const two = newTimestamp(2017, 1, 15, 23, 0, R(11, 10), 3600, TimestampWithOffset);
    expect(two.timezoneOffset).toBeNull();
    const dt = two.toDatetime();
    expect(dt.constructor).toBe(DateTime);
    assertEqualWithOffset(new DateTime(2017, 1, 15, 23, 0, R(11, 10), R(1, 24)), dt);
  });

  it("compare", () => {
    const o = new TimezoneOffset(0, 0, "TEST");
    const t1 = newTimestamp(2017, 1, 15, 23, 0, 1, 0);
    const t2 = newTimestamp(2017, 1, 15, 23, 0, 2, 0);
    const two1 = timestampWithOffset(2017, 1, 15, 23, 0, 1, o);
    const two2 = timestampWithOffset(2017, 1, 15, 23, 0, 2, o);
    expect(two1.compareTo(two1)).toBe(0);
    expect(two1.compareTo(t1)).toBe(0);
    expect(t1.compareTo(two1)).toBe(0);
    expect(two1.compareTo(two2)).toBe(-1);
    expect(two1.compareTo(t2)).toBe(-1);
    expect(t1.compareTo(two2)).toBe(-1);
    expect(two2.compareTo(two1)).toBe(1);
    expect(two2.compareTo(t1)).toBe(1);
    expect(t2.compareTo(two1)).toBe(1);
  });

  it("inspect", () => {
    expect(
      timestampWithOffset(2016, 10, 13, 0, 0, 0, new TimezoneOffset(0, 0, "TEST")).inspect(),
    ).toBe(
      "#<TZInfo::TimestampWithOffset: @value=1476316800, @sub_second=0, @utc_offset=0, @utc=false>",
    );
    expect(
      timestampWithOffset(
        2016,
        10,
        13,
        1,
        0,
        R(1, 10),
        new TimezoneOffset(3600, 0, "TEST"),
      ).inspect(),
    ).toBe(
      "#<TZInfo::TimestampWithOffset: @value=1476316800, @sub_second=1/10, @utc_offset=3600, @utc=false>",
    );
    expect(new TimestampWithOffset(1476316800, R(0, 1), "utc").inspect()).toBe(
      "#<TZInfo::TimestampWithOffset: @value=1476316800, @sub_second=0, @utc_offset=0, @utc=true>",
    );
  });

  it("class create returns local timestamp", () => {
    const two = TimestampWithOffset.create(2016, 10, 13, 1, 0, 0, 0, 3600) as TimestampWithOffset;
    expect(two).toBeInstanceOf(TimestampWithOffset);
    expect(two.timezoneOffset).toBeNull();
    expect(two.value).toBe(1476316800);
    expect(two.subSecond).toBe(0);
    expect(two.utcOffset).toBe(3600);
  });

  it("class new returns local timestamp", () => {
    const two = new TimestampWithOffset(1476316800, 0, 3600);
    expect(two).toBeInstanceOf(TimestampWithOffset);
    expect(two.timezoneOffset).toBeNull();
    expect(two.value).toBe(1476316800);
    expect(two.subSecond).toBe(0);
    expect(two.utcOffset).toBe(3600);
  });
});
