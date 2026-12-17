import { NoMethodError } from "../no-method-error.js";
import { bytes } from "./bytes.js";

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
 * @perf 18x — PERMANENT
 */
export function b(str: string | Uint8Array): Uint8Array {
  if (Array.isArray(str)) throw new NoMethodError("undefined method 'b' for an instance of Array");
  if (str instanceof Uint8Array) return Uint8Array.from(str);
  str = String(str);
  return /\p{Cs}/u.test(str) ? Uint8Array.from(bytes(str)) : new TextEncoder().encode(str);
}
