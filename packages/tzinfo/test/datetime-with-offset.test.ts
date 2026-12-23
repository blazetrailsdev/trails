import { describe, expect, it } from "vitest";
import { Date, DateTime, Time } from "@blazetrails/date";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Rational } from "@blazetrails/ruby-compat/rational";
import { DateTimeWithOffset, TimeWithOffset, TimezoneOffset } from "../lib/index.js";
import { assertEqualWithOffset, assertRaises } from "./support/test-utils.js";

const R = (n: number, d: number) => new Rational(n, d);

function datetimeWithOffset(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number | Rational,
  tzOffset: TimezoneOffset,
): DateTimeWithOffset {
  return new DateTimeWithOffset(
    year,
    month,
    day,
    hour,
    minute,
    second,
    R(tzOffset.observedUtcOffset, 86400),
  ).setTimezoneOffset(tzOffset);
}

function newStartWrapperTest(method: "england" | "gregorian" | "italy" | "julian", start: number) {
  const o = new TimezoneOffset(0, 0, "TEST");
  const dtwo = datetimeWithOffset(2017, 1, 15, 23, 0, 1, o);
  const result = dtwo[method]();
  expect(result.start).toBe(start);
  expect(result.timezoneOffset).toBe(o);
}

function nextPrevTest(type: "next" | "prev", unit: "Day" | "Month" | "Year") {
  const dt = new DateTime(2017, 1, 15, 23, 0, 1);
  const dtwo = datetimeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 0, "TEST"));
  const method = `${type}${unit}` as const;

  const noArgs = dtwo[method]();
  assertEqualWithOffset(dt[method](), noArgs);
  expect(noArgs.timezoneOffset).toBeNull();

  const args = dtwo[method](2);
  assertEqualWithOffset(dt[method](2), args);
  expect(args.timezoneOffset).toBeNull();
}

describe("TCDateTimeWithOffset", () => {
  it("with offset", () => {
    for (const dtwo of [
      new DateTimeWithOffset(2017, 1, 15, 23, 0, R(11, 10), 0),
      new DateTimeWithOffset(2017, 1, 15, 23, 0, R(11, 10), R(1, 24)),
    ]) {
      const o1 = new TimezoneOffset(dtwo.offset.mul(86400).toI(), 0, "TEST");
      const o2 = new TimezoneOffset(0, dtwo.offset.mul(86400).toI(), "TEST");
      expect(dtwo.timezoneOffset).toBeNull();
      expect(dtwo.setTimezoneOffset(o1)).toBe(dtwo);
      expect(dtwo.timezoneOffset).toBe(o1);
      expect(dtwo.setTimezoneOffset(o2)).toBe(dtwo);
      expect(dtwo.timezoneOffset).toBe(o2);
    }
  });

  it("with offset offset mismatch", () => {
    const dtwo1 = new DateTimeWithOffset(2017, 1, 15, 23, 0, R(11, 10), 0);
    const o1a = new TimezoneOffset(3600, 0, "TEST");
    const o1b = new TimezoneOffset(0, 3600, "TEST");
    const dtwo2 = new DateTimeWithOffset(2017, 1, 15, 23, 0, R(11, 10), R(1, 24));
    const o2a = new TimezoneOffset(3600, 3600, "TEST");
    const o2b = new TimezoneOffset(0, 0, "TEST");

    for (const [dtwo, offsets] of [
      [dtwo1, [o1a, o1b]],
      [dtwo2, [o2a, o2b]],
    ] as const) {
      for (const o of offsets) {
        const error = assertRaises(ArgumentError, () => dtwo.setTimezoneOffset(o));
        expect(error.message).toMatch(/\bmatch\b/);
      }
    }
  });

  it("with offset nil timezone offset", () => {
    const lt = new DateTimeWithOffset(2017, 1, 15, 23, 0, R(11, 10), 0);
    const error = assertRaises(ArgumentError, () => lt.setTimezoneOffset(null));
    expect(error.message).toMatch(/\btimezone_offset\b/);
  });

  it("strftime", () => {
    const dtwo = datetimeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 3600, "TEST"));
    expect(dtwo.strftime("%H:%M:%S %Z")).toBe("23:00:01 TEST");
    expect(dtwo.strftime("%Z")).toBe("TEST");
    expect(dtwo.strftime("%%Z%Z")).toBe("%ZTEST");
    expect(dtwo.strftime("%Z %Z")).toBe("TEST TEST");
    expect(dtwo.strftime("%Z %%Z %%%Z %%%%Z %%%%%Z")).toBe("TEST %Z %TEST %%Z %%TEST");
  });

  it("strftime handles percent in abbreviation", () => {
    const dtwo = datetimeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 0, "%H:%M:%S"));
    expect(dtwo.strftime("%Z")).toBe("%H:%M:%S");
  });

  it("strftime nil timezone offset", () => {
    const dtwo = new DateTimeWithOffset(2017, 1, 15, 23, 0, 1, R(1, 24));
    expect(dtwo.timezoneOffset).toBeNull();
    expect(dtwo.strftime("%Z")).toBe("+01:00");
  });

  it("strftime nil format", () => {
    const dtwo = datetimeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 0, "TEST"));
    const error = assertRaises(ArgumentError, () => dtwo.strftime(null as unknown as string));
    expect(error.message).toMatch(/\bformat\b/);
  });

  it("to date", () => {
    const dtwo = datetimeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 3600, "TEST"));
    const d = dtwo.toDate();
    const expected = new Date(2017, 1, 15).toDate();
    expect(d.constructor).toBe(expected.constructor);
    expect(d.equals(expected)).toBe(true);
  });

  it("to datetime", () => {
    const dtwo = datetimeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 3600, "TEST"));
    expect(dtwo.toDatetime()).toBe(dtwo);
  });

  it("to time", () => {
    const o = new TimezoneOffset(3600, 0, "TEST");
    const dtwo = datetimeWithOffset(2017, 1, 15, 23, 0, R(11, 10), o);
    const t = dtwo.toTime();
    expect(t).toBeInstanceOf(TimeWithOffset);
    expect((t as TimeWithOffset).timezoneOffset).toBe(o);
    assertEqualWithOffset(Time.new(2017, 1, 15, 23, 0, R(11, 10), 3600), t);
  });

  it("to time nil timezone offset", () => {
    const dtwo = new DateTimeWithOffset(2017, 1, 15, 23, 0, R(11, 10), R(1, 24));
    expect(dtwo.timezoneOffset).toBeNull();
    const t = dtwo.toTime();
    expect(t.constructor).toBe(Time);
    expect(t.equals(Time.new(2017, 1, 15, 23, 0, R(11, 10), 3600))).toBe(true);
  });

  it("add", () => {
    const dtwo = datetimeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 3600, "TEST"));
    expect(dtwo.plus(1).timezoneOffset).toBeNull();
  });

  it("subtract seconds", () => {
    const dtwo = datetimeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 3600, "TEST"));
    expect((dtwo.minus(1) as DateTimeWithOffset).timezoneOffset).toBeNull();
  });

  it("subtract datetime", () => {
    const dtwo = datetimeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 3600, "TEST"));
    expect(dtwo.minus(new DateTime(2017, 1, 15, 22, 0, 0))).toEqual(R(1, 86400));
  });

  it("subtract datetime with offset", () => {
    const dtwo1 = datetimeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 3600, "TEST"));
    const dtwo2 = datetimeWithOffset(2017, 1, 15, 23, 0, 0, new TimezoneOffset(0, 3600, "TEST"));
    expect(dtwo1.minus(dtwo2)).toEqual(R(1, 86400));
  });

  it("add months", () => {
    const dtwo = datetimeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 3600, "TEST"));
    expect(dtwo.rshift(1).timezoneOffset).toBeNull();
  });

  it("subtract months", () => {
    const dtwo = datetimeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 3600, "TEST"));
    expect(dtwo.lshift(1).timezoneOffset).toBeNull();
  });

  it("compare", () => {
    const o = new TimezoneOffset(0, 0, "TEST");
    const dt1 = new DateTime(2017, 1, 15, 23, 0, 1);
    const dt2 = new DateTime(2017, 1, 15, 23, 0, 2);
    const dtwo1 = datetimeWithOffset(2017, 1, 15, 23, 0, 1, o);
    const dtwo2 = datetimeWithOffset(2017, 1, 15, 23, 0, 2, o);
    expect(dtwo1.cmp(dtwo1)).toBe(0);
    expect(dtwo1.cmp(dt1)).toBe(0);
    expect(dt1.cmp(dtwo1)).toBe(0);
    expect(dtwo1.cmp(dtwo2)).toBe(-1);
    expect(dtwo1.cmp(dt2)).toBe(-1);
    expect(dt1.cmp(dtwo2)).toBe(-1);
    expect(dtwo2.cmp(dtwo1)).toBe(1);
    expect(dtwo2.cmp(dt1)).toBe(1);
    expect(dt2.cmp(dtwo1)).toBe(1);
  });

  it("day equals", () => {
    const o = new TimezoneOffset(0, 0, "TEST");
    const dt1 = new DateTime(2017, 1, 15, 23, 0, 1);
    const dt2 = new DateTime(2017, 1, 16, 23, 0, 1);
    const dtwo1 = datetimeWithOffset(2017, 1, 15, 23, 0, 1, o);
    const dtwo2 = datetimeWithOffset(2017, 1, 16, 23, 0, 1, o);
    const d1 = new Date(2017, 1, 15);
    const d2 = new Date(2017, 1, 16);
    expect(dtwo1.caseEquals(dtwo1)).toBe(true);
    expect(dtwo1.caseEquals(dt1)).toBe(true);
    expect(dtwo1.caseEquals(d1)).toBe(true);
    expect(dt1.caseEquals(dtwo1)).toBe(true);
    expect(d1.caseEquals(dtwo1)).toBe(true);
    expect(dtwo1.caseEquals(dtwo2)).toBe(false);
    expect(dtwo1.caseEquals(dt2)).toBe(false);
    expect(dtwo1.caseEquals(d2)).toBe(false);
    expect(dt2.caseEquals(dtwo1)).toBe(false);
    expect(d2.caseEquals(dtwo1)).toBe(false);
  });

  it("downto block", () => {
    const dtwo = datetimeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 0, "TEST"));
    let blockCallCount = 0;
    const result = dtwo.downto(new Date(2017, 1, 14), (v) => {
      expect(v.timezoneOffset).toBeNull();
      blockCallCount += 1;
    });
    expect(result).toBe(dtwo);
    expect(blockCallCount).toBe(2);
  });

  it("downto enumerator", () => {
    const dtwo = datetimeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 0, "TEST"));
    let blockCallCount = 0;
    for (const v of dtwo.downto(new Date(2017, 1, 14))) {
      expect(v.timezoneOffset).toBeNull();
      blockCallCount += 1;
    }
    expect(blockCallCount).toBe(2);
  });

  it("england", () => {
    newStartWrapperTest("england", Date.ENGLAND);
  });

  it("gregorian", () => {
    newStartWrapperTest("gregorian", Date.GREGORIAN);
  });

  it("italy", () => {
    newStartWrapperTest("italy", Date.ITALY);
  });

  it("julian", () => {
    newStartWrapperTest("julian", Date.JULIAN);
  });

  it("new start", () => {
    const o = new TimezoneOffset(0, 0, "TEST");
    const dtwo = datetimeWithOffset(2017, 1, 15, 23, 0, 1, o);
    const result = dtwo.newStart(Date.ENGLAND);
    expect(result.start).toBe(Date.ENGLAND);
    expect(result.timezoneOffset).toBe(o);
  });

  it("next", () => {
    const dtwo = datetimeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 0, "TEST"));
    expect(dtwo.next().timezoneOffset).toBeNull();
  });

  it("next day", () => {
    nextPrevTest("next", "Day");
  });

  it("next month", () => {
    nextPrevTest("next", "Month");
  });

  it("next year", () => {
    nextPrevTest("next", "Year");
  });

  it("prev day", () => {
    nextPrevTest("prev", "Day");
  });

  it("prev month", () => {
    nextPrevTest("prev", "Month");
  });

  it("prev year", () => {
    nextPrevTest("prev", "Year");
  });

  it("step block", () => {
    const dtwo = datetimeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 0, "TEST"));
    let blockCallCount = 0;
    const result = dtwo.step(new Date(2017, 1, 17), undefined, (v) => {
      expect(v.timezoneOffset).toBeNull();
      blockCallCount += 1;
    });
    expect(result).toBe(dtwo);
    expect(blockCallCount).toBe(2);
  });

  it("step enumerator", () => {
    const dtwo = datetimeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 0, "TEST"));
    let blockCallCount = 0;
    for (const v of dtwo.step(new Date(2017, 1, 17))) {
      expect(v.timezoneOffset).toBeNull();
      blockCallCount += 1;
    }
    expect(blockCallCount).toBe(2);
  });

  it("step non default block", () => {
    const dtwo = datetimeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 0, "TEST"));
    let blockCallCount = 0;
    const result = dtwo.step(new Date(2017, 1, 14), -2, (v) => {
      expect(v.timezoneOffset).toBeNull();
      blockCallCount += 1;
    });
    expect(result).toBe(dtwo);
    expect(blockCallCount).toBe(1);
  });

  it("step non default enumerator", () => {
    const dtwo = datetimeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 0, "TEST"));
    let blockCallCount = 0;
    for (const v of dtwo.step(new Date(2017, 1, 14), -2)) {
      expect(v.timezoneOffset).toBeNull();
      blockCallCount += 1;
    }
    expect(blockCallCount).toBe(1);
  });

  it("succ", () => {
    const dtwo = datetimeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 0, "TEST"));
    expect(dtwo.succ().timezoneOffset).toBeNull();
  });

  it("upto block", () => {
    const dtwo = datetimeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 0, "TEST"));
    let blockCallCount = 0;
    const result = dtwo.upto(new Date(2017, 1, 17), (v) => {
      expect(v.timezoneOffset).toBeNull();
      blockCallCount += 1;
    });
    expect(result).toBe(dtwo);
    expect(blockCallCount).toBe(2);
  });

  it("upto enumerator", () => {
    const dtwo = datetimeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 0, "TEST"));
    let blockCallCount = 0;
    for (const v of dtwo.upto(new Date(2017, 1, 17))) {
      expect(v.timezoneOffset).toBeNull();
      blockCallCount += 1;
    }
    expect(blockCallCount).toBe(2);
  });

  it("new offset", () => {
    const dt = new DateTime(2017, 1, 15, 23, 0, 1);
    const dtwo = datetimeWithOffset(2017, 1, 15, 23, 0, 1, new TimezoneOffset(0, 0, "TEST"));
    for (const o of [0, R(1, 24), "-01:00"]) {
      const result = dtwo.newOffset(o);
      assertEqualWithOffset(dt.newOffset(o), result);
      expect(result.timezoneOffset).toBeNull();
    }
  });

  it("class jd returns local datetime", () => {
    const ld = DateTimeWithOffset.jd(R(212351324401, 86400)) as DateTimeWithOffset;
    expect(ld).toBeInstanceOf(DateTimeWithOffset);
    expect(ld.timezoneOffset).toBeNull();
    expect(ld.jd).toBe(2457769);
    expect(ld.dayFraction).toEqual(R(82801, 86400));
  });

  it("class new returns local datetime", () => {
    const ld = new DateTimeWithOffset(2017, 1, 15, 23, 0, 1);
    expect(ld).toBeInstanceOf(DateTimeWithOffset);
    expect(ld.timezoneOffset).toBeNull();
    expect(ld.jd).toBe(2457769);
    expect(ld.dayFraction).toEqual(R(82801, 86400));
  });
});
