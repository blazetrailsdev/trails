import { TimeZone } from "./values/time-zone.js";
import { PeriodNotFound, Timezone, TimezonePeriod } from "@blazetrails/tzinfo";
import {
  greaterThan,
  greaterThanOrEqual,
  lessThan,
  lessThanOrEqual,
  Comparable,
} from "@blazetrails/ruby-compat/comparable";
import { PROTOCOL_PROBES } from "@blazetrails/ruby-compat/method-missing-proxy";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { basicObjRespondTo, rbObjRespondTo, rbObjClassname } from "@blazetrails/ruby-compat/object";
import { Range } from "@blazetrails/ruby-compat/range";
import { actsLike } from "./core-ext/object/acts-like.js";
import { Duration } from "./duration.js";
import { currentTime } from "./time-travel.js";
import { zone as timeZone, findZone } from "./time-zone-config.js";
import { DateTime } from "@blazetrails/date";
import { YAML } from "@blazetrails/ruby-compat/yaml";
import { instantFrom } from "./temporal.js";
import { Time } from "@blazetrails/date";
import { include, rbDefineAllocFunc, type Included } from "@blazetrails/ruby-compat/include";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { Rational, rational } from "@blazetrails/ruby-compat/rational";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { rbHash } from "@blazetrails/ruby-compat/rb-hash";
import { ArgumentError } from "./hash-utils.js";
import { Encoding } from "./json/encoding.js";
import { DATE_FORMATS } from "./core-ext/time/conversions.js";
import type { ChangeOptions as TimeChangeOptions } from "./core-ext/time/calculations.js";
import { advance as timeAdvance } from "./time-ext.js";
import {
  since as datetimeSince,
  subsec,
  utc as datetimeUtc,
} from "./core-ext/date-time/calculations.js";
import { deprecator } from "./deprecator.js";
import { ActiveSupport } from "./namespaces.js";
import { inTimeZone, type DateOrTime } from "./core-ext/date-and-time/zones.js";
import {
  preserveTimezone,
  utcToLocalReturnsUtcOffsetTimes,
} from "./core-ext/date-and-time/compatibility.js";

export interface ChangeOptions extends TimeChangeOptions {
  zone?: unknown;
}

export interface AdvanceOptions {
  years?: number;
  months?: number;
  weeks?: number;
  days?: number;
  hours?: number;
  minutes?: number;
  seconds?: number;
}

const SHORT_MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const SHORT_DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function daysInMonth(year: number, month: number): number {
  // boundary: classic JS days-in-month trick (day 0 of next month).
  return new Date(year, month, 0).getDate();
}

const PRECISIONS: Record<number, string> = { 0: "%FT%T" };

function signOf(diff: bigint): number {
  return diff < 0n ? -1 : diff > 0n ? 1 : 0;
}

const SECONDS_PER_DAY = 86400;

type TimeLike = Time | DateTime;

type TemporalTime =
  | Temporal.Instant
  | Temporal.PlainDateTime
  | Temporal.PlainDate
  | Temporal.ZonedDateTime;

/** @noRailsEquivalent PERMANENT */
function _timeFromTemporal(time: TimeLike | TemporalTime): TimeLike {
  if (time instanceof Temporal.Instant) {
    return Time.at(new Rational(time.epochNanoseconds, 1_000_000_000n), { in: "UTC" });
  }
  if (time instanceof Temporal.PlainDate) return new DateTime(time.toPlainDateTime());
  if (time instanceof Temporal.PlainDateTime) return new DateTime(time);
  if (time instanceof Temporal.ZonedDateTime) return new DateTime(time.toPlainDateTime());
  return time;
}

/* eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging, @typescript-eslint/no-empty-object-type -- Ruby `include Comparable`; the class/interface merge is how the mixin surfaces on the type side. */
export interface TimeWithZone extends Included<typeof Comparable> {}

/* eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- see the interface above. */
export class TimeWithZone {
  private _utc!: Time | null;
  private _time!: TimeLike | null;
  private _toDatetime: DateTime | null = null;
  private _timeZone!: TimeZone | Timezone;
  private _period?: TimezonePeriod;
  private _toTimeWithTimezone?: Time;
  private _toTimeWithInstanceOffset?: Time;
  private _toTimeWithSystemOffset?: Time;

  constructor(
    utcTime: TimeLike | TemporalTime | null,
    timeZone: TimeZone | Timezone,
    localTime: TimeLike | TemporalTime | null = null,
    period: TimezonePeriod | null = null,
  ) {
    this._utc = utcTime
      ? this._transferTimeValuesToUtcConstructor(_timeFromTemporal(utcTime))
      : null;
    this._timeZone = timeZone;
    this._time = localTime && _timeFromTemporal(localTime);
    this._period = this._utc
      ? (period ?? undefined)
      : this._getPeriodAndEnsureValidLocalTime(period);
  }

  private get _zoned(): Temporal.ZonedDateTime {
    return this.localtime(this.utcOffset).toZonedDateTime();
  }

  private get _epochMs(): number {
    return this._zoned.epochMilliseconds;
  }

  private get _utcPlain(): Temporal.PlainDateTime {
    return this.utc().toZonedDateTime().toPlainDateTime();
  }

  isRespondTo(sym: string, includePriv: boolean = false): boolean {
    if (sym === "toStr") return false;
    return basicObjRespondTo(this, sym);
  }

  respondToMissing(sym: string, includePriv: boolean): boolean {
    return rbObjRespondTo(this.time, sym);
  }

  methodMissing(method: string, ...args: unknown[]): unknown {
    const time = this.time as unknown as Record<string, unknown>;
    try {
      if (typeof time[method] !== "function") {
        throw new NoMethodError(
          `undefined method '${method}' for an instance of ${rbObjClassname(time)}`,
        );
      }
      return this._wrapWithTimeZone(
        (time[method] as (...a: unknown[]) => unknown).apply(time, args),
      );
    } catch (e) {
      if (e instanceof Error && e.name === "NoMethodError") {
        e.message = e.message
          .replace(String(this.time), this.inspect())
          .replace("Time", "ActiveSupport::TimeWithZone");
      }
      throw e;
    }
  }

  private _incorporateUtcOffset(time: Time, offset: number): Time;
  private _incorporateUtcOffset(time: TimeLike, offset: number): TimeLike;
  private _incorporateUtcOffset(time: TimeLike, offset: number): TimeLike {
    if (time instanceof DateTime) {
      return time.plus(rational(offset, SECONDS_PER_DAY));
    }
    return time.plus(offset);
  }

  /** @missingRailsName time — PERMANENT */
  private _getPeriodAndEnsureValidLocalTime(period: TimezonePeriod | null): TimezonePeriod {
    if (!(this._time instanceof Time) || !this._time.isUtc()) {
      this._time = this._transferTimeValuesToUtcConstructor(this._time!);
    }
    for (;;) {
      try {
        return period ?? this._timeZone.periodForLocal(this._time);
      } catch (e) {
        if (!(e instanceof PeriodNotFound)) throw e;
        this._time = this._incorporateUtcOffset(this._time, 3600);
      }
    }
  }

  private _transferTimeValuesToUtcConstructor(time: Time | DateTime): Time {
    if (time instanceof Time && time.constructor === Time && time.isUtc()) return time;
    return Time.utc(
      Number(time.year),
      time.month,
      time.day,
      time.hour,
      time.min,
      rational(time.sec, 1).add(time instanceof DateTime ? subsec(time) : time.subsec),
    );
  }

  private _wrapWithTimeZone(time: unknown): unknown {
    if (actsLike.call(time, "time")) {
      const local = time as TimeLike;
      const periods = this.timeZone.periodsForLocal(
        this._transferTimeValuesToUtcConstructor(local),
      );
      const period = this.period;
      const matched = periods.some(
        (p) =>
          p.abbreviation === period.abbreviation &&
          p.observedUtcOffset === period.observedUtcOffset &&
          p.isDst() === period.isDst(),
      );
      return new TimeWithZone(null, this.timeZone, local, matched ? period : null);
    } else if (time instanceof Range) {
      return new Range(this._wrapWithTimeZone(time.begin), this._wrapWithTimeZone(time.end));
    } else {
      return time;
    }
  }

  /** @missingRailsName utc — PERMANENT */
  get period(): TimezonePeriod {
    return (this._period ??= this._timeZone.periodForUtc(this._utc!));
  }

  get timeZone(): TimeZone | Timezone {
    return this._timeZone;
  }

  get time(): Time | DateTime {
    return (this._time ??= this._incorporateUtcOffset(this._utc!, this.utcOffset));
  }

  get zone(): string {
    return this.period.abbreviation;
  }

  get utcOffset(): number {
    return this.period.observedUtcOffset;
  }

  get gmtOffset(): number {
    return this.utcOffset;
  }

  get gmtoff(): number {
    return this.utcOffset;
  }

  dst(): boolean {
    return this.period.isDst();
  }

  isdst(): boolean {
    return this.dst();
  }

  isUtc(): boolean {
    return this.zone === "UTC" || this.zone === "UCT";
  }

  isGmt(): boolean {
    return this.isUtc();
  }

  private _local(): {
    year: number;
    month: number;
    day: number;
    hour: number;
    minute: number;
    second: number;
    millisecond: number;
    nsec: number;
  } {
    const time = this.time;
    const t = time instanceof DateTime ? this._transferTimeValuesToUtcConstructor(time) : time;
    return {
      year: t.year,
      month: t.mon,
      day: t.day,
      hour: t.hour,
      minute: t.min,
      second: t.sec,
      millisecond: Math.floor(t.nsec / 1_000_000),
      nsec: t.nsec,
    };
  }

  get year(): number {
    return this._local().year;
  }

  get mon(): number {
    return this._local().month;
  }

  get month(): number {
    return this._local().month;
  }

  get day(): number {
    return this._local().day;
  }

  get mday(): number {
    return this._local().day;
  }

  get hour(): number {
    return this._local().hour;
  }

  get min(): number {
    return this._local().minute;
  }

  get sec(): number {
    return this._local().second;
  }

  get msec(): number {
    return this._local().millisecond;
  }

  get usec(): number {
    return Math.floor(this._local().nsec / 1000);
  }

  get nsec(): number {
    return this._local().nsec;
  }

  get wday(): number {
    const l = this._local();
    // boundary: JS Date constructor for cheap weekday-of arithmetic.
    return new Date(l.year, l.month - 1, l.day).getDay();
  }

  get yday(): number {
    const l = this._local();
    // boundary: JS Date arithmetic for day-of-year span calculation.
    const jan1 = new Date(l.year, 0, 1);
    // boundary: JS Date arithmetic for day-of-year span calculation.
    const localDate = new Date(l.year, l.month - 1, l.day);
    return Math.floor((localDate.getTime() - jan1.getTime()) / 86400000) + 1;
  }

  utc(): Time {
    return (this._utc ??= this._incorporateUtcOffset(this._time!, -this.utcOffset) as Time);
  }

  getutc(): Time {
    return this.utc();
  }

  getgm(): Time {
    return this.utc();
  }

  gmtime(): Time {
    return this.utc();
  }

  comparableTime(): Time {
    return this.utc();
  }

  localtime(utcOffset: string | number | object | null = null): Time {
    return this.utc().getlocal(utcOffset);
  }

  getlocal(utcOffset: string | number | object | null = null): Time {
    return this.localtime(utcOffset);
  }

  toDate(): Temporal.PlainDate {
    return this._zoned.toPlainDate();
  }

  toTime(): Time {
    if (this.preserveTimezone() === ":zone") {
      return (this._toTimeWithTimezone ??= this.getlocal(this.timeZone));
    } else if (this.preserveTimezone()) {
      return (this._toTimeWithInstanceOffset ??= this.getlocal(this.utcOffset));
    } else {
      return (this._toTimeWithSystemOffset ??= this.getlocal());
    }
  }

  toA(): [
    number,
    number,
    number,
    number,
    number,
    number | bigint,
    number,
    number,
    boolean,
    string,
  ] {
    const time = this.time;
    return [
      time.sec,
      time.min,
      time.hour,
      time.day,
      time.mon,
      time.year,
      time.wday,
      time.yday,
      this.dst(),
      this.zone,
    ];
  }

  toI(): number {
    return Math.floor(this._epochMs / 1000);
  }

  tvSec(): number {
    return this.toI();
  }

  toF(): number {
    return this._epochMs / 1000;
  }

  toR(): Rational {
    return this.utc().toR();
  }

  inTimeZone(newZone: TimeZone | string): TimeWithZone;
  inTimeZone(newZone?: unknown): TimeWithZone | Time;
  inTimeZone(newZone: unknown = timeZone()): TimeWithZone | Time {
    if (rbEqual(this._timeZone, newZone)) return this;
    return this.utc().inTimeZone(newZone);
  }

  formattedOffset(colon = true, alternateUtcString?: string): string {
    if (this.isUtc() && alternateUtcString !== undefined) {
      return alternateUtcString;
    }
    return TimeZone.secondsToUtcOffset(this.utcOffset, colon);
  }

  toString(): string {
    return `${this.strftime("%Y-%m-%d %H:%M:%S")} ${this.formattedOffset(false, "UTC")}`;
  }

  inspect(): string {
    return `${this.time.strftime("%F %H:%M:%S.%9N")} ${this.zone} ${this.formattedOffset()}`;
  }

  strftime(format: string): string {
    format = format.replace(/((?:^|[^%])(?:%%)*)%Z/g, `$1${this.zone}`);
    return this.getlocal(this.utcOffset).strftime(format);
  }

  xmlschema(fractionDigits = 0): string {
    PRECISIONS[fractionDigits] ??= `%FT%T.%${fractionDigits}N`;
    return `${this.strftime(PRECISIONS[fractionDigits])}${this.formattedOffset(true, "Z")}`;
  }

  iso8601(fractionDigits = 0): string {
    return this.xmlschema(fractionDigits);
  }

  rfc3339(fractionDigits = 0): string {
    return this.xmlschema(fractionDigits);
  }

  rfc2822(): string {
    return this.toFs("rfc822");
  }

  rfc822(): string {
    return this.rfc2822();
  }

  httpdate(): string {
    const u = this._utcPlain;
    return (
      `${SHORT_DAY_NAMES[u.dayOfWeek % 7]}, ${pad2(u.day)} ` +
      `${SHORT_MONTH_NAMES[u.month - 1]} ${u.year} ` +
      `${pad2(u.hour)}:${pad2(u.minute)}:${pad2(u.second)} GMT`
    );
  }

  toFs(format: string = "default"): string {
    if (format === "db") {
      return this.utc().toFs(format);
    } else {
      const formatter = DATE_FORMATS[format];
      if (formatter != null) {
        return typeof formatter === "function" ? String(formatter(this)) : this.strftime(formatter);
      } else {
        return this.toString();
      }
    }
  }

  toFormattedS(format?: string): string {
    return this.toFs(format);
  }

  asJson(): string {
    if (Encoding.useStandardJsonTimeFormat) {
      return this.xmlschema(Encoding.timePrecision);
    }
    return `${this.strftime("%Y/%m/%d %H:%M:%S")} ${this.formattedOffset(false)}`;
  }

  /** @noRailsEquivalent PERMANENT */
  toJSON(): string {
    return this.asJson();
  }

  /** @inventedArm assign — PERMANENT */
  initWith(coder: YAML.Coder): void {
    Object.assign(
      this,
      new TimeWithZone(
        coder["utc"] as TimeLike | null,
        coder["zone"] as TimeZone | Timezone,
        coder["time"] as TimeLike | null,
      ),
    );
  }

  encodeWith(coder: YAML.Coder): void {
    coder.setMap({ utc: this.utc(), zone: this.timeZone, time: this.time });
  }

  plus(other: number | Duration | TimeWithZone | Time): TimeWithZone {
    if (this.durationOfVariableLength(other)) {
      return this.methodMissing("plus", other) as TimeWithZone;
    } else {
      let result: unknown;
      try {
        result = this.utc().plus(other as number);
      } catch (e) {
        if (!(e instanceof TypeError)) throw e;
        result = datetimeSince(this.utc().toDatetime(), other as { toR(): Rational });
        deprecator().warn(
          `Adding an instance of ${rbObjClassname(other)} to an instance of ${rbObjClassname(this)} is deprecated. This behavior will raise ` +
            "a `TypeError` in Rails 8.1.",
        );
        inTimeZone.call(result as DateOrTime, this.timeZone);
      }
      return inTimeZone.call(result as DateOrTime, this.timeZone) as TimeWithZone;
    }
  }

  minus(interval: number | Duration): TimeWithZone;
  minus(other: TimeWithZone | Time | DateTime): number;
  minus(other: number | Duration | TimeWithZone | Time | DateTime): TimeWithZone | number {
    if (actsLike.call(other, "time")) {
      return this.getutc().minus((other as TimeWithZone | Time | DateTime).getutc()) as number;
    } else if (this.durationOfVariableLength(other)) {
      return this.methodMissing("minus", other) as TimeWithZone;
    } else {
      const result = this.utc().minus(other as number);
      return inTimeZone.call(result as DateOrTime, this.timeZone) as TimeWithZone;
    }
  }

  since(other: Parameters<TimeWithZone["plus"]>[0]): TimeWithZone {
    return this.plus(other);
  }

  ago(other: number | Duration): TimeWithZone {
    return this.since(other instanceof Duration ? other.negate() : -other);
  }

  in(other: Parameters<TimeWithZone["plus"]>[0]): TimeWithZone {
    return this.plus(other);
  }

  advance(options: AdvanceOptions): TimeWithZone {
    if ([options.years, options.weeks, options.months, options.days].some((v) => v != null)) {
      return this._wrapWithTimeZone(
        timeAdvance(this._transferTimeValuesToUtcConstructor(this.time), options),
      ) as TimeWithZone;
    } else {
      return timeAdvance(this.utc(), options).inTimeZone(this.timeZone) as TimeWithZone;
    }
  }

  change(options: ChangeOptions): TimeWithZone {
    if (options.zone != null && options.zone !== false && options.offset != null) {
      throw new ArgumentError(
        `Can't change both :offset and :zone at the same time: ${rbInspect(options)}`,
      );
    }

    const time = this.time;
    const newTime = time.change(options);

    let newZone: TimeZone | Timezone | null | false = null;
    if (options.zone != null && options.zone !== false) {
      newZone = findZone(options.zone);
    } else if (options.offset != null) {
      newZone = findZone(newTime.utcOffset);
    }

    newZone ||= this.timeZone;
    const periods = newZone.periodsForLocal(newTime);
    const period = this.period;
    const included = periods.some(
      (p) =>
        p.abbreviation === period.abbreviation &&
        p.observedUtcOffset === period.observedUtcOffset &&
        p.isDst() === period.isDst(),
    );

    return new TimeWithZone(null, newZone, newTime, included ? period : null);
  }

  compareTo(other: unknown): number | null {
    if (other instanceof TimeWithZone) {
      return signOf(this._zoned.epochNanoseconds - other._zoned.epochNanoseconds);
    }
    if (other instanceof Temporal.Instant) {
      return signOf(this._zoned.epochNanoseconds - other.epochNanoseconds);
    }
    if (other instanceof Time) {
      return signOf(this._zoned.epochNanoseconds - other.toZonedDateTime().epochNanoseconds);
    }
    // boundary: a JS `Date` compares at its own millisecond granularity.
    if (other instanceof Date) {
      const thisMs = this._epochMs;
      const otherMs = other.getTime();
      if (thisMs < otherMs) return -1;
      if (thisMs > otherMs) return 1;
      return 0;
    }
    return null;
  }

  lessThanOrEqual = lessThanOrEqual;

  greaterThanOrEqual = greaterThanOrEqual;

  eql(other: unknown): boolean {
    if (other instanceof TimeWithZone) {
      return this._zoned.epochNanoseconds === other._zoned.epochNanoseconds;
    }
    // boundary: eql is duck-typed in Rails (any Time-like); accept Date.
    if (other instanceof Date) {
      return this._epochMs === other.getTime();
    }
    if (other instanceof Temporal.Instant) {
      return this._zoned.epochNanoseconds === other.epochNanoseconds;
    }
    if (other instanceof Time) {
      return this._zoned.epochNanoseconds === other.toZonedDateTime().epochNanoseconds;
    }
    return false;
  }

  hash(): number {
    return rbHash(this.utc());
  }

  isPast(): boolean {
    return this._epochMs < currentTime().getTime();
  }

  isFuture(): boolean {
    return this._epochMs > currentTime().getTime();
  }

  isToday(): boolean {
    const now = new TimeWithZone(instantFrom(currentTime()), this._timeZone);
    return this.year === now.year && this.month === now.month && this.day === now.day;
  }

  isTomorrow(): boolean {
    const now = new TimeWithZone(instantFrom(currentTime()), this._timeZone);
    const tomorrow = now.advance({ days: 1 });
    return (
      this.year === tomorrow.year && this.month === tomorrow.month && this.day === tomorrow.day
    );
  }

  isYesterday(): boolean {
    const now = new TimeWithZone(instantFrom(currentTime()), this._timeZone);
    const yesterday = now.advance({ days: -1 });
    return (
      this.year === yesterday.year && this.month === yesterday.month && this.day === yesterday.day
    );
  }

  isBefore = lessThan;

  isAfter = greaterThan;

  isPrevDay(): boolean {
    return this.isYesterday();
  }

  isNextDay(): boolean {
    return this.isTomorrow();
  }

  isSunday(): boolean {
    return this.wday === 0;
  }

  isMonday(): boolean {
    return this.wday === 1;
  }

  isTuesday(): boolean {
    return this.wday === 2;
  }

  isWednesday(): boolean {
    return this.wday === 3;
  }

  isThursday(): boolean {
    return this.wday === 4;
  }

  isFriday(): boolean {
    return this.wday === 5;
  }

  isSaturday(): boolean {
    return this.wday === 6;
  }

  beginningOfYear(): TimeWithZone {
    return this.change({ month: 1, day: 1, hour: 0, min: 0, sec: 0 });
  }

  beginningOfMonth(): TimeWithZone {
    return this.change({ day: 1, hour: 0, min: 0, sec: 0 });
  }

  beginningOfDay(): TimeWithZone {
    return this.change({ hour: 0, min: 0, sec: 0 });
  }

  middleOfDay(): TimeWithZone {
    return this.change({ hour: 12, min: 0, sec: 0 });
  }

  beginningOfHour(): TimeWithZone {
    return this.change({ min: 0, sec: 0 });
  }

  beginningOfMinute(): TimeWithZone {
    return this.change({ sec: 0 });
  }

  endOfYear(): TimeWithZone {
    return this.change({ month: 12, day: 31, hour: 23, min: 59, sec: 59, nsec: 999999999 });
  }

  endOfMonth(): TimeWithZone {
    const l = this._local();
    const lastDay = daysInMonth(l.year, l.month);
    return this.change({ day: lastDay, hour: 23, min: 59, sec: 59, nsec: 999999999 });
  }

  endOfDay(): TimeWithZone {
    return this.change({ hour: 23, min: 59, sec: 59, nsec: 999999999 });
  }

  endOfHour(): TimeWithZone {
    return this.change({ min: 59, sec: 59, nsec: 999999999 });
  }

  endOfMinute(): TimeWithZone {
    return this.change({ sec: 59, nsec: 999999999 });
  }

  secondsSinceMidnight(): number {
    const l = this._local();
    return l.hour * 3600 + l.minute * 60 + l.second;
  }

  round(precision = 1): TimeWithZone {
    if (!Number.isFinite(precision) || precision <= 0) {
      throw new RangeError(`precision must be a positive number, got ${precision}`);
    }
    const ms = this._epochMs;
    const precisionMs = precision * 1000;
    const rounded = Math.round(ms / precisionMs) * precisionMs;
    return new TimeWithZone(
      Temporal.Instant.fromEpochMilliseconds(Math.trunc(rounded)),
      this._timeZone,
    );
  }

  actsLikeTime(): boolean {
    return true;
  }

  isBlank(): boolean {
    return false;
  }

  isPresent(): boolean {
    return true;
  }

  freeze(): this {
    void this.period;
    this.utc();
    void this.time;
    this.toDatetime();
    this.toTime();
    return Object.freeze(this);
  }

  marshalDump(): [Time, string, Time | DateTime] {
    return [this.utc(), this.timeZone.name, this.time];
  }

  marshalLoad(variables: [Time, string, Time | DateTime]): void {
    const time = variables[2];
    Object.assign(
      this,
      new TimeWithZone(
        variables[0].utc(),
        findZone(variables[1]) as TimeZone,
        time instanceof DateTime ? datetimeUtc(time) : time.utc(),
      ),
    );
  }

  toDatetime(): DateTime {
    return (this._toDatetime ??= this.utc()
      .toDatetime()
      .newOffset(rational(this.utcOffset, 86_400)));
  }

  private durationOfVariableLength(obj: unknown): boolean {
    return obj instanceof Duration && obj.isVariable();
  }

  preserveTimezone(): boolean | string {
    return preserveTimezone();
  }

  utcToLocalReturnsUtcOffsetTimes(): boolean {
    return utcToLocalReturnsUtcOffsetTimes();
  }

  getTime(): number {
    return this._epochMs;
  }

  /** @noRailsEquivalent PERMANENT */
  valueOf(): number {
    return this._epochMs;
  }
}

include(TimeWithZone, Comparable);

Object.setPrototypeOf(
  TimeWithZone.prototype,
  new Proxy(Object.create(Object.getPrototypeOf(TimeWithZone.prototype) as object) as object, {
    get(target, prop, receiver: TimeWithZone) {
      if (Reflect.has(target, prop) || receiver === TimeWithZone.prototype) {
        return Reflect.get(target, prop, receiver);
      }
      if (typeof prop === "symbol" || PROTOCOL_PROBES.has(prop)) return undefined;
      return (...args: unknown[]) => receiver.methodMissing(prop, ...args);
    },
  }),
);

rbDefineAllocFunc(TimeWithZone, (klass) => Object.create(klass.prototype) as TimeWithZone);

YAML.loadTags["!ruby/object:ActiveSupport::TimeWithZone"] = "ActiveSupport::TimeWithZone";
YAML.dumpTags.set(TimeWithZone, "!ruby/object:ActiveSupport::TimeWithZone");

ActiveSupport.TimeWithZone = TimeWithZone;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => TimeWithZone, null, "ActiveSupport::TimeWithZone"]]);
