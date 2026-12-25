import { ArgumentError } from "../argument-error.js";
import { ConverterNotFoundError } from "../converter-not-found-error.js";
import { Encoding } from "../encoding.js";
import { InvalidByteSequenceError } from "../invalid-byte-sequence-error.js";
import { UndefinedConversionError } from "../undefined-conversion-error.js";
import { bytes, sequenceLength } from "./bytes.js";
import { forceEncoding, rbObjEncoding } from "./force-encoding.js";

const SINGLE_BYTE: Record<string, number> = {
  "US-ASCII": 0x7f,
  "ASCII-8BIT": 0x7f,
  "ISO-8859-1": 0xff,
};

/** `econv_opts`' `:invalid` / `:undef` arms (`vendor/ruby/v3.3.11/transcode.c:2489-2512`). */
function econvOpts(v: unknown, option: string): boolean {
  if (v == null) return false;
  if (v === ":replace") return true;
  throw new ArgumentError(`unknown value for ${option} character option`);
}

function dump(b: number[]): string {
  return `"${b.map((c) => (c >= 0x20 && c < 0x7f ? String.fromCharCode(c) : `\\x${c.toString(16).toUpperCase().padStart(2, "0")}`)).join("")}"`;
}

/**
 * Ruby core `String#encode` (`vendor/ruby/v3.3.11/transcode.c:2906` `str_encode`, over
 * `str_transcode0` at `:2737`): `str` transcoded from its own encoding, which
 * {@link rbObjEncoding} reads, to `encoding`. `invalid: ":replace"` and
 * `undef: ":replace"` are `econv_opts`' two flags (`transcode.c:2489-2512`);
 * without one, an invalid byte sequence raises `Encoding::InvalidByteSequenceError`
 * and a character the destination cannot hold `Encoding::UndefinedConversionError`,
 * with `make_econv_exception`'s messages (`transcode.c:2108-2170`). The
 * replacement is `"�"` in a Unicode destination and `"?"` in any other
 * (`output_replacement_character`, `transcode.c:2291`). `fallback` is
 * `transcode_loop`'s proc arm (`transcode.c:2370-2384`): it is handed a
 * character the destination cannot hold, and what it answers is transcoded
 * into the destination in that character's place.
 *
 * Between two equal encodings the receiver is scrubbed when `invalid` is
 * given (`transcode.c:2772-2783`) and returned as it is otherwise; ASCII-8BIT
 * and ISO-8859-1 hold no invalid byte, so their scrub is the receiver. The
 * converters here are the ones between UTF-8, US-ASCII, ASCII-8BIT and
 * ISO-8859-1, from any encoding `TextDecoder` has a label for except Windows-1258, which
 * `vendor/ruby/v3.3.11/enc/trans/single_byte.trans:45-52` has no table for, UTF-16 by its BOM, or UTF-32, to
 * those through UTF-8, and from UTF-8 to UTF-16, UTF-16BE, UTF-16LE, ISO-2022-JP and Big5; `replace` is the `:replace` option; any other pair raises `Encoding::ConverterNotFoundError`, as
 * `rb_econv_open_exc` (`transcode.c:2097`) does for a pair MRI has no
 * transcoder for.
 *
 * A UTF-8 result is a JS string, and so is a US-ASCII one, which is 7-bit;
 * any other is its bytes, associated with `encoding` as {@link forceEncoding}
 * associates them.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `String#encode` (`vendor/ruby/v3.3.11/transcode.c:2906`).
 */
export function encode(
  str: string | Uint8Array,
  encoding: string | Encoding,
  opts: {
    invalid?: ":replace" | null;
    undef?: ":replace" | null;
    fallback?: ((c: string) => string | null) | null;
    replace?: string | null;
  } = {},
): string | Uint8Array {
  const invalidReplace = econvOpts(opts.invalid, "invalid");
  const undefReplace = econvOpts(opts.undef, "undefined");
  const senc = rbObjEncoding(str);
  const denc = Encoding.find(encoding);
  if (denc === null) return str;

  if (
    senc === denc &&
    !(invalidReplace && (senc === Encoding.UTF_8 || senc === Encoding.US_ASCII))
  ) {
    return str;
  }
  const unicode = (enc: Encoding): boolean => enc === Encoding.UTF_8;
  const invalidRep = opts.replace ?? "\ufffd";
  const decodeLegacy = (str: Uint8Array): string | null => {
    if (senc.name === "UTF-32BE" || senc.name === "UTF-32LE") {
      const view = new DataView(str.buffer, str.byteOffset, str.byteLength);
      let text = "";
      for (let i = 0; i < str.length; i += 4) {
        const c = i + 4 <= str.length ? view.getUint32(i, senc.name === "UTF-32LE") : 0x110000;
        if (c <= 0x10ffff && !(c >= 0xd800 && c <= 0xdfff)) {
          text += String.fromCodePoint(c);
        } else if (invalidReplace) {
          text += invalidRep;
        } else {
          throw invalidByteSequence(Array.from(str), i, 4, senc, denc);
        }
      }
      return text;
    }
    let { decoderLabel } = senc;
    let text = "";
    if (senc.name === "UTF-16") {
      while (decoderLabel === null && str.length > 0) {
        const bom = str.length > 1 ? (str[0] << 8) | str[1] : 0;
        if (bom === 0xfeff) decoderLabel = "utf-16be";
        else if (bom === 0xfffe) decoderLabel = "utf-16le";
        else if (invalidReplace) text += invalidRep;
        else throw invalidByteSequence(Array.from(str), 0, Math.min(2, str.length), senc, denc);
        str = str.subarray(2);
      }
      if (decoderLabel === null) return text;
    }
    if (decoderLabel === null || senc.name === "Windows-1258") return null;
    try {
      return text + new TextDecoder(decoderLabel, { fatal: true, ignoreBOM: true }).decode(str);
    } catch {
      if (!invalidReplace) throw invalidByteSequence(Array.from(str), 0, 1, senc, denc);
      const decoded = new TextDecoder(decoderLabel, { ignoreBOM: true }).decode(str);
      return text + decoded.replaceAll("\ufffd", () => invalidRep);
    }
  };
  if (typeof str !== "string" && !unicode(senc) && !(senc.name in SINGLE_BYTE)) {
    const text = decodeLegacy(str);
    if (text !== null) return unicode(denc) ? text : encode(text, denc, opts);
  }
  if (typeof str === "string" && ["UTF-16", "UTF-16BE", "UTF-16LE"].includes(denc.name)) {
    if (denc.name === "UTF-16" && str !== "") str = `\ufeff${str}`;
    const [hi, lo] = denc.name === "UTF-16LE" ? [1, 0] : [0, 1];
    const dest = new Uint8Array(str.length * 2);
    for (let i = 0; i < str.length; i++) {
      dest[2 * i + hi] = str.charCodeAt(i) >> 8;
      dest[2 * i + lo] = str.charCodeAt(i) & 0xff;
    }
    return forceEncoding(dest, denc);
  }
  if (typeof str === "string" && denc.name === "ISO-2022-JP") {
    const table = _jisX0208Table();
    const dest: number[] = [];
    let kanji = false;
    const shift = (to: boolean): void => {
      if (kanji !== to) dest.push(...(to ? [0x1b, 0x24, 0x42] : [0x1b, 0x28, 0x42]));
      kanji = to;
    };
    const put = (text: string, replacing = false): void => {
      for (const char of text) {
        const c = char.codePointAt(0)!;
        const cell = table.get(c);
        if (c < 0x80 && c !== 0x0e && c !== 0x0f && c !== 0x1b) {
          shift(false);
          dest.push(c);
        } else if (cell !== undefined) {
          shift(true);
          dest.push(cell >> 8, cell & 0xff);
        } else if (replacing) {
          throw new ConverterNotFoundError(`code converter not found (${senc} to ${denc})`);
        } else if (undefReplace) {
          put(opts.replace ?? "?", true);
        } else {
          const rep = opts.fallback?.(char);
          if (rep == null) {
            const chain = `in conversion from UTF-8 to EUC-JP to stateless-ISO-2022-JP to ${denc}`;
            const u = `U+${c.toString(16).toUpperCase().padStart(4, "0")}`;
            throw new UndefinedConversionError(
              c < 0x80
                ? `${c === 0x1b ? '"\\e"' : dump([c])} to stateless-ISO-2022-JP ${chain}`
                : `${u} to EUC-JP ${chain}`,
            );
          }
          if (
            !Array.from(rep).every((r) => {
              const code = r.codePointAt(0)!;
              return table.has(code) || (code < 0x80 && ![0x0e, 0x0f, 0x1b].includes(code));
            })
          ) {
            throw new ArgumentError("too big fallback string");
          }
          put(rep);
        }
      }
    };
    put(str);
    shift(false);
    return forceEncoding(Uint8Array.from(dest), denc);
  }
  if (typeof str === "string" && denc.name === "Big5") {
    const table = _big5Table();
    const dest: number[] = [];
    const put = (text: string, replacing = false): void => {
      for (const char of text) {
        const c = char.codePointAt(0)!;
        const cell = table.get(c);
        if (c < 0x80) {
          dest.push(c);
        } else if (cell !== undefined) {
          dest.push(cell >> 8, cell & 0xff);
        } else if (replacing) {
          throw new ConverterNotFoundError(`code converter not found (${senc} to ${denc})`);
        } else if (undefReplace) {
          put(opts.replace ?? "?", true);
        } else {
          const rep = opts.fallback?.(char);
          if (rep == null) {
            const u = `U+${c.toString(16).toUpperCase().padStart(4, "0")}`;
            throw new UndefinedConversionError(`${u} from ${senc} to ${denc}`);
          }
          if (
            !Array.from(rep).every((r) => {
              const code = r.codePointAt(0)!;
              return code < 0x80 || table.has(code);
            })
          ) {
            throw new ArgumentError("too big fallback string");
          }
          put(rep);
        }
      }
    };
    put(str);
    return forceEncoding(Uint8Array.from(dest), denc);
  }
  if (
    !(unicode(senc) || senc.name in SINGLE_BYTE) ||
    !(unicode(denc) || denc.name in SINGLE_BYTE)
  ) {
    throw new ConverterNotFoundError(`code converter not found (${senc} to ${denc})`);
  }

  const direct = unicode(senc) || unicode(denc);
  const steps = `in conversion from ${senc} to UTF-8 to ${denc}`;
  const rep = Array.from(opts.replace ?? (unicode(denc) ? "\ufffd" : "?"), (c) =>
    c.codePointAt(0)!,
  );
  const max = unicode(denc) ? 0x10ffff : SINGLE_BYTE[denc.name];
  const b = typeof str === "string" ? bytes(str) : Array.from(str);
  const dest: number[] = [];

  let i = 0;
  while (i < b.length) {
    let len = 1;
    let c = b[i];
    if (unicode(senc)) {
      len = sequenceLength(b, i);
      if (len < 0) {
        if (!invalidReplace) throw invalidByteSequence(b, i, -len, senc, denc);
        dest.push(...rep);
        i -= len;
        continue;
      }
      c = new TextDecoder("utf-8", { ignoreBOM: true })
        .decode(Uint8Array.from(b.slice(i, i + len)))
        .codePointAt(0)!;
    } else if (c > SINGLE_BYTE[senc.name]) {
      if (senc === Encoding.ASCII_8BIT) {
        if (!undefReplace) {
          throw new UndefinedConversionError(
            direct ? `${dump([c])} from ${senc} to ${denc}` : `${dump([c])} to UTF-8 ${steps}`,
          );
        }
      } else if (!invalidReplace) {
        throw invalidByteSequence(b, i, 1, senc, denc);
      }
      dest.push(...rep);
      i += 1;
      continue;
    }
    if (c > max && !undefReplace && opts.fallback != null) {
      const rep = opts.fallback(String.fromCodePoint(c));
      if (rep != null) {
        const inserted = encode(rep, denc);
        dest.push(...(typeof inserted === "string" ? bytes(inserted) : inserted));
        i += len;
        continue;
      }
    }
    if (c > max) {
      if (!undefReplace) {
        const u = `U+${c.toString(16).toUpperCase().padStart(4, "0")}`;
        throw new UndefinedConversionError(
          direct ? `${u} from ${senc} to ${denc}` : `${u} to ${denc} ${steps}`,
        );
      }
      dest.push(...rep);
    } else {
      dest.push(c);
    }
    i += len;
  }

  if (unicode(denc) || denc === Encoding.US_ASCII) return String.fromCodePoint(...dest);
  return forceEncoding(Uint8Array.from(dest), denc);
}

const JIS_X_0208_MRI: Record<number, number> = {
  0x2015: 0x2014,
  0xff5e: 0x301c,
  0x2225: 0x2016,
  0xff0d: 0x2212,
  0xffe0: 0xa2,
  0xffe1: 0xa3,
  0xffe2: 0xac,
};

let jisX0208: Map<number, number> | null = null;

/** @perf 13ms — PERMANENT */
function _jisX0208Table(): Map<number, number> {
  if (jisX0208 === null) {
    const decoder = new TextDecoder("iso-2022-jp");
    jisX0208 = new Map([[0x2015, 0x213d]]);
    for (let lead = 0x21; lead <= 0x78; lead++) {
      if (lead === 0x2d) continue;
      for (let trail = 0x21; trail <= 0x7e; trail++) {
        const cell = Uint8Array.of(0x1b, 0x24, 0x42, lead, trail);
        const c = decoder.decode(cell).codePointAt(0)!;
        if (c !== 0xfffd) jisX0208.set(JIS_X_0208_MRI[c] ?? c, (lead << 8) | trail);
      }
    }
  }
  return jisX0208;
}

/**
 * The pairs `glibc-BIG5-2.3.3.ucm` marks `|3`, a reverse fallback: Big5 decodes
 * them, but `transcode_tblgen "UTF-8", "Big5"` (`vendor/ruby/v3.3.11/enc/trans/big5.trans:8`)
 * leaves them out of the encoder.
 */
const BIG5_REVERSE_FALLBACKS = new Set([
  0xa2cc, 0xa2ce, 0xf9e9, 0xf9ea, 0xf9eb, 0xf9f9, 0xf9fa, 0xf9fb, 0xf9fc, 0xf9fd,
]);

let big5: Map<number, number> | null = null;

/** @perf 15ms — PERMANENT */
function _big5Table(): Map<number, number> {
  if (big5 === null) {
    const decoder = new TextDecoder("big5", { fatal: true });
    big5 = new Map();
    for (let lead = 0xa1; lead <= 0xf9; lead++) {
      for (let trail = 0x40; trail <= 0xfe; trail++) {
        if (trail > 0x7e && trail < 0xa1) continue;
        const cell = (lead << 8) | trail;
        if (BIG5_REVERSE_FALLBACKS.has(cell)) continue;
        let text: string;
        try {
          text = decoder.decode(Uint8Array.of(lead, trail));
        } catch {
          continue;
        }
        big5.set(text.codePointAt(0)!, cell);
      }
    }
  }
  return big5;
}

/** `make_econv_exception`'s invalid-byte-sequence arm (`vendor/ruby/v3.3.11/transcode.c:2108-2144`). */
function invalidByteSequence(
  b: number[],
  i: number,
  len: number,
  senc: Encoding,
  denc: Encoding,
): InvalidByteSequenceError {
  const errorBytes = b.slice(i, i + len);
  const lead = b[i];
  const truncated = senc === Encoding.UTF_8 && lead >= 0xc2 && lead <= 0xf4;
  const incompleteInput =
    (truncated && i + len === b.length) || (senc.name === "UTF-16" && len === 1);
  const readagainBytes = truncated && !incompleteInput ? [b[i + len]] : null;
  let mesg = `${dump(errorBytes)} on ${senc}`;
  if (incompleteInput) mesg = `incomplete ${mesg}`;
  else if (readagainBytes) {
    mesg = `${dump(errorBytes)} followed by ${dump(readagainBytes)} on ${senc}`;
  }
  const exc = new InvalidByteSequenceError(mesg);
  exc._errorBytes = String.fromCharCode(...errorBytes);
  exc._readagainBytes = readagainBytes && String.fromCharCode(...readagainBytes);
  exc._incompleteInput = incompleteInput;
  exc._sourceEncoding = senc;
  exc._destinationEncoding = denc;
  return exc;
}
