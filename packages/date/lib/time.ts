import type { Comparable } from "@blazetrails/ruby-compat/comparable";
import type { Included } from "@blazetrails/ruby-compat/include";
import { tzdataAbbreviation } from "./tzdata-abbreviations.js";
import { tzdataIsdst, tzdataOffsetInstant } from "./tzdata-isdst.js";
import { rbWarning } from "./rb-warning.js";
import { rbStrftime, rbStrftimeTimespec, type StrftimeVtm, type Timespec } from "./strftime.js";
import {
  ArgumentError,
  Date,
  DateTime,
  SEAT,
  cCivilToJd,
  dNewByFrags,
  dfLocalToUtc,
  decodeYear,
  jdLocalToUtc,
  of2str,
  SubMinuteOffsetZonedDateTime,
  timeToDf,
} from "./date.js";
import { Rational } from "@blazetrails/ruby-compat/rational";
import { FrozenError } from "@blazetrails/ruby-compat/frozen-error";
import {
  TEMPORAL_METHOD_TABLE,
  rbCTime,
  rbObjClass,
  rbObjInstanceVariables,
  rbObjIvarGet,
  rbObjIvarSet,
  rbObjRespondTo,
  rbCheckFuncall,
  rbObjClassname,
  TopLevel,
  rbModName,
} from "@blazetrails/ruby-compat/object";
import { cmp, rbCmpint } from "@blazetrails/ruby-compat/comparable";
import { isRubyTzUptodate, setRubyTzUptodate } from "@blazetrails/ruby-compat/process-adapter";
import { kernelInteger, rbCheckToInt } from "@blazetrails/ruby-compat/kernel-integer";
import { rbDefineAllocFunc, constSet } from "@blazetrails/ruby-compat/include";
import { rbHash } from "@blazetrails/ruby-compat/rb-hash";
import { rbBigNorm, rbIntegerTypeP } from "@blazetrails/ruby-compat/numeric";
import { stringInspect } from "@blazetrails/ruby-compat/string/inspect";

let localTimeZoneId: string | null = null;

function updateTz(): void {
  if (isRubyTzUptodate()) return;
  setRubyTzUptodate(true);
  localTimeZoneId = null;
}

/** @noRailsEquivalent PERMANENT */
export function nowTimeZoneId(): string {
  updateTz();
  return (localTimeZoneId ??= Temporal.Now.timeZoneId());
}

function systemEpochNs(): bigint {
  return BigInt(Math.round((performance.timeOrigin + performance.now()) * 1_000)) * 1_000n;
}

/** @noRailsEquivalent PERMANENT */
export function resetLocalTimeZoneId(timeZoneId: string | null = null): string | null {
  updateTz();
  const oldTimeZoneId = localTimeZoneId;
  localTimeZoneId = timeZoneId;
  return oldTimeZoneId;
}

function divmod(a: number, b: number): [number, number] {
  const q = Math.floor(a / b);
  return [q, a - q * b];
}

function isZoneIdentifier(zone: string): boolean {
  return !/^([+-]|[A-IK-Z]$)/.test(zone);
}

function utcOffsetArgument(zone: string | number | Rational | object): "UTC" | number {
  if (typeof zone === "object") zone = numExact(zone).toF();
  if (typeof zone === "number") {
    if (!Number.isFinite(zone) || Math.abs(zone) >= 86400) {
      throw new ArgumentError("utc_offset out of range");
    }
    return zone;
  }
  if (zone === "UTC" || zone === "Z") return "UTC";
  const offset = /^([+-])(\d{2})(?::(\d{2})(?::(\d{2}))?|(\d{2})(\d{2})?)?$/.exec(zone);
  if (offset) {
    const [, sign, hour, colonMin, colonSec, compactMin, compactSec] = offset;
    const min = colonMin ?? compactMin ?? "00";
    const sec = colonSec ?? compactSec ?? "00";
    if (Number(min) < 60) {
      const seconds = Number(hour) * 3600 + Number(min) * 60 + Number(sec);
      if (seconds >= 86400) throw new ArgumentError("utc_offset out of range");
      return sign === "-" ? -seconds : seconds;
    }
  }
  if (/^[A-IK-Y]$/.test(zone)) {
    const code = zone.charCodeAt(0);
    const hours = code <= 73 ? code - 64 : code <= 77 ? code - 65 : 77 - code;
    return hours * 3600;
  }
  throw new ArgumentError(
    `"+HH:MM", "-HH:MM", "UTC" or "A".."I","K".."Z" expected for utc_offset: ${zone}`,
  );
}

function zoneAbbreviation(zoned: Temporal.ZonedDateTime): string {
  const abbreviation = tzdataAbbreviation(
    zoned.timeZoneId,
    Math.floor(zoned.epochMilliseconds / 1000),
  );
  if (abbreviation !== undefined) return abbreviation;
  const offset = zoned.offset;
  return offset.endsWith(":00") ? offset.slice(0, 3) : offset.replace(":", "");
}

/**
 * `num_exact_check` (`vendor/ruby/v3.3.11/time.c:518-559`). A Float, primitive or
 * ruby-compat's boxed integral one, takes the default arm's `to_r` (`:532-549`).
 * `rb_rational_canonicalize` (`:529`, `:542`) is not called: every
 * caller does Rational arithmetic on the result, where `(3/1)` and `3` are the same
 * value. The `T_STRING` arm is `typeof v === "string"`, since a Ruby String is a JS
 * string primitive (docs/porting/strings.md § "Ruby Strings are JS string primitives").
 */
function numExactCheck(v: unknown): Rational | null {
  if (rbIntegerTypeP(v)) return new Rational(v, 1);
  if (v instanceof Rational) return v;
  if (v != null && typeof v !== "string") {
    let tmp = rbCheckFuncall(v, "toR");
    if (tmp !== undefined) {
      if (rbObjRespondTo(v, "toInt")) {
        if (rbIntegerTypeP(tmp)) {
          return new Rational(tmp, 1);
        } else if (tmp instanceof Rational) {
          return tmp;
        }
      }
    } else if ((tmp = rbCheckToInt(v)) != null) {
      return new Rational(tmp as number, 1);
    }
  }
  return null;
}

/** `num_exact_fail` (`vendor/ruby/v3.3.11/time.c:561-565`). */
function numExactFail(v: unknown): never {
  throw new TypeError(`can't convert ${rbObjClassname(v)} into an exact number`);
}

/** `num_exact` (`vendor/ruby/v3.3.11/time.c:567-573`). */
function numExact(v: unknown): Rational {
  const num = numExactCheck(v);
  if (num == null) numExactFail(v);
  return num;
}

/** `ndigits_denominator` (`vendor/ruby/v3.3.11/time.c:4504`). */
function ndigitsDenominator(ndigits: number): number | Rational {
  const nd = Math.trunc(ndigits);
  if (nd < 0) {
    throw new ArgumentError("negative ndigits given");
  }
  if (nd === 0) {
    return 1;
  }
  return new Rational(1, 10n ** BigInt(nd));
}

const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function obj2vint(obj: number | string): number {
  if (typeof obj !== "string") return Math.trunc(obj);
  return Number(kernelInteger(obj, 10));
}

function monthArg(obj: number | string): number {
  if (typeof obj === "string") {
    const index = months.indexOf(obj.trim().toLowerCase());
    if (index !== -1) return index + 1;
  }
  return obj2vint(obj);
}

function obj2ubits(obj: number, bits: number): number {
  const usableMask = (1 << bits) - 1;
  if ((obj & usableMask) !== obj) throw new ArgumentError("argument out of range");
  return obj;
}

const TIME_SCALE = 1_000_000_000;

/**
 * `usec2subsecx` (`vendor/ruby/v3.3.11/time.c:3077-3084`).
 *
 * @perf 15% — PERMANENT
 */
function usec2subsecx(obj: number | bigint | string | Rational): number | Rational {
  if (typeof obj === "string") obj = obj2vint(obj);

  if (typeof obj === "number" && Number.isInteger(obj)) return obj * (TIME_SCALE / 1_000_000);
  const ret = numExact(obj).mul(TIME_SCALE / 1_000_000);
  return ret.denominator === 1n ? Number(ret.numerator) : ret;
}

function validateVtmRange(mem: string, value: number, b: number, e: number): void {
  if (value < b || value > e) throw new ArgumentError(`${mem} out of range`);
}

function maybeTzobjP(obj: unknown): obj is object {
  if (obj == null) return false;
  if (typeof obj === "number" || typeof obj === "bigint") return false;
  if (typeof obj === "string") return false;
  return true;
}

function isTimeNewOptions(arg: unknown): arg is TimeNewOptions {
  return (
    typeof arg === "object" &&
    arg !== null &&
    [Object.prototype, null].includes(Object.getPrototypeOf(arg))
  );
}

/** @noRailsEquivalent PERMANENT */
export interface TimeAtOptions {
  in?: string | number | Timezone | object | null;
}

function getScale(unit: string): number {
  if (unit === "nanosecond" || unit === "nsec") {
    return 1_000_000_000;
  } else if (unit === "microsecond" || unit === "usec") {
    return 1_000_000;
  } else if (unit === "millisecond") {
    return 1_000;
  } else {
    throw new ArgumentError(`unexpected unit: ${unit}`);
  }
}

const TIME_NEW_DEFAULTS = [undefined, undefined, 1, 0, 0, 0, null];

function rest(str: string, ptr: number): string {
  return str.slice(ptr, ptr + 11);
}

function isDigit(ch: string | undefined): boolean {
  return ch !== undefined && ch >= "0" && ch <= "9";
}

function parseFixedDigits(str: string, ptr: number, n: number): number | null {
  for (let i = 0; i < n; i++) if (!isDigit(str[ptr + i])) return null;
  return Number(str.slice(ptr, ptr + n));
}

const TIME_SCALE_NUMDIGITS = 9;

function timeInitParse(
  str: string,
  precision: number,
): [number, number, number, number, number, number, number | Rational, string | null] {
  const end = str.length;
  let ptr = 0;
  const sign = str[ptr] === "-" || str[ptr] === "+" ? str[ptr++] : "";
  let digits = 0;
  while (isDigit(str[ptr + digits])) digits++;
  if (digits === 0) throw new ArgumentError(`can't parse: ${JSON.stringify(str)}`);
  if (digits < 4) {
    throw new ArgumentError(`year must be 4 or more digits: ${str.slice(ptr, ptr + digits)}`);
  }
  const year = Number(`${sign}${str.slice(ptr, ptr + digits)}`);
  ptr += digits;
  let mon = -1;
  let mday = -1;
  let hour = 0;
  let min = 0;
  let sec = 0;
  let subsec: number | Rational = 0;
  if (str[ptr] === "-") {
    const dash = ptr++;
    const parsed = parseFixedDigits(str, ptr, 2);
    if (parsed === null) {
      throw new ArgumentError(`two digits mon is expected after \`-': ${rest(str, dash)}`);
    }
    mon = parsed;
    ptr += 2;
    if (str[ptr] === "-") {
      const mdayDash = ptr++;
      const parsedMday = parseFixedDigits(str, ptr, 2);
      if (parsedMday === null) {
        throw new ArgumentError(`two digits mday is expected after \`-': ${rest(str, mdayDash)}`);
      }
      mday = parsedMday;
      ptr += 2;
    }
  }
  let zone: string | null = null;
  if (ptr === end) {
    if (mon !== -1) throw new ArgumentError("no time information");
  } else {
    const sep = ptr;
    if (str[ptr] === "T") ptr++;
    else while (str[ptr] === " ") ptr++;
    if (ptr === end) {
      if (str[sep] !== "T") throw new ArgumentError(`can't parse: ${JSON.stringify(str)}`);
    } else if (isDigit(str[ptr])) {
      const timeStart = ptr;
      const parsedHour = parseFixedDigits(str, ptr, 2);
      if (parsedHour === null) {
        throw new ArgumentError(`two digits hour is expected: ${rest(str, sep)}`);
      }
      hour = parsedHour;
      ptr += 2;
      if (str[ptr] !== ":") {
        throw new ArgumentError(`missing min part: ${str.slice(timeStart, timeStart + 10)}`);
      }
      let colon = ptr++;
      const parsedMin = parseFixedDigits(str, ptr, 2);
      if (parsedMin === null) {
        throw new ArgumentError(`two digits min is expected after \`:': ${rest(str, colon)}`);
      }
      min = parsedMin;
      ptr += 2;
      if (str[ptr] !== ":") {
        throw new ArgumentError(`missing sec part: ${str.slice(timeStart, timeStart + 10)}`);
      }
      colon = ptr++;
      const parsedSec = parseFixedDigits(str, ptr, 2);
      if (parsedSec === null) {
        throw new ArgumentError(`two digits sec is expected after \`:': ${rest(str, colon)}`);
      }
      sec = parsedSec;
      ptr += 2;
      if (str[ptr] === ".") {
        ptr++;
        let fracDigits = 0;
        while (isDigit(str[ptr + fracDigits])) fracDigits++;
        const parsedFrac = str.slice(ptr, ptr + fracDigits);
        const frac = precision < 0 ? parsedFrac : parsedFrac.slice(0, precision);
        ptr += fracDigits;
        if (frac.length === 0) {
          throw new ArgumentError(
            `subsecond expected after dot: ${str.slice(timeStart, Math.min(ptr, timeStart + 10))}`,
          );
        }
        const ndigits = frac.length;
        subsec = Number(frac);
        if (ndigits < TIME_SCALE_NUMDIGITS) {
          subsec *= 10 ** (TIME_SCALE_NUMDIGITS - ndigits);
        } else if (ndigits > TIME_SCALE_NUMDIGITS) {
          subsec = new Rational(BigInt(frac), 10n ** BigInt(ndigits - TIME_SCALE_NUMDIGITS));
        }
      }
      while (str[ptr] === " ") ptr++;
    }
    if (ptr < end) zone = str.slice(ptr);
  }
  return [year, mon === -1 ? 1 : mon, mday === -1 ? 1 : mday, hour, min, sec, subsec, zone];
}

/** @noRailsEquivalent PERMANENT */
export interface TimeNewOptions {
  in?: string | number | Timezone | object | null;
  precision?: number | null;
}

interface SubsecxOptions extends TimeNewOptions {
  [SUBSECX]?: number | Rational;
}

interface Vtm {
  year: number;
  mon: number;
  mday: number;
  hour: number;
  min: number;
  sec: number;
  nsec: number;
  wday: number;
  yday: number;
}

const NO_SUBNANO = new Rational(0, 1);

function vtmFromDate(d: globalThis.Date, nsec: number): Vtm {
  const year = d.getUTCFullYear();
  const mon = d.getUTCMonth() + 1;
  const mday = d.getUTCDate();
  return {
    year,
    mon,
    mday,
    hour: d.getUTCHours(),
    min: d.getUTCMinutes(),
    sec: d.getUTCSeconds(),
    nsec,
    wday: d.getUTCDay(),
    yday: cCivilToJd(year, mon, mday, Date.GREGORIAN) - cCivilToJd(year, 1, 1, Date.GREGORIAN) + 1,
  };
}

function localVtm(epochNs: bigint, utcOffset: number): Vtm {
  const localNs = epochNs + BigInt(Math.round(utcOffset * 1_000_000_000));
  let ms = localNs / 1_000_000n;
  if (ms * 1_000_000n > localNs) ms -= 1n;
  const d = new globalThis.Date(Number(ms));
  return vtmFromDate(d, d.getUTCMilliseconds() * 1_000_000 + Number(localNs - ms * 1_000_000n));
}

function utcEpochNanoseconds(d: globalThis.Date, nsec: number): bigint {
  return BigInt(d.getTime()) * 1_000_000n + BigInt(nsec);
}

/** @noRailsEquivalent PERMANENT */
let seatedTime: {
  vtm: Vtm | null;
  utcOffset: number | null;
  instant: Temporal.Instant | null;
  epochNs: bigint | null;
  timeZoneId: string | null;
  tzmodeUtc: boolean;
  localZone: boolean;
  subnano: Rational;
} | null = null;

/**
 * @noRailsEquivalent PERMANENT
 * @perf 2.5x — PERMANENT
 */
const SUBSECX = Symbol("subsecx");

/** @perf 8x — PERMANENT */
const PAD2 = Array.from({ length: 100 }, (_, n) => String(n).padStart(2, "0"));

/** @perf 12x — PERMANENT */
const unmagnifyToFloat = (w: bigint): number => {
  const c = w / 1_000_000_000n;
  if (c * 1_000_000_000n === w) return Number(c);
  return Number(w) / 1_000_000_000;
};

/** @noRailsEquivalent PERMANENT */
export class Timezone {
  readonly identifier: string;

  constructor(identifier: string) {
    this.identifier = identifier;
  }

  get name(): string {
    return this.identifier;
  }

  utcToLocal(time: Time): Time {
    return time.getlocal(this.identifier);
  }

  abbr(time: Time): string {
    return zoneAbbreviation(time.toZonedDateTime().withTimeZone(this.identifier));
  }
}

interface ZoneOffsetInterval {
  start: bigint | number;
  end: bigint | number;
  offset: number;
}

const zoneOffsetIntervals = new Map<string, ZoneOffsetInterval[]>();

/** @internal */
function zoneOffsetAt(timeZoneId: string, ns: bigint, localZone = true): number {
  if (!localZone) {
    const seconds = ns / 1_000_000_000n - (ns % 1_000_000_000n < 0n ? 1n : 0n);
    const instant = tzdataOffsetInstant(timeZoneId, Number(seconds));
    if (instant !== Number(seconds)) ns = BigInt(instant) * 1_000_000_000n;
  }
  let intervals = zoneOffsetIntervals.get(timeZoneId);
  if (!intervals) zoneOffsetIntervals.set(timeZoneId, (intervals = []));
  let lo = 0;
  let hi = intervals.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (intervals[mid].end <= ns) lo = mid + 1;
    else hi = mid;
  }
  const hit = intervals[lo];
  if (hit && hit.start <= ns) return hit.offset;
  const zoned = Temporal.Instant.fromEpochNanoseconds(ns).toZonedDateTimeISO(timeZoneId);
  const offset = Number(zoned.offsetNanoseconds) / 1_000_000_000;
  const previous = zoned.add({ nanoseconds: 1 }).getTimeZoneTransition("previous");
  const next = zoned.getTimeZoneTransition("next");
  intervals.splice(lo, 0, {
    start: previous ? previous.epochNanoseconds : -Infinity,
    end: next ? next.epochNanoseconds : Infinity,
    offset,
  });
  return offset;
}

/**
 * The `struct vtm` `time_strftime` hands `rb_strftime_alloc` (`vendor/ruby/v3.3.11/time.c:5234-5264`).
 *
 * @noRailsEquivalent PERMANENT
 * @perf 1000ns — PERMANENT
 */
class TimeVtm implements StrftimeVtm {
  readonly year: number;
  readonly mon: number;
  readonly mday: number;
  readonly hour: number;
  readonly min: number;
  readonly sec: number;
  readonly wday: number;
  readonly yday: number;
  readonly utcOffset: number;
  readonly #time: Time;

  constructor(time: Time) {
    this.#time = time;
    this.year = time.year;
    this.mon = time.mon;
    this.mday = time.day;
    this.hour = time.hour;
    this.min = time.min;
    this.sec = time.sec;
    this.wday = time.wday;
    this.yday = time.yday;
    this.utcOffset = time.utcOffset;
  }

  get zone(): unknown {
    return this.#time.zone;
  }
}

/** `rb_strftime_alloc` (`vendor/ruby/v3.3.11/time.c:5194-5210`). */
function rbStrftimeAlloc(
  format: string,
  time: Time,
  vtm: StrftimeVtm,
  timew: { epochNs: bigint; subnano: Rational },
  gmt: boolean,
): string | null {
  const ts = timew2timespecExact(timew);
  if (ts) {
    return rbStrftimeTimespec(format, time, vtm, ts, gmt);
  } else {
    const timev = new Rational(timew.epochNs, 1_000_000_000n).add(timew.subnano.quo(1_000_000_000));
    return rbStrftime(format, time, vtm, () => timev, gmt);
  }
}

/** `timew2timespec_exact` (`vendor/ruby/v3.3.11/time.c:1973-1989`). */
function timew2timespecExact(timew: { epochNs: bigint; subnano: Rational }): Timespec | null {
  let tvSec = timew.epochNs / 1_000_000_000n;
  let subsecx = timew.epochNs % 1_000_000_000n;
  if (subsecx < 0n) {
    tvSec -= 1n;
    subsecx += 1_000_000_000n;
  }
  if (tvSec < TIMET_MIN || tvSec > TIMET_MAX) return null;
  if (!timew.subnano.isZero()) return null;
  return { tvSec, tvNsec: Number(subsecx) };
}

/** `TIMET_MIN` (`vendor/ruby/v3.3.11/internal/time.h:15-20`). */
const TIMET_MIN = -(2n ** 63n);
/** `TIMET_MAX` (`vendor/ruby/v3.3.11/internal/time.h:15-20`). */
const TIMET_MAX = 2n ** 63n - 1n;

/**
 * `rb_time_zone_abbreviation` (`vendor/ruby/v3.3.11/time.c:5746-5775`).
 *
 * @noRailsEquivalent PERMANENT
 */
export function rbTimeZoneAbbreviation(zone: unknown, time: Time): string {
  if (typeof zone === "string") return zone;
  const tzobj = zone as {
    abbr(tm: Time): unknown;
    strftime(format: string, tm: Time): unknown;
    name: unknown;
  };
  let abbr: unknown;
  if (rbObjRespondTo(tzobj, "abbr")) abbr = tzobj.abbr(time);
  else if (rbObjRespondTo(tzobj, "strftime")) abbr = tzobj.strftime("%Z", time);
  else abbr = rbObjRespondTo(tzobj, "name") ? tzobj.name : null;
  return abbr == null ? "" : String(abbr);
}

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `Time` includes `Comparable` (`vendor/ruby/v3.3.11/time.c:5834`); ruby-compat includes it into `rb_cTime`. */
export interface Time extends Included<typeof Comparable> {}

export class Time extends rbCTime {
  #vtmMemo: Vtm | null;
  /** @internal */
  #instantMemo!: Temporal.Instant | null;
  /** @internal */
  #timeZoneId!: string | null;
  /** @internal */
  #tzmodeUtc!: boolean;
  /** @internal */
  #localZone!: boolean;
  /** @internal */
  #utcOffsetMemo!: number | null;
  /** @internal */
  #subnano: Rational;
  /** @internal */
  #zoneObject: object | null = null;
  /** `vtm.zone` when it is a String (`time_mload`, `vendor/ruby/v3.3.11/time.c:5585-5589`). @internal */
  #vtmZone: string | null = null;
  /** @internal */
  #isdstMemo: boolean | null = null;

  /** @internal */
  #epochNsMemo: bigint | null = null;

  /** @internal */
  get #epochNs(): bigint {
    return (this.#epochNsMemo ??= this.#instantMemo!.epochNanoseconds);
  }

  /** @internal */
  get #instant(): Temporal.Instant {
    return (this.#instantMemo ??= Temporal.Instant.fromEpochNanoseconds(this.#epochNsMemo!));
  }

  /** @internal */
  get #vtm(): Vtm {
    return (this.#vtmMemo ??= localVtm(this.#epochNs, this.#utcOffset));
  }

  /** @internal */
  get #plain(): Temporal.PlainDateTime {
    const vtm = this.#vtm;
    return new Temporal.PlainDateTime(
      vtm.year,
      vtm.mon,
      vtm.mday,
      vtm.hour,
      vtm.min,
      vtm.sec,
      Math.floor(vtm.nsec / 1_000_000),
      Math.floor(vtm.nsec / 1_000) % 1_000,
      vtm.nsec % 1_000,
    );
  }

  /** @internal */
  get #utcOffset(): number {
    return (this.#utcOffsetMemo ??=
      this.#timeZoneId === "UTC"
        ? 0
        : zoneOffsetAt(this.#timeZoneId!, this.#epochNs, this.#localZone));
  }

  static now({
    in: inZone = null,
  }: { in?: string | number | Timezone | object | null } = {}): Time {
    return Time.#atInstant(systemEpochNs(), inZone);
  }

  static new(
    year?: number | string | TimeNewOptions,
    month: number | string | TimeNewOptions | null | undefined = undefined,
    day: number | string | TimeNewOptions | null = 1,
    hour: number | string | TimeNewOptions | null = 0,
    min: number | string | TimeNewOptions | null = 0,
    sec: number | string | Rational | TimeNewOptions | null = 0,
    zone: string | number | Rational | Timezone | object | TimeNewOptions | null = null,
    options: TimeNewOptions = {},
  ): Time {
    const given = [year, month, day, hour, min, sec, zone];
    const kwargsAt = given.findIndex(isTimeNewOptions);
    if (kwargsAt !== -1) {
      options = given[kwargsAt] as TimeNewOptions;
      given[kwargsAt] = TIME_NEW_DEFAULTS[kwargsAt];
    }
    [year, month, day, hour, min, sec, zone] = given as [
      typeof year,
      typeof month,
      typeof day,
      typeof hour,
      typeof min,
      typeof sec,
      typeof zone,
    ];
    const { in: inZone = null } = options;
    if (zone != null && inZone != null) {
      throw new ArgumentError("timezone argument given as positional and keyword arguments");
    }
    if (year === undefined)
      return Time.#atInstant(systemEpochNs(), inZone, undefined, undefined, this);
    if (typeof year === "string" && month === undefined) {
      const [y, mon, mday, hour, min, sec, subsecx, zoneStr] = timeInitParse(
        year,
        options.precision ?? 9,
      );
      const seated: SubsecxOptions = { ...options, [SUBSECX]: subsecx };
      return new this(y, mon, mday, hour, min, sec, zoneStr, seated);
    }
    return new this(
      year as number | string,
      month as number | string | null,
      day as number | string | null,
      hour as number | string | null,
      min as number | string | null,
      sec as number | string | Rational | null,
      zone,
      options,
    );
  }

  /**
   * `rb_time_timespec_new` (`vendor/ruby/v3.3.11/time.c:2783-2804`).
   *
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  static timespecNew(epochNs: bigint, offset: number | "utc" | "local"): Time {
    if (offset === "utc") return Time.#atInstant(epochNs, "UTC", true);
    return Time.#atInstant(epochNs, offset === "local" ? null : offset);
  }

  static #atInstant(
    at: Temporal.Instant | bigint,
    zone: string | number | object | null = null,
    tzmodeUtc?: boolean,
    subnano: Rational = NO_SUBNANO,
    klass: typeof Time = Time,
  ): Time {
    if (zone instanceof Timezone) zone = zone.identifier;
    if (maybeTzobjP(zone))
      return Time.#zoneLocaltime(zone, Time.#atInstant(at, "UTC", false, subnano, klass))!;
    const instant = typeof at === "bigint" ? null : at;
    const epochNs = typeof at === "bigint" ? at : null;
    if (typeof zone === "number") {
      seatedTime = {
        vtm: null,
        utcOffset: zone,
        instant,
        epochNs,
        timeZoneId: null,
        tzmodeUtc: tzmodeUtc ?? false,
        localZone: false,
        subnano,
      };
      return new klass(0);
    }
    const timeZoneId = zone == null ? nowTimeZoneId() : zone;
    seatedTime = {
      vtm: null,
      utcOffset: null,
      instant,
      epochNs,
      timeZoneId,
      tzmodeUtc: tzmodeUtc ?? (zone != null && timeZoneId.toUpperCase() === "UTC"),
      localZone: zone == null,
      subnano,
    };
    return new klass(0);
  }

  static #zoneLocaltime(zone: object, time: Time): Time | null {
    if (!rbObjRespondTo(zone, "utcToLocal")) return null;
    const tm = Time.#atInstant(time.#epochNs - BigInt(time.nsec), "UTC");
    const local = (zone as { utcToLocal(tm: Time): unknown }).utcToLocal(tm);
    const s =
      local instanceof Time
        ? local.toI() + (local.#localZone ? 0 : local.utcOffset)
        : Math.floor(Number((local as Temporal.ZonedDateTime).epochMilliseconds) / 1000) +
          Number((local as Temporal.ZonedDateTime).offsetNanoseconds) / 1_000_000_000;
    const t = Time.#atInstant(
      time.#epochNsMemo ?? time.#instantMemo!,
      s - time.toI(),
      false,
      time.#subnano,
      rbObjClass(time) as typeof Time,
    );
    t.#zoneObject = zone;
    Time.#zoneSetDst(zone, t, tm);
    return t;
  }

  static #timeNewTimew(klass: typeof Time, timew: Rational): Time {
    const nanoseconds =
      timew.numerator / timew.denominator - (timew.numerator % timew.denominator < 0n ? 1n : 0n);
    return Time.#atInstant(
      Temporal.Instant.fromEpochNanoseconds(nanoseconds),
      null,
      undefined,
      timew.add(-nanoseconds),
      klass,
    );
  }

  static at(
    time: unknown,
    subsec: unknown = false,
    unit: string | TimeAtOptions = "microsecond",
    options: TimeAtOptions = {},
  ): Time {
    if (isTimeNewOptions(subsec)) {
      options = subsec;
      subsec = false;
    } else if (isTimeNewOptions(unit)) {
      options = unit;
      unit = "microsecond";
    }
    const { in: zone = null } = options;
    let t: Time;

    if (subsec != null && subsec !== false) {
      const scale = getScale(unit as string);
      const timew = numExact(time)
        .mul(1_000_000_000)
        .add(numExact(subsec).mul(1_000_000_000).quo(scale));
      t = Time.#timeNewTimew(this, timew);
    } else if (time instanceof Time) {
      t = Time.#atInstant(
        time.#epochNsMemo ?? time.#instantMemo!,
        time.#zoneArgument(),
        time.#tzmodeUtc,
        time.#subnano,
        this,
      );
    } else {
      const timew = numExact(time).mul(1_000_000_000);
      t = Time.#timeNewTimew(this, timew);
    }
    if (zone != null) {
      t = t.getlocal(zone);
    }

    return t;
  }

  static utc(
    year: number | string,
    month: number | string | null = 1,
    day: number | string | null = 1,
    hour: number | string | null = 0,
    min: number | string | null = 0,
    sec: number | string | Rational | null = 0,
    usec?: number | bigint | string | Rational | null,
  ): Time {
    return new this(
      year,
      month,
      day,
      hour,
      min,
      usec == null ? sec : sec instanceof Rational ? sec.toI() : obj2vint(sec ?? 0),
      "UTC",
      usec == null ? {} : ({ [SUBSECX]: usec2subsecx(usec) } as SubsecxOptions),
    );
  }

  static mktime(
    ...args:
      | [
          year: number | string,
          month?: number | string | null,
          day?: number | string | null,
          hour?: number | string | null,
          min?: number | string | null,
          sec?: number | string | Rational | null,
          usec?: number | bigint | string | Rational | null,
        ]
      | [
          sec: number | string | Rational | null,
          min: number | string | null,
          hour: number | string | null,
          day: number | string | null,
          month: number | string | null,
          year: number | string,
          wday: null,
          yday: null,
          isdst: boolean | null,
          zone: null,
        ]
  ): Time {
    if (args.length === 10) {
      const [sec, min, hour, day, month, year, , , isdst] = args;
      return Time.#mktimeIsdst(Time.mktime(year, month, day, hour, min, sec), isdst);
    }
    const [year, month, day, hour, min, sec, usec] = args;
    return new Time(
      year,
      month ?? 1,
      day ?? 1,
      hour ?? 0,
      min ?? 0,
      usec == null ? (sec ?? 0) : sec instanceof Rational ? sec.toI() : obj2vint(sec ?? 0),
      null,
      usec == null ? {} : ({ [SUBSECX]: usec2subsecx(usec) } as SubsecxOptions),
    );
  }

  static #mktimeIsdst(time: Time, isdst: boolean | null): Time {
    if (isdst == null || time.#timeZoneId == null || time.isdst === isdst) return time;
    const earlier = time.#plain.toZonedDateTime(time.#timeZoneId, { disambiguation: "earlier" });
    const candidate = Time.#atInstant(earlier.toInstant(), time.#zoneArgument(), time.#tzmodeUtc);
    return candidate.isdst === isdst ? candidate : time;
  }

  static local(...args: Parameters<typeof Time.mktime>): Time {
    return Time.mktime(...args);
  }

  /**
   * `vendor/ruby/v3.3.11/lib/time.rb:39-54` — a hash of timezones mapped to hour
   * differences from UTC, the set RFC 2822 and ISO 8601 specify.
   */
  static readonly ZoneOffset: Record<string, number> = {
    UTC: 0,
    Z: 0,
    UT: 0,
    GMT: 0,
    EST: -5,
    EDT: -4,
    CST: -6,
    CDT: -5,
    MST: -7,
    MDT: -6,
    PST: -8,
    PDT: -7,
    A: +1,
    B: +2,
    C: +3,
    D: +4,
    E: +5,
    F: +6,
    G: +7,
    H: +8,
    I: +9,
    K: +10,
    L: +11,
    M: +12,
    N: -1,
    O: -2,
    P: -3,
    Q: -4,
    R: -5,
    S: -6,
    T: -7,
    U: -8,
    V: -9,
    W: -10,
    X: -11,
    Y: -12,
  };

  /**
   * `vendor/ruby/v3.3.11/lib/time.rb:81-96` — the number of seconds the specified time
   * zone differs from UTC, or `nil` when the offset cannot be determined.
   */
  static zoneOffset(zone: string, year: number = Time.now().year): number | null {
    let off: number | null = null;
    let t: Time | undefined;
    zone = zone.toUpperCase();
    const m = /^([+-])(\d\d)(:?)(\d\d)(?:\3(\d\d))?$/.exec(zone);
    if (m) {
      off =
        (m[1] === "-" ? -1 : 1) *
        ((Number(m[2]) * 60 + Number(m[4])) * 60 + (m[5] === undefined ? 0 : Number(m[5])));
    } else if (/^[+-]\d\d$/.test(zone)) {
      off = parseInt(zone, 10) * 3600;
    } else if (zone in Time.ZoneOffset) {
      off = Time.ZoneOffset[zone] * 3600;
    } else if (
      (() => {
        try {
          return ((t = Time.local(year, 1, 1)).zone as string).toUpperCase() === zone;
        } catch {
          return false;
        }
      })()
    ) {
      off = t!.utcOffset;
    } else if (
      (() => {
        try {
          return ((t = Time.local(year, 7, 1)).zone as string).toUpperCase() === zone;
        } catch {
          return false;
        }
      })()
    ) {
      off = t!.utcOffset;
    }
    return off;
  }

  /** `vendor/ruby/v3.3.11/lib/time.rb:98-121` */
  static #isZoneUtc(zone: string): boolean {
    return /^(?:-00:00|-0000|-00|UTC|Z|UT)$/i.test(zone);
  }

  /** `vendor/ruby/v3.3.11/lib/time.rb:124-140` */
  static #forceZone(t: Time, zone: string, offset: number | null = null): Time {
    if (Time.#isZoneUtc(zone)) {
      return t.getutc();
    } else if ((offset ??= Time.zoneOffset(zone)) != null) {
      t = t.getlocal();
      if (t.utcOffset !== offset) {
        t = t.getlocal(offset);
      }
      return t;
    } else {
      return t.getlocal();
    }
  }

  /** `vendor/ruby/v3.3.11/lib/time.rb:142` */
  static readonly #LeapYearMonthDays = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  /** `vendor/ruby/v3.3.11/lib/time.rb:143` */
  static readonly #CommonYearMonthDays = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

  /** `vendor/ruby/v3.3.11/lib/time.rb:144-150` */
  static #monthDays(y: number, m: number): number {
    if ((y % 4 === 0 && y % 100 !== 0) || y % 400 === 0) {
      return Time.#LeapYearMonthDays[m - 1];
    } else {
      return Time.#CommonYearMonthDays[m - 1];
    }
  }

  /** `vendor/ruby/v3.3.11/lib/time.rb:153-193` */
  static #applyOffset(
    year: number,
    mon: number,
    day: number,
    hour: number,
    min: number,
    sec: number,
    off: number,
  ): [number, number, number, number, number, number] {
    let o: number;
    if (off < 0) {
      off = -off;
      [off, o] = divmod(off, 60);
      if (o !== 0) {
        sec += o;
        [o, sec] = divmod(sec, 60);
        off += o;
      }
      [off, o] = divmod(off, 60);
      if (o !== 0) {
        min += o;
        [o, min] = divmod(min, 60);
        off += o;
      }
      [off, o] = divmod(off, 24);
      if (o !== 0) {
        hour += o;
        [o, hour] = divmod(hour, 24);
        off += o;
      }
      if (off !== 0) {
        day += off;
        const days = Time.#monthDays(year, mon);
        if (days < day) {
          mon += 1;
          if (12 < mon) {
            mon = 1;
            year += 1;
          }
          day = 1;
        }
      }
    } else if (0 < off) {
      [off, o] = divmod(off, 60);
      if (o !== 0) {
        sec -= o;
        [o, sec] = divmod(sec, 60);
        off -= o;
      }
      [off, o] = divmod(off, 60);
      if (o !== 0) {
        min -= o;
        [o, min] = divmod(min, 60);
        off -= o;
      }
      [off, o] = divmod(off, 24);
      if (o !== 0) {
        hour -= o;
        [o, hour] = divmod(hour, 24);
        off -= o;
      }
      if (off !== 0) {
        day -= off;
        if (day < 1) {
          mon -= 1;
          if (mon < 1) {
            year -= 1;
            mon = 12;
          }
          day = Time.#monthDays(year, mon);
        }
      }
    }
    return [year, mon, day, hour, min, sec];
  }

  /**
   * `vendor/ruby/v3.3.11/lib/time.rb:195-272`. Ruby's `now.respond_to?(:getlocal)`
   * guard admits any object answering `#mon`/`#day`/`#year`; `now` is typed
   * `Time` here, so the guard is statically true and the branch it protects is
   * the only one reachable. `offYear` is likewise `nil` in Ruby only when
   * `year` and `now` are both absent, where `month_days(nil, mon)` raises; JS
   * arithmetic on `undefined` cannot raise, so that arm skips its day
   * correction instead of failing.
   */
  static #makeTime(
    date: string,
    year: number | undefined,
    yday: number | undefined,
    mon: number | undefined,
    day: number | undefined,
    hour: number | undefined,
    min: number | undefined,
    sec: number | undefined,
    secFraction: Rational | undefined,
    zone: string | undefined,
    now: Time | null,
  ): Time {
    if (
      year == null &&
      yday == null &&
      mon == null &&
      day == null &&
      hour == null &&
      min == null &&
      sec == null &&
      secFraction == null
    ) {
      throw new ArgumentError(`no time information in ${stringInspect(date)}`);
    }

    let off: number | null = null;
    let offYear: number | undefined;
    if (year != null || now != null) {
      offYear = year ?? now!.year;
      if (zone != null) off = Time.zoneOffset(zone, offYear);
    }

    if (yday != null) {
      if (!(1 <= yday && yday <= 366)) {
        throw new ArgumentError(`yday ${yday} out of range`);
      }
      [mon, day] = divmod(yday - 1, 31);
      mon += 1;
      day += 1;
      const t = Time.#makeTime(
        date,
        year,
        undefined,
        mon,
        day,
        hour,
        min,
        sec,
        secFraction,
        zone,
        now,
      );
      const diff = yday - t.yday;
      if (diff === 0) return t;
      day += diff;
      let mday: number;
      if (day > 28 && day > (mday = Time.#monthDays(offYear!, mon))) {
        if ((mon += 1) > 12) {
          throw new ArgumentError(`yday ${yday} out of range`);
        }
        day -= mday;
      }
      return Time.#makeTime(
        date,
        year,
        undefined,
        mon,
        day,
        hour,
        min,
        sec,
        secFraction,
        zone,
        now,
      );
    }

    if (now != null) {
      if (off != null) {
        if (now.utcOffset !== off) now = now.getlocal(off);
      } else {
        now = now.getlocal();
      }
    }

    let usec: number | Rational | undefined;
    if (secFraction != null) usec = secFraction.mul(1_000_000);

    if (now != null) {
      fill: {
        if (year != null) break fill;
        year = now.year;
        if (mon != null) break fill;
        mon = now.mon;
        if (day != null) break fill;
        day = now.day;
        if (hour != null) break fill;
        hour = now.hour;
        if (min != null) break fill;
        min = now.min;
        if (sec != null) break fill;
        sec = now.sec;
        if (secFraction != null) break fill;
        usec = now.usec;
      }
    }

    year ??= 1970;
    mon ??= 1;
    day ??= 1;
    hour ??= 0;
    min ??= 0;
    sec ??= 0;
    usec ??= 0;

    if (year !== offYear) {
      off = null;
      if (zone != null) off = Time.zoneOffset(zone, year);
    }

    if (off != null) {
      [year, mon, day, hour, min, sec] = Time.#applyOffset(year, mon, day, hour, min, sec, off);
      const t = Time.utc(year, mon, day, hour, min, sec, usec);
      return Time.#forceZone(t, zone!, off);
    } else {
      return Time.local(year, mon, day, hour, min, sec, usec);
    }
  }

  /**
   * `vendor/ruby/v3.3.11/lib/time.rb:381-387` — takes a string representation of a
   * Time and attempts to parse it using a heuristic. Missing pieces of the
   * date are inferred from `now`. Ruby's `block_given?` is the trailing
   * `block` parameter, so `comp` is `!block_given?` as in Ruby.
   */
  static parse(
    date: string,
    now: Time | null = Time.now(),
    block?: (year: number) => number,
  ): Time {
    const comp = block === undefined;
    const d = Date._parse(date, comp);
    let year = d.year === undefined ? undefined : Number(d.year);
    if (year != null && !comp) year = block(year);
    return Time.#makeTime(
      date,
      year,
      d.yday,
      d.mon,
      d.mday,
      d.hour,
      d.min,
      d.sec,
      d.secFraction === undefined ? undefined : numExact(d.secFraction),
      d.zone,
      now,
    );
  }

  /**
   * `vendor/ruby/v3.3.11/lib/time.rb:456-506` — parses `date` according to `format`.
   * Ruby's `block_given?` is the trailing `block` parameter. Ruby's
   * `Date.strptime(date, format)` is spelled `dNewByFrags(Date._strptime(date,
   * format))` — RFC 0088's opt-in seam onto the gem-shaped `Date` — because
   * `Date.strptime` answers a `Temporal.PlainDate`, from which neither
   * `Date#to_time` nor `Date#yday` is reachable. `Date#to_time` answers a
   * `Temporal.ZonedDateTime` — RFC 0088's mapping for a `::Time` value — while
   * this method answers a `Time`, so the `to_time` arm re-seats that value on
   * its own instant rather than reading a wall clock back off it.
   */
  static strptime(
    date: string,
    format: string,
    now: Time | null = Time.now(),
    block?: (year: number) => number,
  ): Time {
    const d = Date._strptime(date, format);
    if (d == null) {
      throw new ArgumentError(`invalid date or strptime format - \`${date}' \`${format}'`);
    }
    let t: Time;
    const seconds = d.seconds;
    if (seconds != null) {
      let usec: number | Rational;
      const secFraction = d.secFraction;
      if (secFraction != null) {
        usec = numExact(secFraction).mul(1000000);
        if (numExact(seconds).cmp(0) < 0) usec = usec.mul(-1);
      } else {
        usec = 0;
      }
      t = Time.at(seconds, usec);
      const zone = d.zone;
      if (zone != null) {
        t = Time.#forceZone(t, zone);
      }
    } else {
      let year = d.year === undefined ? undefined : Number(d.year);
      if (year != null && block !== undefined) year = block(year);
      let yday = d.yday;
      if (
        (d.cwyear != null && year == null) ||
        ((d.cwday != null || d.cweek != null) && !(d.mon != null && d.mday != null))
      ) {
        return dNewByFrags(Date._strptime(date, format)).toTime();
      }
      if (
        (d.wnum0 != null || d.wnum1 != null) &&
        yday == null &&
        !(d.mon != null && d.mday != null)
      ) {
        yday = dNewByFrags(Date._strptime(date, format)).yday;
      }
      t = Time.#makeTime(
        date,
        year,
        yday,
        d.mon,
        d.mday,
        d.hour,
        d.min,
        d.sec,
        d.secFraction === undefined ? undefined : numExact(d.secFraction),
        d.zone,
        now,
      );
    }
    return t;
  }

  /** `vendor/ruby/v3.3.11/lib/time.rb:485-488` */
  static readonly MonthValue: Record<string, number> = {
    JAN: 1,
    FEB: 2,
    MAR: 3,
    APR: 4,
    MAY: 5,
    JUN: 6,
    JUL: 7,
    AUG: 8,
    SEP: 9,
    OCT: 10,
    NOV: 11,
    DEC: 12,
  };

  /**
   * `vendor/ruby/v3.3.11/lib/time.rb:508-563` — parses `date` as a date-time defined by
   * RFC 2822 and converts it to a Time object. Aliased as `rfc822`.
   */
  static rfc2822(date: string): Time {
    const m =
      /^\s*(?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s*,\s*)?(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{2,})\s+(\d{2})\s*:\s*(\d{2})(?:\s*:\s*(\d\d))?\s+([+-]\d{4}|UT|GMT|EST|EDT|CST|CDT|MST|MDT|PST|PDT|[A-IK-Z])/i.exec(
        date,
      );
    if (m != null) {
      let day = Number(m[1]);
      let mon = Time.MonthValue[m[2].toUpperCase()];
      let year = Number(m[3]);
      const shortYearP = m[3].length <= 3;
      let hour = Number(m[4]);
      let min = Number(m[5]);
      let sec = m[6] ? Number(m[6]) : 0;
      const zone = m[7];

      if (shortYearP) {
        year = year < 50 ? 2000 + year : 1900 + year;
      }

      const off = Time.zoneOffset(zone);
      [year, mon, day, hour, min, sec] = Time.#applyOffset(year, mon, day, hour, min, sec, off!);
      const t = Time.utc(year, mon, day, hour, min, sec);
      return Time.#forceZone(t, zone, off);
    } else {
      throw new ArgumentError(`not RFC 2822 compliant date: ${stringInspect(date)}`);
    }
  }

  /** `vendor/ruby/v3.3.11/lib/time.rb:564` */
  declare static rfc822: (date: string) => Time;

  /**
   * `vendor/ruby/v3.3.11/lib/time.rb:566-598` — parses `date` as an HTTP-date defined
   * by RFC 2616 and converts it to a Time object.
   */
  static httpdate(date: string): Time {
    let m: RegExpExecArray | null;
    if (
      /^\s*(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), (\d{2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{4}) (\d{2}):(\d{2}):(\d{2}) GMT\s*$/i.test(
        date,
      )
    ) {
      return Time.rfc2822(date).getutc();
    } else if (
      (m =
        /^\s*(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), (\d\d)-(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)-(\d\d) (\d\d):(\d\d):(\d\d) GMT\s*$/i.exec(
          date,
        )) != null
    ) {
      let year = Number(m[3]);
      if (year < 50) {
        year += 2000;
      } else {
        year += 1900;
      }
      return Time.utc(year, m[2], Number(m[1]), Number(m[4]), Number(m[5]), Number(m[6]));
    } else if (
      (m =
        /^\s*(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d\d| \d) (\d\d):(\d\d):(\d\d) (\d{4})\s*$/i.exec(
          date,
        )) != null
    ) {
      return Time.utc(
        Number(m[6]),
        Time.MonthValue[m[1].toUpperCase()],
        Number(m[2]),
        Number(m[3]),
        Number(m[4]),
        Number(m[5]),
      );
    } else {
      throw new ArgumentError(`not RFC 2616 compliant date: ${stringInspect(date)}`);
    }
  }

  /**
   * `vendor/ruby/v3.3.11/lib/time.rb:620-653` — parses `time` as a dateTime defined by
   * the XML Schema and converts it to a Time object. Aliased as `iso8601`.
   */
  static xmlschema(time: string): Time {
    const m =
      /^\s*(-?\d+)-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)(\.\d+)?(Z|[+-]\d\d(?::?\d\d)?)?\s*$/i.exec(
        time,
      );
    if (m != null) {
      let year = Number(m[1]);
      let mon = Number(m[2]);
      let day = Number(m[3]);
      let hour = Number(m[4]);
      let min = Number(m[5]);
      let sec = Number(m[6]);
      let usec: number | Rational = 0;
      if (m[7] != null) {
        const digits = m[7].slice(1);
        usec = new Rational(BigInt(digits), 10n ** BigInt(digits.length)).mul(1000000);
      }
      if (m[8] != null) {
        const zone = m[8];
        const off = Time.zoneOffset(zone);
        [year, mon, day, hour, min, sec] = Time.#applyOffset(year, mon, day, hour, min, sec, off!);
        const t = Time.utc(year, mon, day, hour, min, sec, usec);
        return Time.#forceZone(t, zone, off);
      } else {
        return Time.local(year, mon, day, hour, min, sec, usec);
      }
    } else {
      throw new ArgumentError(`invalid xmlschema format: ${stringInspect(time)}`);
    }
  }

  /** `vendor/ruby/v3.3.11/lib/time.rb:653` */
  declare static iso8601: (time: string) => Time;

  constructor(
    year: number | string,
    month: number | string | null = 1,
    day: number | string | null = 1,
    hour: number | string | null = 0,
    min: number | string | null = 0,
    sec: number | string | Rational | null = 0,
    zone: string | number | Rational | Timezone | object | null = null,
    options: TimeNewOptions = {},
  ) {
    super();
    if (seatedTime !== null) {
      const seat = seatedTime;
      seatedTime = null;
      this.#vtmMemo = seat.vtm;
      this.#utcOffsetMemo = seat.utcOffset;
      this.#instantMemo = seat.instant;
      this.#epochNsMemo = seat.epochNs;
      this.#timeZoneId = seat.timeZoneId;
      this.#tzmodeUtc = seat.tzmodeUtc;
      this.#localZone = seat.localZone;
      this.#subnano = seat.subnano;
      return;
    }
    const subsecx = (options as SubsecxOptions)[SUBSECX] ?? null;
    year = obj2vint(year);
    month = month == null ? 1 : monthArg(month);
    day = day == null ? 1 : obj2vint(day);
    hour = hour == null ? 0 : obj2vint(hour);
    min = min == null ? 0 : obj2vint(min);
    if (sec == null) sec = 0;
    else if (typeof sec === "string") sec = obj2vint(sec);
    const integralSec = typeof sec === "number" && Number.isSafeInteger(sec);
    let nsec = 0;
    this.#subnano = NO_SUBNANO;
    if (typeof subsecx === "number") nsec = subsecx;
    else if (subsecx !== null || !integralSec) {
      const subsec = subsecx ?? numExact(sec).mod(1).mul(1_000_000_000);
      nsec = Number(subsec.div(1));
      this.#subnano = subsec.add(-nsec);
    }
    const wholeSec = sec instanceof Rational ? Number(sec.div(1)) : Math.floor(sec);
    obj2ubits(month, 4);
    obj2ubits(day, 5);
    obj2ubits(hour, 5);
    obj2ubits(min, 6);
    obj2ubits(wholeSec, 6);
    validateVtmRange("mon", month, 1, 12);
    validateVtmRange("mday", day, 1, 31);
    validateVtmRange("hour", hour, 0, 24);
    validateVtmRange("min", min, 0, hour === 24 ? 0 : 59);
    validateVtmRange("sec", wholeSec, 0, hour === 24 ? 0 : 60);
    if (nsec < 0 || nsec >= TIME_SCALE) throw new ArgumentError("subsecx out of range");
    const days =
      cCivilToJd(year, month, day, Date.GREGORIAN) - cCivilToJd(1970, 1, 1, Date.GREGORIAN);
    const d = new globalThis.Date((((days * 24 + hour) * 60 + min) * 60 + wholeSec) * 1_000);
    this.#vtmMemo = vtmFromDate(d, nsec);
    const zoneArgument = zone ?? options.in ?? null;
    if (maybeTzobjP(zoneArgument) && !(zoneArgument instanceof Timezone)) {
      this.#epochNsMemo = utcEpochNanoseconds(d, nsec);
      if (this.#zoneTimelocal(zoneArgument)) return;
    }
    const zoneObject =
      zoneArgument instanceof Timezone
        ? zoneArgument.identifier
        : zone == null && typeof zoneArgument === "string" && isZoneIdentifier(zoneArgument)
          ? zoneArgument
          : null;
    const utcOffset =
      zoneObject ?? (zoneArgument == null ? nowTimeZoneId() : utcOffsetArgument(zoneArgument));
    this.#timeZoneId = typeof utcOffset === "number" ? null : utcOffset;
    this.#tzmodeUtc = zoneArgument != null && this.#timeZoneId === "UTC";
    this.#localZone = zoneArgument == null;
    const disambiguation =
      zoneObject == null
        ? ({ disambiguation: "later" } as const)
        : ({ disambiguation: "earlier" } as const);
    const zoned =
      typeof utcOffset === "number" || utcOffset === "UTC"
        ? null
        : this.#plain.toZonedDateTime(utcOffset, disambiguation);
    this.#utcOffsetMemo =
      typeof utcOffset === "number"
        ? utcOffset
        : zoned === null
          ? 0
          : Number(zoned.offsetNanoseconds) / 1_000_000_000;
    if (this.#timeZoneId == null) {
      this.#epochNsMemo =
        utcEpochNanoseconds(d, nsec) - BigInt(Math.round(this.#utcOffset * 1_000_000_000));
      this.#instantMemo = null;
    } else if (this.#timeZoneId === "UTC") {
      this.#epochNsMemo = utcEpochNanoseconds(d, nsec);
      this.#instantMemo = null;
    } else {
      this.#epochNsMemo = zoned!.epochNanoseconds;
      this.#instantMemo = null;
      if (!this.#localZone) {
        const offset = zoneOffsetAt(this.#timeZoneId, this.#epochNs, false);
        if (offset !== this.#utcOffsetMemo) {
          this.#utcOffsetMemo = offset;
          this.#epochNsMemo =
            utcEpochNanoseconds(d, nsec) - BigInt(Math.round(offset * 1_000_000_000));
          this.#instantMemo = null;
        }
      }
    }
  }

  /**
   * `zone_timelocal` (`vendor/ruby/v3.3.11/time.c:2387-2411`).
   *
   * @internal
   */
  #zoneTimelocal(zone: object): boolean {
    if (!rbObjRespondTo(zone, "localToUtc")) return false;
    const nsec = BigInt(this.#vtm.nsec);
    const t = this.#epochNs - nsec;
    const tm = Time.#atInstant(t, "UTC", false);
    const utc = (zone as { localToUtc(tm: Time): unknown }).localToUtc(tm);
    const s =
      utc instanceof Time
        ? utc.#epochNs
        : (utc as Temporal.ZonedDateTime | Temporal.Instant).epochNanoseconds;
    Time.#zoneSetOffset(zone, this, t, s);
    this.#epochNsMemo = s + nsec;
    this.#instantMemo = null;
    Time.#zoneSetDst(zone, this, tm);
    return true;
  }

  /**
   * `zone_set_offset` (`vendor/ruby/v3.3.11/time.c:2277-2287`).
   *
   * @internal
   */
  static #zoneSetOffset(zone: object, time: Time, tlocal: bigint, tutc: bigint): void {
    const off = Number(tlocal - tutc) / 1_000_000_000;
    if (off <= -86400 || off >= 86400) throw new ArgumentError("utc_offset out of range");
    time.#utcOffsetMemo = off;
    time.#zoneObject = zone;
    time.#timeZoneId = null;
    time.#tzmodeUtc = false;
    time.#localZone = false;
  }

  /**
   * `zone_set_dst` (`vendor/ruby/v3.3.11/time.c:2377-2385`).
   *
   * @internal
   */
  static #zoneSetDst(zone: object, time: Time, tm: Time): void {
    const dst = rbObjRespondTo(zone, "isDst")
      ? (zone as { isDst(tm: Time): unknown }).isDst(tm)
      : undefined;
    time.#isdstMemo = dst !== undefined && dst != null && dst !== false;
  }

  get year(): number {
    return this.#vtm.year;
  }

  get mon(): number {
    return this.#vtm.mon;
  }

  get month(): number {
    return this.#vtm.mon;
  }

  get day(): number {
    return this.#vtm.mday;
  }

  get mday(): number {
    return this.#vtm.mday;
  }

  get wday(): number {
    return this.#vtm.wday;
  }

  get hour(): number {
    return this.#vtm.hour;
  }

  get min(): number {
    return this.#vtm.min;
  }

  get sec(): number {
    return this.#vtm.sec;
  }

  get nsec(): number {
    return this.#vtm.nsec;
  }

  get tvNsec(): number {
    return this.nsec;
  }

  get usec(): number {
    return Math.floor(this.#vtm.nsec / 1_000);
  }

  get tvUsec(): number {
    return this.usec;
  }

  /** @perf 3.4x — PERMANENT */
  get subsec(): number | Rational {
    const ret = this.#subnano.isZero()
      ? new Rational(this.nsec, 1_000_000_000)
      : new Rational(this.nsec, 1).add(this.#subnano).quo(1_000_000_000);
    if (ret.denominator === 1n) return Number(ret.numerator);
    return ret;
  }

  get yday(): number {
    return this.#vtm.yday;
  }

  get zone(): string | object | null {
    if (this.#tzmodeUtc) return "UTC";
    if (this.#vtmZone != null) return this.#vtmZone;
    if (this.#timeZoneId == null) return this.#zoneObject;
    if (!this.#localZone) return (this.#zoneObject ??= new Timezone(this.#timeZoneId));
    const memo = this.#zoneMemo;
    if (memo !== null && memo[0] === this.#epochNs && memo[1] === this.#timeZoneId) return memo[2];
    const zone = zoneAbbreviation(this.#instant.toZonedDateTimeISO(this.#timeZoneId));
    this.#zoneMemo = [this.#epochNs, this.#timeZoneId, zone];
    return zone;
  }

  /** @perf 40x — PERMANENT */
  #zoneMemo: [bigint, string, string] | null = null;

  /** @internal */
  #zoneArgument(): string | number | object | null {
    return this.#localZone ? null : (this.#timeZoneId ?? this.#zoneObject ?? this.#utcOffset);
  }

  get utcOffset(): number {
    return this.#utcOffset;
  }

  get gmtOffset(): number {
    return this.#utcOffset;
  }

  get isdst(): boolean {
    if (this.#isdstMemo != null) return this.#isdstMemo;
    if (this.#timeZoneId == null) return false;
    return tzdataIsdst(this.#timeZoneId, Math.floor(this.#instant.epochMilliseconds / 1000));
  }

  isDst(): boolean {
    return this.isdst;
  }

  toI(): number {
    const nanoseconds = this.#epochNs;
    const seconds = nanoseconds / 1_000_000_000n - (nanoseconds % 1_000_000_000n < 0n ? 1n : 0n);
    return Number(seconds);
  }

  tvSec(): number {
    return this.toI();
  }

  /** @perf 12x — PERMANENT */
  toF(): number {
    if (this.#subnano.isZero()) return unmagnifyToFloat(this.#epochNs);
    return this.toR().toF();
  }

  toR(): Rational {
    return new Rational(this.#epochNs, 1_000_000_000n).add(this.#subnano.quo(1_000_000_000));
  }

  /** `time_to_time` (`vendor/ruby/v3.3.11/ext/date/date_core.c:8883-8887`). */
  toTime(): Time {
    return this;
  }

  /** @noRailsEquivalent PERMANENT */
  toZonedDateTime(): Temporal.ZonedDateTime {
    if (this.#timeZoneId != null) return this.#instant.toZonedDateTimeISO(this.#timeZoneId);
    const utcOffset = this.#utcOffset;
    if (utcOffset % 60 !== 0) return new SubMinuteOffsetZonedDateTime(this.#instant, utcOffset);
    return this.#instant.toZonedDateTimeISO(of2str(utcOffset));
  }

  toDate(): Temporal.PlainDate {
    const y = this.year;
    const m = this.mon;
    const d = this.day;

    const [nth, ry] = decodeYear(y, -1);

    return new Date(SEAT, nth, cCivilToJd(ry, m, d, Date.GREGORIAN), Date.ITALY).toDate();
  }

  toDatetime(): DateTime {
    const y = this.year;
    const m = this.mon;
    const d = this.day;

    const h = this.hour;
    const min = this.min;
    let s = this.sec;
    if (s === 60) s = 59;

    const sf = new Rational(this.nsec, 1);
    const of = this.utcOffset;

    const [nth, ry] = decodeYear(y, -1);

    const jd = cCivilToJd(ry, m, d, Date.GREGORIAN);
    const df = timeToDf(h, min, s);
    return new DateTime(
      SEAT,
      nth,
      jdLocalToUtc(jd, df, of),
      dfLocalToUtc(df, of),
      sf,
      of,
      Date.ITALY,
    );
  }

  /**
   * `time_strftime` (`vendor/ruby/v3.3.11/time.c:5234-5264`).
   *
   * @perf 1000ns — PERMANENT
   */
  strftime(format: string): string {
    if (format.length === 0) {
      rbWarning("strftime called with empty format string");
      return "";
    }
    const str = rbStrftimeAlloc(
      format,
      this,
      new TimeVtm(this),
      { epochNs: this.#epochNs, subnano: this.#subnano },
      this.#tzmodeUtc,
    );
    if (str == null) throw new ArgumentError(`invalid format: ${format}`);
    return str;
  }

  /** `time_cmp` (`vendor/ruby/v3.3.11/time.c:3951`). */
  compare(other: unknown): number | null {
    if (!(other instanceof Time)) {
      const invcmp = cmp(other, this);
      if (invcmp === null) return null;
      return -rbCmpint(invcmp, this, other);
    }
    const n = this.#epochNs - other.#epochNs;
    if (n === 0n) return this.#subnano.cmp(other.#subnano);
    return n > 0n ? 1 : -1;
  }

  /** `Comparable#==` (`cmp_equal`, `vendor/ruby/v3.3.11/compar.c:79`). */
  equals(other: unknown): boolean {
    if ((this as unknown) === other) return true;
    const c = this.compare(other);
    if (c === null) return false;
    return rbCmpint(c, this, other) === 0;
  }

  /** `time_init_copy` (`vendor/ruby/v3.3.11/time.c:4046`), whose `MEMCPY` copies the whole `time_object`. */
  initializeCopy(time: Time): this {
    if ((this as Time) === time) return this;
    this.#vtmMemo = time.#vtmMemo;
    this.#instantMemo = time.#instantMemo;
    this.#epochNsMemo = time.#epochNsMemo;
    this.#timeZoneId = time.#timeZoneId;
    this.#tzmodeUtc = time.#tzmodeUtc;
    this.#localZone = time.#localZone;
    this.#utcOffsetMemo = time.#utcOffsetMemo;
    this.#subnano = time.#subnano;
    this.#zoneObject = time.#zoneObject;
    this.#vtmZone = time.#vtmZone;
    this.#isdstMemo = time.#isdstMemo;
    return this;
  }

  eql(other: unknown): boolean {
    if (!(other instanceof Time)) return false;
    return this.#epochNs === other.#epochNs && this.#subnano.cmp(other.#subnano) === 0;
  }

  /**
   * Mirrors: `time_hash` (`vendor/ruby/v3.3.11/time.c:4036`), which hashes
   * `timew`, the instant `time_eql` compares.
   */
  hash(): number {
    return rbHash([this.#epochNs, this.#subnano]);
  }

  isUtc(): boolean {
    return this.#tzmodeUtc;
  }

  plus(offset: number | bigint | Rational | Time): Time;
  plus(offset: unknown): Time {
    if (offset instanceof Time) {
      throw new TypeError("time + time?");
    }
    return this.#timeAdd(offset as number | bigint | Rational, 1);
  }

  minus(offset: number | bigint | Rational | Time): Time | number;
  minus(offset: unknown): Time | number {
    if (offset instanceof Time) {
      if (this.#subnano.isZero() && offset.#subnano.isZero()) {
        return unmagnifyToFloat(this.#epochNs - offset.#epochNs);
      }
      return new Rational(this.#epochNs - offset.#epochNs, 1)
        .add(this.#subnano)
        .add(offset.#subnano.mul(-1))
        .quo(1_000_000_000)
        .toF();
    }
    return this.#timeAdd(offset as number | bigint | Rational, -1);
  }

  #timeAdd(offset: number | bigint | Rational, sign: 1 | -1): Time {
    if (Number.isSafeInteger(offset) && this.#subnano.isZero()) {
      return Time.#atInstant(
        this.#epochNs + BigInt(offset as number) * 1_000_000_000n * BigInt(sign),
        this.#zoneArgument(),
        undefined,
        this.#subnano,
      );
    }
    const timew = numExact(offset)
      .mul(1_000_000_000 * sign)
      .add(this.#subnano);
    const nanoseconds =
      timew.numerator / timew.denominator - (timew.numerator % timew.denominator < 0n ? 1n : 0n);
    return Time.#atInstant(
      this.#epochNs + nanoseconds,
      this.#zoneArgument(),
      undefined,
      timew.add(-nanoseconds),
    );
  }

  /** `time_to_a` (`vendor/ruby/v3.3.11/time.c:5083`). */
  toA(): [number, number, number, number, number, number, number, number, boolean, unknown] {
    return [
      this.sec,
      this.min,
      this.hour,
      this.mday,
      this.mon,
      this.year,
      this.wday,
      this.yday,
      this.isdst,
      this.zone,
    ];
  }

  /** `time_round` (`vendor/ruby/v3.3.11/time.c:4549`). */
  round(ndigits: number | null = null): Time {
    const den = ndigits == null ? 1 : ndigitsDenominator(ndigits);
    let v = this.toR();
    v = v.mod(den);
    const half = (den instanceof Rational ? den : new Rational(den, 1)).quo(2);
    if (v.cmp(half) < 0) return this.#timeAdd(v, -1);
    return this.#timeAdd((den instanceof Rational ? den : new Rational(den, 1)).add(v.mul(-1)), 1);
  }

  /** `time_floor` (`vendor/ruby/v3.3.11/time.c:4595`). */
  floor(ndigits: number | null = null): Time {
    const den = ndigits == null ? 1 : ndigitsDenominator(ndigits);
    let v = this.toR();
    v = v.mod(den);
    return this.#timeAdd(v, -1);
  }

  /** `time_ceil` (`vendor/ruby/v3.3.11/time.c:4640`). */
  ceil(ndigits: number | null = null): Time {
    const den = ndigits == null ? 1 : ndigitsDenominator(ndigits);
    let v = this.toR();
    v = v.mod(den);
    if (!v.isZero()) {
      v = (den instanceof Rational ? den : new Rational(den, 1)).add(v.mul(-1));
    }
    return this.#timeAdd(v, 1);
  }

  /** `time_gmtime` (`vendor/ruby/v3.3.11/time.c:4169`): converts the receiver to UTC in place. */
  utc(): Time {
    if (this.#tzmodeUtc) {
      return this;
    }
    this.#timeModify();

    if (this.#utcOffsetMemo !== 0) this.#vtmMemo = null;
    this.#utcOffsetMemo = null;
    this.#timeZoneId = "UTC";
    this.#localZone = false;
    this.#zoneObject = null;
    this.#vtmZone = null;
    this.#isdstMemo = null;

    this.#tzmodeUtc = true;
    return this;
  }

  /** `time_gmtime` (`vendor/ruby/v3.3.11/time.c:4169`), the body `utc` shares. */
  gmtime(): Time {
    return this.utc();
  }

  /** `time_getgmtime` (`vendor/ruby/v3.3.11/time.c:4291`). */
  getutc(): Time {
    return timeDup(this).utc();
  }

  /**
   * `time_localtime_m` (`vendor/ruby/v3.3.11/time.c:4210`): converts the
   * receiver in place to local time, or to `utcOffset`.
   */
  localtime(utcOffset: number | string | object | null = null): this {
    if (utcOffset == null) {
      if (this.#localZone) return this;
      this.#timeModify();
      const zone = this.#zoneObject;
      if (zone !== null && maybeTzobjP(zone)) {
        const t = Time.#zoneLocaltime(zone, this);
        if (t) return this.initializeCopy(t);
      }
      return this.initializeCopy(
        Time.#atInstant(this.#epochNsMemo ?? this.#instantMemo!, null, undefined, this.#subnano),
      );
    }
    this.#timeModify();
    if (utcOffset instanceof Timezone) utcOffset = utcOffset.identifier;
    const zone = utcOffset;
    if (maybeTzobjP(zone)) {
      const t = Time.#zoneLocaltime(zone, this);
      if (t) return this.initializeCopy(t);
    }
    if (
      (typeof utcOffset === "string" && !isZoneIdentifier(utcOffset)) ||
      (typeof utcOffset === "object" && utcOffset !== null)
    ) {
      return this.initializeCopy(
        Time.#atInstant(
          this.#epochNsMemo ?? this.#instantMemo!,
          utcOffsetArgument(typeof utcOffset === "string" ? utcOffset : numExact(utcOffset)),
          undefined,
          this.#subnano,
        ),
      );
    }
    return this.initializeCopy(
      Time.#atInstant(this.#epochNsMemo ?? this.#instantMemo!, utcOffset, undefined, this.#subnano),
    );
  }

  /** `time_modify` (`vendor/ruby/v3.3.11/time.c:1942`): `rb_check_frozen`. */
  #timeModify(): void {
    if (Object.isFrozen(this)) {
      throw new FrozenError(
        `can't modify frozen ${rbModName(this.constructor)}: ${this.inspect()}`,
        {
          receiver: this,
        },
      );
    }
  }

  /** `time_getlocaltime` (`vendor/ruby/v3.3.11/time.c:4280`): `localtime` on a dup. */
  getlocal(utcOffset: number | string | object | null = null): Time {
    return timeDup(this).localtime(utcOffset);
  }

  toS(): string {
    return this.strftime(this.isUtc() ? "%Y-%m-%d %H:%M:%S UTC" : "%Y-%m-%d %H:%M:%S %z");
  }

  /**
   * Mirrors: `time_inspect` (`vendor/ruby/v3.3.11/time.c:4379-4415`).
   */
  inspect(): string {
    let str = this.strftime("%Y-%m-%d %H:%M:%S");
    const subsec = new Rational(this.nsec, 1).add(this.#subnano);
    if (subsec.numerator !== 0n) {
      if (subsec.denominator === 1n) {
        str += `.${String(subsec.numerator).padStart(9, "0")}`.replace(/0+$/, "");
      } else {
        str += ` ${subsec.quo(1_000_000_000).toString()}`;
      }
    }
    if (this.isUtc()) {
      str += " UTC";
    } else {
      let off = Math.round(this.#utcOffset);
      let sign = "+";
      if (off < 0) {
        off = -off;
        sign = "-";
      }
      const sec = off % 60;
      off = Math.trunc(off / 60);
      const min = off % 60;
      off = Math.trunc(off / 60);
      str += ` ${sign}${String(off).padStart(2, "0")}${String(min).padStart(2, "0")}`;
      if (sec) str += String(sec).padStart(2, "0");
    }
    return str;
  }

  asctime(): string {
    return this.strftime("%a %b %e %H:%M:%S %Y");
  }

  /** @perf 8x — PERMANENT */
  xmlschema(fractionDigits = 0): string {
    fractionDigits = Math.trunc(fractionDigits);
    const { year, mon, mday, hour, min, sec, nsec } = this.#vtm;
    const offset = this.#utcOffset;
    if (
      typeof year === "number" &&
      year >= 1000 &&
      year <= 9999 &&
      fractionDigits <= 9 &&
      offset % 60 === 0
    ) {
      let s = `${year}-${PAD2[mon]}-${PAD2[mday]}T${PAD2[hour]}:${PAD2[min]}:${PAD2[sec]}`;
      if (fractionDigits > 0) s += `.${String(nsec).padStart(9, "0").slice(0, fractionDigits)}`;
      if (this.isUtc()) return `${s}Z`;
      const minutes = Math.abs(offset) / 60;
      return `${s}${offset < 0 ? "-" : "+"}${PAD2[Math.floor(minutes / 60)]}:${PAD2[minutes % 60]}`;
    }
    let s = this.strftime("%FT%T");
    if (fractionDigits > 0) {
      s += this.strftime(`.%${fractionDigits}N`);
    }
    return s + (this.isUtc() ? "Z" : this.strftime("%:z"));
  }

  declare iso8601: (fractionDigits?: number) => string;

  rfc2822(): string {
    return this.strftime("%a, %d %b %Y %T ") + (this.isUtc() ? "-0000" : this.strftime("%z"));
  }

  httpdate(): string {
    return this.getutc().strftime("%a, %d %b %Y %T GMT");
  }

  /**
   * `Time#_dump` (`time_dump`, `vendor/ruby/v3.3.11/time.c:5414`) over `time_mdump`
   * (`time.c:5272`). The ASCII-8BIT String is one character per byte, boxed so it can hold
   * the ivars `rb_ivar_set` gives it, each an own property under its Ruby ID.
   *
   * @noRailsEquivalent PERMANENT
   */
  _dump(_limit?: unknown): typeof String.prototype {
    const vtm = this.getutc();
    const maxYear = 1900 + 0xffff;
    let year = vtm.year;
    let yearExtend: number | null = null;
    if (year > maxYear) {
      yearExtend = year - maxYear;
      year = maxYear;
    } else if (year < 1900) {
      yearExtend = 1900 - year;
      year = 1900;
    }

    let nsec = vtm.nsec;
    const usec = Math.floor(nsec / 1000);
    nsec = nsec % 1000;
    const nano = new Rational(nsec, 1).add(this.#subnano);

    let p =
      2 ** 31 +
      (this.#tzmodeUtc ? 2 ** 30 : 0) +
      (year - 1900) * 2 ** 14 +
      (vtm.mon - 1) * 2 ** 10 +
      vtm.mday * 2 ** 5 +
      vtm.hour;
    let s = vtm.min * 2 ** 26 + vtm.sec * 2 ** 20 + usec;

    let buf = "";
    for (let i = 0; i < 4; i++) {
      buf += String.fromCharCode(p % 256);
      p = Math.floor(p / 256);
    }
    for (let i = 4; i < 8; i++) {
      buf += String.fromCharCode(s % 256);
      s = Math.floor(s / 256);
    }

    if (yearExtend !== null) {
      let packed = "";
      for (let y = yearExtend; y > 0; y = Math.floor(y / 256))
        packed += String.fromCharCode(y % 256);
      buf += String.fromCharCode(packed.length + 5) + packed;
    }
    const str = new String(buf) as typeof String.prototype & Record<string, unknown>;
    for (const iv of rbObjInstanceVariables(this)) str[iv] = rbObjIvarGet(this, iv);
    if (nano.numerator !== 0n) {
      str.nano_num = rbBigNorm(nano.numerator);
      str.nano_den = rbBigNorm(nano.denominator);
    }
    if (nsec) {
      const sub1 = (nsec % 10) << 4;
      nsec = Math.floor(nsec / 10);
      let sub0 = nsec % 10;
      nsec = Math.floor(nsec / 10);
      sub0 |= (nsec % 10) << 4;
      str.submicro = String.fromCharCode(sub0) + (sub1 === 0 ? "" : String.fromCharCode(sub1));
    }
    if (!this.#tzmodeUtc) {
      str.offset = this.utcOffset;
    }
    let zone: unknown = this.zone;
    if (maybeTzobjP(zone)) {
      zone = (zone as { name: unknown }).name;
    }
    str.zone = zone;
    return str;
  }

  /**
   * `Time._load` (`time_load`, `vendor/ruby/v3.3.11/time.c:5600`) over `time_mload`
   * (`time.c:5448`), reading the ivars {@link Time#_dump} boxes onto the String.
   *
   * @noRailsEquivalent PERMANENT
   */
  static _load(str: string | typeof String.prototype): Time {
    const ivars = (typeof str === "string" ? {} : str) as Record<string, unknown>;
    const getAttr = (attr: string): unknown => {
      if (!Object.hasOwn(ivars, attr)) return null;
      const value = ivars[attr];
      delete ivars[attr];
      return value;
    };
    const nanoNum = getAttr("nano_num");
    const nanoDen = getAttr("nano_den");
    const submicro = getAttr("submicro");
    let offset = getAttr("offset");
    if (offset != null && (Number(offset) <= -86400 || Number(offset) >= 86400)) offset = null;
    let zone = getAttr("zone");
    if (zone != null && (typeof zone !== "string" || zone.includes("\0"))) zone = null;
    let year = getAttr("year") as number | null;

    const buf = String(str);
    if (buf.length < 8) throw new TypeError("marshaled time format differ");

    let p = 0;
    let s = 0;
    for (let i = 0; i < 4; i++) p += buf.charCodeAt(i) * 256 ** i;
    for (let i = 4; i < 8; i++) s += buf.charCodeAt(i) * 256 ** (i - 4);

    let gmt: boolean;
    let time: Time;
    if (p < 2 ** 31) {
      gmt = false;
      offset = null;
      time = Time.at(p, s);
    } else {
      p -= 2 ** 31;
      gmt = Math.floor(p / 2 ** 30) % 2 === 1;

      if (year == null) {
        year = (Math.floor(p / 2 ** 14) & 0xffff) + 1900;
      }
      if (buf.length > 8) {
        const ysize = buf.charCodeAt(8) - 5;
        if (ysize < 0 || ysize > buf.length - 9)
          throw new TypeError("marshaled time format differ");
        let yearExtend = 0;
        for (let i = 0; i < ysize; i++) yearExtend += buf.charCodeAt(9 + i) * 256 ** i;
        year = year === 1900 ? year - yearExtend : year + yearExtend;
      }
      let mon = (p >> 10) & 0xf;
      if (mon >= 12) {
        mon -= 12;
        year += 1;
      }

      const usec = s & 0xfffff;
      let subsecx = new Rational(usec * 1000, 1);
      if (nanoNum != null) {
        subsecx = subsecx.add(numExact(nanoNum).quo(Number(nanoDen)));
      } else if (submicro != null) {
        const ptr = String(submicro);
        let nsec = 0;
        let digit: number;
        end: {
          if (0 < ptr.length) {
            if (10 <= (digit = ptr.charCodeAt(0) >> 4)) break end;
            nsec += digit * 100;
            if (10 <= (digit = ptr.charCodeAt(0) & 0xf)) break end;
            nsec += digit * 10;
          }
          if (1 < ptr.length) {
            if (10 <= (digit = ptr.charCodeAt(1) >> 4)) break end;
            nsec += digit;
          }
          subsecx = subsecx.add(nsec);
        }
      }
      time = Time.utc(
        year,
        mon + 1,
        (p >> 5) & 0x1f,
        p & 0x1f,
        Math.floor(s / 2 ** 26) & 0x3f,
        Math.floor(s / 2 ** 20) & 0x3f,
        subsecx.quo(1000),
      );
    }

    if (gmt) {
      time = time.getutc();
    } else if (offset == null) {
      time = time.getlocal();
    } else {
      time = time.getlocal(offset);
    }
    if (zone != null) {
      let z: unknown;
      try {
        z = rbObjRespondTo(Time, "findTimezone")
          ? (Time as unknown as { findTimezone(zone: unknown): unknown }).findTimezone(zone)
          : null;
      } catch {
        z = null;
      }
      zone = z ?? zone;
      if (typeof zone === "string") time.#vtmZone = zone;
      if (maybeTzobjP(zone)) time = Time.#zoneLocaltime(zone, time) ?? time;
    }
    for (const iv of Object.keys(ivars)) if (iv.startsWith("@")) rbObjIvarSet(time, iv, ivars[iv]);
    return time;
  }

  /** @noRailsEquivalent PERMANENT */
  actsLikeTime(): boolean {
    return true;
  }
}

Time.rfc822 = Time.rfc2822;
Time.iso8601 = Time.xmlschema;
Time.prototype.iso8601 = Time.prototype.xmlschema;

/** `time_s_alloc` (`vendor/ruby/v3.3.11/time.c:1904-1917`). */
function timeSAlloc(klass: typeof Time): Time {
  seatedTime = {
    vtm: null,
    utcOffset: null,
    instant: null,
    epochNs: 0n,
    timeZoneId: null,
    tzmodeUtc: false,
    localZone: false,
    subnano: NO_SUBNANO,
  };
  return new klass(0);
}

rbDefineAllocFunc(Time, timeSAlloc);

/** `time_dup` (`vendor/ruby/v3.3.11/time.c:4058-4064`). */
function timeDup(time: Time): Time {
  const dup = timeSAlloc(rbObjClass(time) as typeof Time);
  Time.prototype.initializeCopy.call(dup, time);
  return dup;
}

for (const seat of ["Temporal.Instant", "Date"]) {
  Object.assign((TEMPORAL_METHOD_TABLE[seat] ??= {}), {
    isUtc: () => false,
    getutc: (self: Temporal.Instant | globalThis.Date) =>
      (self instanceof Temporal.Instant
        ? self
        : Temporal.Instant.fromEpochMilliseconds(self.getTime())
      ).toZonedDateTimeISO("UTC"),
    getlocal: (self: Temporal.Instant | globalThis.Date) =>
      (self instanceof Temporal.Instant
        ? self
        : Temporal.Instant.fromEpochMilliseconds(self.getTime())
      ).toZonedDateTimeISO(nowTimeZoneId()),
  });
  const table = TEMPORAL_METHOD_TABLE[seat];
  table.toTime = (self: Temporal.Instant | globalThis.Date) => {
    const ns =
      self instanceof Temporal.Instant
        ? self.epochNanoseconds
        : BigInt(self.getTime()) * 1_000_000n;
    return Time.at(new Rational(ns, 1_000_000_000n));
  };
  table.xmlschema = (self: Temporal.Instant | globalThis.Date, fractionDigits = 0) =>
    (table.toTime as (self: unknown) => Time)(self).xmlschema(fractionDigits);
  table.iso8601 = table.xmlschema;
}

constSet(TopLevel, "Time", Time);
