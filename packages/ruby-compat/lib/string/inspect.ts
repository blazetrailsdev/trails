import { bytes } from "./bytes.js";
import { CR_PRINT, onigIsInCodeRange } from "../onigmo-ctype.js";
/**
 * Ruby `String#inspect` (`vendor/ruby/v3.3.11/string.c:6825` `rb_str_inspect`), the
 * receiver-qualified spelling `Symbol#to_s`'s `symbolToS` already establishes:
 * `Hash#inspect` takes the unqualified `inspect`, so the String one carries its
 * class in the name.
 *
 * The port is over UTF-8, which is the only encoding a JS string has: MRI's
 * `enc`, `resenc` and `unicode_p` are all fixed by that, so the branches those
 * select between collapse to the ones this file walks. A `#` is escaped only
 * when the next character would open an interpolation
 * (`string.c:6862-6867`); a bare `#` stays literal.
 *
 * @noRailsEquivalent PERMANENT — Ruby core `String#inspect`
 * (`vendor/ruby/v3.3.11/string.c:6825`).
 * @nativeForm none
 */
export function stringInspect(str: string): string {
  let result = '"';
  const chars = [...str];

  for (let i = 0; i < chars.length; i++) {
    const char = chars[i];
    const c = char.codePointAt(0)!;

    if (c >= 0xd800 && c <= 0xdfff) {
      for (const byte of bytes(char)) {
        result += `\\x${byte.toString(16).toUpperCase()}`;
      }
      continue;
    }
    if (char === '"' || char === "\\") {
      result += "\\" + char;
      continue;
    }
    if (char === "#" && ESCAPED_AFTER_HASH.includes(chars[i + 1])) {
      result += "\\#";
      continue;
    }
    const cc = ESCAPE_ALIASES[c];
    if (cc !== undefined) {
      result += "\\" + cc;
      continue;
    }
    if (rbEncIsprint(c) && c !== 0x85) {
      result += char;
      continue;
    }
    result += catEscapedChar(c);
  }

  return result + '"';
}

const ESCAPED_AFTER_HASH = ["$", "@", "{"];

/** The `switch (c)` of `rb_str_inspect` (`vendor/ruby/v3.3.11/string.c:6877-6886`). */
const ESCAPE_ALIASES: Record<number, string> = {
  0x0a: "n",
  0x0d: "r",
  0x09: "t",
  0x0c: "f",
  0x0b: "v",
  0x08: "b",
  0x07: "a",
  0x1b: "e",
};

/**
 * `rb_enc_isprint` on a Unicode encoding: `onigenc_unicode_is_code_ctype`
 * (`vendor/ruby/v3.3.11/enc/unicode.c:182-196`) answers a code below 256 from
 * `EncUNICODE_ISO_8859_1_CtypeTable` (`:39-72`), whose PRINT bit is set for
 * U+0085 (`0x0288`, `:56`) though `CR_Print` omits it. Above 255 it reads
 * Onigmo's Unicode 15.0 `print` class.
 *
 * @noRailsEquivalent PERMANENT
 * @nativeForm none
 */
export function rbEncIsprint(c: number): boolean {
  if (c < 256) return (c >= 0x20 && c <= 0x7e) || c === 0x85 || c >= 0xa0;
  return onigIsInCodeRange(CR_PRINT, c);
}

/**
 * `rb_str_buf_cat_escaped_char` (`vendor/ruby/v3.3.11/string.c:6671`), the
 * `unicode_p` arm: `\uXXXX` below U+10000 and `\u{XXXX}` above it, in
 * uppercase hex.
 */
function catEscapedChar(c: number): string {
  if (c < 0x10000) return `\\u${c.toString(16).toUpperCase().padStart(4, "0")}`;
  return `\\u{${c.toString(16).toUpperCase()}}`;
}
