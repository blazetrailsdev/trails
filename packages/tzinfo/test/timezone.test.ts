import { Time } from "@blazetrails/date";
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

class TestTimezone extends Timezone {
  private _identifier: string;
  private _periodForResult: TimezonePeriod | null;
  private _periodsForLocalResult: TimezonePeriod[];
  private _expected: Timestamp | null;

  constructor(
    identifier: string,
    periodForResult: TimezonePeriod | null = null,
    periodsForLocalResult: TimezonePeriod[] | null = null,
    expected: Timestamp | null = null,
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
    if (!this._expected?.equals(time)) throw new Error(`Unexpected time ${time} in period_for`);
    return this._periodForResult!;
  }

  override periodsForLocal(localTime: unknown): TimezonePeriod[] {
    if (!this._expected?.equals(localTime)) {
      throw new Error(`Unexpected local_time ${localTime} in periods_for_local`);
    }
    return [...this._periodsForLocalResult];
  }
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
      const t = h.time(2004, 10, 31, 1, 30, 0);
      const tz = new TestTimezone("America/New_York", null, [p1, p2], Timestamp.for(t, "ignore"));
      expect(tz.periodForLocal(t)).toEqual(p1);
      expect(tz.periodForLocal(t, true)).toEqual(p1);
      expect(tz.periodForLocal(t, false)).toEqual(p2);
      assertRaises(AmbiguousTime, () => tz.periodForLocal(t, null));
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
      const t = h.time(2004, 10, 31, 1, 30, 0);
      const tz = new TestTimezone("America/New_York", null, [p1, p2], Timestamp.for(t, "ignore"));
      expect(tz.periodForLocal(t)).toEqual(p2);
      expect(tz.periodForLocal(t, true)).toEqual(p1);
      expect(tz.periodForLocal(t, false)).toEqual(p2);
      assertRaises(AmbiguousTime, () => tz.periodForLocal(t, null));
    });
  });
});
