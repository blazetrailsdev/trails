import { Encoding } from "../encoding.js";

const encodings = new WeakMap<Uint8Array, Encoding>();

/**
 * `rb_obj_encoding` (`vendor/ruby/v3.3.11/encoding.c:1147`), `String#encoding`. A JS
 * string is UTF-8. A `Uint8Array` is `ASCII-8BIT` unless {@link forceEncoding}
 * associated it with another encoding.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `rb_obj_encoding` (`vendor/ruby/v3.3.11/encoding.c:1147`).
 */
export function rbObjEncoding(obj: string | Uint8Array): Encoding {
  if (typeof obj === "string") return Encoding.UTF_8;
  return encodings.get(obj) ?? Encoding.ASCII_8BIT;
}

/**
 * `rb_enc_associate` (`vendor/ruby/v3.3.11/encoding.c:1007`): tags the bytes with
 * the encoding and keeps them bytes, whatever the encoding.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `rb_enc_associate` (`vendor/ruby/v3.3.11/encoding.c:1007`).
 */
export function rbEncAssociate(bytes: Uint8Array, enc: Encoding): Uint8Array {
  encodings.set(bytes, enc);
  return bytes;
}

/**
 * Ruby core `String#force_encoding` (`vendor/ruby/v3.3.11/string.c:11005`
 * `rb_str_force_encoding`), which Rails inherits rather than defines.
 *
 * `rb_to_encoding` (`vendor/ruby/v3.3.11/encoding.c:323`) resolves the argument, so the
 * accepted names are {@link Encoding.find}'s registry rather than
 * `TextDecoder`'s WHATWG labels, and an unregistered name raises `ArgumentError`
 * from there. A JS string carries no encoding tag, so the two binary names —
 * which name bytes rather than a character set — return the receiver unchanged.
 * `str_to_encoding` answers a NULL `rb_encoding *` for the `internal` alias
 * while `Encoding.default_internal` is unset (`encoding.c:317-321`), and
 * `rb_str_force_encoding` leaves the receiver alone for it, so a `null` from
 * {@link Encoding.find} is the same no-op here.
 *
 * A `Uint8Array` receiver is a String held as its bytes. One forced to UTF-8
 * whose bytes are valid UTF-8 is the JS string they spell; any other keeps its
 * bytes and is associated with the encoding (`rb_enc_associate`,
 * `vendor/ruby/v3.3.11/encoding.c:1007`), which {@link rbObjEncoding} reads.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function forceEncoding(
  string: string,
  encoding: string | Uint8Array | Encoding | null,
): string;
/** @noRailsEquivalent PERMANENT — Ruby core `rb_str_force_encoding` (`vendor/ruby/v3.3.11/string.c:11005`). */
export function forceEncoding(
  string: string | Uint8Array,
  encoding: string | Uint8Array | Encoding | null,
): string | Uint8Array;
/** @noRailsEquivalent PERMANENT — Ruby core `rb_str_force_encoding` (`vendor/ruby/v3.3.11/string.c:11005`). */
export function forceEncoding(
  string: string | Uint8Array,
  encoding: string | Uint8Array | Encoding | null,
): string | Uint8Array {
  const enc = encoding == null ? null : Encoding.find(encoding);
  if (string instanceof Uint8Array) {
    if (enc === null) return string;
    encodings.set(string, enc);
    if (enc !== Encoding.UTF_8) return string;
    try {
      return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(string);
    } catch {
      return string;
    }
  }
  if (enc === null || enc.decoderLabel === null) return string;

  const bytes = new Uint8Array(string.length);
  for (let i = 0; i < string.length; i++) bytes[i] = string.charCodeAt(i) & 0xff;
  try {
    return new TextDecoder(enc.decoderLabel, { ignoreBOM: true }).decode(bytes);
  } catch {
    return string;
  }
}

/**
 * Ruby core `String#valid_encoding?` (`vendor/ruby/v3.3.11/string.c:10999`
 * `rb_str_valid_encoding_p`): whether the receiver's bytes are not
 * `ENC_CODERANGE_BROKEN` in its encoding. A JS string carries no encoding tag,
 * so the encoding {@link forceEncoding} would tag it with is passed alongside the
 * one-character-per-byte string; a binary encoding, or one `TextDecoder` has no
 * label for, accepts every byte sequence.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function isValidEncoding(
  string: string | Uint8Array,
  encoding: string | Uint8Array | Encoding | null,
): boolean {
  const enc = encoding == null ? null : Encoding.find(encoding);
  if (enc === null || enc.decoderLabel === null) return true;

  let bytes = string as Uint8Array;
  if (typeof string === "string") {
    bytes = new Uint8Array(string.length);
    for (let i = 0; i < string.length; i++) bytes[i] = string.charCodeAt(i) & 0xff;
  }
  try {
    new TextDecoder(enc.decoderLabel, { fatal: true, ignoreBOM: true }).decode(bytes);
    return true;
  } catch {
    return false;
  }
}

/**
 * Ruby core `String#ascii_only?` (`vendor/ruby/v3.3.11/string.c:11019`
 * `rb_str_is_ascii_only_p`): whether every byte of the receiver is 7-bit. A
 * JS string is read as its UTF-8 text, a `Uint8Array` as its bytes. Bytes in an
 * encoding that is not ASCII-compatible (`rb_enc_asciicompat`: a dummy one, or
 * one whose characters are wider than a byte) are never ASCII only.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `rb_str_is_ascii_only_p` (`vendor/ruby/v3.3.11/string.c:11019`).
 */
export function isAsciiOnly(string: string | Uint8Array): boolean {
  // eslint-disable-next-line no-control-regex -- `rb_str_is_ascii_only_p` (string.c:11019)
  if (typeof string === "string") return /^[\x00-\x7f]*$/.test(string);
  const enc = rbObjEncoding(string);
  if (enc.isDummy() || /^UTF-(16|32)[BL]E$/.test(enc.name)) return false;
  return string.every((byte) => byte < 0x80);
}

/**
 * `String#each_char` over an encoding-tagged `Uint8Array`
 * (`vendor/ruby/v3.3.11/string.c:9307` `rb_str_each_char`, which advances by
 * `rb_enc_fast_mbclen`): each character of {@link rbObjEncoding}'s encoding as
 * its own bytes, so a multi-byte character is one element. A single-byte
 * encoding, or one `TextDecoder` has no label for, yields one byte per
 * character, and so does each byte of an invalid sequence, as
 * `rb_enc_fast_mbclen` sizes it.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `rb_str_each_char` (`vendor/ruby/v3.3.11/string.c:9307`).
 */
export function rbStrEachCharBytes(str: Uint8Array): Uint8Array[] {
  const enc = rbObjEncoding(str);
  const chars: Uint8Array[] = [];
  const label = enc.decoderLabel;
  if (label === null) {
    for (let i = 0; i < str.length; i++) chars.push(rbEncAssociate(str.slice(i, i + 1), enc));
    return chars;
  }
  const isWhole = (bytes: Uint8Array): boolean => {
    try {
      new TextDecoder(label, { fatal: true, ignoreBOM: true }).decode(bytes);
      return true;
    } catch {
      return false;
    }
  };
  let decoder = new TextDecoder(label, { ignoreBOM: true });
  let start = 0;
  for (let i = 0; i < str.length; i++) {
    const text = decoder.decode(str.subarray(i, i + 1), { stream: true });
    if (text === "") continue;
    if ([...text].length === 1 && (text !== "\ufffd" || isWhole(str.subarray(start, i + 1)))) {
      chars.push(rbEncAssociate(str.slice(start, i + 1), enc));
      start = i + 1;
      continue;
    }
    for (; start < i; start++) chars.push(rbEncAssociate(str.slice(start, start + 1), enc));
    decoder = new TextDecoder(label, { ignoreBOM: true });
    if (decoder.decode(str.subarray(i, i + 1), { stream: true }) !== "") {
      chars.push(rbEncAssociate(str.slice(i, i + 1), enc));
      start = i + 1;
    }
  }
  for (; start < str.length; start++) {
    chars.push(rbEncAssociate(str.slice(start, start + 1), enc));
  }
  return chars;
}
