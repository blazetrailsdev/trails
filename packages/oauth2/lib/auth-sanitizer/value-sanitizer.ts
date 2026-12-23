import { rbFArray } from "@blazetrails/ruby-compat/array";
import { Hash, hashAset } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { camelized, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { regexpEscapeUnicode } from "@blazetrails/ruby-compat/regexp";
import { scrub } from "@blazetrails/ruby-compat/string/scrub";
import { Sanitizer } from "./core.js";
import { ThingFilter } from "./thing-filter.js";

const W = "[\\p{Alphabetic}\\p{M}\\p{Nd}\\p{Pc}]";
const B = `(?:(?<=${W})(?!${W})|(?<!${W})(?=${W}))`;

export class ValueSanitizer {
  /** @internal */
  private _thingFilter: ThingFilter;

  constructor({
    filteredKeys = Sanitizer.defaultFilteredKeys(),
    label = Sanitizer.filteredLabel(),
  }: { filteredKeys?: unknown; label?: unknown; [option: string]: unknown } = {}) {
    filteredKeys = rbFArray(filteredKeys).flatMap((key) => {
      const name = rbObjAsString(key);
      return [...new Set([name, camelized(name)])];
    });
    this._thingFilter = new ThingFilter(filteredKeys, { label });
  }

  sanitize(value: unknown): unknown {
    if (rbObjIsKindOf(value, Hash)) {
      const sanitized = value instanceof Map ? new Hash<unknown, unknown>() : {};
      for (const [key, nested] of value instanceof Map ? value : Object.entries(value as object)) {
        const sanitizedKey = this.sanitize(key);
        hashAset(
          sanitized,
          sanitizedKey,
          this.isSensitiveKey(key) ? this._thingFilter.label : this.sanitize(nested),
        );
      }
      return sanitized;
    } else if (Array.isArray(value)) {
      return value.map((nested) => this.sanitize(nested));
    } else if (typeof value === "string") {
      return this.sanitizeString(value);
    } else if (value instanceof Uint8Array) {
      const chars = Array.from(value, (b) => String.fromCodePoint(b < 0x80 ? b : 0x100000 + b));
      return Uint8Array.from(
        Array.from(this.sanitizeString(chars.join(""))).flatMap((char) => {
          const b = char.codePointAt(0)! - 0x100000;
          return b >= 0x80 && b <= 0xff ? b : [...new TextEncoder().encode(char)];
        }),
      );
    } else {
      return value;
    }
  }

  /** @internal */
  private isSensitiveKey(key: unknown): boolean {
    const underscored = rbObjAsString(key).replace(
      /([a-z\d])([A-Z])/g,
      (_, a: string, b: string) => `${a}_${b.toLowerCase()}`,
    );
    return this._thingFilter.isFiltered(key) || this._thingFilter.isFiltered(underscored);
  }

  /**
   * @internal
   * @missingRailsArgs scrub — PERMANENT
   */
  private sanitizeString(message: string): string {
    let sanitized = scrub(message);
    sanitized = sanitized.replace(
      /(Authorization:[ \t-\r]*)(?:"[^"]*"|[^\r\n]+)/gi,
      (_, $1: string) => `${$1}"${this._thingFilter.label}"`,
    );
    sanitized = sanitized.replace(
      new RegExp(
        String.raw`(["'])(${this._thingFilter.patternSource})\1([ \t-\r]*:[ \t-\r]*)(["'])([^\n]*?)\4`,
        "gi",
      ),
      (_, $1: string, $2: string, $3: string, $4: string) =>
        `${$1}${$2}${$1}${$3}${$4}${this._thingFilter.label}${$4}`,
    );
    const key = regexpEscapeUnicode(this._thingFilter.patternSource);
    const label = this._thingFilter.label;
    sanitized = sanitized.replace(
      new RegExp(String.raw`((?:"(?:${key})"|:${key})[ \t-\r]*=>[ \t-\r]*")[^"]*(")`, "gi"),
      (_, $1: string, $2: string) => `${$1}${label}${$2}`,
    );
    sanitized = sanitized.replace(
      new RegExp(String.raw`(?<!["'])((?:${B}(?:${key})):[ \t-\r]*")[^"]*(")`, "giu"),
      (_, $1: string, $2: string) => `${$1}${label}${$2}`,
    );
    return sanitized.replace(
      new RegExp(String.raw`(${B}(?:${key})=)([^& \t-\r">]+)`, "giu"),
      (_, $1: string) => `${$1}${label}`,
    );
  }
}

Sanitizer.ValueSanitizer = ValueSanitizer;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => ValueSanitizer, null, "OAuth2::AUTH_SANITIZER::ValueSanitizer"]]);
