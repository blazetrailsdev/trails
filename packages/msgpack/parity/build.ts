import { DateTime, Date as RubyDate, Time } from "@blazetrails/date";
import { Entry } from "@blazetrails/activesupport/cache/entry";
import {
  Duration,
  HashWithIndifferentAccess,
  SafeBuffer,
  TimeWithZone,
  TimeZone,
  isHtmlSafe,
  isPlainObject,
} from "@blazetrails/activesupport";
import { ExtensionValue } from "@blazetrails/msgpack";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { BigDecimal } from "@blazetrails/ruby-compat/big-decimal";
import { Complex, complex } from "@blazetrails/ruby-compat/complex";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { constSet, rbObjDup } from "@blazetrails/ruby-compat/include";
import { IPAddr } from "@blazetrails/ruby-compat/ipaddr";
import { rbDbl2num, rbFloatTypeP } from "@blazetrails/ruby-compat/numeric";
import { TopLevel, rbCDate, rbModName, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { Range } from "@blazetrails/ruby-compat/range";
import { Rational, rational } from "@blazetrails/ruby-compat/rational";
import { rbRegToS } from "@blazetrails/ruby-compat/regexp";
import { Set as RubySet } from "@blazetrails/ruby-compat/set";
import { Struct } from "@blazetrails/ruby-compat/struct";
import { Generic, URI } from "@blazetrails/ruby-compat/uri";
import { hex, type ObjectClass, type Pair, type Spec } from "./value-spec.js";

export type Description = [string, ...(string | Description)[]];

export interface EncryptionMessage {
  payload: unknown;
  headers: { toH(): Iterable<[string | symbol, unknown]> };
}

export type MessageClass = new (options: { payload: never; headers: never }) => EncryptionMessage;

let messageClass: MessageClass | null = null;

export function seatMessage(klass: MessageClass): void {
  messageClass = klass;
}

function utf8Text(value: unknown): string {
  if (typeof value !== "string") throw new ArgumentError("not a UTF-8 String");
  return value;
}

class HasValue extends Struct.new("value") {
  declare value: string;
}

export class ParityFromMsgpackExt extends HasValue {
  static fromMsgpackExt(string: unknown): ParityFromMsgpackExt {
    return new this(utf8Text(string).replace(/!$/, ""));
  }
  toMsgpackExt(): string {
    return `${this.value}!`;
  }
}

export class ParityJsonCreate extends HasValue {
  static jsonCreate(hash: unknown): ParityJsonCreate {
    return new this(utf8Text(isPlainObject(hash) ? (hash.value ?? null) : null));
  }
  asJson(): { value: string } {
    return { value: this.value };
  }
}

export class ParityUnserializable extends HasValue {}

class ParityMissing extends ParityFromMsgpackExt {}

constSet(TopLevel, "ParityFromMsgpackExt", ParityFromMsgpackExt);
constSet(TopLevel, "ParityJsonCreate", ParityJsonCreate);
constSet(TopLevel, "ParityUnserializable", ParityUnserializable);

const OBJECT_CLASSES: Record<ObjectClass, new (value: string) => HasValue> = {
  ParityFromMsgpackExt,
  ParityJsonCreate,
  ParityUnserializable,
  ParityMissing,
};

const REGEXP_FLAGS: Record<string, string> = { m: "s", i: "i" };

const regexpFlags = (opts: string): string =>
  Array.from(opts, (opt) => REGEXP_FLAGS[opt] ?? opt).join("");

function regexpSource(source: string): string {
  return source.replace(
    /\\[^]|\(\?([mix]*)-?([mix]*):/g,
    (group: string, on: string | undefined, off: string | undefined) =>
      on || off ? `(?${regexpFlags(on!)}${off && `-${regexpFlags(off)}`}:` : group,
  );
}

const utf8 = new TextDecoder("utf-8", { ignoreBOM: true });

function unhex({ bytes, times }: { bytes: string; times?: string }): Uint8Array {
  const buffer = Buffer.from(bytes, "hex");
  return Uint8Array.from(
    times === undefined
      ? buffer
      : Buffer.concat(Array.from({ length: Number(times) }, () => buffer)),
  );
}

function hash(pairs: Pair[]): Hash<unknown, unknown> {
  const h = new Hash<unknown, unknown>();
  for (const [k, v] of pairs) h.set(build(k), build(v));
  return h;
}

export function buildInteger(v: string): number | bigint {
  const n = BigInt(v);
  return Number.isSafeInteger(Number(n)) ? Number(n) : n;
}

export function build(spec: Spec): unknown {
  switch (spec.t) {
    case "nil":
      return null;
    case "bool":
      return spec.v === "true";
    case "int":
      return spec.js === "bigint" ? BigInt(spec.v) : buildInteger(spec.v);
    case "float":
      return rbDbl2num(Number(spec.v));
    case "str":
      return spec.enc === "ASCII-8BIT" ? unhex(spec) : utf8.decode(unhex(spec));
    case "bin":
      return unhex(spec);
    case "sym":
      return Symbol.for(utf8.decode(unhex(spec)));
    case "array": {
      const v = spec.v.map(build);
      return spec.times === undefined
        ? v
        : Array.from({ length: Number(spec.times) }, () => v).flat();
    }
    case "map": {
      const h = hash(spec.v);
      for (let i = 0; i < Number(spec.times ?? 0); i++) h.set(i, null);
      return h;
    }
    case "nest": {
      let v = build(spec.v);
      for (let i = 0; i < Number(spec.depth); i++) v = [v];
      return v;
    }
    case "ext":
      return new ExtensionValue(Number(spec.type), unhex(spec));
    case "bigdecimal":
      return new BigDecimal(spec.v);
    case "rational":
      return rational(BigInt(spec.n), BigInt(spec.d));
    case "complex":
      return complex(build(spec.re), build(spec.im));
    case "date":
      return RubyDate.civil(Number(spec.y), Number(spec.m), Number(spec.d));
    case "datetime":
      return DateTime.civil(
        Number(spec.y),
        Number(spec.m),
        Number(spec.d),
        Number(spec.h),
        Number(spec.mi),
        rational(Number(spec.s)).add(rational(Number(spec.ns), 1_000_000_000)),
        rational(Number(spec.off), 86_400),
      );
    case "time":
      return Time.at(buildInteger(spec.sec), Number(spec.nsec), "nanosecond", {
        in: Number(spec.off),
      });
    case "twz":
      return new TimeWithZone(
        Time.at(buildInteger(spec.sec), Number(spec.nsec), "nanosecond", { in: "UTC" }),
        TimeZone.find(spec.zone)!,
      );
    case "timezone":
      return TimeZone.find(spec.name);
    case "duration":
      return new Duration(
        build(spec.value) as number,
        Object.fromEntries(spec.parts.map(([k, v]) => [k, build(v)])),
      );
    case "range":
      return new Range(build(spec.begin), build(spec.end), spec.excl === "true");
    case "set":
      return new RubySet(spec.v.map(build));
    case "uri":
      return URI.parse(spec.v);
    case "ipaddr":
      return new IPAddr(spec.v);
    case "pathname":
      return new Pathname(spec.v);
    case "regexp":
      return new RegExp(regexpSource(spec.source), regexpFlags(spec.opts));
    case "hwia": {
      const h = new HashWithIndifferentAccess(hash(spec.v));
      if (spec.default) h.setDefault(build(spec.default));
      if (spec.proc) h.setDefaultProc(() => null);
      return h;
    }
    case "safebuffer": {
      const buffer = new SafeBuffer(spec.v);
      if (spec.safe === "false") buffer.subBang(/$/, "");
      return buffer;
    }
    case "object":
      return new OBJECT_CLASSES[spec.class](spec.v);
    case "entry":
      return new Entry(build(spec.v), {
        expiresAt: build(spec.expiresAt) as number | null,
        version: build(spec.version) as string | Uint8Array | null,
      });
    case "message":
      if (!messageClass) throw new Error("no encryption surface is seated");
      return new messageClass({
        payload: build(spec.p) as never,
        headers: spec.h.reduce(
          (headers, [k, v]) => headers.set(Symbol.for(k), build(v)),
          new Hash<symbol, unknown>(),
        ) as never,
      });
    case "packed":
      return unhex(spec);
    case "stream":
      throw new Error("a stream has no value");
  }
}

function floatHex(value: number): string {
  const bytes = new Uint8Array(8);
  new DataView(bytes.buffer).setFloat64(0, value);
  return hex(bytes);
}

function pairs(entries: Iterable<[unknown, unknown]>): Description[] {
  return Array.from(entries, ([k, v]) => [describe(k), describe(v)] as unknown as Description);
}

export function isHash(value: unknown): boolean {
  if (value instanceof HashWithIndifferentAccess) return false;
  return value instanceof Hash || isPlainObject(value);
}

export function describe(value: unknown): Description {
  if (value instanceof Generic && Object.isFrozen(value)) value = rbObjDup(value);
  if (value == null) return ["nil"];
  if (typeof value === "boolean") return ["bool", String(value)];
  if (rbFloatTypeP(value)) return ["float", floatHex(Number(value))];
  if (typeof value === "number" || typeof value === "bigint") return ["int", String(BigInt(value))];
  if (typeof value === "string") {
    return ["str", hex(value)];
  }
  if (value instanceof SafeBuffer) {
    return ["safebuffer", hex(value.toString()), String(isHtmlSafe(value))];
  }
  if (value instanceof Uint8Array) return ["bin", hex(value)];
  if (typeof value === "symbol") return ["sym", hex(value.description!)];
  if (Array.isArray(value)) return ["array", ...value.map(describe)];
  if (value instanceof HashWithIndifferentAccess) return ["hwia", ...pairs(value)];
  if (value instanceof Hash) return ["map", ...pairs(value)];
  if (value instanceof ExtensionValue) {
    return ["ext", String(value.type), hex(value.payload)];
  }
  if (value instanceof Duration) {
    const parts = value._parts();
    return [
      "duration",
      describe(value.value),
      ...Duration.PARTS.filter((part) => Object.hasOwn(parts, part)).map((part): Description => [
        part,
        describe(parts[part]),
      ]),
    ];
  }
  if (value instanceof BigDecimal) return ["bigdecimal", value.toString()];
  if (value instanceof Rational) {
    return ["rational", String(value.numerator), String(value.denominator)];
  }
  if (value instanceof Complex) {
    return ["complex", describe(value.real), describe(value.imaginary)];
  }
  if (value instanceof TimeWithZone) {
    const utc = value.utc();
    return ["twz", String(utc.tvSec()), String(utc.tvNsec), hex(value.timeZone.name)];
  }
  if (value instanceof DateTime) {
    return [
      "datetime",
      ...[value.jd, value.hour, value.min, value.sec].map(String),
      fraction(value.secFraction),
      fraction(value.offset),
    ];
  }
  if (value instanceof Temporal.PlainDate) {
    return ["date", String(value.since("1970-01-01", { largestUnit: "day" }).days + 2440588)];
  }
  if (value instanceof rbCDate) return ["date", String((value as RubyDate).jd)];
  if (value instanceof Time) {
    return ["time", String(value.tvSec()), String(value.tvNsec), String(value.utcOffset)];
  }
  if (value instanceof TimeZone) return ["timezone", hex(value.name)];
  if (value instanceof Range) {
    return ["range", describe(value.begin), describe(value.end), String(value.excludeEnd)];
  }
  if (value instanceof Set) return ["set", ...Array.from(value, describe)];
  if (value instanceof Generic) {
    return ["uri", String(rbModName(value.constructor)), hex(value.toString())];
  }
  if (value instanceof IPAddr) return ["ipaddr", hex(value.toString()), String(value.prefix)];
  if (value instanceof Pathname) return ["pathname", hex(value.toString())];
  if (value instanceof RegExp) return ["regexp", hex(rbRegToS(value, "onig"))];
  if (value instanceof HasValue) return ["object", value.constructor.name, hex(value.value)];
  if (value instanceof Entry) {
    return ["entry", describe(value.value), describe(value.expiresAt), describe(value.version)];
  }
  if (messageClass && value instanceof messageClass) {
    return [
      "message",
      describe(value.payload),
      ...Array.from(value.headers.toH(), ([k, v]): Description => [
        `header:${hex(rbObjAsString(k))}`,
        describe(v),
      ]),
    ];
  }
  if (Object.getPrototypeOf(value) === Object.prototype) {
    return ["map", ...pairs(Object.entries(value))];
  }
  return ["other", String(rbModName(value.constructor))];
}

function fraction(value: Rational): string {
  return `${value.numerator}/${value.denominator}`;
}

export function canonicalize(value: unknown): string {
  return JSON.stringify(describe(value));
}
