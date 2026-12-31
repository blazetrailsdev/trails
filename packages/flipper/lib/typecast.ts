import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { each } from "@blazetrails/ruby-compat/array";
import { ConverterNotFoundError } from "@blazetrails/ruby-compat/converter-not-found-error";
import { Encoding } from "@blazetrails/ruby-compat/encoding";
import { hashAref, hashAset } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { toF, toI } from "@blazetrails/ruby-compat/numeric";
import {
  isPlainHash,
  rbCNumeric,
  rbInspect,
  rbObjAsString,
  rbObjRespondTo,
} from "@blazetrails/ruby-compat/object";
import { isEmpty } from "@blazetrails/ruby-compat/ruby-empty";
import { Set } from "@blazetrails/ruby-compat/set";
import { strNew } from "@blazetrails/ruby-compat/string/bytes";
import { encode } from "@blazetrails/ruby-compat/string/encode";
import {
  isAsciiOnly,
  isValidEncoding,
  rbObjEncoding,
} from "@blazetrails/ruby-compat/string/force-encoding";
import { scrub } from "@blazetrails/ruby-compat/string/scrub";
import { stringValue } from "@blazetrails/ruby-compat/string/support";
import { Gzip } from "./serializers/gzip.js";
import { Json } from "./serializers/json.js";

export class Typecast {
  static readonly TRUTH_MAP: ReadonlyMap<unknown, boolean> = Object.freeze(
    new Map<unknown, boolean>([
      [true, true],
      [1, true],
      ["true", true],
      ["1", true],
    ]),
  );

  static toBoolean(value: unknown): boolean {
    return !!this.TRUTH_MAP.get(value instanceof Uint8Array ? stringValue(value) : value);
  }

  static toInteger(value: unknown): number | bigint {
    try {
      return toI(value);
    } catch (e) {
      if (!(e instanceof NoMethodError)) throw e;
      throw new ArgumentError(`${rbInspect(value)} cannot be converted to an integer`, {
        cause: e,
      });
    }
  }

  static toFloat(value: unknown): number {
    try {
      return toF(value);
    } catch (e) {
      if (!(e instanceof NoMethodError)) throw e;
      throw new ArgumentError(`${rbInspect(value)} cannot be converted to a float`, { cause: e });
    }
  }

  static toNumber(value: unknown): number | bigint {
    try {
      if (rbObjIsKindOf(value, rbCNumeric)) {
        return value as number | bigint;
      } else if (typeof value === "string" || value instanceof Uint8Array) {
        return stringValue(value).includes(".") ? this.toFloat(value) : this.toInteger(value);
      } else if (value == null) {
        return 0;
      } else {
        return toF(value);
      }
    } catch (e) {
      if (!(e instanceof NoMethodError)) throw e;
      throw new ArgumentError(`${rbInspect(value)} cannot be converted to a number`, { cause: e });
    }
  }

  static toPercentage = this.toNumber;

  static toSet<T = unknown>(value: Iterable<T> | object | null | undefined): Set<T> {
    if (value instanceof Set) return value as Set<T>;
    if (value == null || isEmpty(value)) return new Set<T>();

    if (
      Array.isArray(value) ||
      value instanceof globalThis.Set ||
      value instanceof Map ||
      isPlainHash(value)
    ) {
      return new Set((isPlainHash(value) ? Object.entries(value) : value) as Iterable<T>);
    } else if (rbObjRespondTo(value, "toSet")) {
      return (value as { toSet(): Set<T> }).toSet();
    } else {
      throw new ArgumentError(`${rbInspect(value)} cannot be converted to a set`);
    }
  }

  static toFeatureName(value: unknown): string {
    return scrub(this.toUtf8(rbObjAsString(value)), "")
      .replace(/[\p{Default_Ignorable_Code_Point}\p{Cc}\u2800]/gu, "")
      .replace(/^\p{White_Space}+|\p{White_Space}+$/gu, "");
  }

  /** @internal */
  private static toUtf8(value: string | Uint8Array): string {
    if (rbObjEncoding(value) === Encoding.UTF_8 || isAsciiOnly(value)) {
      return typeof value === "string" ? value : strNew(value);
    }
    if (rbObjEncoding(value) === Encoding.BINARY) return strNew(value as Uint8Array);

    try {
      return encode(value, Encoding.UTF_8, {
        invalid: ":replace",
        undef: ":replace",
        replace: "",
      }) as string;
    } catch (e) {
      if (!(e instanceof ConverterNotFoundError)) throw e;
      const utf8 = strNew(value as Uint8Array);
      return isValidEncoding(value, Encoding.UTF_8) ? utf8 : "";
    }
  }

  /** @inventedArm if — PERMANENT */
  static featuresHash(
    source:
      | Record<string, Record<string, unknown>>
      | Map<string, Record<string, unknown>>
      | null
      | undefined,
  ): Record<string, Record<string, unknown>> {
    const normalizedSource: Record<string, Record<string, unknown>> = {};
    each(source != null && (source as unknown) !== false ? source : {}, ([featureKey, gates]) => {
      if (hashAref(normalizedSource, featureKey) == null) {
        hashAset(normalizedSource, featureKey, {});
      }
      each(gates as Record<string, unknown>, ([gateKey, value]) => {
        let normalizedValue: unknown;
        if (Array.isArray(value) || value instanceof globalThis.Set) {
          normalizedValue = value instanceof Set ? value : new Set(value);
        } else if (isPlainHash(value) || value instanceof Map) {
          normalizedValue = value;
        } else {
          normalizedValue = value != null && value !== false ? rbObjAsString(value) : value;
        }
        hashAset(normalizedSource[featureKey], gateKey, normalizedValue);
      });
    });
    return normalizedSource;
  }

  static toJSON(source: unknown): string | null {
    return Json.serialize(source);
  }

  static fromJson(source: string | Uint8Array | null | undefined): unknown {
    return Json.deserialize(source);
  }

  static toGzip(source: string | Uint8Array | null | undefined): Uint8Array | null {
    return Gzip.serialize(source);
  }

  static fromGzip(source: Uint8Array | null | undefined): string | Uint8Array | null {
    return Gzip.deserialize(source);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Typecast, null, "Flipper::Typecast"]]);
