import { Date as RubyDate, DateTime as RubyDateTime, Time as RubyTime } from "@blazetrails/date";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import { rbClearMethodCache } from "@blazetrails/ruby-compat/method-cache";
import { rbPlus } from "@blazetrails/ruby-compat/numeric";
import { rbObjClassname, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Rational } from "@blazetrails/ruby-compat/rational";
import { deprecator } from "../../deprecator.js";
import { Duration } from "../../duration.js";
import { ArgumentError } from "../../hash-utils.js";
import { TimeWithZone } from "../../time-with-zone.js";
import { zone as timeZone } from "../../time-zone-config.js";
import { advance as dateAdvance } from "../date/calculations.js";
import * as DateAndTimeCalculations from "../date-and-time/calculations.js";
import { compare as dateTimeCompare, since as dateTimeSince } from "../date-time/calculations.js";
import { toF } from "../date-time/conversions.js";

include(RubyTime, DateAndTimeCalculations);
Object.assign(RubyTime, { DAYS_INTO_WEEK: DateAndTimeCalculations.DAYS_INTO_WEEK });

export const COMMON_YEAR_DAYS_IN_MONTH = [null, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export interface ChangeOptions {
  year?: number;
  month?: number;
  day?: number;
  hour?: number;
  min?: number;
  sec?: number;
  usec?: number | Rational;
  nsec?: number;
  offset?: string | number;
}

export interface AdvanceOptions {
  years?: number;
  months?: number;
  weeks?: number;
  days?: number;
  hours?: number;
  minutes?: number;
  seconds?: number | Duration;
}

export function current(): TimeWithZone | RubyTime {
  const zone = timeZone();
  return zone ? zone.now() : RubyTime.now();
}

export const atWithoutCoercion = RubyTime.at;

export function atWithCoercion(
  this: typeof RubyTime | void,
  timeOrNumber: unknown,
  ...args: unknown[]
): RubyTime {
  const klass = this ?? RubyTime;
  if (args.length === 0) {
    if (timeOrNumber instanceof TimeWithZone) {
      return atWithoutCoercion.call(klass, timeOrNumber.toR()).getlocal();
    } else if (timeOrNumber instanceof RubyDateTime) {
      return atWithoutCoercion.call(klass, toF(timeOrNumber)).getlocal();
    } else {
      return atWithoutCoercion.call(klass, timeOrNumber);
    }
  } else {
    return (atWithoutCoercion as (...a: unknown[]) => RubyTime).call(klass, timeOrNumber, ...args);
  }
}

export function daysInMonth(month: number, year: number = current().year): number {
  if (month === 2 && RubyDate.isGregorianLeap(year)) {
    return 29;
  } else {
    return COMMON_YEAR_DAYS_IN_MONTH[month]!;
  }
}

export function daysInYear(year: number = current().year): number {
  return daysInMonth(2, year) + 337;
}

export function rfc3339(str: string): RubyTime {
  const parts = RubyDate._rfc3339(str);

  if (Object.keys(parts).length === 0) throw new ArgumentError("invalid date");

  const secFractionPart = parts.secFraction;
  return RubyTime.new(
    parts.year as number,
    parts.mon,
    parts.mday,
    parts.hour,
    parts.min,
    secFractionPart === undefined ? parts.sec! : new Rational(parts.sec!, 1).add(secFractionPart),
    Number(parts.offset),
  );
}

export function secondsSinceMidnight(this: RubyTime): number {
  return this.toI() - change.call(this, { hour: 0 }).toI() + this.usec / 1.0e6;
}

export function secondsUntilEndOfDay(this: RubyTime): number {
  return endOfDay.call(this).toI() - this.toI();
}

export function secFraction(this: RubyTime): number | Rational {
  return this.subsec;
}

export function change(this: RubyTime, options: ChangeOptions): RubyTime {
  const newYear = "year" in options ? options.year! : this.year;
  const newMonth = "month" in options ? options.month! : this.month;
  const newDay = "day" in options ? options.day! : this.day;
  const newHour = "hour" in options ? options.hour! : this.hour;
  const newMin = "min" in options ? options.min! : options.hour != null ? 0 : this.min;
  let newSec = new Rational(
    "sec" in options ? options.sec! : options.hour != null || options.min != null ? 0 : this.sec,
    1,
  );
  const newOffset = "offset" in options ? options.offset! : null;

  let newUsec: Rational;
  const newNsec = options.nsec;
  if (newNsec != null) {
    if (options.usec != null) {
      throw new ArgumentError(
        `Can't change both :nsec and :usec at the same time: {${Object.entries(options)
          .map(
            ([key, value]) => `${key}: ${typeof value === "string" ? `"${value}"` : String(value)}`,
          )
          .join(", ")}}`,
      );
    }
    newUsec = new Rational(newNsec, 1000);
  } else if ("usec" in options) {
    newUsec = options.usec instanceof Rational ? options.usec : new Rational(options.usec!, 1);
  } else if (options.hour != null || options.min != null || options.sec != null) {
    newUsec = new Rational(0, 1);
  } else {
    newUsec = new Rational(this.nsec, 1000);
  }

  if (newUsec.cmp(1000000) >= 0) throw new ArgumentError("argument out of range");

  newSec = newSec.add(newUsec.quo(1_000_000));

  if (newOffset != null) {
    return RubyTime.new(newYear, newMonth, newDay, newHour, newMin, newSec, newOffset);
  } else if (this.isUtc()) {
    return RubyTime.utc(newYear, newMonth, newDay, newHour, newMin, newSec);
  } else if (rbObjRespondTo(this.zone, "utcToLocal")) {
    let newTime = RubyTime.new(newYear, newMonth, newDay, newHour, newMin, newSec, this.zone);

    if (!Number.isInteger(newTime.utcOffset)) {
      newTime = newTime.plus(0);
    }

    const offsetDifference = newTime.utcOffset - this.utcOffset;
    let newTime2: RubyTime;
    if (
      offsetDifference > 0 &&
      (newTime2 = newTime.plus(offsetDifference)).utcOffset === this.utcOffset
    ) {
      return newTime2;
    } else {
      return newTime;
    }
  } else if (this.zone != null) {
    return RubyTime.local(
      newSec,
      newMin,
      newHour,
      newDay,
      newMonth,
      newYear,
      null,
      null,
      this.isdst,
      null,
    );
  } else {
    return RubyTime.new(newYear, newMonth, newDay, newHour, newMin, newSec, this.utcOffset);
  }
}

export function advance(this: RubyTime, options: AdvanceOptions): RubyTime {
  options = { ...options };

  if (options.weeks != null) {
    const partialWeeks = options.weeks - Math.floor(options.weeks);
    options.weeks = Math.floor(options.weeks);
    options.days = (options.days ?? 0) + 7 * partialWeeks;
  }

  if (options.days != null) {
    const partialDays = options.days - Math.floor(options.days);
    options.days = Math.floor(options.days);
    options.hours = (options.hours ?? 0) + 24 * partialDays;
  }

  const d = dateAdvance(
    new RubyDate(this.year, this.mon, this.day, RubyDate.GREGORIAN).gregorian(),
    options,
  );
  const timeAdvancedByDate = change.call(this, {
    year: Number(d.year),
    month: d.month,
    day: d.day,
  });
  const secondsToAdvance = rbPlus(
    rbPlus(
      fetch(options as Record<string, unknown>, "seconds", 0),
      fetch<number>(options as Record<string, unknown>, "minutes", 0) * 60,
    ),
    fetch<number>(options as Record<string, unknown>, "hours", 0) * 3600,
  ) as number | Duration;

  if (secondsToAdvance instanceof Duration ? secondsToAdvance.isZero() : secondsToAdvance === 0) {
    return timeAdvancedByDate;
  } else {
    return since.call(timeAdvancedByDate, secondsToAdvance);
  }
}

export function ago(this: RubyTime, seconds: number | Duration): RubyTime {
  return since.call(this, seconds instanceof Duration ? seconds.negate() : -seconds);
}

export function since(this: RubyTime, seconds: number | Duration | RubyTime): RubyTime {
  try {
    return this.plus(seconds as number);
  } catch (e) {
    if (!(e instanceof TypeError)) throw e;
    const result = dateTimeSince(this.toDatetime(), seconds as RubyTime);
    deprecator().warn(
      `Passing an instance of ${rbObjClassname(seconds)} to ${rbObjClassname(this)}#since is deprecated. This behavior will raise ` +
        "a `TypeError` in Rails 8.1.",
    );
    return result as unknown as RubyTime;
  }
}

export function beginningOfDay(this: RubyTime): RubyTime {
  return change.call(this, { hour: 0 });
}

export function middleOfDay(this: RubyTime): RubyTime {
  return change.call(this, { hour: 12 });
}

export function endOfDay(this: RubyTime): RubyTime {
  return change.call(this, {
    hour: 23,
    min: 59,
    sec: 59,
    usec: new Rational(999999999, 1000),
  });
}

export function beginningOfHour(this: RubyTime): RubyTime {
  return change.call(this, { min: 0 });
}

export function endOfHour(this: RubyTime): RubyTime {
  return change.call(this, {
    min: 59,
    sec: 59,
    usec: new Rational(999999999, 1000),
  });
}

export function beginningOfMinute(this: RubyTime): RubyTime {
  return change.call(this, { sec: 0 });
}

export function endOfMinute(this: RubyTime): RubyTime {
  return change.call(this, {
    sec: 59,
    usec: new Rational(999999999, 1000),
  });
}

const plusWithoutDuration = RubyTime.prototype.plus;

export function plusWithDuration(this: RubyTime, other: unknown): RubyTime {
  if (other instanceof Duration) {
    return other.since(this);
  } else {
    return plusWithoutDuration.call(this, other as number);
  }
}

const minusWithoutDuration = RubyTime.prototype.minus;

export function minusWithDuration(this: RubyTime, other: unknown): RubyTime | number {
  if (other instanceof Duration) {
    return other.until(this);
  } else {
    return minusWithoutDuration.call(this, other as number);
  }
}

const minusWithoutCoercion = minusWithDuration;

export function minusWithCoercion(this: RubyTime, other: unknown): RubyTime | number {
  if (typeof (other as { comparableTime?: unknown })?.comparableTime === "function") {
    other = (other as TimeWithZone).comparableTime();
  }
  return other instanceof RubyDateTime
    ? this.toF() - toF(other)
    : minusWithoutCoercion.call(this, other);
}

const compareWithoutCoercion = RubyTime.prototype.compare;

export function compareWithCoercion(this: RubyTime, other: unknown): number | null {
  if (other != null && other.constructor === RubyTime) {
    return compareWithoutCoercion.call(this, other);
  } else if (other instanceof RubyTime || other instanceof TimeWithZone) {
    if (typeof (other as { comparableTime?: unknown }).comparableTime === "function") {
      return compareWithoutCoercion.call(this, (other as TimeWithZone).comparableTime());
    } else {
      return compareWithoutCoercion.call(this, (other as RubyTime).toTime());
    }
  } else {
    return dateTimeCompare(this.toDatetime(), other);
  }
}

const eqlWithoutCoercion = RubyTime.prototype.eql;

export function eqlWithCoercion(this: RubyTime, other: unknown): boolean {
  if (typeof (other as { comparableTime?: unknown })?.comparableTime === "function") {
    other = (other as TimeWithZone).comparableTime();
  }
  return eqlWithoutCoercion.call(this, other);
}

export { since as in };
export { beginningOfDay as midnight };
export { beginningOfDay as atMidnight };
export { beginningOfDay as atBeginningOfDay };
export { middleOfDay as midday };
export { middleOfDay as noon };
export { middleOfDay as atMidday };
export { middleOfDay as atNoon };
export { middleOfDay as atMiddleOfDay };
export { endOfDay as atEndOfDay };
export { beginningOfHour as atBeginningOfHour };
export { endOfHour as atEndOfHour };
export { beginningOfMinute as atBeginningOfMinute };
export { endOfMinute as atEndOfMinute };
export { eqlWithCoercion as eql };

export function prevDay(this: RubyTime, days = 1): RubyTime {
  return advance.call(this, { days: -days });
}

export function nextDay(this: RubyTime, days = 1): RubyTime {
  return advance.call(this, { days: days });
}

export function prevMonth(this: RubyTime, months = 1): RubyTime {
  return advance.call(this, { months: -months });
}

export function nextMonth(this: RubyTime, months = 1): RubyTime {
  return advance.call(this, { months: months });
}

export function prevYear(this: RubyTime, years = 1): RubyTime {
  return advance.call(this, { years: -years });
}

export function nextYear(this: RubyTime, years = 1): RubyTime {
  return advance.call(this, { years: years });
}

declare module "@blazetrails/date" {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface Time extends Included<typeof DateAndTimeCalculations> {}
  namespace Time {
    export const DAYS_INTO_WEEK: Record<string, number>;
  }
  interface Time {
    secondsSinceMidnight(): number;
    secondsUntilEndOfDay(): number;
    secFraction(): number | Rational;
    change(options: ChangeOptions): Time;
    advance(options: AdvanceOptions): Time;
    ago(seconds: number | Duration): Time;
    since(seconds: number | Duration | Time): Time;
    in(seconds: number): Time;
    beginningOfDay(): Time;
    midnight(): Time;
    atMidnight(): Time;
    atBeginningOfDay(): Time;
    middleOfDay(): Time;
    midday(): Time;
    noon(): Time;
    atMidday(): Time;
    atNoon(): Time;
    atMiddleOfDay(): Time;
    endOfDay(): Time;
    atEndOfDay(): Time;
    beginningOfHour(): Time;
    atBeginningOfHour(): Time;
    endOfHour(): Time;
    atEndOfHour(): Time;
    beginningOfMinute(): Time;
    atBeginningOfMinute(): Time;
    endOfMinute(): Time;
    atEndOfMinute(): Time;
    prevDay(days?: number): Time;
    nextDay(days?: number): Time;
    prevMonth(months?: number): Time;
    nextMonth(months?: number): Time;
    prevYear(years?: number): Time;
    nextYear(years?: number): Time;
    plus(other: Duration): Time;
    plus(offset: number | bigint | Rational | Time): Time;
    minus(other: Duration): Time;
    minus(other: TimeWithZone): number;
    minus(offset: number | bigint | Rational | Time): Time | number;
    plusWithDuration(other: unknown): Time;
    minusWithDuration(other: unknown): Time | number;
    minusWithCoercion(other: unknown): Time | number;
    compareWithCoercion(other: unknown): number | null;
    eqlWithCoercion(other: unknown): boolean;
  }

  namespace Time {
    export function current(): TimeWithZone | Time;
    export function daysInMonth(month: number, year?: number): number;
    export function daysInYear(year?: number): number;
    export function rfc3339(str: string): Time;
    export function atWithCoercion(timeOrNumber: unknown, ...args: unknown[]): Time;
  }
}

Object.assign(RubyTime.prototype, {
  secondsSinceMidnight,
  secondsUntilEndOfDay,
  secFraction,
  change,
  advance,
  ago,
  since,
  in: since,
  beginningOfDay,
  midnight: beginningOfDay,
  atMidnight: beginningOfDay,
  atBeginningOfDay: beginningOfDay,
  middleOfDay,
  midday: middleOfDay,
  noon: middleOfDay,
  atMidday: middleOfDay,
  atNoon: middleOfDay,
  atMiddleOfDay: middleOfDay,
  endOfDay,
  atEndOfDay: endOfDay,
  beginningOfHour,
  atBeginningOfHour: beginningOfHour,
  endOfHour,
  atEndOfHour: endOfHour,
  beginningOfMinute,
  atBeginningOfMinute: beginningOfMinute,
  endOfMinute,
  atEndOfMinute: endOfMinute,
  prevDay,
  nextDay,
  prevMonth,
  nextMonth,
  prevYear,
  nextYear,
  plusWithoutDuration,
  plusWithDuration,
  plus: plusWithDuration,
  minusWithoutDuration,
  minusWithDuration,
  minusWithCoercion,
  minus: minusWithCoercion,
  compareWithCoercion,
  compare: compareWithCoercion,
  eqlWithCoercion,
  eql: eqlWithCoercion,
});
rbClearMethodCache();

Object.assign(RubyTime, { current, daysInMonth, daysInYear, rfc3339, atWithCoercion });

RubyTime.at = atWithCoercion;
export { atWithCoercion as at };

Object.defineProperty(RubyTime, Symbol.hasInstance, {
  value(this: typeof RubyTime, other: unknown): boolean {
    return (
      Function.prototype[Symbol.hasInstance].call(this, other) ||
      (this === RubyTime && other instanceof TimeWithZone)
    );
  },
});
