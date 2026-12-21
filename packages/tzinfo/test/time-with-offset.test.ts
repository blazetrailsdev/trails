import { describe, expect, it } from "vitest";
import { DateTime, Time } from "@blazetrails/date";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Rational } from "@blazetrails/ruby-compat/rational";
import { DateTimeWithOffset, TimeWithOffset, TimezoneOffset } from "../lib/index.js";
import { assertEqualWithOffset, assertNilOrEqual, assertRaises } from "./support/test-utils.js";

const R = (n: number, d: number) => new Rational(n, d);

function timeWithOffset(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number | Rational,
  tzOffset: TimezoneOffset,
): TimeWithOffset {
  return (
    TimeWithOffset.new(
      year,
      month,
      day,
      hour,
      minute,
      second,
      tzOffset.observedUtcOffset,
    ) as TimeWithOffset
  ).setTimezoneOffset(tzOffset);
}

function assertIsTimeOrTimeWithOffsetWithNilTimezoneOffset(value: unknown): void {
  if (value instanceof TimeWithOffset) {
    expect(value.timezoneOffset).toBeNull();
  } else {
    expect((value as Time).constructor).toBe(Time);
  }
}

const newTwo = (...args: Parameters<typeof Time.new>) =>
  TimeWithOffset.new(...args) as TimeWithOffset;

describe("TCTimeWithOffset", () => {
  it("set timezone offset unchanged offset", () => {
    for (const two of [
      newTwo(2017, 1, 15, 23, 0, R(11, 10), 0),
      newTwo(2017, 1, 15, 23, 0, R(11, 10), 3600),
    ]) {
      const o1 = new TimezoneOffset(two.utcOffset, 0, "TEST");
      const o2 = new TimezoneOffset(0, two.utcOffset, "TEST");
      expect(two.timezoneOffset).toBeNull();
      expect(two.setTimezoneOffset(o1)).toBe(two);
      expect(two.timezoneOffset).toBe(o1);
      expect(two.setTimezoneOffset(o2)).toBe(two);
      expect(two.timezoneOffset).toBe(o2);
    }
  });

  it("set timezone offset set offset", () => {
    const o = new TimezoneOffset(3600, 0, "TEST");
    for (const two of [
      TimeWithOffset.utc(2017, 1, 15, 23, 0, R(11, 10)) as TimeWithOffset,
      newTwo(2017, 1, 15, 23, 0, R(11, 10), 0),
      newTwo(2017, 1, 15, 22, 0, R(11, 10), -3600),
    ]) {
      expect(two.timezoneOffset).toBeNull();
      expect(two.setTimezoneOffset(o)).toBe(two);
      expect(two.timezoneOffset).toBe(o);
      assertEqualWithOffset(Time.new(2017, 1, 16, 0, 0, R(11, 10), 3600), two);
    }
  });

  it("set timezone offset utc", () => {
    const two = TimeWithOffset.utc(2017, 1, 15, 23, 0, R(11, 10)) as TimeWithOffset;
    const o = new TimezoneOffset(0, 0, "TEST");
    expect(two.isUtc()).toBe(true);
    expect(two.setTimezoneOffset(o)).toBe(two);
    expect(two.timezoneOffset).toBe(o);
    assertEqualWithOffset(Time.new(2017, 1, 15, 23, 0, R(11, 10), 0), two);
  });

  it("set timezone offset nil timezone offset", () => {
    const two = newTwo(2017, 1, 15, 23, 0, R(11, 10), 0);
    const error = assertRaises(ArgumentError, () => two.setTimezoneOffset(null));
    expect(error.message).toMatch(/\btimezone_offset\b/);
  });

  it("strftime", () => {
    const two = timeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 3600, "TEST"));
    expect(two.strftime("%H:%M:%S %Z")).toBe("23:00:01 TEST");
    expect(two.strftime("%Z")).toBe("TEST");
    expect(two.strftime("%%Z%Z")).toBe("%ZTEST");
    expect(two.strftime("%Z %Z")).toBe("TEST TEST");
    expect(two.strftime("%Z %%Z %%%Z %%%%Z %%%%%Z")).toBe("TEST %Z %TEST %%Z %%TEST");
  });

  it("strftime handles percent in abbreviation", () => {
    const two = timeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 0, "%H:%M:%S"));
    expect(two.strftime("%Z")).toBe("%H:%M:%S");
  });

  it("strftime nil timezone offset", () => {
    const t = Time.new(2017, 1, 15, 23, 0, 1, 3600);
    const two = newTwo(2017, 1, 15, 23, 0, 1, 3600);
    expect(two.timezoneOffset).toBeNull();
    expect(two.strftime("%Z")).toBe(t.strftime("%Z"));
  });

  it("strftime nil format", () => {
    const two = timeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 0, "TEST"));
    const error = assertRaises(ArgumentError, () => two.strftime(null as unknown as string));
    expect(error.message).toMatch(/\bformat\b/);
  });

  it("add", () => {
    const two = timeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 3600, "TEST"));
    assertIsTimeOrTimeWithOffsetWithNilTimezoneOffset(two.plus(1));
  });

  it("subtract seconds", () => {
    const two = timeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 3600, "TEST"));
    assertIsTimeOrTimeWithOffsetWithNilTimezoneOffset(two.minus(1));
  });

  it("subtract time", () => {
    const two = timeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 3600, "TEST"));
    expect(two.minus(Time.utc(2017, 1, 15, 22, 0, 0))).toBe(1);
  });

  it("subtract time with offset", () => {
    const two1 = timeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 3600, "TEST"));
    const two2 = timeWithOffset(2017, 1, 15, 23, 0, 0, new TimezoneOffset(0, 3600, "TEST"));
    expect(two1.minus(two2)).toBe(1);
  });

  it("compare", () => {
    const o = new TimezoneOffset(0, 0, "TEST");
    const t1 = Time.new(2017, 1, 15, 23, 0, 1, 0);
    const t2 = Time.new(2017, 1, 15, 23, 0, 2, 0);
    const two1 = timeWithOffset(2017, 1, 15, 23, 0, 1, o);
    const two2 = timeWithOffset(2017, 1, 15, 23, 0, 2, o);
    expect(two1.compare(two1)).toBe(0);
    expect(two1.compare(t1)).toBe(0);
    expect(t1.compare(two1)).toBe(0);
    expect(two1.compare(two2)).toBe(-1);
    expect(two1.compare(t2)).toBe(-1);
    expect(t1.compare(two2)).toBe(-1);
    expect(two2.compare(two1)).toBe(1);
    expect(two2.compare(t1)).toBe(1);
    expect(t2.compare(two1)).toBe(1);
  });

  it("dst", () => {
    const two1 = timeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 0, "TEST"));
    const two2 = timeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 3600, "TEST"));
    const two3 = timeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(3600, 0, "TEST"));
    const two4 = timeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(3600, 3600, "TEST"));
    expect(two1.isDst()).toBe(false);
    expect(two2.isDst()).toBe(true);
    expect(two3.isDst()).toBe(false);
    expect(two4.isDst()).toBe(true);
  });

  it("dst nil timezone offset", () => {
    const two = newTwo(2017, 1, 15, 23, 0, 1, 3600);
    expect(two.timezoneOffset).toBeNull();
    expect(two.isDst()).toBe(false);
  });

  it("eql", () => {
    const o = new TimezoneOffset(0, 0, "TEST");
    const t1 = Time.new(2017, 1, 15, 23, 0, 1, 0);
    const t2 = Time.new(2017, 1, 15, 23, 0, 2, 0);
    const two1 = timeWithOffset(2017, 1, 15, 23, 0, 1, o);
    const two2 = timeWithOffset(2017, 1, 15, 23, 0, 2, o);
    expect(two1.eql(two1)).toBe(true);
    expect(two1.eql(t1)).toBe(true);
    expect(t1.eql(two1)).toBe(true);
    expect(two1.eql(two2)).toBe(false);
    expect(two1.eql(t2)).toBe(false);
    expect(t1.eql(two2)).toBe(false);
  });

  it("getgm", () => {
    const two = timeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 0, "TEST"));
    assertIsTimeOrTimeWithOffsetWithNilTimezoneOffset(two.getutc());
  });

  it("getlocal", () => {
    const two = timeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 0, "TEST"));
    assertIsTimeOrTimeWithOffsetWithNilTimezoneOffset(two.getlocal());
  });

  it("getlocal 0", () => {
    const two = timeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 0, "TEST"));
    const local = two.getlocal(0);
    expect(local.utcOffset).toBe(0);
    assertIsTimeOrTimeWithOffsetWithNilTimezoneOffset(two.getlocal(0));
  });

  it("getutc", () => {
    const two = timeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 0, "TEST"));
    assertIsTimeOrTimeWithOffsetWithNilTimezoneOffset(two.getutc());
  });

  it("gmtime", () => {
    const two = timeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(3600, 0, "TEST"));
    expect(two.gmtime()).toBe(two);
    expect(two.isUtc()).toBe(true);
    expect(two.timezoneOffset).toBeNull();
  });

  it("isdst", () => {
    const two1 = timeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 0, "TEST"));
    const two2 = timeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 3600, "TEST"));
    const two3 = timeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(3600, 0, "TEST"));
    const two4 = timeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(3600, 3600, "TEST"));
    expect(two1.isdst).toBe(false);
    expect(two2.isdst).toBe(true);
    expect(two3.isdst).toBe(false);
    expect(two4.isdst).toBe(true);
  });

  it("isdst nil timezone offset", () => {
    const two = newTwo(2017, 1, 15, 23, 0, 1, 3600);
    expect(two.timezoneOffset).toBeNull();
    expect(two.isdst).toBe(false);
  });

  it("localtime without offset", () => {
    const two = timeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 0, "TEST"));
    expect(two.localtime()).toBe(two);
    expect(two.timezoneOffset).toBeNull();
  });

  it("localtime with offset", () => {
    const two = timeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 0, "TEST"));
    expect(two.localtime(3600)).toBe(two);
    expect(two.utcOffset).toBe(3600);
    expect(two.timezoneOffset).toBeNull();
  });

  it("localtime with offset unchanged", () => {
    const two = timeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(3600, 0, "TEST"));
    expect(two.localtime(3600)).toBe(two);
    expect(two.utcOffset).toBe(3600);
    expect(two.timezoneOffset).toBeNull();
  });

  it("round", () => {
    const o = new TimezoneOffset(3600, 0, "TEST");
    const two = timeWithOffset(2017, 1, 15, 23, 0, R(111, 100), o);
    const r = two.round();
    const r0 = two.round(0);
    const r1 = two.round(1);
    for (const result of [r, r0, r1]) {
      expect(result).toBeInstanceOf(TimeWithOffset);
      expect((result as TimeWithOffset).timezoneOffset).toBe(o);
    }
    assertEqualWithOffset(Time.new(2017, 1, 15, 23, 0, 1, 3600), r);
    assertEqualWithOffset(Time.new(2017, 1, 15, 23, 0, 1, 3600), r0);
    assertEqualWithOffset(Time.new(2017, 1, 15, 23, 0, R(11, 10), 3600), r1);
  });

  it("round nil timezone offset", () => {
    const two = newTwo(2017, 1, 15, 23, 0, R(111, 100), 3600);
    expect(two.timezoneOffset).toBeNull();
    const r = two.round();
    const r0 = two.round(0);
    const r1 = two.round(1);
    for (const result of [r, r0, r1]) expect(result.constructor).toBe(Time);
    assertEqualWithOffset(Time.new(2017, 1, 15, 23, 0, 1, 3600), r);
    assertEqualWithOffset(Time.new(2017, 1, 15, 23, 0, 1, 3600), r0);
    assertEqualWithOffset(Time.new(2017, 1, 15, 23, 0, R(11, 10), 3600), r1);
  });

  // PERMANENT-SKIP: upstream — Time#succ is not supported (tc_time_with_offset.rb:278)
  it.skip("succ", () => {});

  it("to a", () => {
    const two1 = timeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 0, "TEST"));
    const two2 = timeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 3600, "TEST"));
    const two3 = timeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(3600, 0, "TEST"));
    const two4 = timeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(3600, 3600, "TEST"));
    expect(two1.toA()).toEqual([1, 0, 23, 15, 1, 2017, 0, 15, false, "TEST"]);
    expect(two2.toA()).toEqual([1, 0, 23, 15, 1, 2017, 0, 15, true, "TEST"]);
    expect(two3.toA()).toEqual([1, 0, 23, 15, 1, 2017, 0, 15, false, "TEST"]);
    expect(two4.toA()).toEqual([1, 0, 23, 15, 1, 2017, 0, 15, true, "TEST"]);
  });

  it("to a nil timezone offset", () => {
    const t = Time.new(2017, 1, 15, 23, 0, 1, 3600);
    const two = newTwo(2017, 1, 15, 23, 0, 1, 3600);
    expect(two.timezoneOffset).toBeNull();
    expect(two.toA()).toEqual(t.toA());
  });

  it("utc", () => {
    const two = timeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(3600, 0, "TEST"));
    expect(two.utc()).toBe(two);
    expect(two.isUtc()).toBe(true);
    expect(two.timezoneOffset).toBeNull();
  });

  it("zone", () => {
    const two1 = timeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(3600, 0, "TEST"));
    const two2 = (TimeWithOffset.utc(2017, 1, 15, 23, 0, 1) as TimeWithOffset).setTimezoneOffset(
      new TimezoneOffset(0, 0, "GMT"),
    );
    expect(two1.zone).toBe("TEST");
    expect(two2.zone).toBe("GMT");
  });

  it("zone nil timezone offset", () => {
    const t = Time.new(2017, 1, 15, 23, 0, 1, 3600);
    const two = newTwo(2017, 1, 15, 23, 0, 1, 3600);
    expect(two.timezoneOffset).toBeNull();
    assertNilOrEqual(t.zone, two.zone);
  });

  it("to datetime", () => {
    const o = new TimezoneOffset(3600, 0, "TEST");
    const two = timeWithOffset(2017, 1, 15, 23, 0, R(11, 10), o);
    const d = two.toDatetime();
    expect(d).toBeInstanceOf(DateTimeWithOffset);
    expect((d as DateTimeWithOffset).timezoneOffset).toBe(o);
    assertEqualWithOffset(new DateTime(2017, 1, 15, 23, 0, R(11, 10), R(1, 24)), d);
  });

  it("to datetime nil timezone offset", () => {
    const two = newTwo(2017, 1, 15, 23, 0, R(11, 10), 3600);
    expect(two.timezoneOffset).toBeNull();
    const d = two.toDatetime();
    expect(d.constructor).toBe(DateTime);
    assertEqualWithOffset(new DateTime(2017, 1, 15, 23, 0, R(11, 10), R(1, 24)), d);
  });

  it("class at returns local time", () => {
    const two = TimeWithOffset.at(1484521201) as TimeWithOffset;
    expect(two).toBeInstanceOf(TimeWithOffset);
    expect(two.timezoneOffset).toBeNull();
    expect(two.toI()).toBe(1484521201);
  });

  it("class new returns local time", () => {
    const two = newTwo(2017, 1, 15, 23, 0, 1, 0);
    expect(two).toBeInstanceOf(TimeWithOffset);
    expect(two.timezoneOffset).toBeNull();
    expect(two.toI()).toBe(1484521201);
  });

  it("class utc returns local time", () => {
    const two = TimeWithOffset.utc(2017, 1, 15, 23, 0, 1) as TimeWithOffset;
    expect(two).toBeInstanceOf(TimeWithOffset);
    expect(two.timezoneOffset).toBeNull();
    expect(two.toI()).toBe(1484521201);
  });
});
