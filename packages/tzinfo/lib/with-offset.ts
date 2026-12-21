import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import type { TimezoneOffset } from "./timezone-offset.js";

export interface WithOffset {
  readonly timezoneOffset: TimezoneOffset | null;
  strftime(format: string | null): string;
  ifTimezoneOffset<T>(block: (to: TimezoneOffset, result: null) => T): T | null;
  ifTimezoneOffset<R, T>(result: R, block: (to: TimezoneOffset, result: R) => T): R | T;
}

export function strftime(this: WithOffset, format: string | null): string {
  if (format == null) throw new ArgumentError("format must be specified");

  this.ifTimezoneOffset((o) => {
    let abbreviation: string | null = null;
    format = format!.replace(/%(%*)Z/g, (_match, $1: string) => {
      if ($1.length % 2 === 1) {
        return `${$1}%Z`;
      } else {
        return `${$1}${(abbreviation ??= o.abbreviation.replace(/%/g, "%%"))}`;
      }
    });
  });

  return rbCallSuper(this, strftime, format) as string;
}

/** @internal */
export function ifTimezoneOffset<R, T>(
  this: WithOffset,
  result: R | ((to: TimezoneOffset, result: R) => T) | null = null,
  block?: (to: TimezoneOffset, result: R) => T,
): R | T | null {
  if (block === undefined && typeof result === "function") {
    block = result as (to: TimezoneOffset, result: R) => T;
    result = null;
  }
  const to = this.timezoneOffset;
  return to ? block!(to, result as R) : (result as R | null);
}

export const WithOffset = { strftime, ifTimezoneOffset };

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => WithOffset, null, "TZInfo::WithOffset"]]);
