import { asJson, isPlainObject } from "@blazetrails/activesupport";
import { transformValues } from "@blazetrails/ruby-compat/hash";
import { JSON } from "@blazetrails/ruby-compat/json";

export const MARKER = "$bigint";
export const MAX_SAFE_INTEGER = 2 ** 53 - 1;

export function encode(value: unknown): unknown {
  if (typeof value === "bigint") {
    return (value < 0n ? -value : value) > MAX_SAFE_INTEGER
      ? { [MARKER]: value.toString() }
      : value;
  } else if (
    value == null ||
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return value;
  } else if (value instanceof Map || isPlainObject(value)) {
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- the receiver may be a Map
    return transformValues(value as Record<string, unknown>, (nested) => encode(nested));
  } else if (Array.isArray(value)) {
    return value.map((nested) => encode(nested));
  } else {
    return encode(value instanceof JSON.Fragment ? JSON.parse(value.json) : asJson(value));
  }
}

export const BigIntegers = { MARKER, MAX_SAFE_INTEGER, encode };
