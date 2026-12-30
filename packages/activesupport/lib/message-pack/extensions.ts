import { MessagePack, type Factory, type Packer, type Unpacker } from "@blazetrails/msgpack";
import { zip } from "@blazetrails/ruby-compat/array";
import { extend, constSet } from "@blazetrails/ruby-compat/include";
import { ActiveSupport } from "../namespaces.js";
import type { Serializer } from "./serializer.js";
import { HashWithIndifferentAccess } from "../hash-with-indifferent-access.js";
import { Date, DateTime, Time } from "@blazetrails/date";
import { BigDecimal } from "@blazetrails/ruby-compat/big-decimal";
import { Complex, complex } from "@blazetrails/ruby-compat/complex";
import { IPAddr } from "@blazetrails/ruby-compat/ipaddr";
import { rbObjMethod } from "@blazetrails/ruby-compat/method";
import { NameError } from "@blazetrails/ruby-compat/name-error";
import { rbNumZeroP, rbPlus } from "@blazetrails/ruby-compat/numeric";
import {
  rbCDate,
  rbCDateTime,
  rbCInteger,
  rbCSymbol,
  rbInspect,
  rbMethodCheck,
  rbModName,
  rbModToS,
  rbObjClass,
  toS,
} from "@blazetrails/ruby-compat/object";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { Range } from "@blazetrails/ruby-compat/range";
import { Rational, rational } from "@blazetrails/ruby-compat/rational";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { rbRegInitStr, rbRegToS } from "@blazetrails/ruby-compat/regexp";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Set as RbSet } from "@blazetrails/ruby-compat/set";
import { URI } from "@blazetrails/ruby-compat/uri/common";
import { Generic } from "@blazetrails/ruby-compat/uri/generic";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { Duration, type DurationParts } from "../duration.js";
import { compact, valuesAt } from "../hash-utils.js";
import { TimeWithZone } from "../time-with-zone.js";
import { SafeBuffer, isHtmlSafe } from "../core-ext/string/output-safety.js";
import { atWithoutCoercion } from "../core-ext/time/calculations.js";
import { TimeZone } from "../values/time-zone.js";
import type { Timezone } from "@blazetrails/tzinfo";

const JD_UNIX_EPOCH = 2440588;

const UNIX_EPOCH_DATE = Temporal.PlainDate.from("1970-01-01");

function julianDay(date: Temporal.PlainDate): number {
  return JD_UNIX_EPOCH + date.since(UNIX_EPOCH_DATE, { largestUnit: "day" }).days;
}

export class UnserializableObjectError extends Error {}
export class MissingClassError extends Error {}

export interface ObjectClass {
  name: string;
  fromMsgpackExt?: (data: unknown) => unknown;
  jsonCreate?: (data: unknown) => unknown;
}

const LOAD_WITH_MSGPACK_EXT = 0;
const LOAD_WITH_JSON_CREATE = 1;

function classOf(value: object): ObjectClass {
  return (value as { constructor: ObjectClass }).constructor;
}

export const Extensions = {
  /**
   * Mirrors `ActiveSupport::MessagePack::Extensions#install`
   * (`vendor/rails/v8.1.4.1/activesupport/lib/active_support/message_pack/extensions.rb:21-116`).
   *
   * Type 16 passes functions where Rails passes `:to_s` / `:new`. The payload
   * is MRI's `Regexp#to_s`, with MRI's option letters (`option_to_str`,
   * `vendor/ruby/v3.3.11/re.c:322`). A JS `RegExp`'s `toString` and constructor
   * are JS's, and ruby-compat's `Regexp#to_s` writes JS option letters, so the
   * MRI spelling is asked for by name: `rbRegToS(regexp, "onig")`, read back
   * by `rbRegInitStr` (`rb_reg_init_str`, `re.c:3360`).
   */
  install(registry: Factory | Serializer): void {
    registry.registerType(0, rbCSymbol, {
      packer: "toMsgpackExt",
      unpacker: "fromMsgpackExt",
      optimizedSymbolsParsing: true,
    });

    registry.registerType(1, rbCInteger, {
      packer: rbObjMethod(MessagePack.Bigint, "toMsgpackExt"),
      unpacker: rbObjMethod(MessagePack.Bigint, "fromMsgpackExt"),
      oversizedIntegerExtension: true,
    });

    registry.registerType(2, BigDecimal, {
      packer: "_dump",
      unpacker: "_load",
    });

    registry.registerType(3, Rational, {
      packer: Extensions.writeRational,
      unpacker: Extensions.readRational,
      recursive: true,
    });

    registry.registerType(4, Complex, {
      packer: Extensions.writeComplex,
      unpacker: Extensions.readComplex,
      recursive: true,
    });

    registry.registerType(5, rbCDateTime, {
      packer: Extensions.writeDatetime,
      unpacker: Extensions.readDatetime,
      recursive: true,
    });

    registry.registerType(6, rbCDate, {
      packer: Extensions.writeDate,
      unpacker: Extensions.readDate,
      recursive: true,
    });

    registry.registerType(7, Time, {
      packer: Extensions.writeTime,
      unpacker: Extensions.readTime,
      recursive: true,
    });

    registry.registerType(8, TimeWithZone, {
      packer: Extensions.writeTimeWithZone,
      unpacker: Extensions.readTimeWithZone,
      recursive: true,
    });

    registry.registerType(9, TimeZone, {
      packer: Extensions.dumpTimeZone,
      unpacker: Extensions.loadTimeZone,
    });

    registry.registerType(10, Duration, {
      packer: Extensions.writeDuration,
      unpacker: Extensions.readDuration,
      recursive: true,
    });

    registry.registerType(11, Range, {
      packer: Extensions.writeRange,
      unpacker: Extensions.readRange,
      recursive: true,
    });

    registry.registerType(12, Set, {
      packer: Extensions.writeSet,
      unpacker: Extensions.readSet,
      recursive: true,
    });

    registry.registerType(13, Generic, {
      packer: "toString",
      unpacker: rbObjMethod(URI, "parse"),
    });

    registry.registerType(14, IPAddr, {
      packer: Extensions.writeIpaddr,
      unpacker: Extensions.readIpaddr,
      recursive: true,
    });

    registry.registerType(15, Pathname, {
      packer: "toString",
      unpacker: "new",
    });

    registry.registerType(16, RegExp, {
      packer: (regexp: RegExp) => rbRegToS(regexp, "onig"),
      unpacker: rbRegInitStr,
    });

    registry.registerType(17, HashWithIndifferentAccess, {
      packer: Extensions.writeHashWithIndifferentAccess,
      unpacker: Extensions.readHashWithIndifferentAccess,
      recursive: true,
    });

    registry.registerType(18, SafeBuffer, {
      packer: Extensions.writeSafeBuffer,
      unpacker: Extensions.readSafeBuffer,
      recursive: true,
    });
  },

  installUnregisteredTypeError(registry: Factory): void {
    registry.registerType(127, Object, {
      packer: Extensions.raiseUnserializable,
      unpacker: Extensions.raiseInvalidFormat,
    });
  },

  installUnregisteredTypeFallback(registry: Factory): void {
    registry.registerType(127, Object, {
      packer: Extensions.writeObject,
      unpacker: Extensions.readObject,
      recursive: true,
    });
  },

  writeRational(rational: Rational, packer: Packer): void {
    packer.write(rational.numerator);
    if (!(rational.numerator === 0n)) packer.write(rational.denominator);
  },

  readRational(unpacker: Unpacker): Rational {
    const numerator = rbMethodCheck(unpacker, "read").read() as number | bigint;
    return rational(numerator, rbNumZeroP(numerator) ? 1 : (unpacker.read() as number | bigint));
  },

  writeComplex(complex: Complex, packer: Packer): void {
    packer.write(complex.real);
    packer.write(complex.imaginary);
  },

  readComplex(unpacker: Unpacker): Complex {
    return complex(rbMethodCheck(unpacker, "read").read(), unpacker.read());
  },

  /** @inventedArm if — PERMANENT */
  writeDatetime(
    datetime: DateTime | Temporal.PlainDateTime | Temporal.ZonedDateTime,
    packer: Packer,
  ): void {
    if (!(datetime instanceof DateTime)) datetime = new DateTime(datetime);
    packer.write(datetime.jd);
    packer.write(datetime.hour);
    packer.write(datetime.min);
    packer.write(datetime.sec);
    Extensions.writeRational(datetime.secFraction, packer);
    Extensions.writeRational(datetime.offset, packer);
  },

  readDatetime(unpacker: Unpacker): DateTime {
    return DateTime.jd(
      rbMethodCheck(unpacker, "read").read() as number,
      unpacker.read() as number,
      unpacker.read() as number,
      rbPlus(unpacker.read(), Extensions.readRational(unpacker)) as Rational,
      Extensions.readRational(unpacker),
    );
  },

  writeDate(date: Temporal.PlainDate, packer: Packer): void {
    packer.write(julianDay(date));
  },

  /** @missingRailsArgs jd — PERMANENT */
  readDate(unpacker: Unpacker): Temporal.PlainDate {
    return Date.jd(rbMethodCheck(unpacker, "read").read() as number, Date.GREGORIAN);
  },

  writeTime(time: Time, packer: Packer): void {
    packer.write(time.tvSec());
    packer.write(time.tvNsec);
    packer.write(time.utcOffset);
  },

  readTime(unpacker: Unpacker): Time {
    return atWithoutCoercion.call(
      Time,
      rbMethodCheck(unpacker, "read").read(),
      unpacker.read(),
      "nanosecond",
      {
        in: unpacker.read() as number,
      },
    );
  },

  writeTimeWithZone(twz: TimeWithZone, packer: Packer): void {
    Extensions.writeTime(twz.utc(), packer);
    Extensions.writeTimeZone(twz.timeZone, packer);
  },

  readTimeWithZone(unpacker: Unpacker): TimeWithZone {
    return new TimeWithZone(Extensions.readTime(unpacker), Extensions.readTimeZone(unpacker)!);
  },

  dumpTimeZone(timeZone: TimeZone | Timezone): string {
    return timeZone.name;
  },

  loadTimeZone(name: string | Uint8Array): TimeZone | null {
    return TimeZone.find(name);
  },

  writeTimeZone(timeZone: TimeZone | Timezone, packer: Packer): void {
    packer.write(Extensions.dumpTimeZone(timeZone));
  },

  readTimeZone(unpacker: Unpacker): TimeZone | null {
    return Extensions.loadTimeZone(unpacker.read() as string);
  },

  writeDuration(duration: Duration, packer: Packer): void {
    packer.write(duration.value);
    packer.write(valuesAt(duration._parts(), ...Duration.PARTS));
  },

  readDuration(unpacker: Unpacker): Duration {
    const value = rbMethodCheck(unpacker, "read").read() as number;
    let parts: Partial<DurationParts> = Object.fromEntries(zip(Duration.PARTS, unpacker.read()));
    parts = compact(parts);
    return new Duration(value, parts);
  },

  writeRange(range: Range, packer: Packer): void {
    packer.write(range.begin);
    packer.write(range.end);
    packer.write(range.excludeEnd);
  },

  readRange(unpacker: Unpacker): Range {
    return new Range(
      rbMethodCheck(unpacker, "read").read(),
      unpacker.read(),
      unpacker.read() as boolean,
    );
  },

  writeSet(set: Set<unknown>, packer: Packer): void {
    packer.write([...set]);
  },

  readSet(unpacker: Unpacker): Set<unknown> {
    return new RbSet(rbMethodCheck(unpacker, "read").read() as unknown[]);
  },

  writeIpaddr(ipaddr: IPAddr, packer: Packer): void {
    if (ipaddr.prefix < 32 || (ipaddr.isIpv6() && ipaddr.prefix < 128)) {
      packer.write(`${ipaddr}/${ipaddr.prefix}`);
    } else {
      packer.write(ipaddr.toString());
    }
  },

  readIpaddr(unpacker: Unpacker): IPAddr {
    return new IPAddr(rbMethodCheck(unpacker, "read").read());
  },

  writeHashWithIndifferentAccess(hwia: HashWithIndifferentAccess, packer: Packer): void {
    packer.write(hwia.toH((key, value) => [key, value]));
  },

  readHashWithIndifferentAccess(unpacker: Unpacker): HashWithIndifferentAccess {
    return new HashWithIndifferentAccess(rbMethodCheck(unpacker, "read").read());
  },

  writeSafeBuffer(buffer: SafeBuffer, packer: Packer): void {
    if (!isHtmlSafe(buffer)) {
      packer.write(false);
    }
    packer.write(buffer.toStr());
  },

  readSafeBuffer(unpacker: Unpacker): SafeBuffer | string {
    const stringOrSafe = rbMethodCheck(unpacker, "read").read() as string | false | null;
    if (stringOrSafe != null && stringOrSafe !== false) {
      return new SafeBuffer(stringOrSafe);
    } else {
      return unpacker.read() as string;
    }
  },

  dumpClass(klass: ObjectClass): string {
    const name = rbModName(klass);
    if (name == null) throw new UnserializableObjectError("Cannot serialize anonymous class");
    return name;
  },

  loadClass(name: string): ObjectClass {
    try {
      return constGet(Object, name) as ObjectClass;
    } catch (error) {
      if (!(error instanceof NameError)) throw error;
      if (rbEqual(String(error.constantName), name)) {
        throw new MissingClassError(`Missing class: ${toS(name)}`);
      } else {
        throw error;
      }
    }
  },

  writeClass(klass: ObjectClass, packer: Packer): void {
    packer.write(Extensions.dumpClass(klass));
  },

  readClass(unpacker: Unpacker): ObjectClass {
    return Extensions.loadClass(unpacker.read() as string);
  },

  raiseUnserializable(object: unknown): never {
    throw new UnserializableObjectError(
      `Unsupported type ${rbModToS(rbObjClass(object))} for object ${rbInspect(object)}`,
    );
  },

  raiseInvalidFormat(): never {
    throw new RuntimeError("Invalid format");
  },

  /** @missingRailsName class — PERMANENT */
  writeObject(object: object, packer: Packer): void {
    const klass = classOf(object);
    const o = object as { toMsgpackExt?: () => unknown; asJson?: () => unknown };
    if (typeof klass.fromMsgpackExt === "function" && typeof o.toMsgpackExt === "function") {
      packer.write(LOAD_WITH_MSGPACK_EXT);
      Extensions.writeClass(klass, packer);
      packer.write(o.toMsgpackExt());
    } else if (typeof klass.jsonCreate === "function" && typeof o.asJson === "function") {
      packer.write(LOAD_WITH_JSON_CREATE);
      Extensions.writeClass(klass, packer);
      packer.write(o.asJson());
    } else {
      Extensions.raiseUnserializable(object);
    }
  },

  readObject(unpacker: Unpacker): unknown {
    switch (rbMethodCheck(unpacker, "read").read()) {
      case LOAD_WITH_MSGPACK_EXT:
        return Extensions.readClass(unpacker).fromMsgpackExt!(unpacker.read());
      case LOAD_WITH_JSON_CREATE:
        return Extensions.readClass(unpacker).jsonCreate!(unpacker.read());
      default:
        return Extensions.raiseInvalidFormat();
    }
  },
};

extend(Extensions, Extensions);

constSet(ActiveSupport, "MessagePack", {});
constSet(ActiveSupport.MessagePack!, "UnserializableObjectError", UnserializableObjectError);
constSet(ActiveSupport.MessagePack!, "MissingClassError", MissingClassError);
constSet(ActiveSupport.MessagePack!, "Extensions", Extensions);
