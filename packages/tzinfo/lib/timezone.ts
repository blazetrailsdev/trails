import { DateTime, Time } from "@blazetrails/date";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { uniq } from "@blazetrails/ruby-compat/array";
import { Comparable, cmp } from "@blazetrails/ruby-compat/comparable";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { Set as RbSet } from "@blazetrails/ruby-compat/set";
import type { Rational } from "@blazetrails/ruby-compat/rational";
import { rbHash } from "@blazetrails/ruby-compat/rb-hash";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { TopLevel, rbModName } from "@blazetrails/ruby-compat/object";
import { Country } from "./country.js";
import { DataSource } from "./data-source.js";
import { TimezoneOffset } from "./timezone-offset.js";
import { TimezonePeriod } from "./timezone-period.js";
import type { TimezoneProxy } from "./timezone-proxy.js";
import { TimezoneTransition } from "./timezone-transition.js";
import type { DateTimeWithOffset } from "./datetime-with-offset.js";
import type { TimeWithOffset } from "./time-with-offset.js";
import { Timestamp } from "./timestamp.js";
import { TimestampWithOffset } from "./timestamp-with-offset.js";

export class AmbiguousTime extends StandardError {}

export class PeriodNotFound extends StandardError {}

export class InvalidTimezoneIdentifier extends StandardError {}

export class UnknownTimezone extends StandardError {}

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `include Comparable`; the class/interface merge is how the mixin surfaces on the type side. */
export interface Timezone extends Included<typeof Comparable> {}

export class Timezone {
  /** @internal */
  private static _defaultDst: boolean | null = null;

  static set defaultDst(value: unknown) {
    Timezone._defaultDst = value == null ? null : value !== false;
  }

  static get defaultDst(): boolean | null {
    return Timezone._defaultDst;
  }

  static get(identifier: string | Uint8Array): Timezone {
    return this.dataSource().getTimezoneInfo(identifier).createTimezone();
  }

  static getProxy(identifier: string): TimezoneProxy {
    return new TopLevel.TZInfo!.TimezoneProxy(identifier);
  }

  static all(): Timezone[] {
    return this.getProxies(this.allIdentifiers());
  }

  static allIdentifiers(): readonly string[] {
    return this.dataSource().timezoneIdentifiers();
  }

  static allDataZones(): Timezone[] {
    return this.getProxies(this.allDataZoneIdentifiers());
  }

  static allDataZoneIdentifiers(): readonly string[] {
    return this.dataSource().dataTimezoneIdentifiers();
  }

  static allLinkedZones(): Timezone[] {
    return this.getProxies(this.allLinkedZoneIdentifiers());
  }

  static allLinkedZoneIdentifiers(): readonly string[] {
    return this.dataSource().linkedTimezoneIdentifiers();
  }

  static allCountryZones(): Timezone[] {
    return uniq(Country.all().flatMap((country) => country.zones()));
  }

  static allCountryZoneIdentifiers(): string[] {
    return [...new Set(Country.all().flatMap((country) => country.zoneIdentifiers()))];
  }

  /** @internal */
  private static getProxies(identifiers: readonly string[]): TimezoneProxy[] {
    return identifiers.map((identifier) => this.getProxy(identifier));
  }

  /** @internal */
  private static dataSource(): DataSource {
    return DataSource.get();
  }

  constructor() {}

  get identifier(): string {
    return this.raiseUnknownTimezone();
  }

  // eslint-disable-next-line unused-imports/no-unused-vars
  periodFor(time: Time | DateTime | Timestamp): TimezonePeriod {
    this.raiseUnknownTimezone();
  }

  // eslint-disable-next-line unused-imports/no-unused-vars
  periodsForLocal(localTime: Time | DateTime | Timestamp): TimezonePeriod[] {
    this.raiseUnknownTimezone();
  }

  transitionsUpTo(
    to: Time | DateTime | Timestamp,
    // eslint-disable-next-line unused-imports/no-unused-vars
    from: Time | DateTime | Timestamp | null = null,
  ): TimezoneTransition[] {
    this.raiseUnknownTimezone();
  }

  canonicalZone(): Timezone {
    this.raiseUnknownTimezone();
  }

  get name(): string {
    return this.identifier;
  }

  toString(): string {
    return this.friendlyIdentifier();
  }

  friendlyIdentifier(skipFirstPart = false): string {
    const id = this.identifier;
    const parts = id.split("/");
    if (parts.length === 0) return this.identifier;
    if (parts.length === 1) return parts[0];

    const prefix = skipFirstPart ? "" : `${parts[0]} - `;
    const rest = parts.slice(1).map((part) => {
      part = part.replace(/_/g, " ");
      if (/[a-z]/.test(part)) {
        part = part.replace(/([^M][a-z])([A-Z])/g, "$1 $2");
        part = part.replace(/([M][a-bd-z])([A-Z])/g, "$1 $2");
        part = part.replace(/([A-Z])([A-Z])/g, "$1'$2");
      }
      return part;
    });
    return `${prefix}${rest.reverse().join(", ")}`;
  }

  inspect(): string {
    return `#<${rbModName(this.constructor)}: ${this.identifier}>`;
  }

  abbreviation(time: Time | DateTime | Timestamp = Time.now()): string {
    return this.periodFor(time).abbreviation;
  }

  abbr(time: Time | DateTime | Timestamp = Time.now()): string {
    return this.abbreviation(time);
  }

  isDst(time: Time | DateTime | Timestamp = Time.now()): boolean {
    return this.periodFor(time).isDst();
  }

  baseUtcOffset(time: Time | DateTime | Timestamp = Time.now()): number {
    return this.periodFor(time).baseUtcOffset;
  }

  observedUtcOffset(time: Time | DateTime | Timestamp = Time.now()): number {
    return this.periodFor(time).observedUtcOffset;
  }

  utcOffset(time: Time | DateTime | Timestamp = Time.now()): number {
    return this.observedUtcOffset(time);
  }

  compareTo(tz: unknown): number | null {
    if (!(tz instanceof Timezone)) return null;
    return cmp(this.identifier, tz.identifier);
  }

  eql(tz: unknown): boolean {
    return this.equals(tz);
  }

  hash(): number {
    return rbHash(this.identifier);
  }

  matchOperator(regexp: RegExp): number | null {
    const index = this.identifier.search(regexp);
    return index === -1 ? null : index;
  }

  localTime(
    year: number,
    month = 1,
    day = 1,
    hour = 0,
    minute = 0,
    second = 0,
    subSecond: number | Rational = 0,
    dst: boolean | null = Timezone.defaultDst,
    block?: (periods: TimezonePeriod[]) => TimezonePeriod | TimezonePeriod[] | null,
  ): TimeWithOffset {
    return this.localTimestamp(
      year,
      month,
      day,
      hour,
      minute,
      second,
      subSecond,
      dst,
      block,
    ).toTime() as TimeWithOffset;
  }

  localDatetime(
    year: number,
    month = 1,
    day = 1,
    hour = 0,
    minute = 0,
    second = 0,
    subSecond: number | Rational = 0,
    dst: boolean | null = Timezone.defaultDst,
    block?: (periods: TimezonePeriod[]) => TimezonePeriod | TimezonePeriod[] | null,
  ): DateTimeWithOffset {
    return this.localTimestamp(
      year,
      month,
      day,
      hour,
      minute,
      second,
      subSecond,
      dst,
      block,
    ).toDatetime() as DateTimeWithOffset;
  }

  localTimestamp(
    year: number,
    month = 1,
    day = 1,
    hour = 0,
    minute = 0,
    second = 0,
    subSecond: number | Rational = 0,
    dst: boolean | null = Timezone.defaultDst,
    block?: (periods: TimezonePeriod[]) => TimezonePeriod | TimezonePeriod[] | null,
  ): TimestampWithOffset {
    const ts = Timestamp.create(year, month, day, hour, minute, second, subSecond);
    const timezoneOffset = this.periodForLocal(ts, dst, block).offset;
    const utcOffset = timezoneOffset.observedUtcOffset;
    return new TimestampWithOffset(ts.value - utcOffset, subSecond, utcOffset).setTimezoneOffset(
      timezoneOffset,
    );
  }

  offsetsUpTo(
    to: Time | DateTime | Timestamp,
    from: Time | DateTime | Timestamp | null = null,
  ): TimezoneOffset[] {
    if (to == null) throw new ArgumentError("to must be specified");

    const toTimestamp = Timestamp.for(to) as Timestamp;
    const fromTimestamp = from != null ? (Timestamp.for(from) as Timestamp) : from;
    const transitions = this.transitionsUpTo(toTimestamp, fromTimestamp);

    if (transitions.length === 0) {
      let period: TimezonePeriod;
      if (fromTimestamp != null) {
        period = this.periodFor(fromTimestamp);
      } else {
        period = this.periodFor(toTimestamp.addAndSetUtcOffset(-3600, "utc"));
      }

      return [period.offset];
    } else {
      const result = new RbSet<TimezoneOffset>();

      const first = transitions[0];
      if (!(fromTimestamp != null && rbEqual(first.at(), fromTimestamp))) {
        result.add(first.previousOffset);
      }

      for (const t of transitions) {
        result.add(t.offset);
      }

      return [...result];
    }
  }

  get canonicalIdentifier(): string {
    return this.canonicalZone().identifier;
  }

  periodForUtc(utcTime: Time | DateTime | Timestamp): TimezonePeriod {
    if (utcTime == null) throw new ArgumentError("utc_time must be specified");
    return this.periodFor(Timestamp.for(utcTime, "treatAsUtc"));
  }

  periodForLocal(
    localTime: Time | DateTime | Timestamp,
    dst: boolean | null = Timezone.defaultDst,
    block?: (periods: TimezonePeriod[]) => TimezonePeriod | TimezonePeriod[] | null,
  ): TimezonePeriod {
    if (localTime == null) throw new ArgumentError("local_time must be specified");
    localTime = Timestamp.for(localTime, "ignore");
    let results: TimezonePeriod | TimezonePeriod[] | null = this.periodsForLocal(localTime);

    if (results.length === 0) {
      throw new PeriodNotFound(
        `${localTime.strftime("%Y-%m-%d %H:%M:%S")} is an invalid local time.`,
      );
    } else if (results.length < 2) {
      return results[0];
    } else {
      if (dst != null) {
        const matches = results.filter((period) => period.isDst() === dst);
        if (matches.length !== 0) results = matches;
      }

      if (results.length < 2) {
        return results[0];
      } else {
        if (block) results = block(results);

        if (results instanceof TimezonePeriod) {
          return results;
        } else if (results != null && results.length === 1) {
          return results[0];
        } else {
          throw new AmbiguousTime(
            `${localTime.strftime("%Y-%m-%d %H:%M:%S")} is an ambiguous local time.`,
          );
        }
      }
    }
  }

  now(): TimeWithOffset {
    return this.toLocal(Time.now());
  }

  currentPeriod(): TimezonePeriod {
    return this.periodFor(Time.now());
  }

  currentTimeAndPeriod(): [TimeWithOffset, TimezonePeriod] {
    let period: TimezonePeriod | null = null;

    const localTime = Timestamp.for(Time.now(), (ts) => {
      period = this.periodFor(ts);
      return TimestampWithOffset.setTimezoneOffset(ts, period.offset);
    }) as TimeWithOffset;

    return [localTime, period!];
  }

  currentPeriodAndTime(): [TimeWithOffset, TimezonePeriod] {
    return this.currentTimeAndPeriod();
  }

  strftime(format: string, time: Time | DateTime | Timestamp = Time.now()): string {
    return this.toLocal(time).strftime(format);
  }

  toLocal(time: Time): TimeWithOffset;
  toLocal(time: DateTime): DateTimeWithOffset;
  toLocal(time: Timestamp): TimestampWithOffset;
  toLocal(
    time: Time | DateTime | Timestamp,
  ): TimeWithOffset | DateTimeWithOffset | TimestampWithOffset;
  toLocal(
    time: Time | DateTime | Timestamp,
  ): TimeWithOffset | DateTimeWithOffset | TimestampWithOffset {
    if (time == null || (time as unknown) === false) {
      throw new ArgumentError("time must be specified");
    }

    return Timestamp.for(time, (ts) =>
      TimestampWithOffset.setTimezoneOffset(ts, this.periodFor(ts).offset),
    ) as TimeWithOffset | DateTimeWithOffset | TimestampWithOffset;
  }

  utcToLocal(utcTime: Time): TimeWithOffset;
  utcToLocal(utcTime: DateTime): DateTimeWithOffset;
  utcToLocal(utcTime: Timestamp): TimestampWithOffset;
  utcToLocal(
    utcTime: Time | DateTime | Timestamp,
  ): TimeWithOffset | DateTimeWithOffset | TimestampWithOffset;
  utcToLocal(
    utcTime: Time | DateTime | Timestamp,
  ): TimeWithOffset | DateTimeWithOffset | TimestampWithOffset {
    if (utcTime == null || (utcTime as unknown) === false) {
      throw new ArgumentError("utc_time must be specified");
    }

    return Timestamp.for(utcTime, "treatAsUtc", (ts) => this.toLocal(ts)) as
      TimeWithOffset | DateTimeWithOffset | TimestampWithOffset;
  }

  localToUtc(
    localTime: Time,
    dst?: boolean | null,
    block?: (periods: TimezonePeriod[]) => TimezonePeriod | TimezonePeriod[] | null,
  ): Time;
  localToUtc(
    localTime: DateTime,
    dst?: boolean | null,
    block?: (periods: TimezonePeriod[]) => TimezonePeriod | TimezonePeriod[] | null,
  ): DateTime;
  localToUtc(
    localTime: Timestamp,
    dst?: boolean | null,
    block?: (periods: TimezonePeriod[]) => TimezonePeriod | TimezonePeriod[] | null,
  ): Timestamp;
  localToUtc(
    localTime: unknown,
    dst?: boolean | null,
    block?: (periods: TimezonePeriod[]) => TimezonePeriod | TimezonePeriod[] | null,
  ): Time | DateTime | Timestamp;
  localToUtc(
    localTime: unknown,
    dst: boolean | null = Timezone.defaultDst,
    block?: (periods: TimezonePeriod[]) => TimezonePeriod | TimezonePeriod[] | null,
  ): Time | DateTime | Timestamp {
    if (localTime == null || localTime === false) {
      throw new ArgumentError("local_time must be specified");
    }

    return Timestamp.for(localTime, "ignore", (ts) => {
      const period = block
        ? this.periodForLocal(ts, dst, (periods) => block(periods))
        : this.periodForLocal(ts, dst);

      return ts.addAndSetUtcOffset(-period.observedUtcOffset, "utc");
    });
  }

  _dump(_limit: number): string {
    return this.identifier;
  }

  /** @missingRailsName data — PERMANENT */
  static _load(data: string | typeof String.prototype): Timezone {
    return Timezone.get(data.valueOf());
  }

  /** @internal */
  private raiseUnknownTimezone(): never {
    throw new UnknownTimezone(
      "TZInfo::Timezone should not be constructed directly (use TZInfo::Timezone.get instead)",
    );
  }
}

include(Timezone, Comparable);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => AmbiguousTime, null, "TZInfo::AmbiguousTime"],
  [() => InvalidTimezoneIdentifier, null, "TZInfo::InvalidTimezoneIdentifier"],
  [() => PeriodNotFound, null, "TZInfo::PeriodNotFound"],
  [() => Timezone, null, "TZInfo::Timezone"],
  [() => UnknownTimezone, null, "TZInfo::UnknownTimezone"],
]);
