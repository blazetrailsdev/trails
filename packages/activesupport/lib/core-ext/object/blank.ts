import { OBJECT_METHOD_TABLE, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Pathname as RubyPathname } from "@blazetrails/ruby-compat/pathname";
import {
  BINARY_METHOD_TABLE,
  STRING_METHOD_TABLE,
  rbDefineMethod,
} from "@blazetrails/ruby-compat/string/method-table";
import * as pathnameBlank from "../pathname/blank.js";
import { TimeWithZone } from "../../time-with-zone.js";
import { stripThenable } from "../../strip-thenable.js";

const BLANK_RE = /^\s*$/;

/** @perf 3x — PERMANENT */
function _startsWithAsciiGraph(value: string | Uint8Array): boolean {
  const c = typeof value === "string" ? value.charCodeAt(0) : value[0];
  return c > 0x20 && c < 0x7f;
}

function isAsyncFunction(fn: object): boolean {
  return Object.prototype.toString.call(fn) === "[object AsyncFunction]";
}

function isPlainObject(value: object): boolean {
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

type TimeValue =
  | Date
  | TimeWithZone
  | Temporal.Instant
  | Temporal.ZonedDateTime
  | Temporal.PlainDate
  | Temporal.PlainDateTime
  | Temporal.PlainTime;

OBJECT_METHOD_TABLE.isBlank = (self: object): boolean => {
  if (rbObjRespondTo(self, "isEmpty")) {
    const empty: unknown = (self as { isEmpty(): unknown }).isEmpty();
    return empty != null && empty !== false;
  } else {
    return false;
  }
};

export class NilClass {
  static isBlank(_value: null | undefined): true {
    return true;
  }
  static isPresent(_value: null | undefined): false {
    return false;
  }
}

export class FalseClass {
  static isBlank(_value: false): true {
    return true;
  }
  static isPresent(_value: false): false {
    return false;
  }
}

export class TrueClass {
  static isBlank(_value: true): false {
    return false;
  }
  static isPresent(_value: true): true {
    return true;
  }
}

export class Symbol {
  static isBlank(value: string | symbol): boolean {
    const str = typeof value === "symbol" ? (value.description ?? "") : value;
    return str.length === 0;
  }
  static isPresent(value: string | symbol): boolean {
    return !Symbol.isBlank(value);
  }
}

export class String {
  static readonly BLANK_RE = BLANK_RE;

  static isBlank(value: string | Uint8Array): boolean {
    return (
      value.length === 0 ||
      (!_startsWithAsciiGraph(value) &&
        BLANK_RE.test(
          typeof value === "string"
            ? value
            : Array.from(value, (c) => globalThis.String.fromCharCode(c)).join(""),
        ))
    );
  }
  static isPresent(value: string | Uint8Array): boolean {
    return !String.isBlank(value);
  }
}

declare module "@blazetrails/ruby-compat/string/method-table" {
  interface StringInstance {
    isBlank(): boolean;
  }
}

STRING_METHOD_TABLE.isBlank = rbDefineMethod(0, (self) => String.isBlank(self.string));
BINARY_METHOD_TABLE.isBlank = (self) => String.isBlank(self);

export class Time {
  static isBlank(_value: TimeValue): false {
    return false;
  }
  static isPresent(_value: TimeValue): true {
    return true;
  }
}

export function isBlank(value: unknown): boolean {
  if (value === null || value === undefined) return NilClass.isBlank(value);
  if (typeof value === "boolean")
    return value ? TrueClass.isBlank(value) : FalseClass.isBlank(value);
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === "symbol") return Symbol.isBlank(value);
  if (typeof value === "string") return String.isBlank(value);
  if (value instanceof Uint8Array) return String.isBlank(new TextDecoder().decode(value));
  if (typeof value === "number" || typeof value === "bigint") return false;
  // boundary: a JS `Date` is one of the `TimeValue`s this arm answers for.
  if (
    value instanceof Date ||
    value instanceof TimeWithZone ||
    value instanceof Temporal.Instant ||
    value instanceof Temporal.ZonedDateTime ||
    value instanceof Temporal.PlainDate ||
    value instanceof Temporal.PlainDateTime ||
    value instanceof Temporal.PlainTime
  )
    return Time.isBlank(value);
  if (value instanceof Set || value instanceof Map) return value.size === 0;
  if (value instanceof RubyPathname) return pathnameBlank.isBlank(value);
  const blank = (value as { isBlank?: unknown }).isBlank;
  if (typeof blank === "function" && !isAsyncFunction(blank)) {
    const result: unknown = (blank as () => unknown).call(value);
    return result != null && result !== false;
  }
  const empty = (value as { isEmpty?: unknown }).isEmpty ?? (value as { empty?: unknown }).empty;
  if (typeof empty === "boolean") return empty;
  if (typeof empty === "function" && !isAsyncFunction(empty)) {
    const result: unknown = (empty as () => unknown).call(value);
    return result != null && result !== false;
  }
  if (typeof value === "object" && isPlainObject(value)) return Object.keys(value).length === 0;
  return false;
}

export function isPresent(value: { isBlank(): Promise<boolean> }): Promise<boolean>;
export function isPresent(value: unknown): boolean;
export function isPresent(value: unknown): boolean | Promise<boolean> {
  const blank = (value as { isBlank?: unknown } | null | undefined)?.isBlank;
  if (typeof blank === "function" && isAsyncFunction(blank)) {
    return (blank.call(value) as Promise<boolean>).then((result) => !result);
  }
  return !isBlank(value);
}

export function presence<T extends { isBlank(): Promise<boolean> }>(
  value: T,
): Promise<(T extends PromiseLike<unknown> ? Omit<T, "then"> : T) | null>;
export function presence<T>(value: T): T | null;
export function presence<T>(value: T): T | null | Promise<unknown> {
  const present = isPresent(value as unknown) as boolean | Promise<boolean>;
  if (typeof present !== "boolean") {
    return present.then((p) => {
      if (!p) return null;
      if (typeof (value as { then?: unknown }).then !== "function") return value;
      return stripThenable(value as object);
    });
  }
  return present ? value : null;
}
