import { Date as RubyDate, Time as RubyTime, type DateTime } from "@blazetrails/date";
import { Duration } from "../../duration.js";
import { IsolatedExecutionState } from "../../isolated-execution-state.js";
import { TimeWithZone } from "../../time-with-zone.js";
import { ArgumentError, zone as timeZone } from "../../time-zone-config.js";
import { rbClearMethodCache } from "@blazetrails/ruby-compat/method-cache";
import { TEMPORAL_METHOD_TABLE } from "@blazetrails/ruby-compat/object";
import { Rational } from "@blazetrails/ruby-compat/rational";
import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import * as DateAndTimeCalculations from "../date-and-time/calculations.js";
import { DAYS_INTO_WEEK } from "../date-and-time/calculations.js";
import { inTimeZone } from "../date-and-time/zones.js";

include(RubyDate, DateAndTimeCalculations);
Object.assign(RubyDate, { DAYS_INTO_WEEK });

const BEGINNING_OF_WEEK = "beginning_of_week";

let _beginningOfWeekDefault: string | null = null;

export function beginningOfWeekDefault(): string | null {
  return _beginningOfWeekDefault;
}

export function setBeginningOfWeekDefault(weekStart: string | null): void {
  _beginningOfWeekDefault = weekStart;
}

export function beginningOfWeek(): string {
  return (
    IsolatedExecutionState.get<string>(BEGINNING_OF_WEEK) ?? beginningOfWeekDefault() ?? ":monday"
  );
}

export function setBeginningOfWeek(weekStart: string): void {
  IsolatedExecutionState.set(BEGINNING_OF_WEEK, findBeginningOfWeekBang(weekStart));
}

export function findBeginningOfWeekBang(weekStart: string): string {
  if (!Object.hasOwn(DAYS_INTO_WEEK, weekStart)) {
    throw new ArgumentError(
      `Invalid beginning of week: ${isSymbol(weekStart) ? symbolToS(weekStart) : weekStart}`,
    );
  }
  return weekStart;
}

export function yesterday(): RubyDate {
  return advance(current(), { days: -1 });
}

export function tomorrow(): RubyDate {
  return advance(current(), { days: 1 });
}

export function current(): RubyDate {
  const zone = timeZone();
  if (zone) {
    return new RubyDate(zone.today());
  }
  return new RubyDate(RubyDate.today());
}

export function ago(date: Temporal.PlainDate, seconds: number): TimeWithZone | RubyTime {
  return (inTimeZone.call(date) as RubyTime | TimeWithZone).since(-seconds);
}

export function since(date: Temporal.PlainDate, seconds: number): TimeWithZone | RubyTime {
  return (inTimeZone.call(date) as RubyTime | TimeWithZone).since(seconds);
}

export { since as in };

export function beginningOfDay(date: Temporal.PlainDate): TimeWithZone | RubyTime {
  return inTimeZone.call(date) as RubyTime | TimeWithZone;
}

export const midnight = beginningOfDay;

export const atMidnight = beginningOfDay;

export const atBeginningOfDay = beginningOfDay;

export function middleOfDay(date: Temporal.PlainDate): TimeWithZone | RubyTime {
  return (inTimeZone.call(date) as RubyTime | TimeWithZone).middleOfDay();
}

export const midday = middleOfDay;

export const noon = middleOfDay;

export const atMidday = middleOfDay;

export const atNoon = middleOfDay;

export const atMiddleOfDay = middleOfDay;

export function endOfDay(date: Temporal.PlainDate): TimeWithZone | RubyTime {
  return (inTimeZone.call(date) as RubyTime | TimeWithZone).endOfDay();
}

export const atEndOfDay = endOfDay;

export function plusWithDuration(
  this: Temporal.PlainDate,
  other: Duration | number,
): Temporal.PlainDate | TimeWithZone | RubyTime {
  if (other instanceof Duration) {
    return other.since(this);
  } else {
    return plusWithoutDuration(this, other);
  }
}

export function plusWithoutDuration(date: Temporal.PlainDate, other: number): Temporal.PlainDate {
  return date.add({ days: other });
}

export function minusWithDuration(
  date: Temporal.PlainDate,
  other: Duration | number | Temporal.PlainDate,
): Temporal.PlainDate | TimeWithZone | RubyTime | Rational {
  if (other instanceof Duration) {
    return plusWithDuration.call(date, other.negate());
  } else {
    return minusWithoutDuration(date, other);
  }
}

export function minusWithoutDuration(
  date: Temporal.PlainDate,
  other: number | Temporal.PlainDate,
): Temporal.PlainDate | Rational {
  if (other instanceof Temporal.PlainDate) {
    return new Rational(date.since(other, { largestUnit: "day" }).days, 1);
  }
  return date.subtract({ days: other });
}

export function advance(
  date: Temporal.PlainDate,
  options: { years?: number; months?: number; weeks?: number; days?: number },
): Temporal.PlainDate;
export function advance(
  date: RubyDate,
  options: { years?: number; months?: number; weeks?: number; days?: number },
): RubyDate;
export function advance(
  date: Temporal.PlainDate | RubyDate,
  options: { years?: number; months?: number; weeks?: number; days?: number },
): Temporal.PlainDate | RubyDate;
export function advance(
  date: Temporal.PlainDate | RubyDate,
  options: { years?: number; months?: number; weeks?: number; days?: number },
): Temporal.PlainDate | RubyDate {
  if (date instanceof RubyDate) {
    let d = date;

    if (options.years != null) d = d.rshift(options.years * 12);
    if (options.months != null) d = d.rshift(options.months);
    if (options.weeks != null) d = d.plus(options.weeks * 7);
    if (options.days != null) d = d.plus(options.days);

    return d;
  }
  let d = date;

  if (options.years != null) d = d.add({ months: options.years * 12 });
  if (options.months != null) d = d.add({ months: options.months });
  if (options.weeks != null) d = d.add({ days: options.weeks * 7 });
  if (options.days != null) d = d.add({ days: options.days });

  return d;
}

export function change(
  date: Temporal.PlainDate,
  options: { year?: number; month?: number; day?: number },
): Temporal.PlainDate;
export function change(
  date: RubyDate,
  options: { year?: number; month?: number; day?: number },
): RubyDate;
export function change(
  date: Temporal.PlainDate | RubyDate,
  options: { year?: number; month?: number; day?: number },
): Temporal.PlainDate | RubyDate;
export function change(
  date: Temporal.PlainDate | RubyDate,
  options: { year?: number; month?: number; day?: number },
): Temporal.PlainDate | RubyDate {
  if (date instanceof RubyDate) {
    return new RubyDate(
      "year" in options ? options.year! : date.year,
      "month" in options ? options.month! : date.month,
      "day" in options ? options.day! : date.day,
    );
  }
  return new Temporal.PlainDate(
    "year" in options ? options.year! : date.year,
    "month" in options ? options.month! : date.month,
    "day" in options ? options.day! : date.day,
  );
}

export function compareWithCoercion(
  date: RubyDate | Temporal.PlainDate,
  other: unknown,
): number | null {
  if (
    other instanceof RubyTime ||
    other instanceof TimeWithZone ||
    // boundary: a JS `Date` and a `Temporal.Instant` are trails' other `Time` seats.
    other instanceof Date ||
    other instanceof Temporal.Instant
  ) {
    return (date instanceof RubyDate ? date : new RubyDate(date)).toDatetime().cmp(other);
  } else {
    return compareWithoutCoercion(date, other);
  }
}

const dateCmp = RubyDate.prototype.cmp;

export function compareWithoutCoercion(
  date: RubyDate | Temporal.PlainDate,
  other: unknown,
): number | null {
  return dateCmp.call(date instanceof RubyDate ? date : new RubyDate(date), other);
}

declare module "@blazetrails/date" {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface Date extends Included<typeof DateAndTimeCalculations> {}
  namespace Date {
    export const DAYS_INTO_WEEK: Record<string, number>;
    export function yesterday(): RubyDate;
    export function tomorrow(): RubyDate;
    export function current(): RubyDate;
    export function beginningOfWeek(): string;
    export function setBeginningOfWeek(weekStart: string): void;
  }
  interface Date {
    change(options: { year?: number; month?: number; day?: number }): Date;
    advance(options: { years?: number; months?: number; weeks?: number; days?: number }): Date;
    beginningOfDay(): TimeWithZone | RubyTime | DateTime;
    midnight(): TimeWithZone | RubyTime | DateTime;
    endOfDay(): TimeWithZone | RubyTime | DateTime;
    ago(seconds: number): TimeWithZone | RubyTime | DateTime;
    since(seconds: number): TimeWithZone | RubyTime | DateTime;
    in(seconds: number): TimeWithZone | RubyTime | DateTime;
    middleOfDay(): TimeWithZone | RubyTime | DateTime;
    midday(): TimeWithZone | RubyTime | DateTime;
    noon(): TimeWithZone | RubyTime | DateTime;
    atMidday(): TimeWithZone | RubyTime | DateTime;
    atNoon(): TimeWithZone | RubyTime | DateTime;
    atMiddleOfDay(): TimeWithZone | RubyTime | DateTime;
    plus(other: Duration): Date | TimeWithZone | RubyTime;
    minus(other: Duration): Date | TimeWithZone | RubyTime;
    plusWithDuration(other: Duration | number): Date | TimeWithZone | RubyTime;
    plusWithoutDuration(other: number): Date;
    minusWithDuration(other: Duration | number | Date): Date | TimeWithZone | RubyTime | Rational;
    minusWithoutDuration(other: number | Date): Date | Rational;
    compareWithCoercion(other: unknown): number | null;
    compareWithoutCoercion(other: unknown): number | null;
  }
}

Object.assign(RubyDate, { yesterday, tomorrow, current, beginningOfWeek, setBeginningOfWeek });

Object.assign(TEMPORAL_METHOD_TABLE["Temporal.PlainDate"], { change });

for (const [name, value] of Object.entries({
  advance(
    this: RubyDate,
    options: { years?: number; months?: number; weeks?: number; days?: number },
  ): RubyDate {
    return advance(this, options);
  },
  beginningOfDay(this: RubyDate): TimeWithZone | RubyTime {
    return beginningOfDay(this.toDate());
  },
  midnight(this: RubyDate): TimeWithZone | RubyTime {
    return midnight(this.toDate());
  },
  endOfDay(this: RubyDate): TimeWithZone | RubyTime {
    return endOfDay(this.toDate());
  },
  ago(this: RubyDate, seconds: number): TimeWithZone | RubyTime {
    return ago(this.toDate(), seconds);
  },
  since(this: RubyDate, seconds: number): TimeWithZone | RubyTime {
    return since(this.toDate(), seconds);
  },
  middleOfDay(this: RubyDate): TimeWithZone | RubyTime {
    return middleOfDay(this.toDate());
  },
  compareWithoutCoercion(this: RubyDate, other: unknown): number | null {
    return compareWithoutCoercion(this, other);
  },
  compareWithCoercion(this: RubyDate, other: unknown): number | null {
    return compareWithCoercion(this, other);
  },
  plusWithDuration(this: RubyDate, other: Duration | number): RubyDate | TimeWithZone | RubyTime {
    if (other instanceof Duration) {
      return other.since(this);
    } else {
      return this.plusWithoutDuration(other);
    }
  },
  minusWithDuration(
    this: RubyDate,
    other: Duration | number | RubyDate,
  ): RubyDate | TimeWithZone | RubyTime | Rational {
    if (other instanceof Duration) {
      return this.plusWithDuration(other.negate());
    } else {
      return this.minusWithoutDuration(other);
    }
  },
})) {
  Object.defineProperty(RubyDate.prototype, name, { value, writable: true, configurable: true });
}

for (const [alias, name] of [
  ["in", "since"],
  ["midday", "middleOfDay"],
  ["noon", "middleOfDay"],
  ["atMidday", "middleOfDay"],
  ["atNoon", "middleOfDay"],
  ["atMiddleOfDay", "middleOfDay"],
  ["plusWithoutDuration", "plus"],
  ["plus", "plusWithDuration"],
  ["minusWithoutDuration", "minus"],
  ["minus", "minusWithDuration"],
  ["cmp", "compareWithCoercion"],
] as const) {
  Object.defineProperty(RubyDate.prototype, alias, {
    value: Reflect.get(RubyDate.prototype, name),
    writable: true,
    configurable: true,
  });
}

Object.defineProperty(RubyDate.prototype, "change", {
  value: function (
    this: RubyDate,
    options: { year?: number; month?: number; day?: number },
  ): RubyDate {
    return change(this, options);
  },
  writable: true,
  configurable: true,
});
rbClearMethodCache();
