import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Encoding } from "@blazetrails/ruby-compat/encoding";
import { EncodingError } from "@blazetrails/ruby-compat/encoding-error";
import { excSetupMessage } from "@blazetrails/ruby-compat/exception";
import { hashAset } from "@blazetrails/ruby-compat/hash";
import { JSON } from "@blazetrails/ruby-compat/json";
import { isPlainHash, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { strNew } from "@blazetrails/ruby-compat/string/bytes";
import { encode } from "@blazetrails/ruby-compat/string/encode";
import { rbObjEncoding } from "@blazetrails/ruby-compat/string/force-encoding";
import { scrub } from "@blazetrails/ruby-compat/string/scrub";
import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";

const GENERATION_ERRORS = Object.freeze([JSON.GeneratorError, EncodingError, ArgumentError]);

function dump(data: unknown): string {
  try {
    return JSON.dump(data);
  } catch (error) {
    if (!GENERATION_ERRORS.some((klass) => error instanceof klass)) throw error;
    try {
      return JSON.dump(normalize(data));
    } catch (e) {
      throw excSetupMessage(e, error);
    }
  }
}

function normalize(value: unknown): unknown {
  if (isPlainHash(value) || value instanceof Map) {
    return normalizeHash(value as Record<string, unknown> | Map<unknown, unknown>);
  } else if (Array.isArray(value)) {
    return value.map((element) => normalize(element));
  } else if (typeof value === "string" || value instanceof Uint8Array) {
    return toUtf8(value);
  } else if (
    value == null ||
    typeof value === "number" ||
    typeof value === "bigint" ||
    typeof value === "boolean" ||
    value instanceof Number
  ) {
    return value;
  } else {
    return normalizeObject(value);
  }
}

function normalizeHash(
  hash: Record<string, unknown> | Map<unknown, unknown>,
): Record<string, unknown> {
  const normalized: Record<string, unknown> = {};
  for (const [key, value] of hash instanceof Map ? hash : Object.entries(hash)) {
    hashAset(
      normalized,
      toUtf8(hash instanceof Map && isSymbol(key) ? symbolToS(key) : rbObjAsString(key)),
      normalize(value),
    );
  }
  return normalized;
}

function normalizeObject(object: unknown): unknown {
  try {
    JSON.dump(object);
    return object;
  } catch (error) {
    if (!GENERATION_ERRORS.some((klass) => error instanceof klass)) throw error;
    return toUtf8(rbObjAsString(object));
  }
}

function toUtf8(string: string | Uint8Array): string {
  const encoding = rbObjEncoding(string);
  if (encoding === Encoding.UTF_8) {
    if (typeof string === "string" && !/\p{Surrogate}/u.test(string)) return string;
    return scrub(typeof string === "string" ? string : strNew(string));
  } else if (encoding === Encoding.ASCII_8BIT || encoding.isDummy()) {
    return scrub(strNew(string as Uint8Array));
  } else {
    return encode(string, Encoding.UTF_8, { invalid: ":replace", undef: ":replace" }) as string;
  }
}

export const SafeJson = {
  GENERATION_ERRORS,
  dump,
  normalize,
  normalizeHash,
  normalizeObject,
  toUtf8,
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => SafeJson, null, "Lograge::Formatters::Helpers::SafeJson"]]);
