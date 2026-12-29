import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { Time, resetLocalTimeZoneId } from "@blazetrails/date";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbDbl2num, rbFloatTypeP } from "@blazetrails/ruby-compat/numeric";
import { rbCInteger, rbCNumeric } from "@blazetrails/ruby-compat/object";
import { Rational } from "@blazetrails/ruby-compat/rational";
import { TimedStack } from "@blazetrails/connection-pool";
import { Duration, Scalar, days, hours, months, seconds } from "../lib/duration.js";
import { Set as RubySet } from "@blazetrails/ruby-compat/set";

describe("Scalar", () => {
  it("<=> orders against a Scalar, a Duration and a Numeric", () => {
    expect(new Scalar(2).compareTo(new Scalar(3))).toBe(-1);
    expect(new Scalar(2).compareTo(days(1))).toBe(-1);
    expect(new Scalar(3).compareTo(3)).toBe(0);
    expect(new Scalar(3).compareTo("foo")).toBeNull();
  });

  it("== answers a Numeric, and Duration#== answers a Scalar", () => {
    expect(new Scalar(172800).equals(172800)).toBe(true);
    expect(new Scalar(172800).equals(new Scalar(172800))).toBe(true);
    expect(new Scalar(172800).equals("foo")).toBe(false);
    expect(days(2).equals(new Scalar(172800))).toBe(true);
    expect(days(2).equals(new Scalar(1))).toBe(false);
  });
});

describe("Scalar Comparable", () => {
  it("<=> answers nil for an incomparable receiver", () => {
    expect(new Scalar(3).compareTo("foo")).toBeNull();
  });

  it("== is cmp_equal, so an identical object is true before <=> is sent", () => {
    const scalar = new Scalar(3);
    expect(scalar.equals(scalar)).toBe(true);
    expect(scalar.equals("foo")).toBe(false);
  });
});

describe("Duration applied to a ::Time receiver", () => {
  beforeEach(() => {
    vi.spyOn(Temporal.Now, "timeZoneId").mockReturnValue("America/New_York");
    resetLocalTimeZoneId();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetLocalTimeZoneId();
  });

  const eastern = (): Time => Time.utc(2024, 3, 9, 17, 0, 0).getlocal();

  it("#since answers a Time, advancing calendar parts on the wall clock across DST", () => {
    const result = days(1).since(eastern());

    expect(result).toBeInstanceOf(Time);
    expect(result.strftime("%F %T %z %Z")).toBe("2024-03-10 12:00:00 -0400 EDT");
  });

  it("#since advances seconds on the instant across DST", () => {
    expect(hours(24).since(eastern()).strftime("%F %T %z %Z")).toBe(
      "2024-03-10 13:00:00 -0400 EDT",
    );
  });

  it("#ago, #until and #before walk a Time backwards", () => {
    const afterDst = (): Time => Time.utc(2024, 3, 11, 16, 0, 0).getlocal();

    expect(days(1).ago(afterDst()).strftime("%F %T %z")).toBe("2024-03-10 12:00:00 -0400");
    expect(days(1).until(afterDst()).strftime("%F %T %z")).toBe("2024-03-10 12:00:00 -0400");
    expect(days(1).before(afterDst()).strftime("%F %T %z")).toBe("2024-03-10 12:00:00 -0400");
  });

  it("#after keeps the receiver's sub-millisecond precision", () => {
    const precise = Time.utc(2024, 1, 1, 0, 0, 0).plus(0.000000123);

    expect(seconds(1).after(precise).nsec).toBe(123);
    expect(days(1).after(precise).nsec).toBe(123);
  });

  it("raises ArgumentError for a receiver that is not a time or date", () => {
    expect(() => days(1).since("nope" as unknown as Date)).toThrow(
      'expected a time or date, got "nope"',
    );
  });
});

describe("Duration over a Float value", () => {
  const twoHours = () => hours(new Number(2) as number);

  it("<=>, == and eql? read a whole Float value", () => {
    expect(hours(1).compareTo(new Number(2))).toBe(1);
    expect(twoHours().compareTo(7200)).toBe(0);
    expect(new Scalar(5).compareTo(new Number(5))).toBe(0);
    expect(new Scalar(5).compareTo(new Number(6))).toBe(-1);
    expect(twoHours().negate().abs()).toEqual(new Number(7200));
    expect(hours(2).negate().abs()).toBe(7200);
    expect(twoHours().equals(hours(2))).toBe(true);
    expect(twoHours().eql(hours(2))).toBe(false);
    expect(twoHours().eql(twoHours())).toBe(true);
    expect(twoHours().isEqualTo(twoHours())).toBe(true);
  });

  it("/ floors an Integer by an Integer and keeps a Float", () => {
    expect(new Scalar(5).div(2).value).toBe(2);
    expect(new Scalar(5).div(2.5).value).toEqual(new Number(2));
    expect(new Scalar(5).div(new Number(2)).value).toBe(2.5);
    expect(hours(1).dividedBy(seconds(7))).toBe(514);
    expect(twoHours().dividedBy(hours(1))).toEqual(new Number(2));
    expect(new Scalar(7200).div(hours(1))).toBe(2);
  });

  it("-@ and % follow Ruby's Float and sign rules", () => {
    const zero = seconds(new Number(0) as number).negate().value;
    expect(Object.is(zero.valueOf(), -0)).toBe(true);
    expect(seconds(5).modulo(-3).value).toBe(-1);
  });
});

describe("Duration#-@", () => {
  it("negates a Rational, a bigint and a Float value", () => {
    expect(new Scalar(new Rational(1, 2) as never).negate().value).toEqual(new Rational(-1, 2));
    expect(new Scalar((2n ** 60n) as never).negate().value).toBe(-(2n ** 60n));
    expect(new Scalar(1.5).negate().value).toBe(-1.5);
    expect(seconds(3).negate().value).toBe(-3);
  });
});

describe("Time.at with a Duration", () => {
  it("num_exact_check reads a Duration through to_r and to_int", () => {
    expect(Time.at(seconds(30)).toI()).toBe(30);
    expect(Time.at(seconds(1.5)).toR().equals(new Rational(3, 2))).toBe(true);
  });

  it("a Duration is kind of Numeric", () => {
    expect(seconds(30)).toBeInstanceOf(rbCNumeric);
    expect(days(1)).toBeInstanceOf(rbCInteger);
    expect(seconds(1.5)).not.toBeInstanceOf(rbCInteger);
  });
});

describe("rb_obj_classname without a brand", () => {
  it("answers the generated class path of Duration, Scalar and TimeWithZone", async () => {
    const { rbObjClassname } = await import("@blazetrails/ruby-compat/object");
    const { TimeZone } = await import("../lib/values/time-zone.js");
    expect(rbObjClassname(days(1))).toBe("ActiveSupport::Duration");
    expect(rbObjClassname(new Scalar(1))).toBe("ActiveSupport::Duration::Scalar");
    expect(rbObjClassname(TimeZone.find("UTC")!.now())).toBe("ActiveSupport::TimeWithZone");
  });
});

describe("Duration", () => {
  it("<=> answers nil for a non-Numeric operand", () => {
    expect(hours(2).compareTo("foo")).toBeNull();
    expect(hours(2).compareTo(7200)).toBe(0);
  });

  it("to_f answers a Float for an Integer value", () => {
    expect(rbFloatTypeP(hours(2).toF())).toBe(true);
    expect(Number(hours(2).toF())).toBe(7200);
    expect(rbFloatTypeP(new Scalar(3).toF())).toBe(true);
  });
});

describe("SECONDS_PER_MONTH / SECONDS_PER_YEAR", () => {
  it("are the Gregorian values of duration.rb:117-118", () => {
    expect(Number(Duration.months(1).inSeconds())).toBe(2629746);
    expect(Number(Duration.years(1).inSeconds())).toBe(31556952);
  });
});

describe("Duration#sum over a JS Date receiver", () => {
  it("folds the parts in their merge order", () => {
    const d = new Date(2026, 2, 7, 2, 30, 0);
    const secondThenDay = seconds(1).plus(days(1)).since(d);
    const dayThenSecond = days(1).plus(seconds(1)).since(d);
    expect(secondThenDay.epochMilliseconds).toBe(
      days(1).since(seconds(1).since(d)).epochMilliseconds,
    );
    expect(dayThenSecond.epochMilliseconds).toBe(
      seconds(1).since(days(1).since(d)).epochMilliseconds,
    );
  });

  it("clamps the day when advancing by a month", () => {
    const result = months(1).since(new Date(2026, 0, 31));
    const back = new Date(result.epochMilliseconds);
    expect([back.getMonth(), back.getDate()]).toEqual([1, 28]);
  });

  it("applies the value of a Duration with no parts", () => {
    const d = new Date(2026, 0, 1);
    expect(new Duration(5, {}).since(d).epochMilliseconds).toBe(d.getTime() + 5000);
  });

  it("keeps the sub-second part of a pre-epoch instant", () => {
    const t = Temporal.Instant.fromEpochNanoseconds(-1_500_000_123n);
    expect(seconds(1).since(t).epochNanoseconds).toBe(-500_000_123n);
  });
});

describe("ISO8601Parser::ParsingError", () => {
  it("is an ArgumentError, as iso8601_parser.rb:13 subclasses ::ArgumentError", () => {
    expect(() => Duration.parse("")).toThrow(ArgumentError);
  });
});

describe("Duration as a Numeric idle_seconds", () => {
  it("TimedStack#reap accepts a Duration and compares it by seconds", async () => {
    const reaped: unknown[] = [];
    const stack = new TimedStack({ size: 1 }, () => ({}));
    await stack.push((await stack.pop())!);

    await stack.reap({ idleSeconds: seconds(30) }, (conn) => reaped.push(conn));
    expect(reaped).toHaveLength(0);

    await stack.reap({ idleSeconds: seconds(0) }, (conn) => reaped.push(conn));
    expect(reaped).toHaveLength(1);
  });
});

describe("Duration as an instance of a Numeric class", () => {
  it("a primitive is an instance of Numeric, Integer or Float only", () => {
    const [one, text, nil]: unknown[] = [1, "1", null];
    expect(one instanceof rbCNumeric).toBe(true);
    expect(one instanceof rbCInteger).toBe(true);
    expect(one instanceof Rational).toBe(false);
    expect(text instanceof rbCNumeric).toBe(false);
    expect(nil instanceof Rational).toBe(false);
    expect(seconds(1) instanceof rbCInteger).toBe(true);
  });
});

describe("Duration#hash (trails)", () => {
  it("keeps one Set member for equal Durations with a whole Float value", () => {
    const seconds = () => Duration.seconds(new Number(1) as number);
    expect(new RubySet([seconds(), seconds()]).size).toBe(1);
  });
});

describe("a Duration built from a whole Float", () => {
  const units = ["seconds", "minutes", "hours", "days", "weeks", "fortnights", "months", "years"];

  it.each(units)("%s moves a time as the Integer does", (unit) => {
    const build = Duration as unknown as Record<string, (value: number) => Duration>;
    const time = Time.utc(2026, 1, 31);
    for (const n of [1, 2]) {
      const [float, integer] = [build[unit](rbDbl2num(n)), build[unit](n)];
      expect(rbFloatTypeP(float.value)).toBe(true);
      expect(float.equals(integer)).toBe(true);
      expect(float.since(time).toF()).toEqual(integer.since(time).toF());
      expect(float.ago(time).toF()).toEqual(integer.ago(time).toF());
    }
  });

  it("inspects as MRI prints a Float", () => {
    expect(Duration.days(rbDbl2num(1)).inspect()).toBe("1.0 day");
    expect(Duration.fortnights(rbDbl2num(1)).inspect()).toBe("2.0 weeks");
  });

  it("prints to_s and iso8601 as MRI prints a Float", () => {
    const day = Duration.days(rbDbl2num(1));
    expect(day.toString()).toBe("86400.0");
    expect(day.iso8601()).toBe("P1.0D");
    expect(Duration.seconds(rbDbl2num(1)).iso8601()).toBe("PT1.0S");
    expect(Duration.seconds(rbDbl2num(1)).iso8601({ precision: 2 })).toBe("PT1.00S");
    expect(Duration.seconds(rbDbl2num(0)).iso8601()).toBe("PT0S");
    expect(Duration.weeks(rbDbl2num(1)).plus(Duration.days(1)).iso8601()).toBe("P8.0D");
    expect(Duration.seconds(1.5).toString()).toBe("1.5");
  });
});
