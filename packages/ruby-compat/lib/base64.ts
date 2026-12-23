import { ArgumentError } from "./argument-error.js";
import { pack } from "./array.js";
import { chomp } from "./string/chomp.js";

const B64_TABLE = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

let b64Xtable: Int8Array | undefined;

/**
 * `b64_xtable` (`vendor/ruby/v3.3.11/pack.c:1422-1433`): the value of each
 * character of the alphabet, and -1 for every other one, filled on first use.
 *
 * @perf 1.5x — PERMANENT
 */
function _b64Xtable(): Int8Array {
  if (b64Xtable === undefined) {
    b64Xtable = new Int8Array(256).fill(-1);
    for (let i = 0; i < 64; i++) b64Xtable[B64_TABLE.charCodeAt(i)] = i;
  }
  return b64Xtable;
}

/**
 * `Base64` (`vendor/ruby/v3.3.11/lib/base64.rb:184`), narrowed to the members Rails
 * calls on it.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby stdlib `Base64`
 * (`vendor/ruby/v3.3.11/lib/base64.rb:184`), which Rails uses but does not define.
 */
export class Base64 {
  /**
   * `Base64.encode64` (`vendor/ruby/v3.3.11/lib/base64.rb:219`), which is
   * `[bin].pack("m")` (`base64.rb:220`): Base64 over the String's BYTES, with a
   * line feed after every 60 encoded characters and at the end.
   *
   * @noRailsEquivalent PERMANENT — Ruby stdlib `Base64.encode64`
   * (`vendor/ruby/v3.3.11/lib/base64.rb:219`).
   */
  static encode64(bin: string | Uint8Array): string {
    return pack([bin], "m");
  }

  /**
   * `Base64.strict_encode64` (`vendor/ruby/v3.3.11/lib/base64.rb:273`), which is
   * `[bin].pack("m0")` (`base64.rb:274`) — Base64 over the String's BYTES,
   * with no line breaks.
   *
   * `bin` is text, read as its UTF-8 bytes, or an ASCII-8BIT `Uint8Array`.
   *
   * @noRailsEquivalent PERMANENT — Ruby stdlib `Base64.strict_encode64`
   * (`vendor/ruby/v3.3.11/lib/base64.rb:273`).
   */
  static strictEncode64(bin: string | Uint8Array): string {
    return pack([bin], "m0");
  }

  /**
   * `Base64.decode64` (`vendor/ruby/v3.3.11/lib/base64.rb:241`), which is
   * `str.unpack1("m")` (`base64.rb:242`): the lenient decode of
   * `vendor/ruby/v3.3.11/pack.c:1463`, skipping every character outside
   * the alphabet and stopping at padding in the third or fourth place of a group. It answers an ASCII-8BIT String, which is a
   * `Uint8Array` (docs/porting/strings.md, "A String has no encoding tag either").
   *
   * @noRailsEquivalent PERMANENT — Ruby stdlib `Base64.decode64`
   * (`vendor/ruby/v3.3.11/lib/base64.rb:241`).
   */
  static decode64(str: string): Uint8Array {
    const xtable = _b64Xtable();
    const res = new Uint8Array(Math.ceil((str.length * 3) / 4));
    let ptr = 0;
    let acc = 0;
    let bits = 0;
    let n = 0;
    for (let s = 0; s < str.length; s++) {
      const ch = str.charCodeAt(s);
      const value = xtable[ch] ?? -1;
      if (value === -1) {
        if (ch === 0x3d && n % 4 >= 2) break;
        continue;
      }
      n++;
      acc = ((acc << 6) | value) & 0xffff;
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        res[ptr++] = acc >> bits;
      }
    }
    return res.slice(0, ptr);
  }

  /**
   * `Base64.strict_decode64` (`vendor/ruby/v3.3.11/lib/base64.rb:297`), which is
   * `str.unpack1("m0")` (`base64.rb:298`): the strict decode of
   * `vendor/ruby/v3.3.11/pack.c:1433-1463`, raising `ArgumentError` for a
   * character outside the alphabet, a group short of four characters,
   * misplaced padding, or non-zero bits under the padding. It answers an
   * ASCII-8BIT String, a `Uint8Array`.
   *
   * @noRailsEquivalent PERMANENT — Ruby stdlib `Base64.strict_decode64`
   * (`vendor/ruby/v3.3.11/lib/base64.rb:297`).
   */
  static strictDecode64(str: string): Uint8Array {
    const send = str.length;
    const xtable = _b64Xtable();
    const res = new Uint8Array(Math.ceil((send * 3) / 4));
    let ptr = 0;
    let s = 0;
    let a = -1;
    let b = -1;
    let c = 0;
    let d = 0;
    while (s < send) {
      c = d = -1;
      a = xtable[str.charCodeAt(s++)] ?? -1;
      if (s >= send || a === -1) throw new ArgumentError("invalid base64");
      b = xtable[str.charCodeAt(s++)] ?? -1;
      if (s >= send || b === -1) throw new ArgumentError("invalid base64");
      if (str[s] === "=") {
        if (s + 2 === send && str[s + 1] === "=") break;
        throw new ArgumentError("invalid base64");
      }
      c = xtable[str.charCodeAt(s++)] ?? -1;
      if (s >= send || c === -1) throw new ArgumentError("invalid base64");
      if (s + 1 === send && str[s] === "=") break;
      d = xtable[str.charCodeAt(s++)] ?? -1;
      if (d === -1) throw new ArgumentError("invalid base64");
      res[ptr++] = (a << 2) | (b >> 4);
      res[ptr++] = (b << 4) | (c >> 2);
      res[ptr++] = (c << 6) | d;
    }
    if (c === -1) {
      res[ptr++] = (a << 2) | (b >> 4);
      if (b & 0xf) throw new ArgumentError("invalid base64");
    } else if (d === -1) {
      res[ptr++] = (a << 2) | (b >> 4);
      res[ptr++] = (b << 4) | (c >> 2);
      if (c & 0x3) throw new ArgumentError("invalid base64");
    }
    return res.slice(0, ptr);
  }

  /**
   * `Base64.urlsafe_encode64` (`vendor/ruby/v3.3.11/lib/base64.rb:328`): the
   * strict encoding with the URL-safe alphabet, and without its padding when
   * `padding` is false.
   *
   * @noRailsEquivalent PERMANENT — Ruby stdlib `Base64.urlsafe_encode64`
   * (`vendor/ruby/v3.3.11/lib/base64.rb:328`).
   */
  static urlsafeEncode64(
    bin: string | Uint8Array,
    { padding = true }: { padding?: boolean } = {},
  ): string {
    let str = Base64.strictEncode64(bin);
    if (!padding) {
      const chomped = chomp(str, "==");
      str = chomped !== str ? chomped : chomp(str, "=");
    }
    str = str.replaceAll("+", "-").replaceAll("/", "_");
    return str;
  }

  /**
   * `Base64.urlsafe_decode64` (`vendor/ruby/v3.3.11/lib/base64.rb:351`): pads
   * an unpadded input out to a multiple of four, maps the URL-safe alphabet
   * back, and decodes strictly.
   *
   * @noRailsEquivalent PERMANENT — Ruby stdlib `Base64.urlsafe_decode64`
   * (`vendor/ruby/v3.3.11/lib/base64.rb:351`).
   */
  static urlsafeDecode64(str: string): Uint8Array {
    if (!str.endsWith("=") && str.length % 4 !== 0) {
      str = str.padEnd((str.length + 3) & ~3, "=");
      str = str.replaceAll("-", "+").replaceAll("_", "/");
    } else {
      str = str.replaceAll("-", "+").replaceAll("_", "/");
    }
    return Base64.strictDecode64(str);
  }
}
