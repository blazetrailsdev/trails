import { DateTime, Time } from "@blazetrails/date";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { rbHash } from "@blazetrails/ruby-compat/rb-hash";
import { uniq } from "@blazetrails/ruby-compat/array";
import { Marshal, RangeError, TopLevel, constSet, rbDbl2num } from "@blazetrails/ruby-compat";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Rational } from "@blazetrails/ruby-compat/rational";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { loadPath } from "./tzinfo-data2/load-path.js";
import {
  AmbiguousTime,
  Country,
  DataSource,
  InvalidDataSource,
  InvalidTimezoneIdentifier,
  LinkedTimezone,
  LinkedTimezoneInfo,
  TZInfo,
  TimeWithOffset,
  TimestampWithOffset,
  TimezoneProxy,
  PeriodNotFound,
  Timestamp,
  Timezone,
  TimezoneOffset,
  TimezonePeriod,
  TimezoneTransition,
  TransitionsTimezonePeriod,
  UnknownTimezone,
  DataTimezone,
  OffsetTimezonePeriod,
} from "../lib/index.js";
import {
  assertArraySameItems,
  assertEqualWithOffsetAndClass,
  assertEqualWithOffsetAndTimezoneOffset,
  assertRaises,
  timeTypesHelpers,
  TimeTypesDateTimeHelper,
  TimeTypesTimeHelper,
  TimeTypesTimestampHelper,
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

class OffsetsUpToTestTimezone extends BaseTestTimezone {
  private _identifier: string;
  private _expectedTo: Timestamp | null;
  private _expectedFrom: Timestamp | null;
  private _transitionsUpToResult: TimezoneTransition[];

  constructor(
    identifier: string,
    expectedTo: Timestamp | null,
    expectedFrom: Timestamp | null,
    transitionsUpToResult: TimezoneTransition[],
  ) {
    super();
    this._identifier = identifier;
    this._expectedTo = expectedTo;
    this._expectedFrom = expectedFrom;
    this._transitionsUpToResult = transitionsUpToResult;
  }

  override get identifier(): string {
    return this._identifier;
  }

  override periodFor(_time: unknown): TimezonePeriod {
    throw new Error("period_for called");
  }

  override periodsForLocal(_localTime: unknown): TimezonePeriod[] {
    throw new Error("periods_for_local called");
  }

  override transitionsUpTo(to: unknown, from: unknown = null): TimezoneTransition[] {
    if (to == null) throw new ArgumentError("to must be specified");
    if (!this.timesEqual(this._expectedTo, to)) {
      throw new Error(`Unexpected to ${to} in transitions_up_to (expecting ${this._expectedTo})`);
    }
    if (!(
      (this._expectedFrom == null && from == null) ||
      this.timesEqual(this._expectedFrom, from)
    )) {
      throw new Error(
        `Unexpected from ${from} in transitions_up_to (expecting ${this._expectedFrom})`,
      );
    }

    if ((to as Timestamp).utcOffset == null) {
      throw new ArgumentError("to must have a specified utc_offset");
    }

    if (from != null) {
      if ((from as Timestamp).utcOffset == null) {
        throw new ArgumentError("from must have a specified utc_offset");
      }
    }

    if (from != null && (to as Timestamp).compareTo(from)! <= 0) {
      throw new ArgumentError("to must be greater than from");
    }

    return this._transitionsUpToResult;
  }
}

class OffsetsUpToNoTransitionsTestTimezone extends BaseTestTimezone {
  private _identifier: string;
  private _expectedTo: Timestamp;
  private _expectedFrom: Timestamp | null;
  private _periodForResult: TimezonePeriod;

  constructor(
    identifier: string,
    expectedTo: Timestamp,
    expectedFrom: Timestamp | null,
    periodForResult: TimezonePeriod,
  ) {
    super();
    this._identifier = identifier;
    this._expectedTo = expectedTo;
    this._expectedFrom = expectedFrom;
    this._periodForResult = periodForResult;
  }

  override get identifier(): string {
    return this._identifier;
  }

  override periodFor(time: unknown): TimezonePeriod {
    if (this._expectedFrom != null && !this.timesEqual(this._expectedFrom, time)) {
      throw new Error(`Unexpected time ${time} in period_for (should be ${this._expectedFrom})`);
    }
    if (this._expectedFrom == null && this._expectedTo.compareTo(time)! <= 0) {
      throw new Error(`Unexpected time ${time} in period_for (should be < ${this._expectedTo})`);
    }

    return this._periodForResult;
  }

  override periodsForLocal(_localTime: unknown): TimezonePeriod[] {
    throw new Error("periods_for_local called");
  }

  override transitionsUpTo(to: unknown, from: unknown = null): TimezoneTransition[] {
    if (!this.timesEqual(this._expectedTo, to)) {
      throw new Error(`Unexpected to ${to} in transitions_up_to (expecting ${this._expectedTo})`);
    }
    if (!(
      (this._expectedFrom == null && from == null) ||
      this.timesEqual(this._expectedFrom, from)
    )) {
      throw new Error(
        `Unexpected from ${from} in transitions_up_to (expecting ${this._expectedFrom})`,
      );
    }

    if (from != null && (to as Timestamp).compareTo(from)! <= 0) {
      throw new ArgumentError("to must be greater than from");
    }

    return [];
  }
}

class TCTimezone {}
constSet(TopLevel, "TCTimezone", TCTimezone);
constSet(TCTimezone, "TestTimezone", TestTimezone);

function assertRaisesUnknownTimezone(block: () => unknown): void {
  const error = assertRaises(UnknownTimezone, block);
  expect(error.message).toBe(
    "TZInfo::Timezone should not be constructed directly (use TZInfo::Timezone.get instead)",
  );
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

function britishSummerTime(): { o2: TimezoneOffset; period: TransitionsTimezonePeriod } {
  const o1 = new TimezoneOffset(0, 0, "GMT");
  const o2 = new TimezoneOffset(0, 3600, "BST");
  const period = new TransitionsTimezonePeriod(
    new TimezoneTransition(o2, o1, Time.utc(2005, 3, 27, 2, 0, 0).toI()),
    new TimezoneTransition(o1, o2, Time.utc(2005, 10, 30, 1, 0, 0).toI()),
  );
  return { o2, period };
}

function strftime(time: unknown, format: string): string {
  if (time instanceof Object && "strftime" in time) {
    return (time as { strftime(format: string): string }).strftime(format);
  }
  return (Timestamp.for(time) as Timestamp).strftime(format);
}

describe("TCTimezone", () => {
  let origDefaultDst: boolean | null;
  let origDataSource: DataSource;

  beforeAll(async () => {
    Object.assign(TZInfo.loadPath, loadPath);
    await TZInfo.DataSources.RubyDataSource.load();
  });

  beforeEach(() => {
    origDefaultDst = Timezone.defaultDst;
    origDataSource = DataSource.get();
    DataSource.set(new TZInfo.DataSources.RubyDataSource());
  });

  afterEach(() => {
    Timezone.defaultDst = origDefaultDst;
    DataSource.set(origDataSource);
    vi.restoreAllMocks();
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
  it("utc to local", () => {
    const o1 = new TimezoneOffset(0, 0, "GMT");
    const o2 = new TimezoneOffset(0, 3600, "BST");

    const period = new TransitionsTimezonePeriod(
      new TimezoneTransition(o2, o1, Time.utc(2005, 3, 27, 2, 0, 0).toI()),
      new TimezoneTransition(o1, o2, Time.utc(2005, 10, 30, 1, 0, 0).toI()),
    );

    timeTypesHelpers("unspecified_offset", (helper) => {
      const h = helper as TimeTypesTimeHelper;
      assertEqualWithOffsetAndTimezoneOffset(
        h.timeWithOffset(o2, 2005, 6, 18, 17, 24, 23, 0),
        new TestTimezone(
          "Europe/London",
          period,
          [],
          Timestamp.create(2005, 6, 18, 16, 24, 23, 0, "utc"),
        ).utcToLocal(h.time(2005, 6, 18, 16, 24, 23, 0)),
      );
    });

    timeTypesHelpers("utc", (helper) => {
      const h = helper as TimeTypesTimeHelper;
      assertEqualWithOffsetAndTimezoneOffset(
        h.timeWithOffset(o2, 2005, 6, 18, 17, 24, 23, 0),
        new TestTimezone(
          "Europe/London",
          period,
          [],
          Timestamp.create(2005, 6, 18, 16, 24, 23, 0, "utc"),
        ).utcToLocal(h.time(2005, 6, 18, 16, 24, 23, 0, "utc")),
      );
    });

    timeTypesHelpers("offset", (helper) => {
      const h = helper as TimeTypesTimeHelper;
      assertEqualWithOffsetAndTimezoneOffset(
        h.timeWithOffset(o2, 2005, 6, 18, 17, 24, 23, 0),
        new TestTimezone(
          "Europe/London",
          period,
          [],
          Timestamp.create(2005, 6, 18, 16, 24, 23, 0, "utc"),
        ).utcToLocal(h.time(2005, 6, 18, 16, 24, 23, 0, 10800)),
      );
    });

    timeTypesHelpers((helper) => {
      const h = helper as TimeTypesTimeHelper;
      assertEqualWithOffsetAndTimezoneOffset(
        h.timeWithOffset(o2, 2005, 6, 18, 17, 24, 23, 0),
        new TestTimezone(
          "Europe/London",
          period,
          [],
          Timestamp.create(2005, 6, 18, 16, 24, 23, 0, "utc"),
        ).utcToLocal(h.time(2005, 6, 18, 16, 24, 23, 0, 0)),
      );
      assertEqualWithOffsetAndTimezoneOffset(
        h.timeWithOffset(o2, 2005, 6, 18, 17, 24, 23, new Rational(567, 1000)),
        new TestTimezone(
          "Europe/London",
          period,
          [],
          Timestamp.create(2005, 6, 18, 16, 24, 23, new Rational(567, 1000), "utc"),
        ).utcToLocal(h.time(2005, 6, 18, 16, 24, 23, new Rational(567, 1000), 0)),
      );
    });
  });

  it("utc to local zero offset not utc", () => {
    const o1 = new TimezoneOffset(0, 0, "GMT");
    const o2 = new TimezoneOffset(0, 3600, "BST");

    const period = new TransitionsTimezonePeriod(
      new TimezoneTransition(o1, o2, Time.utc(2016, 10, 30, 1, 0, 0).toI()),
      new TimezoneTransition(o2, o1, Time.utc(2017, 3, 26, 1, 0, 0).toI()),
    );

    timeTypesHelpers("utc", (helper) => {
      const h = helper as TimeTypesTimeHelper;
      assertEqualWithOffsetAndTimezoneOffset(
        h.timeWithOffset(o1, 2016, 12, 31, 0, 0, 0, 0),
        new TestTimezone(
          "Europe/London",
          period,
          [],
          Timestamp.create(2016, 12, 31, 0, 0, 0, 0, "utc"),
        ).utcToLocal(h.time(2016, 12, 31, 0, 0, 0, 0, "utc")),
      );
    });
  });

  it("utc to local local time input", () => {
    const o1 = new TimezoneOffset(0, 0, "GMT");
    const o2 = new TimezoneOffset(0, 3600, "BST");

    const period = new TransitionsTimezonePeriod(
      new TimezoneTransition(o2, o1, Time.utc(2005, 3, 27, 2, 0, 0).toI()),
      new TimezoneTransition(o1, o2, Time.utc(2005, 10, 30, 1, 0, 0).toI()),
    );

    timeTypesHelpers((helper) => {
      const h = helper as TimeTypesTimeHelper;
      assertEqualWithOffsetAndTimezoneOffset(
        h.timeWithOffset(o2, 2005, 6, 18, 17, 24, 23, 0),
        new TestTimezone(
          "Europe/London",
          period,
          [],
          Timestamp.create(2005, 6, 18, 16, 24, 23, 0, "utc"),
        ).utcToLocal(
          h.timeWithOffset(new TimezoneOffset(10800, 0, "TEST"), 2005, 6, 18, 16, 24, 23, 0),
        ),
      );
    });
  });

  it("utc to local nil", () => {
    const tz = Timezone.get("Europe/London");
    const error = assertRaises(ArgumentError, () => tz.utcToLocal(null as unknown as Time));
    expect(error.message).toMatch(/\butc_time\b/);
  });

  it("utc to local unsupported", () => {
    const tz = Timezone.get("Europe/London");
    const t = Time.utc(2004, 10, 31, 1, 30, 0).toI();

    const error = assertRaises(ArgumentError, () => tz.utcToLocal(t as unknown as Time));
    expect(error.message).toMatch(/\bInteger\b/);
  });

  it("to local", () => {
    const o1 = new TimezoneOffset(0, 0, "GMT");
    const o2 = new TimezoneOffset(0, 3600, "BST");

    const period = new TransitionsTimezonePeriod(
      new TimezoneTransition(o2, o1, Time.utc(2005, 3, 27, 2, 0, 0).toI()),
      new TimezoneTransition(o1, o2, Time.utc(2005, 10, 30, 1, 0, 0).toI()),
    );

    timeTypesHelpers("utc", (helper) => {
      const h = helper as TimeTypesTimeHelper;
      assertEqualWithOffsetAndTimezoneOffset(
        h.timeWithOffset(o2, 2005, 6, 18, 17, 24, 23, 0),
        new TestTimezone(
          "Europe/London",
          period,
          [],
          Timestamp.create(2005, 6, 18, 16, 24, 23, 0, "utc"),
        ).toLocal(h.time(2005, 6, 18, 16, 24, 23, 0, "utc")),
      );
    });

    timeTypesHelpers("offset", (helper) => {
      const h = helper as TimeTypesTimeHelper;
      assertEqualWithOffsetAndTimezoneOffset(
        h.timeWithOffset(o2, 2005, 6, 18, 14, 24, 23, 0),
        new TestTimezone(
          "Europe/London",
          period,
          [],
          Timestamp.create(2005, 6, 18, 16, 24, 23, 0, 10800),
        ).toLocal(h.time(2005, 6, 18, 16, 24, 23, 0, 10800)),
      );
    });

    timeTypesHelpers((helper) => {
      const h = helper as TimeTypesTimeHelper;
      assertEqualWithOffsetAndTimezoneOffset(
        h.timeWithOffset(o2, 2005, 6, 18, 17, 24, 23, 0),
        new TestTimezone(
          "Europe/London",
          period,
          [],
          Timestamp.create(2005, 6, 18, 16, 24, 23, 0, h.expectedZeroOffset()),
        ).toLocal(h.time(2005, 6, 18, 16, 24, 23, 0, 0)),
      );
      assertEqualWithOffsetAndTimezoneOffset(
        h.timeWithOffset(o2, 2005, 6, 18, 17, 24, 23, new Rational(567, 1000)),
        new TestTimezone(
          "Europe/London",
          period,
          [],
          Timestamp.create(
            2005,
            6,
            18,
            16,
            24,
            23,
            new Rational(567, 1000),
            h.expectedZeroOffset(),
          ),
        ).toLocal(h.time(2005, 6, 18, 16, 24, 23, new Rational(567, 1000), 0)),
      );
    });
  });

  it("to local zero offset not utc", () => {
    const o1 = new TimezoneOffset(0, 0, "GMT");
    const o2 = new TimezoneOffset(0, 3600, "BST");

    const period = new TransitionsTimezonePeriod(
      new TimezoneTransition(o1, o2, Time.utc(2016, 10, 30, 1, 0, 0).toI()),
      new TimezoneTransition(o2, o1, Time.utc(2017, 3, 26, 1, 0, 0).toI()),
    );

    timeTypesHelpers("utc", (helper) => {
      const h = helper as TimeTypesTimeHelper;
      assertEqualWithOffsetAndTimezoneOffset(
        h.timeWithOffset(o1, 2016, 12, 31, 0, 0, 0, 0),
        new TestTimezone(
          "Europe/London",
          period,
          [],
          Timestamp.create(2016, 12, 31, 0, 0, 0, 0, "utc"),
        ).toLocal(h.time(2016, 12, 31, 0, 0, 0, 0, "utc")),
      );
    });
  });

  it("to local local time input", () => {
    const o1 = new TimezoneOffset(0, 0, "GMT");
    const o2 = new TimezoneOffset(0, 3600, "BST");

    const period = new TransitionsTimezonePeriod(
      new TimezoneTransition(o2, o1, Time.utc(2005, 3, 27, 2, 0, 0).toI()),
      new TimezoneTransition(o1, o2, Time.utc(2005, 10, 30, 1, 0, 0).toI()),
    );

    timeTypesHelpers((helper) => {
      const h = helper as TimeTypesTimeHelper;
      assertEqualWithOffsetAndTimezoneOffset(
        h.timeWithOffset(o2, 2005, 6, 18, 14, 24, 23, 0),
        new TestTimezone(
          "Europe/London",
          period,
          [],
          Timestamp.create(2005, 6, 18, 16, 24, 23, 0, 10800),
        ).toLocal(
          h.timeWithOffset(new TimezoneOffset(10800, 0, "TEST"), 2005, 6, 18, 16, 24, 23, 0),
        ),
      );
    });
  });

  it("to local unsupported", () => {
    const tz = Timezone.get("Europe/London");
    const t = Time.utc(2004, 10, 31, 1, 30, 0).toI();

    const error = assertRaises(ArgumentError, () => tz.toLocal(t as unknown as Time));
    expect(error.message).toMatch(/\bInteger\b/);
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

  it("local to utc local time input", () => {
    const ts = Timestamp.create(2005, 6, 18, 16, 24, 23, 0);
    const tz = new TestTimezone("Europe/London", null, [britishSummerTime().period], ts);
    const o = new TimezoneOffset(10800, 0, "TEST");

    timeTypesHelpers((helper) => {
      const h = helper as TimeTypesTimeHelper;
      assertEqualWithOffsetAndClass(
        h.outputTime(2005, 6, 18, 15, 24, 23, 0, "utc"),
        tz.localToUtc(h.timeWithOffset(o, 2005, 6, 18, 16, 24, 23, 0)),
      );
    });
  });

  it("local to utc local timestamp without offset input", () => {
    const ts = Timestamp.create(2005, 6, 18, 16, 24, 23, 0);
    const tz = new TestTimezone("Europe/London", null, [britishSummerTime().period], ts);

    assertEqualWithOffsetAndClass(
      Timestamp.create(2005, 6, 18, 15, 24, 23, 0, "utc"),
      tz.localToUtc(TimestampWithOffset.create(2005, 6, 18, 16, 24, 23)),
    );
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

  for (const encoding of ["iso 8859 1", "utf 8", "utf 16"]) {
    it(`get valid data with ${encoding} encoded identifier`, () => {
      const tz = Timezone.get("Europe/London");

      expect(tz).toBeInstanceOf(DataTimezone);
      expect(tz.identifier).toBe("Europe/London");
    });

    it(`get valid linked with ${encoding} encoded identifier`, () => {
      const tz = Timezone.get("UTC");

      /* eslint-disable vitest/no-conditional-in-test, vitest/no-conditional-expect -- tc_timezone.rb:205 branches on the data source */
      if (DataSource.get().getTimezoneInfo("UTC") instanceof LinkedTimezoneInfo) {
        expect(tz).toBeInstanceOf(LinkedTimezone);
      } else {
        expect(tz).toBeInstanceOf(DataTimezone);
      }
      /* eslint-enable vitest/no-conditional-in-test, vitest/no-conditional-expect */

      expect(tz.identifier).toBe("UTC");
    });

    it(`get valid three levels with ${encoding} encoded identifier`, () => {
      const tz = Timezone.get("America/Argentina/Buenos_Aires");

      expect(tz).toBeInstanceOf(DataTimezone);
      expect(tz.identifier).toBe("America/Argentina/Buenos_Aires");
    });

    it(`get not exist with ${encoding} encoded identifier`, () => {
      const error = assertRaises(InvalidTimezoneIdentifier, () => Timezone.get("Nowhere/Special"));
      expect(error.message).toMatch(/\bNowhere\/Special/);
    });

    it(`get invalid with ${encoding} encoded identifier`, () => {
      const error = assertRaises(InvalidTimezoneIdentifier, () =>
        Timezone.get("../Definitions/UTC"),
      );
      expect(error.message).toMatch(/\W\.\.\/Definitions\/UTC\b/);
    });

    it(`get case with ${encoding} encoded identifier`, () => {
      Timezone.get("Europe/Prague");
      const error = assertRaises(InvalidTimezoneIdentifier, () => Timezone.get("Europe/prague"));
      expect(error.message).toMatch(/\bEurope\/prague\b/);
    });
  }

  it("get nil", () => {
    const error = assertRaises(InvalidTimezoneIdentifier, () =>
      Timezone.get(null as unknown as string),
    );
    expect(error.message).toMatch(/\bnil\b/);
  });

  for (const encoding of ["iso 8859 1", "utf 8", "utf 16"]) {
    it(`get proxy valid with ${encoding} encoded identifier`, () => {
      const identifier = "Europe/London";
      const proxy = Timezone.getProxy(identifier);
      expect(proxy).toBeInstanceOf(TimezoneProxy);
      expect(proxy.identifier).toBe(identifier);
    });

    it(`get proxy not exist with ${encoding} encoded identifier`, () => {
      const identifier = "Not/There";
      const proxy = Timezone.getProxy(identifier);
      expect(proxy).toBeInstanceOf(TimezoneProxy);
      expect(proxy.identifier).toBe(identifier);
    });

    it(`get proxy invalid with ${encoding} encoded identifier`, () => {
      const identifier = "../Invalid/Identifier";
      const proxy = Timezone.getProxy(identifier);
      expect(proxy).toBeInstanceOf(TimezoneProxy);
      expect(proxy.identifier).toBe(identifier);
    });
  }

  // PERMANENT-SKIP: upstream — Object#taint is a no-op or undefined (test_utils.rb:524-534)
  it.skip("get tainted loaded", () => {});

  // PERMANENT-SKIP: upstream — Object#taint is a no-op or undefined (test_utils.rb:524-534)
  it.skip("get tainted and frozen loaded", () => {});

  // PERMANENT-SKIP: upstream — Object#taint is a no-op or undefined (test_utils.rb:524-534)
  it.skip("get tainted not previously loaded", () => {});

  // PERMANENT-SKIP: upstream — Object#taint is a no-op or undefined (test_utils.rb:524-534)
  it.skip("get tainted and frozen not previously loaded", () => {});

  it("new no args", () => {
    const tz = new Timezone();

    assertRaisesUnknownTimezone(() => tz.identifier);
    assertRaisesUnknownTimezone(() => tz.friendlyIdentifier());
    assertRaisesUnknownTimezone(() => tz.now());
    assertRaisesUnknownTimezone(() => tz.currentPeriodAndTime());
    assertRaisesUnknownTimezone(() => tz.canonicalIdentifier);
    assertRaisesUnknownTimezone(() => tz.canonicalZone());

    timeTypesHelpers((h) => {
      const time = h.time(2006, 1, 1, 1, 0, 0) as Time;
      assertRaisesUnknownTimezone(() => tz.utcToLocal(time));
      assertRaisesUnknownTimezone(() => tz.toLocal(time));
      assertRaisesUnknownTimezone(() => tz.localToUtc(time));
      assertRaisesUnknownTimezone(() => tz.periodFor(time));
      assertRaisesUnknownTimezone(() => tz.periodForUtc(time));
      assertRaisesUnknownTimezone(() => tz.periodsForLocal(time));
      assertRaisesUnknownTimezone(() => tz.periodForLocal(time));
      assertRaisesUnknownTimezone(() => tz.transitionsUpTo(time));
      assertRaisesUnknownTimezone(() => tz.offsetsUpTo(time));
    });
  });

  it("all", () => {
    const all = Timezone.all();
    const expected = DataSource.get()
      .timezoneIdentifiers()
      .map((identifier) => Timezone.getProxy(identifier));
    expect(all).toEqual(expected);
  });

  it("all identifiers", () => {
    const all = Timezone.allIdentifiers();
    expect(all).toEqual(DataSource.get().timezoneIdentifiers());
  });

  it("all data zones", () => {
    const allData = Timezone.allDataZones();
    const expected = DataSource.get()
      .dataTimezoneIdentifiers()
      .map((identifier) => Timezone.getProxy(identifier));
    expect(allData).toEqual(expected);
  });

  it("all data zone identifiers", () => {
    const allData = Timezone.allDataZoneIdentifiers();
    expect(allData).toEqual(DataSource.get().dataTimezoneIdentifiers());
  });

  it("all linked zones", () => {
    const allLinked = Timezone.allLinkedZones();
    const expected = DataSource.get()
      .linkedTimezoneIdentifiers()
      .map((identifier) => Timezone.getProxy(identifier));
    expect(allLinked).toEqual(expected);
  });

  it("all linked zone identifiers", () => {
    const allLinked = Timezone.allLinkedZoneIdentifiers();
    expect(allLinked).toEqual(DataSource.get().linkedTimezoneIdentifiers());
  });

  it("all country zones", () => {
    const expected = uniq(
      Country.all().reduce<Timezone[]>((result, country) => [...result, ...country.zones()], []),
    );

    const allCountryZones = Timezone.allCountryZones();
    expect(allCountryZones).toEqual(expected);

    const allCountryZoneIdentifiers = Timezone.allCountryZoneIdentifiers();
    expect(allCountryZones.length).toBe(allCountryZoneIdentifiers.length);

    for (const zone of allCountryZones) {
      expect(zone).toBeInstanceOf(TimezoneProxy);
      expect(allCountryZoneIdentifiers.includes(zone.identifier)).toBeTruthy();
    }
  });

  it("all country zone identifiers", () => {
    const expected = [
      ...new Set(
        Country.all().reduce<string[]>(
          (result, country) => [...result, ...country.zoneIdentifiers()],
          [],
        ),
      ),
    ];

    expect(Timezone.allCountryZoneIdentifiers()).toEqual(expected);
  });

  it("identifier", () => {
    assertRaisesUnknownTimezone(() => new Timezone().identifier);
    expect(new TestTimezone("Europe/Paris").identifier).toBe("Europe/Paris");
  });

  it("name", () => {
    assertRaisesUnknownTimezone(() => new Timezone().name);
    expect(new TestTimezone("Europe/Paris").name).toBe("Europe/Paris");
  });

  it("friendly identifier", () => {
    expect(new TestTimezone("Europe/Paris").friendlyIdentifier(true)).toBe("Paris");
    expect(new TestTimezone("Europe/Paris").friendlyIdentifier(false)).toBe("Europe - Paris");
    expect(new TestTimezone("Europe/Paris").friendlyIdentifier()).toBe("Europe - Paris");
    expect(new TestTimezone("America/Indiana/Knox").friendlyIdentifier(true)).toBe("Knox, Indiana");
    expect(new TestTimezone("America/Indiana/Knox").friendlyIdentifier(false)).toBe(
      "America - Knox, Indiana",
    );
    expect(new TestTimezone("America/Indiana/Knox").friendlyIdentifier()).toBe(
      "America - Knox, Indiana",
    );
    expect(new TestTimezone("Antarctica/DumontDUrville").friendlyIdentifier(true)).toBe(
      "Dumont D'Urville",
    );
    expect(new TestTimezone("Antarctica/DumontDUrville").friendlyIdentifier(false)).toBe(
      "Antarctica - Dumont D'Urville",
    );
    expect(new TestTimezone("Antarctica/DumontDUrville").friendlyIdentifier()).toBe(
      "Antarctica - Dumont D'Urville",
    );
    expect(new TestTimezone("Antarctica/McMurdo").friendlyIdentifier(true)).toBe("McMurdo");
    expect(new TestTimezone("Antarctica/McMurdo").friendlyIdentifier(false)).toBe(
      "Antarctica - McMurdo",
    );
    expect(new TestTimezone("Antarctica/McMurdo").friendlyIdentifier()).toBe(
      "Antarctica - McMurdo",
    );
    expect(new TestTimezone("Etc/GMT+1").friendlyIdentifier(true)).toBe("GMT+1");
    expect(new TestTimezone("Etc/GMT+1").friendlyIdentifier(false)).toBe("Etc - GMT+1");
    expect(new TestTimezone("Etc/GMT+1").friendlyIdentifier()).toBe("Etc - GMT+1");
    expect(new TestTimezone("UTC").friendlyIdentifier(true)).toBe("UTC");
    expect(new TestTimezone("UTC").friendlyIdentifier(false)).toBe("UTC");
    expect(new TestTimezone("UTC").friendlyIdentifier()).toBe("UTC");
    expect(new TestTimezone("").friendlyIdentifier(true)).toBe("");
    expect(new TestTimezone("").friendlyIdentifier(false)).toBe("");
    expect(new TestTimezone("").friendlyIdentifier()).toBe("");
  });

  for (const encoding of ["iso 8859 1", "utf 8", "utf 16"]) {
    it(`friendly identifier with ${encoding} encoded identifier`, () => {
      const tz = new TestTimezone("Europe/Paris");
      expect(tz.friendlyIdentifier(true)).toBe("Paris");
      expect(tz.friendlyIdentifier(false)).toBe("Europe - Paris");
    });
  }

  // PERMANENT-SKIP: docs/porting/strings.md § "A String has no encoding tag either"
  it.skip("friendly identifier non binary encoding", () => {});

  it("to s", () => {
    expect(new TestTimezone("Europe/Paris").toString()).toBe("Europe - Paris");
    expect(new TestTimezone("America/Indiana/Knox").toString()).toBe("America - Knox, Indiana");
    expect(new TestTimezone("Antarctica/DumontDUrville").toString()).toBe(
      "Antarctica - Dumont D'Urville",
    );
    expect(new TestTimezone("Antarctica/McMurdo").toString()).toBe("Antarctica - McMurdo");
    expect(new TestTimezone("Etc/GMT+1").toString()).toBe("Etc - GMT+1");
    expect(new TestTimezone("UTC").toString()).toBe("UTC");
  });

  it("now", () => {
    const { o2, period } = britishSummerTime();
    const now = Time.utc(2005, 6, 18, 16, 24, 23).localtime();
    const tz = new TestTimezone("Europe/London", period, [], Timestamp.for(now));
    vi.spyOn(Time, "now").mockReturnValue(now);

    assertEqualWithOffsetAndTimezoneOffset(
      (TimeWithOffset.new(2005, 6, 18, 17, 24, 23, 3600) as TimeWithOffset).setTimezoneOffset(o2),
      tz.now(),
    );
  });

  it("current period", () => {
    const { period } = britishSummerTime();
    const now = Time.utc(2005, 6, 18, 16, 24, 23).localtime();
    const tz = new TestTimezone("Europe/London", period, [], now);
    vi.spyOn(Time, "now").mockReturnValue(now);
    expect(tz.currentPeriod()).toBe(period);
  });

  for (const [name, method] of [
    ["current period and time", "currentPeriodAndTime"],
    ["current time and period", "currentTimeAndPeriod"],
  ] as const) {
    it(`${name}`, () => {
      const { o2, period } = britishSummerTime();
      const now = Time.utc(2005, 6, 18, 16, 24, 23).localtime();
      const tz = new TestTimezone("Europe/London", period, [], Timestamp.for(now));
      vi.spyOn(Time, "now").mockReturnValue(now);
      const current = tz[method]();
      expect(current.length).toBe(2);
      assertEqualWithOffsetAndTimezoneOffset(
        (TimeWithOffset.new(2005, 6, 18, 17, 24, 23, 3600) as TimeWithOffset).setTimezoneOffset(o2),
        current[0],
      );
      expect(current.at(-1)).toBe(period);
    });
  }

  it("compare", () => {
    expect(new TestTimezone("Europe/London").compareTo(new TestTimezone("Europe/London"))).toBe(0);
    expect(new TestTimezone("Europe/London").compareTo(new TestTimezone("Europe/london"))).toBe(-1);
    expect(new TestTimezone("Europe/London").compareTo(new TestTimezone("Europe/Paris"))).toBe(-1);
    expect(new TestTimezone("Europe/Paris").compareTo(new TestTimezone("Europe/London"))).toBe(1);
    expect(new TestTimezone("America/New_York").compareTo(new TestTimezone("Europe/Paris"))).toBe(
      -1,
    );
    expect(new TestTimezone("Europe/Paris").compareTo(new TestTimezone("America/New_York"))).toBe(
      1,
    );
  });

  it("compare non comparable", () => {
    expect(new TestTimezone("Europe/London").compareTo(new Object())).toBeNull();
  });

  it("equality", () => {
    expect(new TestTimezone("Europe/London").equals(new TestTimezone("Europe/London"))).toBe(true);
    expect(new TestTimezone("Europe/London").equals(new TestTimezone("Europe/london"))).toBe(false);
    expect(new TestTimezone("Europe/London").equals(new TestTimezone("Europe/Paris"))).toBe(false);
    expect(!new TestTimezone("Europe/London").equals(new Object())).toBeTruthy();
  });

  it("eql", () => {
    expect(new TestTimezone("Europe/London").eql(new TestTimezone("Europe/London"))).toBe(true);
    expect(new TestTimezone("Europe/London").eql(new TestTimezone("Europe/london"))).toBe(false);
    expect(new TestTimezone("Europe/London").eql(new TestTimezone("Europe/Paris"))).toBe(false);
    expect(!new TestTimezone("Europe/London").eql(new Object())).toBeTruthy();
  });

  it("hash", () => {
    expect(new TestTimezone("Europe/London").hash()).toBe(rbHash("Europe/London"));
    expect(new TestTimezone("America/New_York").hash()).toBe(rbHash("America/New_York"));
  });

  it("=~ operator matches against identifier", () => {
    const tz = new TestTimezone("Europe/London");
    expect(tz.matchOperator(/^Europe\/London$/)).toBe(0);
    expect(tz.matchOperator(/\/London/)).toBe(6);
  });

  it("=~ operator returns nil when regexp does not match", () => {
    const tz = new TestTimezone("Europe/London");
    expect(tz.matchOperator(/America\/New_York/)).toBeNull();
  });

  it("inspect", () => {
    const tz = new TestTimezone("Europe/London");
    expect(tz.inspect()).toBe("#<TCTimezone::TestTimezone: Europe/London>");
  });

  it("period for local", () => {
    const o1 = new TimezoneOffset(0, 0, "GMT");
    const o2 = new TimezoneOffset(0, 3600, "BST");

    const period = new TransitionsTimezonePeriod(
      new TimezoneTransition(o1, o2, Time.utc(2004, 10, 31, 1, 0, 0).toI()),
      new TimezoneTransition(o2, o1, Time.utc(2005, 3, 27, 1, 0, 0).toI()),
    );

    timeTypesHelpers("unspecified_offset", (h) => {
      const t = h.time(2005, 2, 18, 16, 24, 23) as Time | DateTime | Timestamp;
      expect(
        new TestTimezone(
          "Europe/London",
          null,
          [period],
          Timestamp.for(t, "ignore"),
        ).periodForLocal(t),
      ).toEqual(period);
    });

    timeTypesHelpers("utc", (h) => {
      const t = h.time(2005, 2, 18, 16, 24, 23, 0, "utc") as Time | DateTime | Timestamp;
      expect(
        new TestTimezone(
          "Europe/London",
          null,
          [period],
          Timestamp.for(t, "ignore"),
        ).periodForLocal(t),
      ).toEqual(period);
    });

    timeTypesHelpers("offset", (h) => {
      const t = h.time(2005, 2, 18, 16, 24, 23, 0, 18000) as Time | DateTime | Timestamp;
      expect(
        new TestTimezone(
          "Europe/London",
          null,
          [period],
          Timestamp.for(t, "ignore"),
        ).periodForLocal(t),
      ).toEqual(period);
    });

    timeTypesHelpers((h) => {
      const t1 = h.time(2005, 2, 18, 16, 24, 23, 0, 0) as Time | DateTime | Timestamp;
      const t2 = h.time(2005, 2, 18, 16, 24, 23, new Rational(789, 1000), 0) as
        Time | DateTime | Timestamp;

      expect(
        new TestTimezone(
          "Europe/London",
          null,
          [period],
          Timestamp.for(t1, "ignore"),
        ).periodForLocal(t1),
      ).toEqual(period);
      expect(
        new TestTimezone(
          "Europe/London",
          null,
          [period],
          Timestamp.for(t2, "ignore"),
        ).periodForLocal(t2),
      ).toEqual(period);
    });
  });

  it("period for local not found", () => {
    timeTypesHelpers((h) => {
      const t = h.time(2004, 4, 4, 2, 30, 0) as Time | DateTime | Timestamp;
      const tz = new TestTimezone("America/New_York", null, [], Timestamp.for(t, "ignore"));

      assertRaisesPeriodNotFound(t, () => tz.periodForLocal(t));
    });
  });

  it("period for local ambiguous", () => {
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
      assertRaisesAmbiguousTime(t, () => tz.periodForLocal(t));
    });
  });

  it("period for local dst flag resolved", () => {
    const o1 = new TimezoneOffset(-18000, 0, "EST");
    const o2 = new TimezoneOffset(-18000, 3600, "EDT");

    const t1 = new TimezoneTransition(o2, o1, Time.utc(2004, 4, 4, 8, 0, 0).toI());
    const t2 = new TimezoneTransition(o1, o2, Time.utc(2004, 10, 31, 6, 0, 0).toI());
    const t3 = new TimezoneTransition(o2, o1, Time.utc(2005, 4, 3, 8, 0, 0).toI());

    const p1 = new TransitionsTimezonePeriod(t1, t2);
    const p2 = new TransitionsTimezonePeriod(t2, t3);

    const t = Time.utc(2004, 10, 31, 1, 30, 0);

    const tz = new TestTimezone("America/New_York", null, [p1, p2], Timestamp.for(t, "ignore"));

    expect(tz.periodForLocal(t, true)).toEqual(p1);
    expect(tz.periodForLocal(t, false)).toEqual(p2);
    expect(
      tz.periodForLocal(t, true, () => {
        throw new BlockCalled("should not be called");
      }),
    ).toEqual(p1);
    expect(
      tz.periodForLocal(t, false, () => {
        throw new BlockCalled("should not be called");
      }),
    ).toEqual(p2);
  });

  it("period for local dst block called", () => {
    const o1 = new TimezoneOffset(-18000, 0, "EST");
    const o2 = new TimezoneOffset(-18000, 3600, "EDT");

    const t1 = new TimezoneTransition(o2, o1, Time.utc(2004, 4, 4, 8, 0, 0).toI());
    const t2 = new TimezoneTransition(o1, o2, Time.utc(2004, 10, 31, 6, 0, 0).toI());
    const t3 = new TimezoneTransition(o2, o1, Time.utc(2005, 4, 3, 8, 0, 0).toI());

    const p1 = new TransitionsTimezonePeriod(t1, t2);
    const p2 = new TransitionsTimezonePeriod(t2, t3);

    const t = Time.utc(2004, 10, 31, 1, 30, 0);

    const tz = new TestTimezone("America/New_York", null, [p1, p2], Timestamp.for(t, "ignore"));

    assertRaises(BlockCalled, () =>
      tz.periodForLocal(t, undefined, (periods) => {
        expect(periods).toEqual([p1, p2]);

        throw new BlockCalled("should be raised");
      }),
    );

    expect(tz.periodForLocal(t, undefined, (periods) => periods[0])).toEqual(p1);
    expect(tz.periodForLocal(t, undefined, (periods) => periods.at(-1)!)).toEqual(p2);
    expect(tz.periodForLocal(t, undefined, (periods) => [periods[0]])).toEqual(p1);
    expect(tz.periodForLocal(t, undefined, (periods) => [periods.at(-1)!])).toEqual(p2);
  });

  it("period for local dst cannot resolve", () => {
    const o0 = new TimezoneOffset(5040, 0, "LMT");
    const o1 = new TimezoneOffset(5040, 0, "WMT");
    const o2 = new TimezoneOffset(3600, 0, "CET");
    const o3 = new TimezoneOffset(3600, 3600, "CEST");

    const t1 = new TimezoneTransition(o1, o0, Time.utc(1879, 12, 31, 22, 36, 0).toI());
    const t2 = new TimezoneTransition(o2, o1, Time.utc(1915, 8, 4, 22, 36, 0).toI());
    const t3 = new TimezoneTransition(o3, o2, Time.utc(1916, 4, 30, 22, 0, 0).toI());

    const p1 = new TransitionsTimezonePeriod(t1, t2);
    const p2 = new TransitionsTimezonePeriod(t2, t3);

    const t = Time.utc(1915, 8, 4, 23, 40, 0);

    const tz = new TestTimezone("Europe/Warsaw", null, [p1, p2], Timestamp.for(t, "ignore"));

    assertRaises(BlockCalled, () =>
      tz.periodForLocal(t, true, (periods) => {
        expect(periods).toEqual([p1, p2]);
        throw new BlockCalled("should be raised");
      }),
    );

    assertRaises(BlockCalled, () =>
      tz.periodForLocal(t, false, (periods) => {
        expect(periods).toEqual([p1, p2]);
        throw new BlockCalled("should be raised");
      }),
    );
  });

  it("period for local block ambiguous", () => {
    const o1 = new TimezoneOffset(-18000, 0, "EST");
    const o2 = new TimezoneOffset(-18000, 3600, "EDT");

    const t1 = new TimezoneTransition(o2, o1, Time.utc(2004, 4, 4, 8, 0, 0).toI());
    const t2 = new TimezoneTransition(o1, o2, Time.utc(2004, 10, 31, 6, 0, 0).toI());
    const t3 = new TimezoneTransition(o2, o1, Time.utc(2005, 4, 3, 8, 0, 0).toI());

    const p1 = new TransitionsTimezonePeriod(t1, t2);
    const p2 = new TransitionsTimezonePeriod(t2, t3);

    const t = Time.utc(2004, 10, 31, 1, 30, 0);

    const tz = new TestTimezone("America/New_York", null, [p1, p2], Timestamp.for(t, "ignore"));

    assertRaisesAmbiguousTime(t, () => tz.periodForLocal(t, undefined, () => null));

    assertRaisesAmbiguousTime(t, () => tz.periodForLocal(t, undefined, (periods) => periods));

    assertRaisesAmbiguousTime(t, () => tz.periodForLocal(t, undefined, () => []));

    const error = assertRaises(AmbiguousTime, () =>
      tz.periodForLocal(t, undefined, () => {
        throw new AmbiguousTime("Custom ambiguous time message");
      }),
    );
    expect(error.message).toBe("Custom ambiguous time message");
  });

  it("period for utc", () => {
    const o1 = new TimezoneOffset(0, 0, "GMT");
    const o2 = new TimezoneOffset(0, 3600, "BST");

    const period = new TransitionsTimezonePeriod(
      new TimezoneTransition(o1, o2, Time.utc(2004, 10, 31, 1, 0, 0).toI()),
      new TimezoneTransition(o2, o1, Time.utc(2005, 3, 27, 2, 0, 0).toI()),
    );

    const tz = new TestTimezone(
      "Europe/London",
      period,
      null,
      Timestamp.create(2005, 2, 18, 16, 24, 23, new Rational(1, 10), "utc"),
    );

    timeTypesHelpers("unspecified_offset", (h) => {
      expect(tz.periodForUtc(h.time(2005, 2, 18, 16, 24, 23, new Rational(1, 10)) as Time)).toEqual(
        period,
      );
    });

    timeTypesHelpers("utc", (h) => {
      expect(
        tz.periodForUtc(h.time(2005, 2, 18, 16, 24, 23, new Rational(1, 10), "utc") as Time),
      ).toEqual(period);
    });

    timeTypesHelpers("offset", (h) => {
      expect(
        tz.periodForUtc(h.time(2005, 2, 18, 16, 24, 23, new Rational(1, 10), 3600) as Time),
      ).toEqual(period);
    });

    timeTypesHelpers((h) => {
      expect(
        tz.periodForUtc(h.time(2005, 2, 18, 16, 24, 23, new Rational(1, 10), 0) as Time),
      ).toEqual(period);
    });
  });

  it("period for local nil", () => {
    const tz = Timezone.get("Europe/London");

    const error = assertRaises(ArgumentError, () => tz.periodForLocal(null as unknown as Time));
    expect(error.message).toMatch(/\blocal_time\b/);
  });

  it("period for local unsupported", () => {
    const tz = Timezone.get("Europe/London");
    const t = Time.utc(2004, 10, 31, 1, 30, 0).toI();

    const error = assertRaises(ArgumentError, () => tz.periodForLocal(t as unknown as Time));
    expect(error.message).toMatch(/\bInteger\b/);
  });

  it("period for utc unsupported", () => {
    const tz = Timezone.get("Europe/London");
    const t = Time.utc(2004, 10, 31, 1, 30, 0).toI();

    const error = assertRaises(ArgumentError, () => tz.periodForUtc(t as unknown as Time));
    expect(error.message).toMatch(/\bInteger\b/);
  });

  it("period for utc nil", () => {
    const tz = Timezone.get("Europe/London");

    const error = assertRaises(ArgumentError, () => tz.periodForUtc(null as unknown as Time));
    expect(error.message).toMatch(/\butc_time\b/);
  });

  it("offsets up to unsupported to", () => {
    const tz = Timezone.get("Europe/London");
    const to = Time.utc(2012, 8, 1, 0, 0, 0).toI();

    const error = assertRaises(ArgumentError, () => tz.offsetsUpTo(to as unknown as Time));
    expect(error.message).toMatch(/\bInteger\b/);
  });

  it("offsets up to unsupported from", () => {
    const tz = Timezone.get("Europe/London");
    const to = Time.utc(2012, 8, 1, 0, 0, 0);
    const from = Time.utc(2012, 1, 1, 0, 0, 0).toI();

    const error = assertRaises(ArgumentError, () => tz.offsetsUpTo(to, from as unknown as Time));
    expect(error.message).toMatch(/\bInteger\b/);
  });

  for (const [method, h] of [
    ["localTime", new TimeTypesTimeHelper()],
    ["localDatetime", new TimeTypesDateTimeHelper()],
    ["localTimestamp", new TimeTypesTimestampHelper()],
  ] as const) {
    const name = `local ${h.type}`;
    const notCalled = () => {
      throw new BlockCalled("should not be called");
    };

    const o1 = new TimezoneOffset(-18000, 0, "EST");
    const o2 = new TimezoneOffset(-18000, 3600, "EDT");
    const t1 = new TimezoneTransition(o2, o1, Time.utc(2004, 4, 4, 8, 0, 0).toI());
    const t2 = new TimezoneTransition(o1, o2, Time.utc(2004, 10, 31, 6, 0, 0).toI());
    const t3 = new TimezoneTransition(o2, o1, Time.utc(2005, 4, 3, 8, 0, 0).toI());
    const p1 = new TransitionsTimezonePeriod(t1, t2);
    const p2 = new TransitionsTimezonePeriod(t2, t3);
    const ts = Timestamp.create(2004, 10, 31, 1, 30, 0);
    const tz = new TestTimezone("America/New_York", null, [p1, p2], ts);
    const args = [2004, 10, 31, 1, 30, 0, 0] as const;

    const assertLocal = (
      offset: TimezoneOffset,
      tz: Timezone,
      args: readonly [number, number, number, number, number, number, number | Rational],
      dst?: boolean | null,
      block?: Parameters<Timezone["localTime"]>[8],
    ) =>
      assertEqualWithOffsetAndClass(
        h.timeWithOffset(offset, ...args),
        tz[method](...args, dst, block),
      );

    it(name, () => {
      const { o2, period } = britishSummerTime();

      for (const subSecond of [0, new Rational(567, 1000)]) {
        const args = [2005, 6, 18, 16, 24, 23, subSecond] as const;
        const tz = new TestTimezone("Europe/London", null, [period], Timestamp.create(...args));
        assertLocal(o2, tz, args);
      }
    });

    it(`${name} not found`, () => {
      const ts = Timestamp.create(2004, 4, 4, 2, 30, 0);
      const tz = new TestTimezone("America/New_York", null, [], ts);
      assertRaisesPeriodNotFound(ts, () => tz[method](2004, 4, 4, 2, 30, 0));
    });

    it(`${name} ambiguous`, () => {
      assertRaisesAmbiguousTime(ts, () => tz[method](...args));
    });

    for (const [dst, set, other] of [
      [true, o2, o1],
      [false, o1, o2],
    ] as const) {
      it(`${name} default dst set ${dst}`, () => {
        Timezone.defaultDst = dst;
        assertLocal(set, tz, args);
        assertLocal(set, tz, args, dst);
        assertLocal(other, tz, args, !dst);
        assertRaisesAmbiguousTime(ts, () => tz[method](...args, null));
        assertLocal(set, tz, args, undefined, notCalled);
      });
    }

    it(`${name} default dst flag resolved`, () => {
      assertLocal(o2, tz, args, true);
      assertLocal(o1, tz, args, false);
      assertLocal(o2, tz, args, true, notCalled);
      assertLocal(o1, tz, args, false, notCalled);
    });

    it(`${name} default dst block called`, () => {
      assertRaises(BlockCalled, () =>
        tz[method](...args, undefined, (periods) => {
          expect(periods).toEqual([p1, p2]);
          throw new BlockCalled("should be raised");
        }),
      );

      assertLocal(o2, tz, args, undefined, (periods) => periods[0]);
      assertLocal(o1, tz, args, undefined, (periods) => periods.at(-1)!);
      assertLocal(o2, tz, args, undefined, (periods) => [periods[0]]);
      assertLocal(o1, tz, args, undefined, (periods) => [periods.at(-1)!]);
    });

    it(`${name} default dst cannot resolve`, () => {
      const o0 = new TimezoneOffset(5040, 0, "LMT");
      const o1 = new TimezoneOffset(5040, 0, "WMT");
      const o2 = new TimezoneOffset(3600, 0, "CET");
      const o3 = new TimezoneOffset(3600, 3600, "CEST");
      const t1 = new TimezoneTransition(o1, o0, Time.utc(1879, 12, 31, 22, 36, 0).toI());
      const t2 = new TimezoneTransition(o2, o1, Time.utc(1915, 8, 4, 22, 36, 0).toI());
      const t3 = new TimezoneTransition(o3, o2, Time.utc(1916, 4, 30, 22, 0, 0).toI());
      const p1 = new TransitionsTimezonePeriod(t1, t2);
      const p2 = new TransitionsTimezonePeriod(t2, t3);
      const args = [1915, 8, 4, 23, 40, 0, 0] as const;
      const tz = new TestTimezone("Europe/Warsaw", null, [p1, p2], Timestamp.create(...args));

      for (const dst of [true, false]) {
        assertRaises(BlockCalled, () =>
          tz[method](...args, dst, (periods) => {
            expect(periods).toEqual([p1, p2]);
            throw new BlockCalled("should be raised");
          }),
        );
      }

      assertLocal(o1, tz, args, undefined, (periods) => periods[0]);
      assertLocal(o2, tz, args, undefined, (periods) => periods.at(-1)!);
      assertLocal(o1, tz, args, undefined, (periods) => [periods[0]]);
      assertLocal(o2, tz, args, undefined, (periods) => [periods.at(-1)!]);
    });

    it(`${name} block ambiguous`, () => {
      assertRaisesAmbiguousTime(ts, () => tz[method](...args, undefined, () => null));
      assertRaisesAmbiguousTime(ts, () => tz[method](...args, undefined, (periods) => periods));
      assertRaisesAmbiguousTime(ts, () => tz[method](...args, undefined, () => []));
      const error = assertRaises(AmbiguousTime, () =>
        tz[method](...args, undefined, () => {
          throw new AmbiguousTime("Custom ambiguous time message");
        }),
      );
      expect(error.message).toBe("Custom ambiguous time message");
    });

    it(`${name} invalid days for specific month`, () => {
      const o = new TimezoneOffset(18000, 0, "TEST");
      const p = new OffsetTimezonePeriod(o);

      for (const [month, day] of [
        [2, 29],
        [11, 31],
      ]) {
        const tz = new TestTimezone("Test", null, [p], Timestamp.create(2018, month, day));
        const expected = h.timeWithOffset(o, 2018, month + 1, 1, 0, 0, 0, 0);
        assertEqualWithOffsetAndClass(expected, tz[method](2018, month, day));
      }
    });

    const subSeconds = [new Rational(-1, 10), new Rational(11, 10)];
    for (const [unit, prefix, values, message] of [
      ["month", [2018], [0, 13], "month must be between 1 and 12"],
      ["day", [2018, 1], [0, 32], "day must be between 1 and 31"],
      ["hour", [2018, 1, 1], [-1, 24], "hour must be between 0 and 23"],
      ["minute", [2018, 1, 1, 0], [-1, 60], "minute must be between 0 and 59"],
      ["second", [2018, 1, 1, 0, 0], [-1, 60], "second must be between 0 and 59"],
      ["sub second", [2018, 1, 1, 0, 0, 0], subSeconds, "sub_second must be >= 0 and < 1"],
    ] as const) {
      it(`${name} ${unit} out of range`, () => {
        const tz = Timezone.get("Europe/London");
        for (const value of values) {
          const args = [...prefix, value] as unknown as [number];
          const error = assertRaises(RangeError, () => tz[method](...args));
          expect(error.message).toBe(message);
        }
      });
    }

    for (const [unit, args] of [
      ["year", [rbDbl2num(2018)]],
      ["month", [2018, rbDbl2num(1)]],
      ["day", [2018, 1, rbDbl2num(1)]],
      ["hour", [2018, 1, 1, rbDbl2num(0)]],
      ["minute", [2018, 1, 1, 0, rbDbl2num(0)]],
      ["second", [2018, 1, 1, 0, 0, rbDbl2num(0)]],
    ] as const) {
      it(`${name} ${unit} not integer`, () => {
        const tz = Timezone.get("Europe/London");
        const error = assertRaises(ArgumentError, () => tz[method](...(args as [number])));
        expect(error.message).toBe(`${unit} must be an Integer`);
      });
    }

    it(`${name} sub second not zero integer or rational`, () => {
      const tz = Timezone.get("Europe/London");

      for (const subSecond of [null as unknown as number, 0.1, 1]) {
        const error = assertRaises(ArgumentError, () => tz[method](2018, 1, 1, 0, 0, 0, subSecond));
        expect(error.message).toBe("sub_second must be a Rational or the Integer 0");
      }
    });
  }

  it("offsets up to utc and zero offset", () => {
    const o1 = new TimezoneOffset(-17900, 0, "TESTLMT");
    const o2 = new TimezoneOffset(-18000, 3600, "TESTD");
    const o3 = new TimezoneOffset(-18000, 0, "TESTS");
    const o4 = new TimezoneOffset(-21600, 3600, "TESTD");
    const o5 = new TimezoneOffset(-21600, 0, "TESTS");

    const t1 = new TimezoneTransition(o2, o1, Time.utc(2010, 4, 1, 1, 0, 0).toI());
    const t2 = new TimezoneTransition(o3, o2, Time.utc(2010, 10, 1, 1, 0, 0).toI());
    const t3 = new TimezoneTransition(o2, o3, Time.utc(2011, 3, 1, 1, 0, 0).toI());
    const t4 = new TimezoneTransition(o4, o2, Time.utc(2011, 4, 1, 1, 0, 0).toI());
    const t5 = new TimezoneTransition(o3, o4, Time.utc(2011, 10, 1, 1, 0, 0).toI());
    const t6 = new TimezoneTransition(o5, o3, Time.utc(2012, 3, 1, 1, 0, 0).toI());

    timeTypesHelpers("utc", (h) => {
      assertArraySameItems(
        [o1, o2, o3, o4, o5],
        new OffsetsUpToTestTimezone(
          "Test/Zone",
          Timestamp.create(2012, 3, 1, 1, 0, 1, 0, "utc"),
          null,
          [t1, t2, t3, t4, t5, t6],
        ).offsetsUpTo(h.time(2012, 3, 1, 1, 0, 1, 0, "utc") as Time),
      );
      assertArraySameItems(
        [o2, o3, o4, o5],
        new OffsetsUpToTestTimezone(
          "Test/Zone",
          Timestamp.create(2012, 3, 1, 1, 0, 1, 0, "utc"),
          Timestamp.create(2010, 4, 1, 1, 0, 0, 0, "utc"),
          [t1, t2, t3, t4, t5, t6],
        ).offsetsUpTo(
          h.time(2012, 3, 1, 1, 0, 1, 0, "utc") as Time,
          h.time(2010, 4, 1, 1, 0, 0, 0, "utc") as Time,
        ),
      );
      assertArraySameItems(
        [o1, o2, o3, o4],
        new OffsetsUpToTestTimezone(
          "Test/Zone",
          Timestamp.create(2012, 3, 1, 1, 0, 0, 0, "utc"),
          null,
          [t1, t2, t3, t4, t5],
        ).offsetsUpTo(h.time(2012, 3, 1, 1, 0, 0, 0, "utc") as Time),
      );
      assertArraySameItems(
        [o2, o3, o4, o5],
        new OffsetsUpToTestTimezone(
          "Test/Zone",
          Timestamp.create(2012, 3, 1, 1, 0, 1, 0, "utc"),
          Timestamp.create(2010, 4, 1, 1, 0, 1, 0, "utc"),
          [t2, t3, t4, t5, t6],
        ).offsetsUpTo(
          h.time(2012, 3, 1, 1, 0, 1, 0, "utc") as Time,
          h.time(2010, 4, 1, 1, 0, 1, 0, "utc") as Time,
        ),
      );
      assertArraySameItems(
        [o2, o3],
        new OffsetsUpToTestTimezone(
          "Test/Zone",
          Timestamp.create(2011, 3, 1, 2, 0, 0, 0, "utc"),
          Timestamp.create(2011, 3, 1, 0, 0, 0, 0, "utc"),
          [t3],
        ).offsetsUpTo(
          h.time(2011, 3, 1, 2, 0, 0, 0, "utc") as Time,
          h.time(2011, 3, 1, 0, 0, 0, 0, "utc") as Time,
        ),
      );
      assertArraySameItems(
        [o3, o4],
        new OffsetsUpToTestTimezone(
          "Test/Zone",
          Timestamp.create(2012, 3, 1, 1, 0, 0, 0, "utc"),
          Timestamp.create(2011, 4, 1, 1, 0, 0, 0, "utc"),
          [t4, t5],
        ).offsetsUpTo(
          h.time(2012, 3, 1, 1, 0, 0, 0, "utc") as Time,
          h.time(2011, 4, 1, 1, 0, 0, 0, "utc") as Time,
        ),
      );
    });

    timeTypesHelpers((h) => {
      assertArraySameItems(
        [o1, o2, o3, o4, o5],
        new OffsetsUpToTestTimezone(
          "Test/Zone",
          Timestamp.create(2012, 3, 1, 1, 0, 1, 0, h.expectedZeroOffset()),
          null,
          [t1, t2, t3, t4, t5, t6],
        ).offsetsUpTo(h.time(2012, 3, 1, 1, 0, 1, 0, 0) as Time),
      );
      assertArraySameItems(
        [o2, o3, o4, o5],
        new OffsetsUpToTestTimezone(
          "Test/Zone",
          Timestamp.create(2012, 3, 1, 1, 0, 1, 0, h.expectedZeroOffset()),
          Timestamp.create(2010, 4, 1, 1, 0, 0, 0, h.expectedZeroOffset()),
          [t1, t2, t3, t4, t5, t6],
        ).offsetsUpTo(
          h.time(2012, 3, 1, 1, 0, 1, 0, 0) as Time,
          h.time(2010, 4, 1, 1, 0, 0, 0, 0) as Time,
        ),
      );
      assertArraySameItems(
        [o1, o2, o3, o4],
        new OffsetsUpToTestTimezone(
          "Test/Zone",
          Timestamp.create(2012, 3, 1, 1, 0, 0, 0, h.expectedZeroOffset()),
          null,
          [t1, t2, t3, t4, t5],
        ).offsetsUpTo(h.time(2012, 3, 1, 1, 0, 0, 0, 0) as Time),
      );
      assertArraySameItems(
        [o2, o3, o4, o5],
        new OffsetsUpToTestTimezone(
          "Test/Zone",
          Timestamp.create(2012, 3, 1, 1, 0, 1, 0, h.expectedZeroOffset()),
          Timestamp.create(2010, 4, 1, 1, 0, 1, 0, h.expectedZeroOffset()),
          [t2, t3, t4, t5, t6],
        ).offsetsUpTo(
          h.time(2012, 3, 1, 1, 0, 1, 0, 0) as Time,
          h.time(2010, 4, 1, 1, 0, 1, 0, 0) as Time,
        ),
      );
      assertArraySameItems(
        [o2, o3],
        new OffsetsUpToTestTimezone(
          "Test/Zone",
          Timestamp.create(2011, 3, 1, 2, 0, 0, 0, h.expectedZeroOffset()),
          Timestamp.create(2011, 3, 1, 0, 0, 0, 0, h.expectedZeroOffset()),
          [t3],
        ).offsetsUpTo(
          h.time(2011, 3, 1, 2, 0, 0, 0, 0) as Time,
          h.time(2011, 3, 1, 0, 0, 0, 0, 0) as Time,
        ),
      );
      assertArraySameItems(
        [o3, o4],
        new OffsetsUpToTestTimezone(
          "Test/Zone",
          Timestamp.create(2012, 3, 1, 1, 0, 0, 0, h.expectedZeroOffset()),
          Timestamp.create(2011, 4, 1, 1, 0, 0, 0, h.expectedZeroOffset()),
          [t4, t5],
        ).offsetsUpTo(
          h.time(2012, 3, 1, 1, 0, 0, 0, 0) as Time,
          h.time(2011, 4, 1, 1, 0, 0, 0, 0) as Time,
        ),
      );
    });
  });

  it("offsets up to offset", () => {
    const o1 = new TimezoneOffset(-17900, 0, "TESTLMT");
    const o2 = new TimezoneOffset(-18000, 0, "TESTS");
    const o3 = new TimezoneOffset(-18000, 3600, "TESTD");

    const t1 = new TimezoneTransition(o2, o1, Time.utc(2009, 12, 31, 23, 59, 59).toI());
    const t2 = new TimezoneTransition(o3, o2, Time.utc(2010, 7, 1, 0, 0, 0).toI());

    timeTypesHelpers("offset", (h) => {
      assertArraySameItems(
        [o1, o2, o3],
        new OffsetsUpToTestTimezone(
          "Test/Zone",
          Timestamp.create(2010, 6, 30, 23, 0, 1, 0, -3600),
          null,
          [t1, t2],
        ).offsetsUpTo(h.time(2010, 6, 30, 23, 0, 1, 0, -3600) as Time),
      );
      assertArraySameItems(
        [o1, o2],
        new OffsetsUpToTestTimezone(
          "Test/Zone",
          Timestamp.create(2010, 7, 1, 1, 0, 0, 0, 3600),
          null,
          [t1],
        ).offsetsUpTo(h.time(2010, 7, 1, 1, 0, 0, 0, 3600) as Time),
      );
      assertArraySameItems(
        [o2, o3],
        new OffsetsUpToTestTimezone(
          "Test/Zone",
          Timestamp.create(2011, 1, 1, 0, 0, 0, 0, h.expectedZeroOffset()),
          Timestamp.create(2010, 1, 1, 0, 59, 59, 0, 3600),
          [t1, t2],
        ).offsetsUpTo(
          h.time(2011, 1, 1, 0, 0, 0, 0, 0) as Time,
          h.time(2010, 1, 1, 0, 59, 59, 0, 3600) as Time,
        ),
      );
      assertArraySameItems(
        [o2, o3],
        new OffsetsUpToTestTimezone(
          "Test/Zone",
          Timestamp.create(2011, 1, 1, 0, 0, 0, 0, h.expectedZeroOffset()),
          Timestamp.create(2009, 12, 31, 23, 0, 0, 0, -3600),
          [t2],
        ).offsetsUpTo(
          h.time(2011, 1, 1, 0, 0, 0, 0, 0) as Time,
          h.time(2009, 12, 31, 23, 0, 0, 0, -3600) as Time,
        ),
      );
    });
  });

  it("offsets up to no transitions", () => {
    const o = new TimezoneOffset(600, 0, "LMT");
    const p = new OffsetTimezonePeriod(o);

    timeTypesHelpers("utc", (h) => {
      assertArraySameItems(
        [o],
        new OffsetsUpToNoTransitionsTestTimezone(
          "Test/Zone",
          Timestamp.create(2000, 1, 1, 1, 0, 0, 0, "utc"),
          null,
          p,
        ).offsetsUpTo(h.time(2000, 1, 1, 1, 0, 0, 0, "utc") as Time),
      );
      assertArraySameItems(
        [o],
        new OffsetsUpToNoTransitionsTestTimezone(
          "Test/Zone",
          Timestamp.create(2000, 1, 1, 1, 0, 0, 0, "utc"),
          Timestamp.create(1990, 1, 1, 1, 0, 0, 0, "utc"),
          p,
        ).offsetsUpTo(
          h.time(2000, 1, 1, 1, 0, 0, 0, "utc") as Time,
          h.time(1990, 1, 1, 1, 0, 0, 0, "utc") as Time,
        ),
      );
    });

    timeTypesHelpers("utc", (h) => {
      assertArraySameItems(
        [o],
        new OffsetsUpToNoTransitionsTestTimezone(
          "Test/Zone",
          Timestamp.create(2000, 1, 1, 1, 0, 0, 0, h.expectedZeroOffset()),
          null,
          p,
        ).offsetsUpTo(h.time(2000, 1, 1, 1, 0, 0, 0, 0) as Time),
      );
      assertArraySameItems(
        [o],
        new OffsetsUpToNoTransitionsTestTimezone(
          "Test/Zone",
          Timestamp.create(2000, 1, 1, 1, 0, 0, 0, h.expectedZeroOffset()),
          Timestamp.create(1990, 1, 1, 1, 0, 0, 0, h.expectedZeroOffset()),
          p,
        ).offsetsUpTo(
          h.time(2000, 1, 1, 1, 0, 0, 0, 0) as Time,
          h.time(1990, 1, 1, 1, 0, 0, 0, 0) as Time,
        ),
      );

      assertArraySameItems(
        [o],
        new OffsetsUpToNoTransitionsTestTimezone(
          "Test/Zone",
          Timestamp.create(2000, 1, 1, 2, 0, 0, 0, 3600),
          null,
          p,
        ).offsetsUpTo(h.time(2000, 1, 1, 2, 0, 0, 0, 3600) as Time),
      );
      assertArraySameItems(
        [o],
        new OffsetsUpToNoTransitionsTestTimezone(
          "Test/Zone",
          Timestamp.create(2000, 1, 1, 2, 0, 0, 0, 3600),
          Timestamp.create(1990, 1, 1, 2, 0, 0, 0, 3600),
          p,
        ).offsetsUpTo(
          h.time(2000, 1, 1, 2, 0, 0, 0, 3600) as Time,
          h.time(1990, 1, 1, 2, 0, 0, 0, 3600) as Time,
        ),
      );
    });
  });

  it("offsets up to utc to not greater than utc from", () => {
    timeTypesHelpers((h) => {
      const ts = Timestamp.create(2012, 8, 1, 0, 0, 0, 0, h.expectedZeroOffset());
      const tz = new OffsetsUpToTestTimezone("Test/Zone", ts, ts, []);
      const to = h.time(2012, 8, 1, 0, 0, 0, 0, 0) as Time;
      const from = h.time(2012, 8, 1, 0, 0, 0, 0, 0) as Time;
      const error = assertRaises(ArgumentError, () => tz.offsetsUpTo(to, from));
      expect(error.message).toBe("to must be greater than from");
    });
  });

  it("offsets up to unspecified offset to", () => {
    const tz = new OffsetsUpToTestTimezone(
      "Test/Zone",
      Timestamp.create(2012, 8, 1, 0, 0, 0),
      null,
      [],
    );

    timeTypesHelpers("unspecified_offset", (h) => {
      const to = h.time(2012, 8, 1, 0, 0, 0, 0, null) as Time;
      const error = assertRaises(ArgumentError, () => tz.offsetsUpTo(to));
      expect(error.message).toBe("to must have a specified utc_offset");
    });
  });

  it("offsets up to unspecified offset from", () => {
    const tz = new OffsetsUpToTestTimezone(
      "Test/Zone",
      Timestamp.create(2012, 8, 1, 0, 0, 0, 0, 0),
      Timestamp.create(2012, 1, 1, 0, 0, 0),
      [],
    );

    timeTypesHelpers("unspecified_offset", (h) => {
      const to = h.time(2012, 8, 1, 0, 0, 0, 0, 0) as Time;
      const from = h.time(2012, 1, 1, 0, 0, 0, 0, null) as Time;
      const error = assertRaises(ArgumentError, () => tz.offsetsUpTo(to, from));
      expect(error.message).toBe("from must have a specified utc_offset");
    });
  });

  it("offsets up to nil to", () => {
    const tz = new OffsetsUpToTestTimezone("Test/Zone", null, null, []);
    const error = assertRaises(ArgumentError, () => tz.offsetsUpTo(null as unknown as Time));
    expect(error.message).toBe("to must be specified");
  });

  it("marshal data", () => {
    const tz = Timezone.get("Europe/London");
    const marshalledTz = Marshal.load(Marshal.dump(tz)) as Timezone;
    expect(marshalledTz).toBeInstanceOf(DataTimezone);
    expect(marshalledTz.identifier).toBe("Europe/London");
  });

  it("marshal linked", () => {
    const tz = Timezone.get("UTC");
    const marshalledTz = Marshal.load(Marshal.dump(tz)) as Timezone;
    /* eslint-disable vitest/no-conditional-in-test, vitest/no-conditional-expect -- tc_timezone.rb:1729 branches on the data source */
    if (DataSource.get().getTimezoneInfo("UTC") instanceof LinkedTimezoneInfo) {
      expect(marshalledTz).toBeInstanceOf(LinkedTimezone);
    } else {
      expect(marshalledTz).toBeInstanceOf(DataTimezone);
    }
    /* eslint-enable vitest/no-conditional-in-test, vitest/no-conditional-expect */
    expect(marshalledTz.identifier).toBe("UTC");
  });

  function strftimeAssertions(tz: Timezone, time: unknown): void {
    const t = time as Time;
    expect(tz.strftime("%H:%M:%S %Z", t)).toBe("23:12:02 BST");
    expect(tz.strftime("%Z", t)).toBe("BST");
    expect(tz.strftime("%%Z%Z", t)).toBe("%ZBST");
    expect(tz.strftime("%Z %Z", t)).toBe("BST BST");
    expect(tz.strftime("%Z %%Z %%%Z %%%%Z %%%%%Z", t)).toBe("BST %Z %BST %%Z %%BST");
  }

  it("strftime", () => {
    const tz = Timezone.get("Europe/London");

    timeTypesHelpers("utc", (h) => {
      strftimeAssertions(tz, h.time(2006, 7, 15, 22, 12, 2, 0, "utc"));
    });

    timeTypesHelpers("offset", (h) => {
      strftimeAssertions(tz, h.time(2006, 7, 15, 23, 12, 2, 0, 3600));
      strftimeAssertions(tz, h.time(2006, 7, 15, 21, 12, 2, 0, -3600));
    });

    timeTypesHelpers((h) => {
      strftimeAssertions(tz, h.time(2006, 7, 15, 22, 12, 2, 0, 0));
    });
  });

  it("strftime handles percent in abbreviation", () => {
    const o1 = new TimezoneOffset(0, 0, "GMT");
    const o2 = new TimezoneOffset(0, 0, "%H:%M:%S");
    const t = new TimezoneTransition(o2, o1, Time.utc(2017, 1, 1, 0, 0, 0).toI());
    const ts = Timestamp.create(2017, 1, 15, 15, 50, 0, 0, "utc");
    const tz = new TestTimezone("Test/Zone", new TransitionsTimezonePeriod(t, null), null, ts);

    expect(tz.strftime("%Z", Time.utc(2017, 1, 15, 15, 50, 0))).toBe("%H:%M:%S");
  });

  it("strftime unspecified offset", () => {
    const tz = Timezone.get("Europe/London");

    timeTypesHelpers("unspecified_offset", (h) => {
      const t = h.time(2006, 7, 15, 22, 12, 2, 0, null) as Time;
      const error = assertRaises(ArgumentError, () => tz.strftime("%Z", t));
      expect(error.message).toMatch(/\btime\b/);
    });
  });

  it("strftime nil format", () => {
    const tz = Timezone.get("Europe/London");
    const t = Time.utc(2006, 7, 15, 22, 12, 2);
    const error = assertRaises(ArgumentError, () => tz.strftime(null as unknown as string, t));
    expect(error.message).toMatch(/\bformat\b/);
  });

  it("strftime nil time", () => {
    const tz = Timezone.get("Europe/London");
    const error = assertRaises(ArgumentError, () => tz.strftime("%Z", null as unknown as Time));
    expect(error.message).toMatch(/\btime\b/);
  });

  it("get missing data source", () => {
    DataSource.set(new DataSource());

    const error = assertRaises(InvalidDataSource, () => Timezone.get("Europe/London"));
    expect(error.message).toBe("load_timezone_info not defined");
  });

  it("all missing data source", () => {
    DataSource.set(new DataSource());

    const error = assertRaises(InvalidDataSource, () => Timezone.all());
    expect(error.message).toMatch(/^(data|linked)_timezone_identifiers not defined$/);
  });

  it("all identifiers missing data source", () => {
    DataSource.set(new DataSource());

    const error = assertRaises(InvalidDataSource, () => Timezone.allIdentifiers());
    expect(error.message).toMatch(/^(data|linked)_timezone_identifiers not defined$/);
  });

  it("all data zones missing data source", () => {
    DataSource.set(new DataSource());

    const error = assertRaises(InvalidDataSource, () => Timezone.allDataZones());
    expect(error.message).toBe("data_timezone_identifiers not defined");
  });

  it("all data zone identifiers missing data source", () => {
    DataSource.set(new DataSource());

    const error = assertRaises(InvalidDataSource, () => Timezone.allDataZoneIdentifiers());
    expect(error.message).toBe("data_timezone_identifiers not defined");
  });

  it("all linked zones missing data source", () => {
    DataSource.set(new DataSource());

    const error = assertRaises(InvalidDataSource, () => Timezone.allLinkedZones());
    expect(error.message).toBe("linked_timezone_identifiers not defined");
  });

  it("all linked zone identifiers missing data source", () => {
    DataSource.set(new DataSource());

    const error = assertRaises(InvalidDataSource, () => Timezone.allLinkedZoneIdentifiers());
    expect(error.message).toBe("linked_timezone_identifiers not defined");
  });

  for (const method of ["abbreviation", "abbr"] as const) {
    it(`${method}`, () => {
      const tz = Timezone.get("America/New_York");

      timeTypesHelpers((h) => {
        expect(tz[method](h.time(2017, 1, 1, 0, 0, 0, 0, "utc") as Time)).toBe("EST");
        expect(tz[method](h.time(2017, 1, 1, 0, 0, 0, 0, 0) as Time)).toBe("EST");
        expect(tz[method](h.time(2017, 7, 1, 0, 0, 0, 0, "utc") as Time)).toBe("EDT");
        expect(tz[method](h.time(2017, 7, 1, 0, 0, 0, 0, 0) as Time)).toBe("EDT");
      });

      timeTypesHelpers("offset", (h) => {
        expect(tz[method](h.time(2016, 12, 31, 19, 0, 0, 0, -18000) as Time)).toBe("EST");
        expect(tz[method](h.time(2017, 6, 30, 20, 0, 0, 0, -14400) as Time)).toBe("EDT");
      });
    });
  }

  it("dst?", () => {
    const tz = Timezone.get("America/New_York");

    timeTypesHelpers((h) => {
      expect(tz.isDst(h.time(2017, 1, 1, 0, 0, 0, 0, "utc") as Time)).toBe(false);
      expect(tz.isDst(h.time(2017, 1, 1, 0, 0, 0, 0, 0) as Time)).toBe(false);
      expect(tz.isDst(h.time(2017, 7, 1, 0, 0, 0, 0, "utc") as Time)).toBe(true);
      expect(tz.isDst(h.time(2017, 7, 1, 0, 0, 0, 0, 0) as Time)).toBe(true);
    });

    timeTypesHelpers("offset", (h) => {
      expect(tz.isDst(h.time(2016, 12, 31, 19, 0, 0, 0, -18000) as Time)).toBe(false);
      expect(tz.isDst(h.time(2017, 6, 30, 20, 0, 0, 0, -14400) as Time)).toBe(true);
    });
  });

  it("base utc offset", () => {
    const tz = Timezone.get("America/New_York");

    timeTypesHelpers((h) => {
      expect(tz.baseUtcOffset(h.time(2017, 1, 1, 0, 0, 0, 0, "utc") as Time)).toBe(-18000);
      expect(tz.baseUtcOffset(h.time(2017, 1, 1, 0, 0, 0, 0, 0) as Time)).toBe(-18000);
      expect(tz.baseUtcOffset(h.time(2017, 7, 1, 0, 0, 0, 0, "utc") as Time)).toBe(-18000);
      expect(tz.baseUtcOffset(h.time(2017, 7, 1, 0, 0, 0, 0, 0) as Time)).toBe(-18000);
    });

    timeTypesHelpers("offset", (h) => {
      expect(tz.baseUtcOffset(h.time(2016, 12, 31, 19, 0, 0, 0, -18000) as Time)).toBe(-18000);
      expect(tz.baseUtcOffset(h.time(2017, 6, 30, 20, 0, 0, 0, -14400) as Time)).toBe(-18000);
    });
  });

  for (const [name, method] of [
    ["observed utc offset", "observedUtcOffset"],
    ["utc offset", "utcOffset"],
  ] as const) {
    it(`${name}`, () => {
      const tz = Timezone.get("America/New_York");

      timeTypesHelpers((h) => {
        expect(tz[method](h.time(2017, 1, 1, 0, 0, 0, 0, "utc") as Time)).toBe(-18000);
        expect(tz[method](h.time(2017, 1, 1, 0, 0, 0, 0, 0) as Time)).toBe(-18000);
        expect(tz[method](h.time(2017, 7, 1, 0, 0, 0, 0, "utc") as Time)).toBe(-14400);
        expect(tz[method](h.time(2017, 7, 1, 0, 0, 0, 0, 0) as Time)).toBe(-14400);
      });

      timeTypesHelpers("offset", (h) => {
        expect(tz[method](h.time(2016, 12, 31, 19, 0, 0, 0, -18000) as Time)).toBe(-18000);
        expect(tz[method](h.time(2017, 6, 30, 20, 0, 0, 0, -14400) as Time)).toBe(-14400);
      });
    });
  }

  for (const [method, call] of [
    ["to local", (tz: Timezone, t: unknown) => tz.toLocal(t as Time)],
    ["abbreviation", (tz: Timezone, t: unknown) => tz.abbreviation(t as Time)],
    ["abbr", (tz: Timezone, t: unknown) => tz.abbr(t as Time)],
    ["dst?", (tz: Timezone, t: unknown) => tz.isDst(t as Time)],
    ["base utc offset", (tz: Timezone, t: unknown) => tz.baseUtcOffset(t as Time)],
    ["observed utc offset", (tz: Timezone, t: unknown) => tz.observedUtcOffset(t as Time)],
    ["utc offset", (tz: Timezone, t: unknown) => tz.utcOffset(t as Time)],
  ] as const) {
    it(`${method} time with unspecified offset`, () => {
      const tz = Timezone.get("Europe/London");

      timeTypesHelpers("unspecified_offset", (h) => {
        const t = h.time(2006, 7, 15, 22, 12, 2, 0, null);
        const error = assertRaises(ArgumentError, () => call(tz, t));
        expect(error.message).toBe("time must have a specified utc_offset");
      });
    });

    it(`${method} nil time`, () => {
      const tz = Timezone.get("Europe/London");
      const error = assertRaises(ArgumentError, () => call(tz, null));
      expect(error.message).toBe("time must be specified");
    });
  }
});
