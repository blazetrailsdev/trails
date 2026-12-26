import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { isPlainHash, rbModToS, rbObjClassname } from "@blazetrails/ruby-compat/object";
import { RangeError } from "@blazetrails/ruby-compat/range-error";
import { strip } from "@blazetrails/ruby-compat/string/method-table";
import { TypeError } from "@blazetrails/ruby-compat/type-error";

/** @noRailsEquivalent PERMANENT */
export interface ElementClass<T> {
  new (...args: never[]): T & { toH(): Record<string, unknown> };
  fromH(hash: unknown): T;
}

export const Check = {
  string(value: unknown, name: string): string {
    if (typeof value !== "string") {
      throw new TypeError(`${name} must be a String, got ${rbObjClassname(value)}`);
    }
    if (strip(value) === "") throw new ArgumentError(`${name} cannot be blank`);

    return value;
  },

  optionalString(value: unknown, name: string): string | null {
    return value == null ? null : Check.string(value, name);
  },

  strings(values: unknown, name: string): readonly string[] {
    return Object.freeze(Check.list(values, name).map((it) => Check.string(it, name)));
  },

  boolean(value: unknown, name: string): boolean {
    if (value === true || value === false) return value;

    throw new TypeError(`${name} must be true or false, got ${rbObjClassname(value)}`);
  },

  symbol(value: unknown, name: string, allowed: readonly string[]): string {
    if (typeof value !== "string") {
      throw new TypeError(`${name} must be a Symbol, got ${rbObjClassname(value)}`);
    }

    const symbol = value;
    if (allowed.includes(symbol)) return symbol;

    throw new ArgumentError(`${name} must be one of ${allowed.join(", ")}, got ${symbol}`);
  },

  EXACT_INTEGER: 2 ** 53,

  nonNegative(value: unknown, name: string): number | bigint {
    if (typeof value !== "number" && typeof value !== "bigint") {
      throw new TypeError(`${name} must be an Integer or Float, got ${rbObjClassname(value)}`);
    }
    if (!((typeof value === "bigint" || Number.isFinite(value)) && value >= 0)) {
      throw new RangeError(`${name} must be finite and >= 0, got ${value}`);
    }
    if ((typeof value === "bigint" || Number.isInteger(value)) && value > Check.EXACT_INTEGER) {
      throw new RangeError(
        `${name} must be at most 2**53 to stay exact in a JSON number, got ${value}`,
      );
    }

    return value;
  },

  integer(value: unknown, name: string): number | bigint {
    if (!(typeof value === "bigint" || (typeof value === "number" && Number.isInteger(value)))) {
      throw new TypeError(`${name} must be an Integer, got ${rbObjClassname(value)}`);
    }
    if (!(value >= 0 && value <= Check.EXACT_INTEGER)) {
      throw new RangeError(`${name} must be between 0 and 2**53, got ${value}`);
    }

    return value;
  },

  version(value: unknown): string | number | bigint | null {
    if (value == null) return null;
    if (typeof value === "bigint" || Number.isInteger(value)) {
      return Check.integer(value, "version");
    }
    if (typeof value === "string") return value;

    throw new TypeError(`version must be a String, Integer or nil, got ${rbObjClassname(value)}`);
  },

  elements<T>(values: unknown, name: string, type: ElementClass<T>): readonly T[] {
    return Object.freeze(
      Check.list(values, name).map((value) => {
        if (value instanceof type) return type.fromH(value.toH());
        else if (value instanceof Map || isPlainHash(value)) return type.fromH(value);
        else {
          throw new TypeError(
            `${name} must contain ${rbModToS(type)} or Hash, got ${rbObjClassname(value)}`,
          );
        }
      }),
    );
  },

  record(value: unknown, name: string): Record<string, unknown> {
    if (value instanceof Map || isPlainHash(value)) return value as Record<string, unknown>;

    throw new TypeError(`${name} must be a Hash, got ${rbObjClassname(value)}`);
  },

  list(values: unknown, name: string): readonly unknown[] {
    if (Array.isArray(values)) return values as unknown[];

    throw new TypeError(`${name} must be an Array, got ${rbObjClassname(values)}`);
  },

  symbolize(value: unknown): unknown {
    if (value instanceof Map || isPlainHash(value)) {
      const pairs = value instanceof Map ? [...value] : Object.entries(value);
      return Object.fromEntries(
        pairs.map(([key, item]) => [Check.symbolKey(key), Check.symbolize(item)]),
      );
    } else if (Array.isArray(value)) {
      return value.map((it) => Check.symbolize(it));
    } else {
      return value;
    }
  },

  symbolKey(key: unknown): string {
    if (typeof key === "string") return key;

    throw new TypeError(`hash keys must be Strings or Symbols, got ${rbObjClassname(key)}`);
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Check, null, "Diagrams::Check"]]);
