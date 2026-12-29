import { NoMethodError } from "../no-method-error.js";

/**
 * `String#b` (`vendor/ruby/v3.3.11/string.c:10955` `rb_str_b`) — a copy of the
 * receiver tagged `ASCII-8BIT`, which Rails inherits rather than defines.
 * `str_replace_shared_without_enc` shares the receiver's bytes and leaves the
 * receiver itself untouched, which is the whole difference from
 * {@link forceEncoding}'s in-place `rb_str_force_encoding`.
 *
 * An ASCII-8BIT String is a `Uint8Array` (docs/porting/strings.md, "A String has no
 * encoding tag either"), so the copy is the receiver's bytes: a JS string's
 * UTF-8 bytes, trails' external encoding, with an invalid byte carried as a
 * lone surrogate (`bytes.ts`) answering that byte, and a `Uint8Array`'s own.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `String#b`
 * (`vendor/ruby/v3.3.11/string.c:10955` `rb_str_b`).
 *
 * @perf 16x — PERMANENT
 */
export function b(str: string | Uint8Array): Uint8Array {
  if (Array.isArray(str)) throw new NoMethodError("undefined method 'b' for an instance of Array");
  if (str instanceof Uint8Array) return Uint8Array.from(str);
  str = String(str);
  if (str.isWellFormed()) return new TextEncoder().encode(str);
  const out = new Uint8Array(str.length * 3);
  let n = 0;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    if (c < 0x80) out[n++] = c;
    else if (c >= 0xdc80 && c <= 0xdcff) out[n++] = c - 0xdc00;
    else if (c < 0x800) {
      out[n++] = 0xc0 | (c >> 6);
      out[n++] = 0x80 | (c & 0x3f);
    } else if (c >= 0xd800 && c <= 0xdbff && isLowSurrogate(str.charCodeAt(i + 1))) {
      const p = 0x10000 + ((c - 0xd800) << 10) + (str.charCodeAt(++i) - 0xdc00);
      out[n++] = 0xf0 | (p >> 18);
      out[n++] = 0x80 | ((p >> 12) & 0x3f);
      out[n++] = 0x80 | ((p >> 6) & 0x3f);
      out[n++] = 0x80 | (p & 0x3f);
    } else {
      out[n++] = 0xe0 | (c >> 12);
      out[n++] = 0x80 | ((c >> 6) & 0x3f);
      out[n++] = 0x80 | (c & 0x3f);
    }
  }
  return out.slice(0, n);
}

const isLowSurrogate = (c: number): boolean => c >= 0xdc00 && c <= 0xdfff;
