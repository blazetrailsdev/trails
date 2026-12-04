import { DateTime, Time } from "@blazetrails/date";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Rational } from "@blazetrails/ruby-compat/rational";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import {
  AmbiguousTime,
  PeriodNotFound,
  Timestamp,
  Timezone,
  TimezoneOffset,
  TimezonePeriod,
  TimezoneTransition,
  TransitionsTimezonePeriod,
} from "../lib/index.js";
import {
  assertEqualWithOffsetAndClass,
  assertRaises,
  timeTypesHelpers,
} from "./support/test-utils.js";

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

function assertRaisesAmbiguousTime(time: unknown, block: () => unknown): void {
  const error = assertRaises(AmbiguousTime, block);
  expect(error.message).toBe(`${strftime(time, "%Y-%m-%d %H:%M:%S")} is an ambiguous local time.`);
}

class BlockCalled extends StandardError {}

function assertRaisesPeriodNotFound(time: unknown, block: () => unknown): void {
  const error = assertRaises(PeriodNotFound, block);
  expect(error.message).toBe(`${strftime(time, "%Y-%m-%d %H:%M:%S")} is an invalid local time.`);
}

function strftime(time: unknown, format: string): string {
  if (time instanceof Object && "strftime" in time) {
    return (time as { strftime(format: string): string }).strftime(format);
  }
  return (Timestamp.for(time) as Timestamp).strftime(format);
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
  it("local to utc", () => {
    const o1 = new TimezoneOffset(0, 0, "GMT");
    const o2 = new TimezoneOffset(0, 3600, "BST");

    const period = new TransitionsTimezonePeriod(
      new TimezoneTransition(o2, o1, Time.utc(2005, 3, 27, 2, 0, 0).toI()),
      new TimezoneTransition(o1, o2, Time.utc(2005, 10, 30, 1, 0, 0).toI()),
    );
    timeTypesHelpers("unspecified_offset", (h) => {
      assertEqualWithOffsetAndClass(
        h.outputTime(2005, 6, 18, 15, 24, 23, 0, "utc"),
        new TestTimezone(
          "Europe/London",
          null,
          [period],
          Timestamp.create(2005, 6, 18, 16, 24, 23, 0),
        ).localToUtc(h.time(2005, 6, 18, 16, 24, 23, 0)),
      );
    });

    timeTypesHelpers("utc", (h) => {
      assertEqualWithOffsetAndClass(
        h.outputTime(2005, 6, 18, 15, 24, 23, 0, "utc"),
        new TestTimezone(
          "Europe/London",
          null,
          [period],
          Timestamp.create(2005, 6, 18, 16, 24, 23, 0),
        ).localToUtc(h.time(2005, 6, 18, 16, 24, 23, 0, "utc")),
      );
    });

    timeTypesHelpers("offset", (h) => {
      assertEqualWithOffsetAndClass(
        h.outputTime(2005, 6, 18, 15, 24, 23, 0, "utc"),
        new TestTimezone(
          "Europe/London",
          null,
          [period],
          Timestamp.create(2005, 6, 18, 16, 24, 23, 0),
        ).localToUtc(h.time(2005, 6, 18, 16, 24, 23, 0, 10800)),
      );
    });

    timeTypesHelpers((h) => {
      assertEqualWithOffsetAndClass(
        h.outputTime(2005, 6, 18, 15, 24, 23, 0, "utc"),
        new TestTimezone(
          "Europe/London",
          null,
          [period],
          Timestamp.create(2005, 6, 18, 16, 24, 23, 0),
        ).localToUtc(h.time(2005, 6, 18, 16, 24, 23, 0, 0)),
      );
      assertEqualWithOffsetAndClass(
        h.outputTime(2005, 6, 18, 15, 24, 23, new Rational(567, 1000), "utc"),
        new TestTimezone(
          "Europe/London",
          null,
          [period],
          Timestamp.create(2005, 6, 18, 16, 24, 23, new Rational(567, 1000)),
        ).localToUtc(h.time(2005, 6, 18, 16, 24, 23, new Rational(567, 1000))),
      );
    });
  });

  it("local to utc ambiguous", () => {
    const o1 = new TimezoneOffset(-18000, 0, "EST");
    const o2 = new TimezoneOffset(-18000, 3600, "EDT");

    const tt1 = new TimezoneTransition(o2, o1, Time.utc(2004, 4, 4, 8, 0, 0).toI());
    const tt2 = new TimezoneTransition(o1, o2, Time.utc(2004, 10, 31, 6, 0, 0).toI());
    const tt3 = new TimezoneTransition(o2, o1, Time.utc(2005, 4, 3, 8, 0, 0).toI());

    const p1 = new TransitionsTimezonePeriod(tt1, tt2);
    const p2 = new TransitionsTimezonePeriod(tt2, tt3);

    timeTypesHelpers((h) => {
      const t1 = h.time(2004, 10, 31, 1, 30, 0);
      const t2 = h.time(2004, 10, 31, 1, 30, 0, new Rational(501, 1000000));

      const tz1 = new TestTimezone(
        "America/New_York",
        null,
        [p1, p2],
        Timestamp.create(2004, 10, 31, 1, 30, 0),
      );
      const tz2 = new TestTimezone(
        "America/New_York",
        null,
        [p1, p2],
        Timestamp.create(2004, 10, 31, 1, 30, 0, new Rational(501, 1000000)),
      );

      assertRaisesAmbiguousTime(t1, () => tz1.localToUtc(t1));
      assertRaisesAmbiguousTime(t2, () => tz2.localToUtc(t2));
    });
  });

  it("local to utc not found", () => {
    timeTypesHelpers((h) => {
      const t = h.time(2004, 4, 4, 2, 0, 0);
      const tz = new TestTimezone(
        "America/New_York",
        null,
        [],
        Timestamp.create(2004, 4, 4, 2, 0, 0),
      );
      assertRaisesPeriodNotFound(t, () => tz.localToUtc(t));
    });
  });

  it("local to utc default dst set true", () => {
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
      const tz = new TestTimezone(
        "America/New_York",
        null,
        [p1, p2],
        Timestamp.create(2004, 10, 31, 1, 30, 0),
      );

      assertEqualWithOffsetAndClass(
        h.outputTime(2004, 10, 31, 5, 30, 0, 0, "utc"),
        tz.localToUtc(t),
      );
      assertEqualWithOffsetAndClass(
        h.outputTime(2004, 10, 31, 5, 30, 0, 0, "utc"),
        tz.localToUtc(t, true),
      );
      assertEqualWithOffsetAndClass(
        h.outputTime(2004, 10, 31, 6, 30, 0, 0, "utc"),
        tz.localToUtc(t, false),
      );
      assertRaisesAmbiguousTime(t, () => tz.localToUtc(t, null));
      assertEqualWithOffsetAndClass(
        h.outputTime(2004, 10, 31, 5, 30, 0, 0, "utc"),
        tz.localToUtc(t, undefined, () => {
          throw new BlockCalled("should not be called");
        }),
      );
    });
  });

  it("local to utc default dst set false", () => {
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
      const tz = new TestTimezone(
        "America/New_York",
        null,
        [p1, p2],
        Timestamp.create(2004, 10, 31, 1, 30, 0),
      );

      assertEqualWithOffsetAndClass(
        h.outputTime(2004, 10, 31, 6, 30, 0, 0, "utc"),
        tz.localToUtc(t),
      );
      assertEqualWithOffsetAndClass(
        h.outputTime(2004, 10, 31, 6, 30, 0, 0, "utc"),
        tz.localToUtc(t, false),
      );
      assertEqualWithOffsetAndClass(
        h.outputTime(2004, 10, 31, 5, 30, 0, 0, "utc"),
        tz.localToUtc(t, true),
      );
      assertRaisesAmbiguousTime(t, () => tz.localToUtc(t, null));
      assertEqualWithOffsetAndClass(
        h.outputTime(2004, 10, 31, 6, 30, 0, 0, "utc"),
        tz.localToUtc(t, undefined, () => {
          throw new BlockCalled("should not be called");
        }),
      );
    });
  });

  it("local to utc dst flag resolved", () => {
    const o1 = new TimezoneOffset(-18000, 0, "EST");
    const o2 = new TimezoneOffset(-18000, 3600, "EDT");

    const t1 = new TimezoneTransition(o2, o1, Time.utc(2004, 4, 4, 8, 0, 0).toI());
    const t2 = new TimezoneTransition(o1, o2, Time.utc(2004, 10, 31, 6, 0, 0).toI());
    const t3 = new TimezoneTransition(o2, o1, Time.utc(2005, 4, 3, 8, 0, 0).toI());

    const p1 = new TransitionsTimezonePeriod(t1, t2);
    const p2 = new TransitionsTimezonePeriod(t2, t3);

    timeTypesHelpers((h) => {
      const t = h.time(2004, 10, 31, 1, 30, 0);
      const tz = new TestTimezone(
        "America/New_York",
        null,
        [p1, p2],
        Timestamp.create(2004, 10, 31, 1, 30, 0),
      );
      const notCalled = () => {
        throw new BlockCalled("should not be called");
      };

      assertEqualWithOffsetAndClass(
        h.outputTime(2004, 10, 31, 5, 30, 0, 0, "utc"),
        tz.localToUtc(t, true),
      );
      assertEqualWithOffsetAndClass(
        h.outputTime(2004, 10, 31, 6, 30, 0, 0, "utc"),
        tz.localToUtc(t, false),
      );
      assertEqualWithOffsetAndClass(
        h.outputTime(2004, 10, 31, 5, 30, 0, 0, "utc"),
        tz.localToUtc(t, true, notCalled),
      );
      assertEqualWithOffsetAndClass(
        h.outputTime(2004, 10, 31, 6, 30, 0, 0, "utc"),
        tz.localToUtc(t, false, notCalled),
      );
    });
  });

  it("local to utc dst block called", () => {
    const o1 = new TimezoneOffset(-18000, 0, "EST");
    const o2 = new TimezoneOffset(-18000, 3600, "EDT");

    const t1 = new TimezoneTransition(o2, o1, Time.utc(2004, 4, 4, 8, 0, 0).toI());
    const t2 = new TimezoneTransition(o1, o2, Time.utc(2004, 10, 31, 6, 0, 0).toI());
    const t3 = new TimezoneTransition(o2, o1, Time.utc(2005, 4, 3, 8, 0, 0).toI());

    const p1 = new TransitionsTimezonePeriod(t1, t2);
    const p2 = new TransitionsTimezonePeriod(t2, t3);

    timeTypesHelpers((h) => {
      const t = h.time(2004, 10, 31, 1, 30, 0);
      const tz = new TestTimezone(
        "America/New_York",
        null,
        [p1, p2],
        Timestamp.create(2004, 10, 31, 1, 30, 0),
      );

      assertRaises(BlockCalled, () =>
        tz.localToUtc(t, undefined, (periods) => {
          expect(periods).toEqual([p1, p2]);

          throw new BlockCalled("should be raised");
        }),
      );

      assertEqualWithOffsetAndClass(
        h.outputTime(2004, 10, 31, 5, 30, 0, 0, "utc"),
        tz.localToUtc(t, undefined, (periods) => periods[0]),
      );
      assertEqualWithOffsetAndClass(
        h.outputTime(2004, 10, 31, 6, 30, 0, 0, "utc"),
        tz.localToUtc(t, undefined, (periods) => periods.at(-1)!),
      );
      assertEqualWithOffsetAndClass(
        h.outputTime(2004, 10, 31, 5, 30, 0, 0, "utc"),
        tz.localToUtc(t, undefined, (periods) => [periods[0]]),
      );
      assertEqualWithOffsetAndClass(
        h.outputTime(2004, 10, 31, 6, 30, 0, 0, "utc"),
        tz.localToUtc(t, undefined, (periods) => [periods.at(-1)!]),
      );
    });
  });

  it("local to utc dst cannot resolve", () => {
    const o0 = new TimezoneOffset(5040, 0, "LMT");
    const o1 = new TimezoneOffset(5040, 0, "WMT");
    const o2 = new TimezoneOffset(3600, 0, "CET");
    const o3 = new TimezoneOffset(3600, 3600, "CEST");

    const t1 = new TimezoneTransition(o1, o0, Time.utc(1879, 12, 31, 22, 36, 0).toI());
    const t2 = new TimezoneTransition(o2, o1, Time.utc(1915, 8, 4, 22, 36, 0).toI());
    const t3 = new TimezoneTransition(o3, o2, Time.utc(1916, 4, 30, 22, 0, 0).toI());

    const p1 = new TransitionsTimezonePeriod(t1, t2);
    const p2 = new TransitionsTimezonePeriod(t2, t3);

    timeTypesHelpers((h) => {
      const t = h.time(1915, 8, 4, 23, 40, 0);
      const tz = new TestTimezone(
        "Europe/Warsaw",
        null,
        [p1, p2],
        Timestamp.create(1915, 8, 4, 23, 40, 0),
      );

      assertRaises(BlockCalled, () =>
        tz.localToUtc(t, true, (periods) => {
          expect(periods).toEqual([p1, p2]);
          throw new BlockCalled("should be raised");
        }),
      );

      assertRaises(BlockCalled, () =>
        tz.localToUtc(t, false, (periods) => {
          expect(periods).toEqual([p1, p2]);
          throw new BlockCalled("should be raised");
        }),
      );

      assertEqualWithOffsetAndClass(
        h.outputTime(1915, 8, 4, 22, 16, 0, 0, "utc"),
        tz.localToUtc(t, undefined, (periods) => periods[0]),
      );
      assertEqualWithOffsetAndClass(
        h.outputTime(1915, 8, 4, 22, 40, 0, 0, "utc"),
        tz.localToUtc(t, undefined, (periods) => periods.at(-1)!),
      );
      assertEqualWithOffsetAndClass(
        h.outputTime(1915, 8, 4, 22, 16, 0, 0, "utc"),
        tz.localToUtc(t, undefined, (periods) => [periods[0]]),
      );
      assertEqualWithOffsetAndClass(
        h.outputTime(1915, 8, 4, 22, 40, 0, 0, "utc"),
        tz.localToUtc(t, undefined, (periods) => [periods.at(-1)!]),
      );
    });
  });

  it("local to utc block ambiguous", () => {
    const o1 = new TimezoneOffset(-18000, 0, "EST");
    const o2 = new TimezoneOffset(-18000, 3600, "EDT");

    const t1 = new TimezoneTransition(o2, o1, Time.utc(2004, 4, 4, 8, 0, 0).toI());
    const t2 = new TimezoneTransition(o1, o2, Time.utc(2004, 10, 31, 6, 0, 0).toI());
    const t3 = new TimezoneTransition(o2, o1, Time.utc(2005, 4, 3, 8, 0, 0).toI());

    const p1 = new TransitionsTimezonePeriod(t1, t2);
    const p2 = new TransitionsTimezonePeriod(t2, t3);

    timeTypesHelpers((h) => {
      const t = h.time(2004, 10, 31, 1, 30, 0);
      const tz = new TestTimezone(
        "America/New_York",
        null,
        [p1, p2],
        Timestamp.create(2004, 10, 31, 1, 30, 0),
      );

      assertRaisesAmbiguousTime(t, () => tz.localToUtc(t, undefined, () => null));
      assertRaisesAmbiguousTime(t, () => tz.localToUtc(t, undefined, (periods) => periods));
      assertRaisesAmbiguousTime(t, () => tz.localToUtc(t, undefined, () => []));
      const error = assertRaises(AmbiguousTime, () =>
        tz.localToUtc(t, undefined, () => {
          throw new AmbiguousTime("Custom ambiguous time message");
        }),
      );
      expect(error.message).toBe("Custom ambiguous time message");
    });
  });

  it("local to utc nil", () => {
    const tz = Timezone.get("Europe/London");
    const error = assertRaises(ArgumentError, () => tz.localToUtc(null));
    expect(error.message).toMatch(/\blocal_time\b/);
  });

  it("local to utc unsupported", () => {
    const tz = Timezone.get("Europe/London");
    const t = Time.utc(2004, 10, 31, 1, 30, 0).toI();

    const error = assertRaises(ArgumentError, () => tz.localToUtc(t));
    expect(error.message).toMatch(/\bInteger\b/);
  });
});
