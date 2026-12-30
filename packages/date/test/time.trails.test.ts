import { afterEach, describe, expect, it, vi } from "vitest";
import { ArgumentError, Date as RbDate, DateTime } from "../lib/date.js";
import { Time, Timezone, resetLocalTimeZoneId } from "../lib/time.js";
import { BigDecimal } from "@blazetrails/ruby-compat/big-decimal";
import { Complex } from "@blazetrails/ruby-compat/complex";
import { FrozenError } from "@blazetrails/ruby-compat/frozen-error";
import {
  Rational,
  env,
  rbFSend,
  rbObjInstanceVariables,
  rbObjIvarSet,
  rbObjRespondTo,
  setEnv,
  toF,
} from "@blazetrails/ruby-compat";

describe("Time#utc?, #getutc and #getlocal on an Instant and a JS Date", () => {
  afterEach(() => {
    resetLocalTimeZoneId();
  });

  it("answers a zoned time at the same instant", () => {
    resetLocalTimeZoneId("America/New_York");
    const instant = Temporal.Instant.from("2020-01-02T03:04:05.123456Z");
    const date = new globalThis.Date(globalThis.Date.UTC(2020, 0, 2, 3, 4, 5));

    for (const time of [instant, date]) {
      expect(rbObjRespondTo(time, "getutc")).toBe(true);
      expect(rbFSend(time, "isUtc")).toBe(false);
    }
    expect(String(rbFSend(instant, "getutc"))).toBe("2020-01-02T03:04:05.123456+00:00[UTC]");
    expect(String(rbFSend(date, "getutc"))).toBe("2020-01-02T03:04:05+00:00[UTC]");
    expect(String(rbFSend(date, "getlocal"))).toBe("2020-01-01T22:04:05-05:00[America/New_York]");
    expect(rbObjRespondTo(Temporal.PlainDate.from("2020-01-02"), "getutc")).toBe(false);
  });
});

describe("Time with a BigDecimal or a Complex", () => {
  it("keeps the fraction", () => {
    const at = (value: unknown) => Time.at(value).utc().toF();
    expect(at(new BigDecimal("1698849000.75"))).toBe(1698849000.7500002);
    expect(at(new Complex(5.5, 0))).toBe(5.5);
    const sum = Time.at(0).plus(new BigDecimal("1.5") as unknown as Rational);
    expect(sum.toF()).toBe(1.5);
  });
});

describe('Time.now after ENV["TZ"] is assigned', () => {
  it("reads the new zone with no reset of its own", () => {
    const oldTz = env.TZ;
    const zone = Time.now().zone;
    try {
      setEnv("TZ", "America/New_York");
      expect(Time.now().zone).toMatch(/^E[SD]T$/);
      setEnv("TZ", "Asia/Tokyo");
      expect(Time.now().zone).toBe("JST");
    } finally {
      setEnv("TZ", oldTz);
    }
    expect(Time.now().zone).toBe(zone);
  });
});

describe("Time", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    resetLocalTimeZoneId();
  });

  it("Time.utc builds a UTC time", () => {
    const time = Time.utc(2008, 3, 1, 6, 0, 0);
    expect(time.zone).toBe("UTC");
    expect(time.strftime("%Y-%m-%d %H:%M:%S %z %Z")).toBe("2008-03-01 06:00:00 +0000 UTC");
  });

  it("reads seconds and subseconds together in one strftime format", () => {
    const time = Time.at(1000000000, 123456789, "nsec", { in: "UTC" });
    expect(time.strftime("%s %L %N")).toBe("1000000000 123 123456789");
  });

  it("Time.at builds a local time from the seconds since the Epoch", () => {
    vi.spyOn(Temporal.Now, "timeZoneId").mockReturnValue("UTC");
    resetLocalTimeZoneId();
    expect(Time.at(946684800).strftime("%Y-%m-%d %H:%M:%S %z")).toBe("2000-01-01 00:00:00 +0000");
    expect(Time.at(Number("946684800.123456789")).nsec).toBe(123456835);
    expect(Time.at(946684800, 123456.789).nsec).toBe(123456789);
    expect(Time.at(new Rational(1, 3)).nsec).toBe(333333333);
    expect(Time.at(-0.5).nsec).toBe(500000000);
    expect(Time.at(-0.5).strftime("%Y-%m-%d %H:%M:%S")).toBe("1969-12-31 23:59:59");
  });

  it("Time.new carries a day past the end of the month into the next, as MRI does", () => {
    const wall = (t: Time) => [t.year, t.mon, t.day, t.hour, t.min, t.sec];
    expect(wall(Time.new(2026, 2, 30, 1, 2, 3, 0))).toEqual([2026, 3, 2, 1, 2, 3]);
    expect(wall(Time.new(2025, 2, 29, 24, 0, 0, 0))).toEqual([2025, 3, 2, 0, 0, 0]);
    expect(wall(Time.new(2024, 2, 29, 0, 0, 0, 0))).toEqual([2024, 2, 29, 0, 0, 0]);
    expect(wall(Time.new(1900, 2, 29, 0, 0, 0, 0))).toEqual([1900, 3, 1, 0, 0, 0]);
    expect(Time.new(2026, 2, 30, 1, 2, 3, 0).toI()).toBe(1772413323);
  });

  it("utc keeps the wall clock at offset zero and moves it from any other offset", () => {
    const wall = (t: Time) => [t.year, t.mon, t.day, t.hour, t.min, t.sec];
    const zero = Time.new(2026, 10, 11, 12, 34, 56, 0);
    expect(wall(zero)).toEqual([2026, 10, 11, 12, 34, 56]);
    expect(wall(zero.utc())).toEqual([2026, 10, 11, 12, 34, 56]);
    const east = Time.new(2026, 4, 31, 0, 0, 0, 3600);
    expect(wall(east)).toEqual([2026, 5, 1, 0, 0, 0]);
    expect(wall(east.utc())).toEqual([2026, 4, 30, 23, 0, 0]);
    expect(east.toI()).toBe(1777590000);
  });

  it("Time.new builds a time at the given offset", () => {
    const time = new Time(2008, 3, 1, 6, 0, 0, "-05:00");
    expect(time.hour).toBe(6);
    expect(time.utcOffset).toBe(-5 * 3600);
    expect(time.zone).toBeNull();
    expect(time.strftime("%Y-%m-%d %H:%M:%S %z %Z")).toBe("2008-03-01 06:00:00 -0500 ");
  });

  it("Time.new takes the zone as MRI's `in:` keyword", () => {
    expect(Time.new(2020, 1, 1, { in: "+05:00" }).toS()).toBe("2020-01-01 00:00:00 +0500");
    expect(Time.new(2020, 1, 1, { in: "+05:00" }).utcOffset).toBe(18000);
    expect(Time.new(2020, 1, 1, 0, 0, 0, { in: "+05:00" }).utcOffset).toBe(18000);
    expect(Time.now({ in: "+05:00" }).utcOffset).toBe(18000);
    expect(Time.new(2020, 1, { in: "+05:00" }).toS()).toBe("2020-01-01 00:00:00 +0500");
    expect(Time.new(2020, 1, 1, 5, { in: "+05:00" }).toS()).toBe("2020-01-01 05:00:00 +0500");
  });

  it("Time.new takes the zone as MRI's seventh positional", () => {
    expect(Time.new(2020, 1, 1, 0, 0, 0, "+05:00").utcOffset).toBe(18000);
    expect(Time.new(2020, 1, 1, 0, 0, 0, 3600).utcOffset).toBe(3600);
    expect(() => Time.new(2020, 1, 1, 0, 0, 0, "+05:00", { in: "+06:00" })).toThrow(
      "timezone argument given as positional and keyword arguments",
    );
  });

  it("Time.new takes MRI's `precision:` keyword, which trims only a string argument", () => {
    expect(Time.new(2020, 1, 1, 0, 0, 0.56789, { precision: 3 }).nsec).toBe(567890000);
    expect(Time.new({ precision: 3 })).toBeInstanceOf(Time);
  });

  it("Time.new takes an offset in seconds, as Rails passes", () => {
    expect(new Time(2008, 3, 1, 6, 0, 0, 3600).utcOffset).toBe(3600);
    expect(new Time(2008, 3, 1, 6, 0, 0, 0).strftime("%z %Z")).toBe("+0000 ");
    expect(new Time(2008, 3, 1, 6, 0, 0, -19800).strftime("%z")).toBe("-0530");
  });

  it("Time.new takes the compact and hour-only offset spellings", () => {
    expect(new Time(2008, 3, 1, 6, 0, 0, "+0930").strftime("%z")).toBe("+0930");
    expect(new Time(2008, 3, 1, 6, 0, 0, "+09").strftime("%z")).toBe("+0900");
  });

  it("spells the offset four ways, one per leading colon", () => {
    const at = (offset: number) =>
      new Time(2008, 3, 1, 6, 0, 0, offset).strftime("%z|%:z|%::z|%:::z");
    expect(at(32400)).toBe("+0900|+09:00|+09:00:00|+09");
    expect(at(19800)).toBe("+0530|+05:30|+05:30:00|+05:30");
    expect(at(30)).toBe("+0000|+00:00|+00:00:30|+00:00:30");
    expect(at(-1800)).toBe("-0030|-00:30|-00:30:00|-00:30");
    expect(at(0)).toBe("+0000|+00:00|+00:00:00|+00");
  });

  it("Time.new takes a military zone letter", () => {
    expect(new Time(2008, 3, 1, 6, 0, 0, "K").utcOffset).toBe(10 * 3600);
    expect(new Time(2008, 3, 1, 6, 0, 0, "Y").utcOffset).toBe(-12 * 3600);
    expect(new Time(2008, 3, 1, 6, 0, 0, "K").strftime("%z %Z")).toBe("+1000 ");
    expect(new Time(2008, 3, 1, 6, 0, 0, "Z").strftime("%z %Z")).toBe("+0000 UTC");
  });

  it("Time.new takes a sub-minute offset, as MRI does", () => {
    expect(new Time(2008, 3, 1, 6, 0, 0, "+09:00:30").utcOffset).toBe(32430);
    expect(new Time(2008, 3, 1, 6, 0, 0, "+090030").utcOffset).toBe(32430);
    expect(new Time(2008, 3, 1, 6, 0, 0, 32430).utcOffset).toBe(32430);
    expect(new Time(2008, 3, 1, 6, 0, 0, -32430).utcOffset).toBe(-32430);
    expect(new Time(2008, 3, 1, 6, 0, 0, "+09:00:30").strftime("%z")).toBe("+0900");
    expect(new Time(2008, 3, 1, 6, 0, 0, -32430).strftime("%z")).toBe("-0900");
    expect(new Time(2008, 3, 1, 6, 0, 0, 32430.5).utcOffset).toBe(32430.5);
  });

  it("toTime keeps the instant a sub-minute offset names, as MRI's to_i does", () => {
    const time = Time.new("2013-09-04 03:00:00 -00:44:30");
    expect(time.utcOffset).toBe(-2670);
    expect(time.toI()).toBe(1378266270);
    expect(time.toZonedDateTime().epochNanoseconds).toBe(1378266270000000000n);
  });

  it("toTime keeps the wall clock a sub-minute offset names, as MRI's hour/min/sec do", () => {
    const time = Time.new("2013-09-04 03:00:00 -00:44:30");
    expect(time.toZonedDateTime().toPlainDateTime().toString()).toBe("2013-09-04T03:00:00");
    expect(time.toZonedDateTime().hour).toBe(3);
    expect(time.toZonedDateTime().minute).toBe(0);
    expect(time.toZonedDateTime().second).toBe(0);
    expect(time.toZonedDateTime().toInstant().epochNanoseconds).toBe(1378266270000000000n);
    expect(time.toZonedDateTime().epochMilliseconds).toBe(1378266270000);
    expect(time.utcOffset).toBe(-2670);
  });

  it("toTime keeps the wall clock for a positive sub-minute offset", () => {
    const time = new Time(2008, 3, 1, 6, 0, 0, 32430);
    expect(time.toZonedDateTime().toPlainDateTime().toString()).toBe("2008-03-01T06:00:00");
    expect(time.toZonedDateTime().epochNanoseconds).toBe(BigInt(time.toI()) * 1000000000n);
  });

  it("toTime reports the exact sub-minute offset, as MRI's utc_offset does", () => {
    const zoned = Time.new("2013-09-04 03:00:00 -00:44:30").toZonedDateTime();
    expect(zoned.offsetNanoseconds).toBe(-2670_000_000_000);
    expect(zoned.offset).toBe("-00:44:30");
    expect(new Time(2008, 3, 1, 6, 0, 0, 32430.5).toZonedDateTime().offset).toBe("+09:00:30.5");
    const negative = new Time(2008, 3, 1, 6, 0, 0, -2670.5).toZonedDateTime();
    expect(negative.offset).toBe("-00:44:30.5");
    expect(negative.offsetNanoseconds).toBe(-2670_500_000_000);
    expect(negative.toPlainDateTime().toString()).toBe("2008-03-01T06:00:00");
  });

  it("toTime derives with/withPlainTime/round/startOfDay from the reported wall clock", () => {
    const zoned = Time.new("2013-09-04 03:00:00 -00:44:30").toZonedDateTime();

    expect(zoned.with({ hour: 5 }).epochNanoseconds).toBe(1378273470000000000n);
    expect(zoned.with({ hour: 5 }).offset).toBe("-00:44:30");
    expect(zoned.add({ seconds: 1 }).toPlainDateTime().toString()).toBe("2013-09-04T03:00:01");
    expect(zoned.subtract({ days: 1 }).offset).toBe("-00:44:30");
    expect(zoned.withPlainTime({ hour: 12, minute: 34, second: 56 }).epochNanoseconds).toBe(
      1378300766000000000n,
    );

    const rounded = zoned
      .withPlainTime({ hour: 3, minute: 0, second: 40 })
      .round({ smallestUnit: "minute" });
    expect(rounded.toPlainDateTime().toString()).toBe("2013-09-04T03:01:00");
    expect(rounded.epochNanoseconds).toBe(1378266330000000000n);

    const midnight = zoned.startOfDay();
    expect(midnight.toPlainDateTime().toString()).toBe("2013-09-04T00:00:00");
    expect(midnight.epochNanoseconds).toBe(1378255470000000000n);
  });

  it("toTime moves a sub-minute-offset receiver to another zone by its exact instant", () => {
    const time = Time.new("2013-09-04 03:00:00 -00:44:30");
    expect(time.toZonedDateTime().withTimeZone("UTC").toPlainDateTime().toString()).toBe(
      "2013-09-04T03:44:30",
    );
  });

  it("toTime adds to a sub-minute-offset receiver from its exact instant, as MRI's Time#+ does", () => {
    const time = Time.new("2013-09-04 03:00:00 -00:44:30");
    expect(time.toZonedDateTime().add({ seconds: 1 }).epochNanoseconds).toBe(1378266271000000000n);
    expect(time.toZonedDateTime().subtract({ seconds: 1 }).epochNanoseconds).toBe(
      1378266269000000000n,
    );
  });

  it("toTime compares a sub-minute-offset receiver by its exact instant, as MRI's Time#<=> does", () => {
    const time = Time.new("2013-09-04 03:00:00 -00:44:30");
    const exact =
      Temporal.Instant.fromEpochNanoseconds(1378266270000000000n).toZonedDateTimeISO("UTC");
    expect(time.toZonedDateTime().equals(exact.withTimeZone("-00:44"))).toBe(true);
    expect(Temporal.ZonedDateTime.compare(time.toZonedDateTime(), exact)).toBe(0);
    expect(
      Temporal.ZonedDateTime.compare(time.toZonedDateTime(), exact.add({ nanoseconds: 1 })),
    ).toBe(-1);
    expect(time.toZonedDateTime().since(exact).total("nanoseconds")).toBe(0);
  });

  it("Time.new rejects an out-of-range offset", () => {
    expect(() => new Time(2008, 3, 1, 6, 0, 0, 86400)).toThrow(ArgumentError);
    expect(() => new Time(2008, 3, 1, 6, 0, 0, -86400)).toThrow(ArgumentError);
    expect(new Time(2008, 3, 1, 6, 0, 0, 86399).utcOffset).toBe(86399);
    expect(() => new Time(2008, 3, 1, 6, 0, 0, "+24:00:00")).toThrow(ArgumentError);
  });

  it("Time.new rejects a minute past 59 as a malformed offset", () => {
    expect(() => new Time(2008, 3, 1, 6, 0, 0, "+00:60:00")).toThrow(/expected for utc_offset/);
    expect(() => new Time(2008, 3, 1, 6, 0, 0, "+006000")).toThrow(/expected for utc_offset/);
    expect(new Time(2008, 3, 1, 6, 0, 0, "+00:00:99").utcOffset).toBe(99);
  });

  it("Time.new rejects a zone name", () => {
    expect(() => new Time(2008, 3, 1, 6, 0, 0, "America/New_York")).toThrow(ArgumentError);
  });

  it("Time.new defaults to the local zone", () => {
    const time = new Time(2008, 3, 1, 6, 0, 0);
    const local = new Temporal.PlainDateTime(2008, 3, 1, 6, 0, 0).toZonedDateTime(
      Temporal.Now.timeZoneId(),
    );
    expect(time.utcOffset).toBe(Number(local.offsetNanoseconds) / 1_000_000_000);
    expect(time.strftime("%z")).toBe(local.offset.replace(":", ""));
  });

  it("Time.utc reads a nil usec as none, and an Integer one as microseconds", () => {
    expect(Time.utc(2008, 3, 1, 6, 0, 1, null).nsec).toBe(0);
    expect(Time.utc(2008, 3, 1, 6, 0, 1, 5n).usec).toBe(5);
  });

  it("Time.utc keeps a fractional second", () => {
    const time = Time.utc(2008, 3, 1, 6, 0, 0.5);
    expect(time.sec).toBe(0);
    expect(time.nsec).toBe(500000000);
    expect(time.usec).toBe(500000);
    expect(time.subsec).toEqual(new Rational(1, 2));
    expect(time.strftime("%S")).toBe("00");
    expect(time.strftime("%N")).toBe("500000000");
    expect(time.strftime("%L")).toBe("500");
  });

  it("subsec keeps the sub-nanosecond residual", () => {
    expect(Time.at(0).plus(0.1234560001).subsec).toEqual(
      new Rational(8895942336752191n, 72057594037927936n),
    );
  });

  it("Time.new keeps a fractional second", () => {
    const time = new Time(2008, 3, 1, 6, 0, 1.123456789, "UTC");
    expect(time.sec).toBe(1);
    expect(time.nsec).toBe(123456789);
    expect(time.usec).toBe(123456);
  });

  it("a fractional second truncates at nanoseconds, from the exact double", () => {
    expect(Time.utc(2008, 3, 1, 6, 0, 0.3).nsec).toBe(299999999);
    expect(Time.utc(2008, 3, 1, 6, 0, 0.1).nsec).toBe(100000000);
    expect(Time.utc(2008, 3, 1, 6, 0, 59.9999999999).nsec).toBe(999999999);
    expect(Time.utc(2008, 3, 1, 6, 0, 2.000000001).nsec).toBe(1);
    expect(Time.utc(2008, 3, 1, 6, 0, 30.987654321).nsec).toBe(987654321);
    expect(Time.utc(2008, 3, 1, 6, 0, 7.456789).nsec).toBe(456788999);
  });

  it("the usec positional is exact, matching the Rational spelling", () => {
    expect(Time.utc(2005, 2, 27, 23, 50, 19, 275038).toZonedDateTime().epochNanoseconds).toBe(
      Time.utc(2005, 2, 27, 23, 50, new Rational(19275038, 1000000)).toZonedDateTime()
        .epochNanoseconds,
    );
    expect(Time.utc(2005, 2, 27, 23, 50, 19, 275038).nsec).toBe(275038000);
    expect(Time.mktime(2005, 2, 27, 23, 50, 19, 275038).toZonedDateTime().epochNanoseconds).toBe(
      Time.mktime(2005, 2, 27, 23, 50, new Rational(19275038, 1000000)).toZonedDateTime()
        .epochNanoseconds,
    );
  });

  it("a usec positional truncates sec to a whole second, as MRI's does", () => {
    expect(Time.utc(2008, 3, 1, 6, 0, 0.3, 5).nsec).toBe(5000);
    expect(Time.utc(2008, 3, 1, 6, 0, 0.3, 0.5).nsec).toBe(500);
    expect(Time.utc(2008, 3, 1, 6, 0, new Rational(1, 3), 0).nsec).toBe(0);
    expect(Time.utc(2008, 3, 1, 6, 0, 0.3).nsec).toBe(299999999);
  });

  it("a usec positional of a second or more, or below zero, is out of range", () => {
    for (const usec of [1000000, 1000000n, -1, new Rational(-1, 2)]) {
      const error = new ArgumentError("subsecx out of range");
      expect(() => Time.utc(2000, 1, 1, 0, 0, 0, usec)).toThrow(error);
      expect(() => Time.mktime(2000, 1, 1, 0, 0, 0, usec)).toThrow(error);
    }
    expect(Time.utc(2000, 1, 1, 0, 0, 0, "3").nsec).toBe(3000);
    expect(Time.utc(2000, 1, 1, 0, 0, 0, 1.5).subsec).toEqual(new Rational(3, 2000000));
  });

  it("Time.new takes a Rational second, as MRI's does", () => {
    const time = new Time(2008, 3, 1, 6, 0, new Rational(1, 3), "UTC");
    expect(time.sec).toBe(0);
    expect(time.nsec).toBe(333333333);
    expect(time.strftime("%9N")).toBe("333333333");

    const half = Time.utc(2008, 3, 1, 6, 0, new Rational(7, 2));
    expect(half.sec).toBe(3);
    expect(half.nsec).toBe(500000000);
  });

  it("a whole second carries no fraction", () => {
    const time = Time.utc(2008, 3, 1, 6, 0, 0);
    expect(time.nsec).toBe(0);
    expect(time.usec).toBe(0);
    expect(time.subsec).toBe(0);
    expect(time.strftime("%N")).toBe("000000000");
    expect(time.strftime("%L")).toBe("000");
  });

  it("raises MRI's ArgumentError, naming the field, for an out-of-range positional", () => {
    expect(() => Time.utc(2015, 6, 30, 23, 60, 0)).toThrow(new ArgumentError("min out of range"));
    expect(() => Time.utc(2015, 13, 1)).toThrow(new ArgumentError("mon out of range"));
    expect(() => Time.utc(2015, 6, 0)).toThrow(new ArgumentError("mday out of range"));
    expect(() => Time.utc(2015, 6, 1, 25)).toThrow(new ArgumentError("hour out of range"));
    expect(() => Time.utc(2015, 6, 1, 0, 0, 61)).toThrow(new ArgumentError("sec out of range"));
  });

  it("raises MRI's unnamed ArgumentError for a positional wider than its bit field", () => {
    expect(() => Time.utc(2015, 6, 32)).toThrow(new ArgumentError("argument out of range"));
    expect(() => Time.utc(2015, 16, 1)).toThrow(new ArgumentError("argument out of range"));
    expect(() => Time.utc(2015, 6, 1, 32)).toThrow(new ArgumentError("argument out of range"));
    expect(() => Time.utc(2015, 6, 1, 0, 64)).toThrow(new ArgumentError("argument out of range"));
    expect(() => Time.utc(2015, 6, 1, 0, 0, 64)).toThrow(
      new ArgumentError("argument out of range"),
    );
    expect(() => Time.utc(2015, 6, -1)).toThrow(new ArgumentError("argument out of range"));
  });

  it("normalizes a day past the month's length, as MRI's timegmw does", () => {
    expect(Time.utc(2015, 2, 29).strftime("%Y-%m-%d %H:%M:%S")).toBe("2015-03-01 00:00:00");
    expect(Time.utc(2015, 2, 31).strftime("%Y-%m-%d")).toBe("2015-03-03");
    expect(Time.utc(2015, 6, 31).strftime("%Y-%m-%d")).toBe("2015-07-01");
    expect(Time.utc(2016, 2, 29).strftime("%Y-%m-%d")).toBe("2016-02-29");
  });

  it("admits a 24th hour and rolls it into the next day, as MRI does", () => {
    expect(Time.utc(2015, 6, 30, 24).strftime("%Y-%m-%d %H:%M:%S")).toBe("2015-07-01 00:00:00");
    expect(() => Time.utc(2015, 6, 30, 24, 1)).toThrow(new ArgumentError("min out of range"));
    expect(() => Time.utc(2015, 6, 30, 24, 0, 1)).toThrow(new ArgumentError("sec out of range"));
  });

  describe("in a local zone `Intl` has no abbreviation for", () => {
    afterEach(() => {
      vi.restoreAllMocks();
      resetLocalTimeZoneId();
    });

    function inZone(timeZoneId: string): void {
      vi.spyOn(Temporal.Now, "timeZoneId").mockReturnValue(timeZoneId);
      resetLocalTimeZoneId();
    }

    it("Time#zone answers the tzdata abbreviation, not Intl's short name", () => {
      inZone("Asia/Kolkata");
      expect(new Time(2008, 3, 1, 6, 0, 0).zone).toBe("IST");
      expect(new Time(2008, 3, 1, 6, 0, 0).strftime("%z %Z")).toBe("+0530 IST");
    });

    it("Time#zone answers the standard or the summer abbreviation by offset", () => {
      inZone("Australia/Adelaide");
      expect(new Time(2008, 1, 1, 6, 0, 0).zone).toBe("ACDT");
      expect(new Time(2008, 7, 1, 6, 0, 0).zone).toBe("ACST");
      inZone("Europe/Dublin");
      expect(new Time(2008, 1, 1, 6, 0, 0).zone).toBe("GMT");
      expect(new Time(2008, 7, 1, 6, 0, 0).zone).toBe("IST");
    });

    it("Time#zone answers the abbreviation through a tzdata link name", () => {
      inZone("Asia/Calcutta");
      expect(new Time(2008, 3, 1, 6, 0, 0).zone).toBe("IST");
      inZone("Australia/Canberra");
      expect(new Time(2008, 1, 1, 6, 0, 0).zone).toBe("AEDT");
      expect(new Time(2008, 7, 1, 6, 0, 0).zone).toBe("AEST");
    });

    it("Time#zone spells an untabulated zone's abbreviation as tzdata does", () => {
      inZone("Asia/Dubai");
      expect(new Time(2008, 3, 1, 6, 0, 0).zone).toBe("+04");
      inZone("Asia/Kathmandu");
      expect(new Time(2008, 3, 1, 6, 0, 0).zone).toBe("+0545");
    });

    it("Time.at answers the exact instant inside a DST fall-back's repeated hour", () => {
      inZone("America/New_York");
      const edt = Time.at(1225603800);
      expect(edt.strftime("%Y-%m-%d %H:%M:%S %z %Z")).toBe("2008-11-02 01:30:00 -0400 EDT");
      expect(edt.utcOffset).toBe(-14400);
      expect(Number(edt.toZonedDateTime().epochMilliseconds) / 1_000).toBe(1225603800);
      expect(edt.getutc().strftime("%Y-%m-%d %H:%M:%S")).toBe("2008-11-02 05:30:00");

      const est = Time.at(1225607400);
      expect(est.strftime("%Y-%m-%d %H:%M:%S %z %Z")).toBe("2008-11-02 01:30:00 -0500 EST");
      expect(est.utcOffset).toBe(-18000);
      expect(Number(est.toZonedDateTime().epochMilliseconds) / 1_000).toBe(1225607400);
      expect(est.getutc().strftime("%Y-%m-%d %H:%M:%S")).toBe("2008-11-02 06:30:00");
    });
  });
  describe("Time.at given a Time", () => {
    it("keeps the argument's own zone rather than converting to the local one", () => {
      const t = new Time(2020, 1, 1, 0, 0, 0, "+05:00");

      expect(Time.at(t).utcOffset).toBe(18000);
      expect(Time.at(t).toS()).toBe(t.toS());
      expect(Time.at(Time.utc(2020, 1, 1)).isUtc()).toBe(true);
    });

    it("raises TypeError when a second argument comes with it", () => {
      expect(() => Time.at(Time.utc(2020, 1, 1), 5)).toThrow(
        new TypeError("can't convert Time into an exact number"),
      );
    });
  });

  describe("Time#plus", () => {
    it("moves the receiver forward by that many seconds, keeping its zone", () => {
      const t = Time.utc(2020, 1, 1);

      expect(t.plus(1).isUtc()).toBe(true);
      expect(t.plus(1).toS()).toBe("2020-01-01 00:00:01 UTC");
      expect(new Time(2020, 1, 1, 0, 0, 0, "+05:00").plus(60).utcOffset).toBe(18000);
    });

    it("takes the Integer, Float or Rational `num_exact` takes", () => {
      const t = Time.utc(2020, 1, 1);

      expect(t.plus(new Rational(1, 3)).nsec).toBe(333333333);
      expect(t.plus(-0.5).nsec).toBe(500000000);
      expect(t.plus(-0.5).sec).toBe(59);
    });

    it("raises TypeError on a Time argument", () => {
      expect(() => Time.utc(2020, 1, 1).plus(Time.utc(2020, 1, 1))).toThrow(
        new TypeError("time + time?"),
      );
    });
  });

  describe("Time#minus", () => {
    it("answers the seconds between two Times", () => {
      expect(Time.utc(2020, 1, 1).minus(Time.utc(2019, 12, 31))).toBe(86400.0);
    });

    it("moves the receiver back by a numeric, keeping its zone", () => {
      const t = new Time(2020, 1, 1, 0, 0, 0, "+05:00");

      expect((t.minus(60) as Time).toS()).toBe("2019-12-31 23:59:00 +0500");
      expect((t.minus(60) as Time).utcOffset).toBe(18000);
    });
  });

  describe("Time#getlocal", () => {
    it("answers the same instant in the local system zone", () => {
      const t = Time.utc(2020, 1, 1, 12, 0, 0);
      const local = t.getlocal();
      expect(local.toZonedDateTime().epochNanoseconds).toBe(t.toZonedDateTime().epochNanoseconds);
      expect(local.utcOffset).toBe(
        Number(
          Temporal.Instant.fromEpochMilliseconds(946728000000).toZonedDateTimeISO(
            Temporal.Now.timeZoneId(),
          ).offsetNanoseconds,
        ) / 1_000_000_000,
      );
    });

    it("seats the instant at an explicit utc_offset", () => {
      const t = Time.utc(2020, 1, 1, 12, 0, 0);
      expect(t.getlocal("+05:00").utcOffset).toBe(18000);
      expect(t.getlocal("+05:00").hour).toBe(17);
      expect(t.getlocal(18000).utcOffset).toBe(18000);
    });

    it("keeps a sub-minute fixed offset exact (`time_fixoff`)", () => {
      const local = Time.utc(2020, 1, 1, 12).getlocal(-17762);
      expect([local.utcOffset, local.hour, local.min, local.sec]).toEqual([-17762, 7, 3, 58]);
      const later = local.plus(1);
      expect([later.utcOffset, later.sec]).toEqual([-17762, 59]);
      const lmt = { utcToLocal: (tm: Time) => tm.getlocal(-17762) };
      const zoned = Time.utc(2020, 1, 1, 12).getlocal(lmt);
      expect([zoned.utcOffset, zoned.hour, zoned.min, zoned.sec]).toEqual([-17762, 7, 3, 58]);
    });

    it("an offset-built time has no zone, as MRI's has none", () => {
      const t = Time.utc(2020, 1, 1, 12, 0, 0);
      expect(t.getlocal("+05:00").zone).toBeNull();
      expect(t.getlocal("+05:00").strftime("%Z")).toBe("");
      expect(t.getlocal("+05:00").toS()).toBe("2020-01-01 17:00:00 +0500");
    });

    it("a String that is no utc_offset raises, a zone name included", () => {
      const message = `"+HH:MM", "-HH:MM", "UTC" or "A".."I","K".."Z" expected for utc_offset: America/New_York`;
      expect(() => Time.utc(2020).getlocal("America/New_York")).toThrow(message);
      expect(() => Time.at(0, { in: "America/New_York" })).toThrow(message);
      expect(() => Time.new(2020, 1, 1, 0, 0, 0, { in: "America/New_York" })).toThrow(message);
    });

    it("raises for an offset of a day or more", () => {
      const binary = (text: string) => new TextEncoder().encode(text) as never;
      expect(Time.at(0, { in: binary("+01:00") }).utcOffset).toBe(3600);
      expect(() => Time.at(0, { in: binary("") })).toThrow(/expected for utc_offset: $/);
      expect(() => Time.at(0, { in: 86400 })).toThrow("utc_offset out of range");
      expect(() => Time.at(0).getlocal(-86400)).toThrow("utc_offset out of range");
    });

    it("a zone identifier stands in for MRI's zone object argument", () => {
      const t = Time.utc(2020, 1, 1, 12, 0, 0);
      const eastern = t.getlocal(new Timezone("America/New_York"));
      expect(eastern.utcOffset).toBe(-18000);
      expect(eastern.zone).toBeInstanceOf(Timezone);
      expect(eastern.zone).toBe(eastern.zone);
      expect((eastern.zone as Timezone).identifier).toBe("America/New_York");
      expect(eastern.strftime("%Z")).toBe("EST");
    });

    it("seats a timezone object answering utcToLocal as the zone (`zone_localtime`)", () => {
      const tz = {
        utcToLocal: (tm: Time) => tm.getlocal(new Timezone("America/New_York")),
        abbr: (tm: Time) => tm.getlocal(new Timezone("America/New_York")).strftime("%Z"),
        isDst: (tm: Time) => tm.getlocal(new Timezone("America/New_York")).isdst,
      };
      const eastern = Time.utc(2020, 1, 1, 12, 0, 0).getlocal(tz);
      expect(eastern.zone).toBe(tz);
      expect(eastern.utcOffset).toBe(-18000);
      expect(eastern.hour).toBe(7);
      expect(eastern.strftime("%Z")).toBe("EST");
      expect(eastern.isdst).toBe(false);
      const summer = eastern.plus(182 * 86400);
      expect(summer.zone).toBe(tz);
      expect(summer.utcOffset).toBe(-14400);
      expect(summer.isdst).toBe(true);
      const utc = summer.getutc();
      expect(utc.zone).toBe("UTC");
      expect(utc.isdst).toBe(false);
      expect(utc.eql(summer)).toBe(true);
      expect(summer.zone).toBe(tz);
      expect(summer.isdst).toBe(true);
      expect(summer.utc()).toBe(summer);
      expect(summer.isdst).toBe(false);
      expect(Time.utc(2020, 1, 1).getlocal(new Rational(3600, 1)).utcOffset).toBe(3600);
      expect(() => Time.utc(2020, 1, 1).getlocal({})).toThrow(TypeError);
    });

    it("seats a timezone object answering localToUtc from Time.new (`zone_timelocal`)", () => {
      const tz = new (class {
        localToUtc = (tm: Time) => Time.at(tm.toI() - 9 * 3600, { in: "UTC" });
        utcToLocal = (tm: Time) => tm.getlocal(9 * 3600);
        isDst = () => false;
      })();
      const t = Time.new(2020, 1, 1, 12, 0, 0, tz);
      expect(t.zone).toBe(tz);
      expect([t.hour, t.utcOffset, t.isdst]).toEqual([12, 32400, false]);
      expect(t.getutc().hour).toBe(3);
      expect(t.toS()).toBe("2020-01-01 12:00:00 +0900");
      const later = t.plus(3600);
      expect(later.zone).toBe(tz);
      expect([later.hour, later.utcOffset]).toEqual([13, 32400]);
      const keyword = Time.new(2020, 1, 1, 12, 0, 0, { in: tz });
      expect(keyword.zone).toBe(tz);
      expect(keyword.eql(t)).toBe(true);
      expect(Time.at(0, { in: tz }).zone).toBe(tz);
      expect(Time.at(0, { in: tz }).hour).toBe(9);
    });

    it("raises for a zone object out of range or answering neither protocol (`time_init_vtm`)", () => {
      const far = new (class {
        localToUtc = (tm: Time) => Time.at(tm.toI() - 90000, { in: "UTC" });
      })();
      expect(() => Time.new(2020, 1, 1, 0, 0, 0, far)).toThrow(
        expect.objectContaining({ name: "ArgumentError", message: "utc_offset out of range" }),
      );
      expect(() => Time.new(2020, 1, 1, 0, 0, 0, new (class {})())).toThrow(TypeError);
    });
  });
  describe("Time.new given a String", () => {
    it("parses MRI's `time_init_parse` grammar", () => {
      const t = Time.new("2000-12-31 23:59:59.56789");
      expect(t.strftime("%Y-%m-%d %H:%M:%S")).toBe("2000-12-31 23:59:59");
      expect(t.nsec).toBe(567890000);
      expect(Time.new("2020-01-01T01:02:03Z").isUtc()).toBe(true);
      expect(Time.new("2020-01-01 01:02:03 +05:00").utcOffset).toBe(18000);
      expect(Time.new("2020-01-01 01:02:03+0530").utcOffset).toBe(19800);
      expect(Time.new("2020-01-01 01:02:03A").utcOffset).toBe(3600);
      expect(Time.new("2020").strftime("%Y-%m-%d %H:%M:%S")).toBe("2020-01-01 00:00:00");
      expect(Time.new("-05000-01-01 01:02:03").year).toBe(-5000);
    });

    it("keeps the sub-second exact, past nine digits too", () => {
      const parse = (string: string, precision?: number) =>
        Time.new(string, { in: "UTC", precision });
      const micro = parse("2000-12-31 23:59:59.000001");
      expect(micro.nsec).toBe(1000);
      expect(micro.subsec).toEqual(new Rational(1, 1_000_000));
      expect(parse("2000-12-31 23:59:59.0").subsec).toBe(0);
      expect(Time.new("2000-12-31 23:59:59.5 +09:00").toR()).toEqual(new Rational(1956549599, 2));

      const pico = parse("2000-12-31 23:59:59.123456789123", 12);
      expect(pico.nsec).toBe(123456789);
      expect(pico.subsec).toEqual(new Rational(123456789123n, 10n ** 12n));
      expect(parse("2000-12-31 23:59:59.12345678912345678901", 20).subsec).toEqual(
        new Rational(12345678912345678901n, 10n ** 20n),
      );
      expect(parse("2000-12-31 23:59:59.123456789123").subsec).toEqual(
        new Rational(123456789, 1_000_000_000),
      );
    });

    it("parses up to nine sub-second digits without Rational arithmetic", () => {
      const spies = (["add", "mul", "quo", "mod"] as const).map((op) =>
        vi.spyOn(Rational.prototype, op),
      );
      expect(Time.new("2026-12-22 10:20:30.123456", { in: "UTC" }).nsec).toBe(123456000);
      const calls = spies.flatMap((spy) => spy.mock.calls);
      for (const spy of spies) spy.mockRestore();
      expect(calls).toEqual([]);
    });

    it("does not carry a parsed sub-second into the next Time", () => {
      expect(() => Time.new("2000-13-31 23:59:59.5")).toThrow(ArgumentError);
      expect(Time.new(2000, 1, 1, 0, 0, 0).nsec).toBe(0);

      let built: Time | undefined;
      class Stamp extends Time {
        constructor(...args: ConstructorParameters<typeof Time>) {
          built = new Time(2000, 1, 1, 0, 0, 0);
          super(...args);
        }
      }
      expect(Stamp.new("2000-12-31 23:59:59.5").nsec).toBe(500_000_000);
      expect(built?.nsec).toBe(0);
    });

    it("truncates the sub-second to `precision:` digits", () => {
      expect(Time.new("2000-12-31 23:59:59.56789", { precision: 3 }).nsec).toBe(
        Time.new("2000-12-31 23:59:59.567").nsec,
      );
      expect(Time.new("2000-12-31 23:59:59.56789", { precision: 20 }).nsec).toBe(567890000);
      expect(Time.new("2000-12-31 23:59:59.56789", { precision: -1 }).nsec).toBe(567890000);
      expect(Time.new(2020, 1, 1, 0, 0, 0.56789, null, { precision: 3 }).nsec).toBe(567890000);
    });

    it("takes `in:` for a string that spells no zone of its own", () => {
      expect(Time.new("2020-01-01 00:00:00", { in: "+05:00" }).utcOffset).toBe(18000);
      expect(Time.new("2020-01-01 00:00:00+01:00", { in: "+05:00" }).utcOffset).toBe(3600);
    });

    it("raises MRI's own message at the step that stopped the parse", () => {
      expect(() => Time.new("garbage")).toThrow(new ArgumentError('can\'t parse: "garbage"'));
      expect(() => Time.new("202-01-01T01:02:03")).toThrow(
        new ArgumentError("year must be 4 or more digits: 202"),
      );
      expect(() => Time.new("2020-1-01 01:02:03")).toThrow(
        new ArgumentError("two digits mon is expected after `-': -1-01 01:02"),
      );
      expect(() => Time.new("2020-01-0")).toThrow(
        new ArgumentError("two digits mday is expected after `-': -0"),
      );
      expect(() => Time.new("2020-01-01")).toThrow(new ArgumentError("no time information"));
      expect(() => Time.new("2020-01-01 1:02:03")).toThrow(
        new ArgumentError("two digits hour is expected:  1:02:03"),
      );
      expect(() => Time.new("2020-01-01T01")).toThrow(new ArgumentError("missing min part: 01"));
      expect(() => Time.new("2020-01-01T01:02")).toThrow(
        new ArgumentError("missing sec part: 01:02"),
      );
      expect(() => Time.new("2020-01-01T01:02:")).toThrow(
        new ArgumentError("two digits sec is expected after `:': :"),
      );
      expect(() => Time.new("2000-12-31 23:59:59.5", { precision: 0 })).toThrow(
        new ArgumentError("subsecond expected after dot: 23:59:59.5"),
      );
      expect(() => Time.new("2020-01-01T01:02:03+05:0")).toThrow(
        new ArgumentError(
          '"+HH:MM", "-HH:MM", "UTC" or "A".."I","K".."Z" expected for utc_offset: +05:0',
        ),
      );
    });
  });

  describe("clock resolution", () => {
    for (const [name, read] of [
      ["Time.now", () => Time.now().nsec],
      ["Time.new", () => Time.new().nsec],
    ] as const) {
      it(`${name} resolves finer than a millisecond, as CLOCK_REALTIME does`, () => {
        let pairs = 0;
        let distinct = 0;

        for (let i = 0; i < 1_000; i++) {
          const millisecond = Date.now();
          const first = read();
          const second = read();
          if (Date.now() !== millisecond) continue;
          pairs++;
          if (first !== second) distinct++;
        }

        expect(pairs).toBeGreaterThan(0);
        expect(distinct).toBeGreaterThan(pairs / 2);
      });
    }
  });

  it("Time.parse reads an RFC 2822 / RFC 1123 cookie Expires value", () => {
    vi.spyOn(Temporal.Now, "timeZoneId").mockReturnValue("America/New_York");
    const time = Time.parse("Wed, 13 Jan 2021 22:23:01 GMT");
    expect(time.xmlschema()).toBe("2021-01-13T22:23:01+00:00");
    expect(time.utcOffset).toBe(0);
  });

  it("Time.parse honours an explicit numeric zone offset", () => {
    vi.spyOn(Temporal.Now, "timeZoneId").mockReturnValue("America/New_York");
    const time = Time.parse("Fri, 01 Jan 2021 00:00:00 -0500");
    expect(time.xmlschema()).toBe("2021-01-01T00:00:00-05:00");
    expect(time.utcOffset).toBe(-18000);
  });

  it("Time.parse reads a zoneless date as a local time where JS Date reads UTC", () => {
    vi.spyOn(Temporal.Now, "timeZoneId").mockReturnValue("America/New_York");
    const time = Time.parse("2010-10-31");
    expect(time.xmlschema()).toBe("2010-10-31T00:00:00-04:00");
  });

  it("Time.parse fills the missing pieces from its now argument", () => {
    vi.spyOn(Temporal.Now, "timeZoneId").mockReturnValue("America/New_York");
    const now = Time.parse("Thu Nov 29 14:33:20 2001");
    expect(now.xmlschema()).toBe("2001-11-29T14:33:20-05:00");
    expect(Time.parse("16:30", now).xmlschema()).toBe("2001-11-29T16:30:00-05:00");
    expect(Time.parse("7/23", now).xmlschema()).toBe("2001-07-23T00:00:00-04:00");
    expect(Time.parse("Aug 2000", now).xmlschema()).toBe("2000-08-01T00:00:00-04:00");
  });

  it("Time.parse understands the RFC 822 zone abbreviations", () => {
    vi.spyOn(Temporal.Now, "timeZoneId").mockReturnValue("America/New_York");
    expect(Time.parse("10 Feb 2020 12:00:00 EST").xmlschema()).toBe("2020-02-10T12:00:00-05:00");
  });

  it("Time.parse keeps the sub-second part", () => {
    vi.spyOn(Temporal.Now, "timeZoneId").mockReturnValue("America/New_York");
    expect(Time.parse("2010-10-31T12:34:56.789Z").xmlschema(3)).toBe("2010-10-31T12:34:56.789Z");
  });

  it("Time.parse raises ArgumentError when there is no time information", () => {
    expect(() => Time.parse("")).toThrow(ArgumentError);
  });

  it("Time.zoneOffset answers the seconds a zone differs from UTC", () => {
    expect(Time.zoneOffset("EST")).toBe(-18000);
    expect(Time.zoneOffset("Z")).toBe(0);
    expect(Time.zoneOffset("+09:30")).toBe(34200);
    expect(Time.zoneOffset("-05")).toBe(-18000);
  });

  it("Time.parse hands the uncompleted year to its block", () => {
    vi.spyOn(Temporal.Now, "timeZoneId").mockReturnValue("America/New_York");
    expect(Time.parse("Feb 24 72", Time.now(), (y) => y + 2000).xmlschema()).toBe(
      "2072-02-24T00:00:00-05:00",
    );
    expect(Time.parse("Feb 24 72").xmlschema()).toBe("1972-02-24T00:00:00-05:00");
  });

  it("Time.xmlschema honours the zone the timestamp carries", () => {
    expect(Time.xmlschema("2011-10-05T22:26:12-04:00").toF()).toBe(1317867972);
    expect(Time.xmlschema("2011-10-05T22:26:12.5Z").toF()).toBe(1317853572.5);
  });

  it("Time.xmlschema reads a zoneless timestamp as local", () => {
    vi.spyOn(Temporal.Now, "timeZoneId").mockReturnValue("America/New_York");
    expect(Time.xmlschema("2011-10-05T22:26:12").toF()).toBe(1317867972);
  });

  it.each<[string, number, number, number | Rational, number, boolean]>([
    ["2026-12-28T03:45:33Z", 1798429533, 0, 0, 0, true],
    ["2026-12-28T03:45:33.1Z", 1798429533, 100000000, new Rational(1n, 10n), 0, true],
    ["2026-12-28T03:45:33.12+05:30", 1798409733, 120000000, new Rational(3n, 25n), 19800, false],
    ["2026-12-28T03:45:33.123-00:00", 1798429533, 123000000, new Rational(123n, 1000n), 0, true],
    ["2026-12-28T03:45:33.1234", 1798447533, 123400000, new Rational(617n, 5000n), -18000, false],
    [
      "2026-12-28T03:45:33.12345-08:00",
      1798458333,
      123450000,
      new Rational(2469n, 20000n),
      -28800,
      false,
    ],
    ["2026-12-28T03:45:33.123456Z", 1798429533, 123456000, new Rational(1929n, 15625n), 0, true],
    [
      "2026-12-28T03:45:33.1234567+00:00",
      1798429533,
      123456700,
      new Rational(1234567n, 10000000n),
      0,
      false,
    ],
    [
      "2026-12-28T03:45:33.12345678Z",
      1798429533,
      123456780,
      new Rational(6172839n, 50000000n),
      0,
      true,
    ],
    [
      "2026-12-28T03:45:33.123456789Z",
      1798429533,
      123456789,
      new Rational(123456789n, 1000000000n),
      0,
      true,
    ],
    [
      "2026-12-28T03:45:33.123456789",
      1798447533,
      123456789,
      new Rational(123456789n, 1000000000n),
      -18000,
      false,
    ],
    [
      "2026-12-28T03:45:33.1234567891Z",
      1798429533,
      123456789,
      new Rational(1234567891n, 10000000000n),
      0,
      true,
    ],
    [
      "2026-12-28T03:45:33.9999999999995+05:30",
      1798409733,
      999999999,
      new Rational(1999999999999n, 2000000000000n),
      19800,
      false,
    ],
    ["2026-12-28T03:45:33.000000000Z", 1798429533, 0, 0, 0, true],
    ["1969-12-31T23:59:59.75Z", -1, 750000000, new Rational(3n, 4n), 0, true],
    [
      "1901-02-03T04:05:06.123456789-05:00",
      -2174568894,
      123456789,
      new Rational(123456789n, 1000000000n),
      -18000,
      false,
    ],
    ["1901-02-03T04:05:06.0000000001Z", -2174586894, 0, new Rational(1n, 10000000000n), 0, true],
    ["1969-12-31T18:59:59.5", -1, 500000000, new Rational(1n, 2n), -18000, false],
    ["2026-12-28T03:45:33", 1798447533, 0, 0, -18000, false],
  ])("Time.xmlschema reads %s as ruby does", (date, sec, nsec, subsec, utcOffset, utc) => {
    vi.spyOn(Temporal.Now, "timeZoneId").mockReturnValue("America/New_York");
    const time = Time.xmlschema(date);
    expect(time.toI()).toBe(sec);
    expect(time.nsec).toBe(nsec);
    expect(time.subsec).toEqual(subsec);
    expect(time.utcOffset).toBe(utcOffset);
    expect(time.isUtc()).toBe(utc);
  });

  it("Time.xmlschema raises ArgumentError on a malformed timestamp", () => {
    expect(() => Time.xmlschema("nope")).toThrow(
      new ArgumentError('invalid xmlschema format: "nope"'),
    );
  });

  it("Time.iso8601 is an alias of Time.xmlschema", () => {
    expect(Time.iso8601).toBe(Time.xmlschema);
  });

  describe("Time#<=> and Time#eql?", () => {
    it("compares two times by their whole timew", () => {
      expect(Time.utc(2000, 1, 1).compare(Time.utc(2000, 1, 2))).toBe(-1);
      expect(Time.utc(2000, 1, 2).compare(Time.utc(2000, 1, 1))).toBe(1);
      expect(Time.utc(2000, 1, 1).compare(Time.utc(2000, 1, 1))).toBe(0);
      expect(Time.at(0, 1).compare(Time.at(0))).toBe(1);
    });

    it("answers nil for an operand that is not a Time", () => {
      expect(Time.utc(2000, 1, 1).compare(new Object())).toBeNull();
    });

    it("eql? requires the same subsecond value", () => {
      expect(Time.at(0, new Rational(1, 2)).eql(Time.at(0, new Rational(1, 2)))).toBe(true);
      expect(Time.at(0, 1).eql(Time.at(0))).toBe(false);
      expect(Time.at(0).eql(0)).toBe(false);
    });
  });

  describe("Time.strptime", () => {
    it("parses a date with an explicit format", () => {
      vi.spyOn(Temporal.Now, "timeZoneId").mockReturnValue("UTC");
      resetLocalTimeZoneId();
      expect(Time.strptime("2000-10-31", "%Y-%m-%d").strftime("%Y-%m-%d %H:%M:%S %z")).toBe(
        "2000-10-31 00:00:00 +0000",
      );
    });

    it("honours a parsed zone offset", () => {
      expect(
        Time.strptime("2001-02-03T04:05:06+09:00", "%Y-%m-%dT%H:%M:%S%z").strftime(
          "%Y-%m-%d %H:%M:%S %z",
        ),
      ).toBe("2001-02-03 04:05:06 +0900");
    });

    it("parses seconds since the Epoch", () => {
      vi.spyOn(Temporal.Now, "timeZoneId").mockReturnValue("UTC");
      resetLocalTimeZoneId();
      expect(Time.strptime("1234567890", "%s").strftime("%Y-%m-%d %H:%M:%S %z")).toBe(
        "2009-02-13 23:31:30 +0000",
      );
    });

    it("falls back to Date.strptime for week-number formats", () => {
      vi.spyOn(Temporal.Now, "timeZoneId").mockReturnValue("UTC");
      resetLocalTimeZoneId();
      expect(Time.strptime("2015-32", "%Y-%W").strftime("%Y-%m-%d")).toBe("2015-08-10");
    });

    it("routes a Julian commercial date through Date#to_time's gregorian conversion", () => {
      vi.spyOn(Temporal.Now, "timeZoneId").mockReturnValue("UTC");
      resetLocalTimeZoneId();
      expect(Time.strptime("1500-W09-6", "%G-W%V-%u").strftime("%Y-%m-%d")).toBe("1500-03-10");
    });

    it("raises ArgumentError on an unparsable date", () => {
      expect(() => Time.strptime("bogus", "%Y")).toThrow(
        new ArgumentError("invalid date or strptime format - `bogus' `%Y'"),
      );
    });
  });

  describe("Time.rfc2822", () => {
    it("parses an RFC 2822 date", () => {
      expect(Time.rfc2822("Wed, 05 Oct 2011 22:26:12 -0400").strftime("%Y-%m-%d %H:%M:%S %z")).toBe(
        "2011-10-05 22:26:12 -0400",
      );
    });

    it("completes a two-digit year and defaults the seconds", () => {
      expect(Time.rfc2822("5 Oct 11 22:26 -0400").strftime("%Y-%m-%d %H:%M:%S %z")).toBe(
        "2011-10-05 22:26:00 -0400",
      );
    });

    it("is aliased as rfc822", () => {
      expect(Time.rfc822("Thu, 06 Oct 2011 02:26:12 GMT").strftime("%Y-%m-%d %H:%M:%S %z")).toBe(
        "2011-10-06 02:26:12 +0000",
      );
    });

    it("raises ArgumentError on a non-compliant date", () => {
      expect(() => Time.rfc2822("bogus")).toThrow(
        new ArgumentError('not RFC 2822 compliant date: "bogus"'),
      );
    });
  });

  describe("Time.httpdate", () => {
    it("parses the RFC 1123 form", () => {
      const t = Time.httpdate("Thu, 06 Oct 2011 02:26:12 GMT");
      expect(t.zone).toBe("UTC");
      expect(t.strftime("%Y-%m-%d %H:%M:%S")).toBe("2011-10-06 02:26:12");
    });

    it("parses the RFC 850 form", () => {
      const t = Time.httpdate("Thursday, 06-Oct-11 02:26:12 GMT");
      expect(t.zone).toBe("UTC");
      expect(t.strftime("%Y-%m-%d %H:%M:%S")).toBe("2011-10-06 02:26:12");
    });

    it("parses the asctime form", () => {
      const t = Time.httpdate("Thu Oct  6 02:26:12 2011");
      expect(t.zone).toBe("UTC");
      expect(t.strftime("%Y-%m-%d %H:%M:%S")).toBe("2011-10-06 02:26:12");
    });

    it("raises ArgumentError on a non-compliant date", () => {
      expect(() => Time.httpdate("bogus")).toThrow(
        new ArgumentError('not RFC 2616 compliant date: "bogus"'),
      );
    });
  });

  describe("#utc", () => {
    it("converts the receiver to UTC in place and answers it", () => {
      const t = Time.new(2000, 1, 1, 12, 0, 0, "+09:00");
      const u = t.utc();
      expect(u).toBe(t);
      expect(t.isUtc()).toBe(true);
      expect(t.hour).toBe(3);
      expect(t.utcOffset).toBe(0);
      expect(t.utc()).toBe(t);
    });
  });

  it("new takes a Rational utc_offset", () => {
    expect(Time.new(2000, 1, 1, 12, 0, 0, new Rational(19800, 1)).utcOffset).toBe(19800);
  });
});

describe("Time#hash", () => {
  it("answers alike for two Times that are eql?", () => {
    expect(Time.utc(2000).hash()).toBe(Time.utc(2000).hash());
    expect(Time.utc(2000).hash()).toBe(Time.utc(2000).getlocal(3600).hash());
  });

  it("differs for a different instant", () => {
    expect(Time.utc(2000).hash()).not.toBe(Time.utc(2000, 1, 1, 0, 0, 1).hash());
    expect(Time.at(0).hash()).not.toBe(Time.at(new Rational(1, 3_000_000_000)).hash());
  });
});

describe("Time through Marshal", () => {
  it("loads ruby -e 'Marshal.dump(Time.utc(2004,1,2,3,4,5.5r))' and round-trips a local time", async () => {
    const { Marshal } = await import("@blazetrails/ruby-compat");
    const dumpStr = (value: unknown): string => String.fromCharCode(...Marshal.dump(value));
    const mri = '\x04\bIu:\tTime\rC\x00\x1A\xC0 \xA1W\x10\x06:\tzoneI"\bUTC\x06:\x06EF';
    const t = Marshal.load(mri) as Time;
    expect([t.toS(), t.usec]).toEqual(["2004-01-02 03:04:05 UTC", 500000]);
    expect(dumpStr(Time.utc(2004, 1, 2, 3, 4, 5.5))).toBe(mri.replace(/F$/, "T"));
    expect(dumpStr(Time.utc(1800, 3, 4, 5, 6, 7))).toBe(
      '\x04\bIu:\tTime\x0F\x85\b\x00\xC0\x00\x00p\x18\x06d\x06:\tzoneI"\bUTC\x06:\x06ET',
    );
    expect(dumpStr(Time.utc(70000, 1, 1))).toBe(
      '\x04\bIu:\tTime\x10 \xC0\xFF\xFF\x00\x00\x00\x00\x07\x05\n\x06:\tzoneI"\bUTC\x06:\x06ET',
    );
    const third =
      '\x04\bIu:\tTime\r \x00\x1A\xC0\x00\x00\x00\x00\t:\rnano_numi\x02\xE8\x03:\rnano_deni\b:\rsubmicro"\x0730:\tzoneI"\bUTC\x06:\x06EF';
    const loaded = Marshal.load(third) as Time;
    expect([loaded.nsec, String(loaded.subsec)]).toEqual([333, "1/3000000"]);
    expect((Marshal.load(Marshal.dump(loaded)) as Time).eql(loaded)).toBe(true);
    const local = Time.local(2004);
    const back = Marshal.load(Marshal.dump(local)) as Time;
    expect([back.eql(local), back.utcOffset]).toEqual([true, local.utcOffset]);
  });

  it("loads TZ=Asia/Tokyo ruby -e 'Marshal.dump(Time.local(2004))' with its String zone", async () => {
    const { Marshal } = await import("@blazetrails/ruby-compat");
    const mri = String.fromCharCode(
      ...[4, 8, 73, 117, 58, 9, 84, 105, 109, 101, 13, 239, 239, 25, 128, 0, 0, 0, 0, 7, 58, 11],
      ...[111, 102, 102, 115, 101, 116, 105, 2, 144, 126, 58, 9, 122, 111, 110, 101, 73, 34, 8],
      ...[74, 83, 84, 6, 58, 6, 69, 70],
    );
    const t = Marshal.load(mri) as Time;
    expect([t.zone, t.utcOffset, t.toS()]).toEqual(["JST", 32400, "2004-01-01 00:00:00 +0900"]);
  });
});

describe("Date#iso8601, DateTime#iso8601 and Time#xmlschema on a Temporal seat", () => {
  afterEach(() => {
    resetLocalTimeZoneId();
  });

  it("answers MRI's output for each seat", () => {
    expect(rbFSend(Temporal.PlainDate.from("2024-03-05"), "iso8601")).toBe("2024-03-05");
    const zoned = Temporal.ZonedDateTime.from("2024-03-05T06:07:08.123456789+05:30[+05:30]");
    expect(rbFSend(zoned, "iso8601", 9)).toBe("2024-03-05T06:07:08.123456789+05:30");
    expect(rbFSend(zoned, "xmlschema")).toBe("2024-03-05T06:07:08+05:30");
    resetLocalTimeZoneId("Asia/Tokyo");
    const instant = Temporal.Instant.fromEpochNanoseconds(1709618828123456789n);
    expect(rbFSend(instant, "xmlschema", 9)).toBe("2024-03-05T15:07:08.123456789+09:00");
    const date = new globalThis.Date(1709618828123);
    expect(rbFSend(date, "iso8601", 3)).toBe("2024-03-05T15:07:08.123+09:00");
  });

  it("round-trips Date.today and DateTime.now through their parsers", () => {
    const today = RbDate.today();
    expect(RbDate.iso8601(rbFSend(today, "iso8601") as string).equals(today)).toBe(true);
    const now = DateTime.now();
    const parsed = DateTime.iso8601(rbFSend(now, "iso8601", 9) as string);
    expect(String(parsed)).toBe(String(now));
  });
});

describe("Time.at with a boxed Float", () => {
  it("reads an integral Float from toF as its seconds", () => {
    expect(Time.at(toF(946684800)).toI()).toBe(946684800);
  });
});

describe("Time.at num_exact_fail", () => {
  it("names the operand's class", () => {
    expect(() => Time.at(null)).toThrow("can't convert NilClass into an exact number");
    expect(() => Time.at(1, null)).toThrow("can't convert NilClass into an exact number");
    expect(() => Time.at(1, null, "nanosecond", { in: 172800 })).toThrow(
      "can't convert NilClass into an exact number",
    );
    expect(() => Time.at(1, 0, "nanosecond", { in: {} as never })).toThrow(
      "can't convert Hash into an exact number",
    );
  });
});

describe("Time#utc_offset in a named zone, from the cached offset interval", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("searches transitions once for a zone with no transition after the instant", () => {
    const spy = vi.spyOn(Temporal.ZonedDateTime.prototype, "getTimeZoneTransition");
    expect(Time.at(1_700_000_000, { in: new Timezone("Asia/Thimphu") }).utcOffset).toBe(21600);
    const searches = spy.mock.calls.length;
    expect(searches).toBeGreaterThan(0);
    expect(Time.at(1_800_000_000, { in: new Timezone("Asia/Thimphu") }).utcOffset).toBe(21600);
    expect(spy.mock.calls.length).toBe(searches);
  });

  it("starts an interval at its transition and ends it just before the next", () => {
    const boundary = 1_710_054_000;
    expect(Time.at(boundary - 3600, { in: new Timezone("America/New_York") }).utcOffset).toBe(
      -18000,
    );
    expect(Time.at(boundary, { in: new Timezone("America/New_York") }).utcOffset).toBe(-14400);
    expect(
      Time.at(new Rational(boundary * 1000 - 1, 1000), { in: new Timezone("America/New_York") })
        .utcOffset,
    ).toBe(-18000);
  });

  it("treats a lowercase utc zone as UTC", () => {
    expect(Time.at(0, { in: "utc" }).isUtc()).toBe(true);
    expect(Time.at(0).getlocal("Utc").isUtc()).toBe(true);
    expect(Time.at(0, { in: new Timezone("utc") }).isUtc()).toBe(true);
  });

  it("treats a negative zero offset as UTC", () => {
    for (const zone of ["-00:00", "-0000", "-00", "-00:00:00"]) {
      expect(Time.at(0, { in: zone }).inspect()).toBe("1970-01-01 00:00:00 UTC");
      expect(Time.at(0).getlocal(zone).isUtc()).toBe(true);
    }
    expect(Time.at(0, { in: "+00:00" }).inspect()).toBe("1970-01-01 00:00:00 +0000");
  });
});

describe("Time#strftime week numbers before the 1582 reform", () => {
  it("computes %U %W %V %G on the proleptic Gregorian calendar", () => {
    const cases: [number, number, number, string][] = [
      [12, 7, 9, "28 28 28 0012"],
      [14, 6, 2, "22 22 23 0014"],
      [1581, 3, 15, "11 10 11 1581"],
      [1583, 3, 15, "11 11 11 1583"],
    ];
    for (const [y, m, d, expected] of cases) {
      expect(Time.utc(y, m, d).strftime("%U %W %V %G")).toBe(expected);
    }
  });

  it("leaves Date#strftime on its own start", () => {
    expect(new RbDate(12, 7, 9).strftime("%U %W %V %G")).toBe("27 27 27 0012");
    expect(new RbDate(12, 7, 9, RbDate.GREGORIAN).strftime("%U %W %V %G")).toBe("28 28 28 0012");
  });
});

describe("Time#strftime through rb_strftime", () => {
  it("formats a UTC time's %z and %Z as rb_strftime's gmt arm does", () => {
    const t = Time.utc(2008, 3, 1, 6, 0, 0);
    expect(t.strftime("%-z|%#Z|%10Z")).toBe("-0000|utc|       UTC");
  });

  it("puts the minus sign on a negative offset under an hour", () => {
    const t = Time.new(2008, 1, 1, 0, 0, 0, "-00:00:30");
    expect(t.strftime("%z|%:::z|%_10z|%-z")).toBe("-0000|-00:00:30|      -000|-0000");
  });

  it("reads %s %N from the time value", () => {
    expect(Time.at(-1.25).utc().strftime("%s %N %3N %12N")).toBe("-2 750000000 750 750000000000");
    expect(Time.utc(2008, 3, 1, 6, 0, new Rational(3, 7)).strftime("%N")).toBe("428571428");
  });

  it("raises ArgumentError for a format that ends inside a conversion", () => {
    expect(() => Time.utc(2008, 3, 1).strftime("%")).toThrow(ArgumentError);
    expect(Time.utc(2008, 3, 1).strftime("%-5d|%Eq|%::::z|%3:z")).toBe("1|%Eq|%::::z|+00:00");
  });
});

describe("Time#strftime subsecond and epoch directives", () => {
  it("formats a whole-nanosecond time before the epoch", () => {
    const time = Time.at(-1, 123456789, "nsec", { in: "UTC" });
    expect(time.strftime("%s %L %N %3N %6N %12N %-N")).toBe(
      "-1 123 123456789 123 123456 123456789000 123456789",
    );
  });

  it("formats a time whose seconds are not a whole number of nanoseconds", () => {
    const time = Time.at(new Rational(1, 3), { in: "UTC" });
    expect(time.strftime("%s %L %N %12N")).toBe("0 333 333333333 333333333333");
    expect(Time.at(new Rational(-1, 3), { in: "UTC" }).strftime("%s %N")).toBe("-1 666666666");
  });
});

describe("Time#getutc (time_dup)", () => {
  it("keeps the receiver's class but copies no instance variables", () => {
    class Stamp extends Time {}
    const time = Object.setPrototypeOf(
      Time.at(1000000000, { in: "+09:00" }),
      Stamp.prototype,
    ) as Stamp;
    rbObjIvarSet(time, "@note", "kept?");
    const utc = time.getutc();
    expect(utc).toBeInstanceOf(Stamp);
    expect(utc.isUtc()).toBe(true);
    expect(time.isUtc()).toBe(false);
    expect(utc.toI()).toBe(time.toI());
    expect(rbObjInstanceVariables(utc)).toEqual([]);
  });
});

describe("a Time or DateTime subclass", () => {
  class TimeWithOffset extends Time {}
  class DateTimeWithOffset extends DateTime {}

  it("Time.at and getlocal answer the receiving subclass", () => {
    const t = TimeWithOffset.at(0);
    expect(t).toBeInstanceOf(TimeWithOffset);
    expect(t.getlocal(3600)).toBeInstanceOf(TimeWithOffset);
  });

  it("localtime converts in place and getlocal leaves the receiver", () => {
    const t = Time.at(0).utc();
    const local = t.getlocal(3600);
    expect(t.isUtc()).toBe(true);
    expect(local.utcOffset).toBe(3600);
    expect(t.localtime(7200)).toBe(t);
    expect(t.utcOffset).toBe(7200);
    expect(t.gmtime()).toBe(t);
    expect(t.isUtc()).toBe(true);
  });

  it("round and to_a follow time.c", () => {
    const t = Time.at(new Rational(3, 2)).utc();
    expect(t.round().toI()).toBe(2);
    expect(Time.at(new Rational(5, 4)).round(1).toR()).toEqual(new Rational(13, 10));
    expect(Time.at(0).utc().toA()).toEqual([0, 0, 0, 1, 1, 1970, 4, 1, false, "UTC"]);
  });

  it("DateTime.jd and new_offset keep the subclass", () => {
    const d = DateTimeWithOffset.jd(2440588);
    expect(d).toBeInstanceOf(DateTimeWithOffset);
    expect(d.newOffset(new Rational(1, 24))).toBeInstanceOf(DateTimeWithOffset);
    expect(Time.at(0).toDatetime()).toBeInstanceOf(DateTime);
  });

  it("Time.at with a tz object answers the receiving subclass", () => {
    const zone = { name: "Plus1", utcToLocal: (t: Time) => t.getlocal(3600) };
    const t = TimeWithOffset.at(0, { in: zone });
    expect(t).toBeInstanceOf(TimeWithOffset);
    expect(t.utcOffset).toBe(3600);
  });

  it("hands a tz object the instant as a UTC Time with no subsecond (`zone_localtime`)", () => {
    const seen: unknown[] = [];
    const zone = {
      utcToLocal: (tm: Time) => {
        seen.push([tm.isUtc(), tm.hour, tm.nsec]);
        return tm.plus(3600);
      },
    };
    const t = Time.at(1543618800, 5, { in: zone });
    expect([t.hour, t.utcOffset, t.usec]).toEqual([0, 3600, 5]);
    const local = Time.new(2018, 1, 1, 0, 0, 0, "-05:00").getlocal(zone);
    expect([local.hour, local.utcOffset]).toEqual([6, 3600]);
    expect(seen).toEqual([
      [true, 23, 0],
      [true, 5, 0],
    ]);
  });

  it("localtime leaves a local Time unchanged and raises FrozenError on a frozen one", () => {
    const local = Time.at(0);
    expect(local.localtime()).toBe(local);
    const utc = Object.freeze(Time.at(0).utc());
    expect(() => utc.localtime()).toThrow(FrozenError);
    expect(() => utc.localtime(3600)).toThrow(FrozenError);
    const frozenLocal = Object.freeze(Time.at(0));
    expect(() => frozenLocal.gmtime()).toThrow(FrozenError);
    expect(utc.gmtime()).toBe(utc);
  });
});

describe("Time#to_f, #-, #xmlschema and #zone", () => {
  afterEach(() => {
    resetLocalTimeZoneId();
  });

  it("divides the nanosecond count as a Float", () => {
    expect(Time.at(439828038592).toF()).toBe(439828038592.00006);
    expect(Time.at(439828038592).minus(Time.at(0))).toBe(439828038592.00006);
    expect(Time.at(-1.5).toF()).toBe(-1.5);
  });

  it("keeps the part below a nanosecond", () => {
    const third = Time.at(new Rational(1, 3_000_000_000));
    expect(third.toF()).toBe(1 / 3_000_000_000);
    expect(third.minus(Time.at(0))).toBe(1 / 3_000_000_000);
  });

  it("truncates the fraction and writes the offset", () => {
    const time = Time.at(new Rational(1698849000123456789n, 1_000_000_000n), {
      in: "-03:30",
    });
    expect(time.xmlschema()).toBe("2023-11-01T11:00:00-03:30");
    expect(time.xmlschema(3)).toBe("2023-11-01T11:00:00.123-03:30");
    expect(time.xmlschema(9)).toBe("2023-11-01T11:00:00.123456789-03:30");
    expect(time.xmlschema(12)).toBe("2023-11-01T11:00:00.123456789000-03:30");
    expect(time.getutc().xmlschema(1)).toBe("2023-11-01T14:30:00.1Z");
  });

  it("writes a year outside four digits and an offset with seconds", () => {
    expect(Time.utc(999, 1, 2).xmlschema()).toBe("0999-01-02T00:00:00Z");
    expect(Time.utc(10000, 1, 2).xmlschema()).toBe("10000-01-02T00:00:00Z");
    expect(Time.at(0, { in: "+01:02:03" }).xmlschema()).toBe("1970-01-01T01:02:03+01:02");
  });

  it("reads the zone again after utc and localtime", () => {
    resetLocalTimeZoneId("America/New_York");
    const time = Time.at(1698849000);
    expect(time.zone).toBe("EDT");
    expect(time.zone).toBe("EDT");
    expect(time.utc().zone).toBe("UTC");
    expect(time.localtime().zone).toBe("EDT");
    expect(time.localtime("+09:00").zone).toBeNull();
    expect(Time.at(1704067200).zone).toBe("EST");
  });
});
