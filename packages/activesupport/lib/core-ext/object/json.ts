import { Data as RubyData, isStruct, type StructInstance } from "@blazetrails/ruby-compat/struct";
import { IO as RubyIO } from "@blazetrails/ruby-compat/io";
import { Date as RubyDate, DateTime as RubyDateTime, Time as RubyTime } from "@blazetrails/date";

import { ActiveSupportJSON } from "../../json.js";
import { Encoding, type EncodeOptions } from "../../json/encoding.js";
import { ARRAY_METHOD_TABLE } from "@blazetrails/ruby-compat/array";
import { Hash as RubyHash } from "@blazetrails/ruby-compat/hash";
import { JSON as RubyJSON } from "@blazetrails/ruby-compat/json";
import { Kernel } from "@blazetrails/ruby-compat/include";
import { rbModDefineMethod, toS } from "@blazetrails/ruby-compat/object";
import { Range as RangeValue } from "@blazetrails/ruby-compat/range";
import { STRING_METHOD_TABLE } from "@blazetrails/ruby-compat/string/method-table";
import { BigDecimal as BigDecimalValue } from "../big-decimal/conversions.js";
import * as instanceVariables from "./instance-variables.js";
import { formattedOffset } from "../time/conversions.js";

export interface ToJsonWithActiveSupportEncoderHost {
  asJson(options?: EncodeOptions | null): unknown;
}

function toJSON(this: ToJsonWithActiveSupportEncoderHost, options: string): unknown;
function toJSON(this: ToJsonWithActiveSupportEncoderHost, options?: EncodeOptions | null): string;
function toJSON(
  this: ToJsonWithActiveSupportEncoderHost,
  options?: EncodeOptions | RubyJSON.State | string | null,
): unknown {
  if (options instanceof RubyJSON.State) {
    return toS(this);
  } else if (typeof options === "string") {
    return rawJsonBignums(this.asJson());
  } else {
    return ActiveSupportJSON.encode(this, options ?? undefined);
  }
}

/**
 * @noRailsEquivalent PERMANENT
 * @perf 8x — PERMANENT
 */
function rawJsonBignums(value: unknown): unknown {
  if (typeof value === "bigint") {
    const rawJSON = Reflect.get(globalThis.JSON, "rawJSON") as (text: string) => unknown;
    return rawJSON(value.toString());
  }
  if (globalThis.Array.isArray(value)) {
    let result: unknown[] | null = null;
    for (let i = 0; i < value.length; i++) {
      const v = rawJsonBignums(value[i]);
      if (result === null) {
        if (v === value[i]) continue;
        result = value.slice(0, i);
      }
      result.push(v);
    }
    return result ?? value;
  }
  if (
    value !== null &&
    typeof value === "object" &&
    globalThis.Object.getPrototypeOf(value) === globalThis.Object.prototype
  ) {
    let result: Record<string, unknown> | null = null;
    for (const key of globalThis.Object.keys(value)) {
      const v = rawJsonBignums((value as Record<string, unknown>)[key]);
      if (result === null) {
        if (v === (value as Record<string, unknown>)[key]) continue;
        result = { ...(value as Record<string, unknown>) };
      }
      result[key] = v;
    }
    return result ?? value;
  }
  return value;
}

export const ToJsonWithActiveSupportEncoder = { toJSON };

export interface ToJsonWithActiveSupportEncoder {
  toJSON(options: string): unknown;
  toJSON(options?: EncodeOptions | null): string;
}

rbModDefineMethod(RubyHash, "toJson", toJSON);

export class Module {
  static asJson(value: { name: string }, options: EncodeOptions | null = null): string {
    return value.name;
  }
}

export class Object {
  static asJson(value: object, options: EncodeOptions | null = null): unknown {
    const frame = enterCycle(value);
    if (frame === null) return null;
    try {
      if (typeof (value as { toHash?: unknown }).toHash === "function") {
        return Hash.asJson((value as { toHash(): unknown }).toHash(), options);
      }
      return Hash.asJson(instanceVariables.Object.instanceValues(value), options);
    } finally {
      frame.leave();
    }
  }
}

declare module "@blazetrails/ruby-compat/include" {
  interface KernelModule {
    asJson(this: object, options?: EncodeOptions | null): unknown;
  }
}

Kernel.asJson = function (this: object, options: EncodeOptions | null = null) {
  return Object.asJson(this, options);
};

export class TrueClass {
  static asJson(value: boolean, options: EncodeOptions | null = null): boolean {
    return value;
  }
}

export class NilClass {
  static asJson(_value: null | undefined, options: EncodeOptions | null = null): null {
    return null;
  }
}

export class String {
  static asJson(value: string, options: EncodeOptions | null = null): string {
    return value;
  }
}

export class Symbol {
  static asJson(value: symbol, options: EncodeOptions | null = null): string {
    return value.description!;
  }
}

declare module "@blazetrails/ruby-compat/string/method-table" {
  interface StringInstance {
    asJson(options?: EncodeOptions | null): string;
  }
}

STRING_METHOD_TABLE.asJson = (self, options = null) => String.asJson(self.string, options);

export class Numeric {
  static asJson(value: number | bigint, options: EncodeOptions | null = null): number | bigint {
    return value;
  }
}

export class Float {
  static asJson(value: number, options: EncodeOptions | null = null): number | null {
    return globalThis.Number.isFinite(globalThis.Number(value)) ? value : null;
  }
}

export class BigDecimal {
  static asJson(value: BigDecimalValue, options: EncodeOptions | null = null): string {
    return value.toString();
  }
}

export class Regexp {
  static asJson(value: RegExp, options: EncodeOptions | null = null): string {
    return globalThis.String(value);
  }
}

export class Enumerable {
  static asJson(value: Iterable<unknown>, options: EncodeOptions | null = null): unknown[] | null {
    return Array.asJson([...value], options);
  }
}

export class IO {
  static asJson(value: RubyIO, _options: EncodeOptions | null = null): string {
    return toS(value);
  }
}

export class Range {
  static asJson(value: RangeValue<unknown>, options: EncodeOptions | null = null): string {
    return value.toS();
  }
}

function enterCycle(value: object): CycleFrame | null {
  if (inProgress.has(value)) return null;
  if (memo.has(value)) return { claim: () => memo.get(value), leave: () => {} } as CycleFrame;
  inProgress.add(value);
  depth += 1;
  return {
    claim: (container) => {
      memo.set(value, container);
      return container;
    },
    leave: () => {
      inProgress.delete(value);
      depth -= 1;
      if (depth === 0) memo = new WeakMap();
    },
  };
}

interface CycleFrame {
  claim<T extends object>(container: T): T;
  leave(): void;
}

let depth = 0;
const inProgress = new WeakSet<object>();
let memo = new WeakMap<object, unknown>();

export class Array {
  static asJson(value: unknown[], options: EncodeOptions | null = null): unknown[] | null {
    const frame = enterCycle(value);
    if (frame === null) return null;
    const result = frame.claim<unknown[]>([]);
    try {
      if (options) {
        if (!globalThis.Object.isFrozen(options))
          options = globalThis.Object.freeze({ ...options });
        for (const v of value) result.push(asJson(v, options));
      } else {
        for (const v of value) result.push(asJson(v));
      }
    } finally {
      frame.leave();
    }
    return result;
  }
}

ARRAY_METHOD_TABLE.asJson = (self, options: EncodeOptions | null = null) =>
  Array.asJson(self, options);

export class Hash {
  /** @perf 2x — PERMANENT */
  static asJson(
    value: unknown,
    options: EncodeOptions | null = null,
  ): Record<string, unknown> | null {
    const entries =
      value instanceof Map
        ? [...value.entries()]
        : globalThis.Object.entries(value as globalThis.Record<string, unknown>);

    let subset = entries;
    if (options) {
      let attrs: unknown;
      if ((attrs = options.only) != null && attrs !== false) {
        const keys = new Set(
          (globalThis.Array.isArray(attrs) ? attrs : [attrs]).map(globalThis.String),
        );
        subset = entries.filter(([k]) => keys.has(globalThis.String(k)));
      } else if ((attrs = options.except) != null && attrs !== false) {
        const keys = new Set(
          (globalThis.Array.isArray(attrs) ? attrs : [attrs]).map(globalThis.String),
        );
        subset = entries.filter(([k]) => !keys.has(globalThis.String(k)));
      }
    }

    const frame = enterCycle(value as object);
    if (frame === null) return null;
    const result = frame.claim<globalThis.Record<string, unknown>>({});
    try {
      if (options) {
        if (!globalThis.Object.isFrozen(options))
          options = globalThis.Object.freeze({ ...options });
        for (const [k, v] of subset) {
          const key = typeof k === "string" ? k : toS(k);
          if (key !== "__proto__") result[key] = asJson(v, options);
          else {
            globalThis.Object.defineProperty(result, key, {
              value: asJson(v, options),
              writable: true,
              enumerable: true,
              configurable: true,
            });
          }
        }
      } else {
        for (const [k, v] of subset) {
          const key = typeof k === "string" ? k : toS(k);
          if (key !== "__proto__") result[key] = asJson(v);
          else {
            globalThis.Object.defineProperty(result, key, {
              value: asJson(v),
              writable: true,
              enumerable: true,
              configurable: true,
            });
          }
        }
      }
    } finally {
      frame.leave();
    }
    return result;
  }
}

export class Time {
  static asJson(
    value: RubyTime | Temporal.Instant | Temporal.ZonedDateTime,
    options: EncodeOptions | null = null,
  ): string {
    const digits =
      Encoding.timePrecision as Temporal.PlainTimeToStringOptions["fractionalSecondDigits"];

    if (value instanceof RubyTime) {
      if (Encoding.useStandardJsonTimeFormat) return value.xmlschema(Encoding.timePrecision);
      return `${value.strftime("%Y/%m/%d %H:%M:%S")} ${formattedOffset(value, false)}`;
    }

    if (value instanceof Temporal.Instant) {
      if (Encoding.useStandardJsonTimeFormat) {
        return value.toString({ fractionalSecondDigits: digits });
      }
      return slashFormat(value.toZonedDateTimeISO("UTC"), "+0000");
    }

    if (Encoding.useStandardJsonTimeFormat) {
      const formatted = value.toString({ fractionalSecondDigits: digits, timeZoneName: "never" });
      return value.offsetNanoseconds === 0 ? `${formatted.slice(0, -6)}Z` : formatted;
    }
    return slashFormat(value, value.offset.replaceAll(":", ""));
  }
}

export class Date {
  static asJson(
    value: Temporal.PlainDate | RubyDate,
    options: EncodeOptions | null = null,
  ): string {
    if (value instanceof RubyDate) {
      if (Encoding.useStandardJsonTimeFormat) {
        return value.strftime("%Y-%m-%d");
      } else {
        return value.strftime("%Y/%m/%d");
      }
    }
    if (Encoding.useStandardJsonTimeFormat) {
      return value.toString();
    } else {
      return `${value.year}/${pad2(value.month)}/${pad2(value.day)}`;
    }
  }
}

export class DateTime {
  static asJson(
    value: Temporal.PlainDateTime | RubyDateTime,
    options: EncodeOptions | null = null,
  ): string {
    if (value instanceof RubyDateTime) {
      if (Encoding.useStandardJsonTimeFormat) {
        return value.xmlschema(Encoding.timePrecision);
      } else {
        return value.strftime("%Y/%m/%d %H:%M:%S %z");
      }
    }
    const digits =
      Encoding.timePrecision as Temporal.PlainTimeToStringOptions["fractionalSecondDigits"];

    if (Encoding.useStandardJsonTimeFormat) {
      return `${value.toString({ fractionalSecondDigits: digits })}+00:00`;
    } else {
      return slashFormat(value, "+0000");
    }
  }
}

export class Generic {
  static asJson(value: URL, options: EncodeOptions | null = null): string {
    return value.toString();
  }
}

export class Data {
  static asJson(value: RubyData, options: EncodeOptions | null = null): unknown {
    return Hash.asJson(value.toH(), options);
  }
}

export class Struct {
  static asJson(value: StructInstance, options: EncodeOptions | null = null): unknown {
    return Hash.asJson(value.toH(), options);
  }
}

export class Exception {
  static asJson(value: Error, options: EncodeOptions | null = null): string {
    return value.message;
  }
}

function slashFormat(
  value: Temporal.ZonedDateTime | Temporal.PlainDateTime,
  offset: string,
): string {
  return (
    `${value.year}/${pad2(value.month)}/${pad2(value.day)} ` +
    `${pad2(value.hour)}:${pad2(value.minute)}:${pad2(value.second)} ${offset}`
  );
}

function pad2(value: number): string {
  return globalThis.String(value).padStart(2, "0");
}

/** @noRailsEquivalent PERMANENT */
export function isPlainObject(value: object): boolean {
  const proto = globalThis.Object.getPrototypeOf(value);
  return proto === globalThis.Object.prototype || proto === null;
}

/** @perf 2x — PERMANENT */
export function asJson(value: unknown, options?: EncodeOptions | null): unknown {
  if (value == null) return NilClass.asJson(value, options);
  if (typeof value === "boolean") return TrueClass.asJson(value, options);
  if (typeof value === "string") return String.asJson(value, options);
  if (typeof value === "symbol") return Symbol.asJson(value, options);
  if (value instanceof Uint8Array) return String.asJson(new TextDecoder().decode(value), options);
  if (typeof value === "number" || value instanceof globalThis.Number) {
    return Float.asJson(value as number, options);
  }
  if (typeof value === "bigint") return Numeric.asJson(value, options);

  const own = (value as { asJson?: (o?: unknown) => unknown }).asJson;
  if (typeof own === "function") return own.call(value, options);

  if (typeof value === "function") return Module.asJson(value, options);
  if (globalThis.Array.isArray(value)) return Array.asJson(value, options);
  if (isPlainObject(value)) return Hash.asJson(value, options);

  if (
    value instanceof RubyTime ||
    value instanceof Temporal.Instant ||
    value instanceof Temporal.ZonedDateTime
  ) {
    return Time.asJson(value, options);
  }
  if (value instanceof RubyDateTime) return DateTime.asJson(value, options);
  if (value instanceof RubyDate) return Date.asJson(value, options);
  if (value instanceof Temporal.PlainDate) return Date.asJson(value, options);
  if (value instanceof RubyDateTime || value instanceof Temporal.PlainDateTime)
    return DateTime.asJson(value, options);
  if (value instanceof BigDecimalValue) return BigDecimal.asJson(value, options);
  if (value instanceof RubyData) return Data.asJson(value, options);
  if (isStruct(value)) return Struct.asJson(value, options);
  if (value instanceof RubyIO) return IO.asJson(value, options);
  if (value instanceof RegExp) return Regexp.asJson(value, options);
  if (value instanceof Error) return Exception.asJson(value, options);
  if (value instanceof URL) return Generic.asJson(value, options);
  if (globalThis.Array.isArray(value)) return Array.asJson(value, options);
  if (value instanceof RangeValue) return Range.asJson(value, options);
  if (value instanceof Map || isPlainObject(value)) return Hash.asJson(value, options);
  if (
    typeof (value as { [globalThis.Symbol.iterator]?: unknown })[globalThis.Symbol.iterator] ===
    "function"
  ) {
    return Enumerable.asJson(value as Iterable<unknown>, options);
  }

  return Object.asJson(value, options);
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => ToJsonWithActiveSupportEncoder, null, "ActiveSupport::ToJsonWithActiveSupportEncoder"],
  [() => Generic, null, "URI::Generic"],
]);
