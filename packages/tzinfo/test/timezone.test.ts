import { DateTime, Time } from "@blazetrails/date";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  AmbiguousTime,
  Timestamp,
  Timezone,
  TimezoneOffset,
  TimezonePeriod,
  TimezoneTransition,
  TransitionsTimezonePeriod,
} from "../lib/index.js";
import { assertRaises, timeTypesHelpers } from "./support/test-utils.js";

class BaseTestTimezone extends Timezone {
  /** @internal */
  protected timesEqual(t1: object | null, t2: unknown): boolean {
    if (t1 == null || t2 == null) return t1 == t2;
    if (!(t2 instanceof Object) || t1.constructor !== t2.constructor) return false;

    if (!(t1 as Timestamp).equals(t2)) return false;

    if ("utcOffset" in t1) {
      if ((t1 as Timestamp).utcOffset !== (t2 as Timestamp).utcOffset) return false;
    } else if ("offset" in t1) {
      if (!rbEqual(t1.offset, (t2 as { offset: unknown }).offset)) {
        return false;
      }
    }

    if ("isUtc" in t1) {
      if ((t1 as Timestamp).isUtc() !== (t2 as Timestamp).isUtc()) return false;
    }

    return true;
  }
}

class TestTimezone extends BaseTestTimezone {
  private _identifier: string;
  private _periodForResult: TimezonePeriod | null;
  private _periodsForLocalResult: TimezonePeriod[];
  private _expected: object | null;

  constructor(
    identifier: string,
    periodForResult: TimezonePeriod | null = null,
    periodsForLocalResult: TimezonePeriod[] | null = null,
    expected: object | null = null,
  ) {
    super();
    this._identifier = identifier;
    this._periodForResult = periodForResult;
    this._periodsForLocalResult = periodsForLocalResult ?? [];
    this._expected = expected;
  }

  override get identifier(): string {
    return this._identifier;
  }

  override periodFor(time: unknown): TimezonePeriod {
    if (!this.timesEqual(this._expected, time)) {
      throw new Error(`Unexpected time ${time} in period_for (expecting ${this._expected})`);
    }
    return this._periodForResult!;
  }

  override periodsForLocal(localTime: unknown): TimezonePeriod[] {
    if (!this.timesEqual(this._expected, localTime)) {
      throw new Error(
        `Unexpected local_time ${localTime} in periods_for_local (expecting ${this._expected})`,
      );
    }
    return [...this._periodsForLocalResult];
  }
}

function strftime(time: unknown, format: string): string {
  if (time instanceof Object && "strftime" in time) {
    return (time as { strftime(format: string): string }).strftime(format);
  }
  return (Timestamp.for(time) as Timestamp).strftime(format);
}

function assertRaisesAmbiguousTime(time: unknown, block: () => unknown): void {
  const error = assertRaises(AmbiguousTime, block);
  expect(error.message).toBe(`${strftime(time, "%Y-%m-%d %H:%M:%S")} is an ambiguous local time.`);
}

describe("TCTimezone", () => {
  let origDefaultDst: boolean | null;

  beforeEach(() => {
    origDefaultDst = Timezone.defaultDst;
  });

  afterEach(() => {
    Timezone.defaultDst = origDefaultDst;
  });

  it("default dst initial value", () => {
    expect(Timezone.defaultDst).toBeNull();
  });

  it("set default dst", () => {
    Timezone.defaultDst = true;
    expect(Timezone.defaultDst).toBe(true);
    Timezone.defaultDst = false;
    expect(Timezone.defaultDst).toBe(false);
    Timezone.defaultDst = null;
    expect(Timezone.defaultDst).toBeNull();
    Timezone.defaultDst = 0;
    expect(Timezone.defaultDst).toBe(true);
  });

  it("period for local default dst set true", () => {
    Timezone.defaultDst = true;

    const o1 = new TimezoneOffset(-18000, 0, "EST");
    const o2 = new TimezoneOffset(-18000, 3600, "EDT");

    const t1 = new TimezoneTransition(o2, o1, Time.utc(2004, 4, 4, 8, 0, 0).toI());
    const t2 = new TimezoneTransition(o1, o2, Time.utc(2004, 10, 31, 6, 0, 0).toI());
    const t3 = new TimezoneTransition(o2, o1, Time.utc(2005, 4, 3, 8, 0, 0).toI());

    const p1 = new TransitionsTimezonePeriod(t1, t2);
    const p2 = new TransitionsTimezonePeriod(t2, t3);

    timeTypesHelpers((h) => {
      const t = h.time(2004, 10, 31, 1, 30, 0) as Time | DateTime | Timestamp;
      const tz = new TestTimezone("America/New_York", null, [p1, p2], Timestamp.for(t, "ignore"));
      expect(tz.periodForLocal(t)).toEqual(p1);
      expect(tz.periodForLocal(t, true)).toEqual(p1);
      expect(tz.periodForLocal(t, false)).toEqual(p2);
      assertRaisesAmbiguousTime(t, () => tz.periodForLocal(t, null));
    });
  });

  it("period for local default dst set false", () => {
    Timezone.defaultDst = false;

    const o1 = new TimezoneOffset(-18000, 0, "EST");
    const o2 = new TimezoneOffset(-18000, 3600, "EDT");

    const t1 = new TimezoneTransition(o2, o1, Time.utc(2004, 4, 4, 8, 0, 0).toI());
    const t2 = new TimezoneTransition(o1, o2, Time.utc(2004, 10, 31, 6, 0, 0).toI());
    const t3 = new TimezoneTransition(o2, o1, Time.utc(2005, 4, 3, 8, 0, 0).toI());

    const p1 = new TransitionsTimezonePeriod(t1, t2);
    const p2 = new TransitionsTimezonePeriod(t2, t3);

    timeTypesHelpers((h) => {
      const t = h.time(2004, 10, 31, 1, 30, 0) as Time | DateTime | Timestamp;
      const tz = new TestTimezone("America/New_York", null, [p1, p2], Timestamp.for(t, "ignore"));
      expect(tz.periodForLocal(t)).toEqual(p2);
      expect(tz.periodForLocal(t, true)).toEqual(p1);
      expect(tz.periodForLocal(t, false)).toEqual(p2);
      assertRaisesAmbiguousTime(t, () => tz.periodForLocal(t, null));
    });
  });
});
