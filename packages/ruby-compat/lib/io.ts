import { classpaths, TopLevel } from "./classpath.js";
import { rbInspect, rbObjAsString, rtest } from "./object.js";
import { ConverterNotFoundError } from "./converter-not-found-error.js";
import { InvalidByteSequenceError } from "./invalid-byte-sequence-error.js";
import { Encoding } from "./encoding.js";
import { b } from "./string/b.js";
import { bytes as strBytes, strNew } from "./string/bytes.js";
import { getFs, getPath, type FsStatResult } from "./fs-adapter.js";
import { EOFError } from "./eof-error.js";
import { IOError } from "./io-error.js";
import { ArgumentError } from "./argument-error.js";
import { env, stderr, stdin, stdout, type WriteStream } from "./process-adapter.js";
import { rbStrToI } from "./string/convert.js";
import { verbose } from "./verbose.js";
import { Errno } from "./errno.js";
import { format } from "./kernel-format.js";
import { NotImplementedError } from "./not-implemented-error.js";
import { Process, rbExecargNew, rbLastStatusSet } from "./process.js";
import type { StringIO } from "./string-io.js";
import { Thread } from "./thread.js";
import { rbGetPath, type PathLike } from "./get-path.js";

/** The `rb_exec_recursive` guard `io_puts_ary` (`vendor/ruby/v3.3.11/io.c:8880`) is called through. */
const putsAryInFlight = new Set<unknown[]>();

/** The receiver `rb_io_puts` sends to (`vendor/ruby/v3.3.11/io.c:8947`). */
export interface GenericWritable {
  write(string: string): unknown;
}

/**
 * `rb_io_puts` (`vendor/ruby/v3.3.11/io.c:8947`), reached both as `IO#puts`
 * (`io.c:15459`) and, through `IO::generic_writable`, as `StringIO#puts`
 * (`vendor/ruby/v3.3.11/ext/stringio/stringio.c:1530`) — one body, two receivers, which
 * is why it lives here rather than beside `StringIO`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `IO#puts` (`vendor/ruby/v3.3.11/io.c:8947`).
 */
export function puts(this: GenericWritable, ...args: unknown[]): null {
  if (args.length === 0) {
    this.write("\n");
    return null;
  }
  for (let i = 0; i < args.length; i++) {
    let line: string;
    if (typeof args[i] === "string") {
      line = args[i] as string;
    } else if (Array.isArray(args[i])) {
      ioPutsAry.call(this, args[i] as unknown[]);
      continue;
    } else {
      line = args[i] == null ? "" : String(args[i]);
    }

    if (line.length === 0) {
      this.write("\n");
    } else {
      this.write(line);
      if (!line.endsWith("\n")) this.write("\n");
    }
  }

  return null;
}

/**
 * `io_puts_ary` (`vendor/ruby/v3.3.11/io.c:8880`), the recursion guard `rb_io_puts`
 * reaches an Array argument through.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `io_puts_ary`
 * (`vendor/ruby/v3.3.11/io.c:8880`).
 */
export function ioPutsAry(this: GenericWritable, ary: unknown[]): void {
  if (putsAryInFlight.has(ary)) {
    puts.call(this, "[...]");
    return;
  }
  putsAryInFlight.add(ary);
  try {
    for (let i = 0; i < ary.length; i++) {
      puts.call(this, ary[i]);
    }
  } finally {
    putsAryInFlight.delete(ary);
  }
}

/**
 * `rb_io_print` (`vendor/ruby/v3.3.11/io.c:8715`) with `$,` nil: each
 * argument's `to_s`, written with no separator, answering `nil`. Shared by
 * `IO#print` and `StringIO#print` the way {@link puts} is.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `IO#print` (`vendor/ruby/v3.3.11/io.c:8715`).
 */
export function print(this: GenericWritable, ...args: unknown[]): null {
  for (const arg of args) this.write(arg == null ? "" : String(arg));
  if (args.length > 0 && rbOutputRs.value != null) this.write(rbOutputRs.value);
  return null;
}

/**
 * `rb_io_printf` (`vendor/ruby/v3.3.11/io.c:8589`), `IO#printf`:
 * `rb_f_sprintf`'s String, written to the receiver, answering `nil`. The
 * `printf(io, format_string, *objects)` form and the no-argument `nil` belong
 * to `Kernel#printf` (`rb_f_printf`, `vendor/ruby/v3.3.11/io.c:8630`), a
 * separate function that is not ported; `rb_f_sprintf` raises "too few
 * arguments" for an `IO#printf` with none, which `fmt` being required stands
 * in for.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `IO#printf` (`vendor/ruby/v3.3.11/io.c:8589`).
 */
export function printf(this: GenericWritable, fmt: string, ...argv: unknown[]): null {
  this.write(format(fmt, ...argv));
  return null;
}

/**
 * `$\` (`rb_output_rs`, `vendor/ruby/v3.3.11/io.c:195`).
 *
 * @noRailsEquivalent PERMANENT
 */
export const rbOutputRs: { value: string | null } = { value: null };

/** `vendor/ruby/v3.3.11/io.c:160` `IO_RBUF_CAPA_MIN`, the read buffer Ruby fills. */
const READ_CHUNK = 8192;

/**
 * The ASCII-8BIT String a binary read answers (`rb_ascii8bit_encoding`,
 * `vendor/ruby/v3.3.11/io.c:12257`): one character per byte. It is assembled a
 * character at a time because no `TextDecoder` encoding gives it — its
 * "latin1" is windows-1252, which remaps 0x80-0x9F.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function binaryString(bytes: Uint8Array, length = bytes.length): string {
  let part = "";
  for (let i = 0; i < length; i++) part += String.fromCharCode(bytes[i]);
  return part;
}

/**
 * The bytes `io_write_m` (`vendor/ruby/v3.3.11/io.c:2263`) sends an ASCII-8BIT String as.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function binaryBytes(string: string): Uint8Array {
  const buffer = new Uint8Array(string.length);
  for (let i = 0; i < string.length; i++) buffer[i] = string.charCodeAt(i) & 0xff;
  return buffer;
}

/**
 * `io_enc_str` (`vendor/ruby/v3.3.11/io.c:3123`), which tags the String a read
 * assembled with `io_read_encoding` (`io.c:1010`). ASCII-8BIT is the one
 * encoding assembled a character at a time (see {@link binaryString}); every
 * other reaches the platform decoder its registry row names. An encoding whose
 * row names no decoder is a converter this platform lacks and MRI has, so it
 * raises what `rb_econv_open_exc` (`vendor/ruby/v3.3.11/transcode.c:2097-2105`) raises
 * — the treatment {@link doWriteconv} already gives the write half — rather
 * than leaking `TextDecoder`'s own `RangeError`; the two UTF-32 seats are
 * decoded here instead, being a four-byte-per-code-point read, and the two
 * dummy seats `UTF-16` and `UTF-32` dispatch on the BOM the way
 * {@link funSiFromUtf16} and {@link funSiFromUtf32} do, so a BOM-prefixed
 * stream reads through the concrete seat the BOM names.
 */
function ioEncStr(
  bytes: Uint8Array,
  length: number,
  enc: Encoding,
  destination: Encoding | null = null,
): string | Uint8Array {
  if (enc === Encoding.ASCII_8BIT) return bytes.slice(0, length);
  const read = bytes.subarray(0, length);
  if (enc.decoderLabel === null) {
    if (destination === null && (enc.name === "UTF-16" || enc.name === "UTF-32")) {
      return binaryString(bytes, length);
    }
    if (enc.name === "UTF-32BE" || enc.name === "UTF-32LE") {
      return utf32Str(read, enc.name === "UTF-32LE");
    }
    if (enc.name === "UTF-16") {
      const sp = funSiFromUtf16(read);
      if (sp !== 0) {
        if (read.length % 2 !== 0) {
          throw invalidByteSequence(read.subarray(read.length - 1), enc, destination!);
        }
        return new TextDecoder(sp === LE ? "utf-16le" : "utf-16be").decode(read.subarray(2));
      }
      if (read.length === 0) return "";
      throw invalidByteSequence(read.subarray(0, 2), enc, destination!);
    }
    if (enc.name === "UTF-32") {
      const sp = funSiFromUtf32(read);
      if (sp !== 0) {
        if (read.length % 4 !== 0) {
          throw invalidByteSequence(
            read.subarray(read.length - (read.length % 4)),
            enc,
            destination!,
          );
        }
        return utf32Str(read.subarray(4), sp === LE);
      }
      if (read.length === 0) return "";
      throw invalidByteSequence(read.subarray(0, 4), enc, destination!);
    }
    throw new ConverterNotFoundError(`code converter not found (${enc} to UTF-8)`);
  }
  if (enc === Encoding.UTF_8) return strNew(read);
  return new TextDecoder(enc.decoderLabel).decode(read);
}

/**
 * `rb_str_dump` (`vendor/ruby/v3.3.11/string.c:6901`) over the bytes of an ASCII-8BIT
 * String, as `rb_econv_open_exc`'s sibling `make_econv_exception`
 * (`vendor/ruby/v3.3.11/transcode.c:2116`) quotes the bytes a converter rejected.
 */
function rbStrDump(bytes: Uint8Array): string {
  const escapes: Record<number, string> = {
    0x22: '\\"',
    0x5c: "\\\\",
    0x0a: "\\n",
    0x0d: "\\r",
    0x09: "\\t",
    0x0c: "\\f",
    0x0b: "\\v",
    0x08: "\\b",
    0x07: "\\a",
    0x1b: "\\e",
  };
  let result = '"';
  for (let i = 0; i < bytes.length; i++) {
    const c = bytes[i];
    if (escapes[c] !== undefined) result += escapes[c];
    else if (
      c === 0x23 &&
      i + 1 < bytes.length &&
      "$@{".includes(String.fromCharCode(bytes[i + 1]))
    )
      result += "\\#";
    else if (c >= 0x20 && c < 0x7f) result += String.fromCharCode(c);
    else result += `\\x${c.toString(16).toUpperCase().padStart(2, "0")}`;
  }
  return result + '"';
}

/**
 * The `econv_invalid_byte_sequence` / `econv_incomplete_input` arm of
 * `make_econv_exception` (`vendor/ruby/v3.3.11/transcode.c:2111-2144`): a dummy seat's
 * converter rejects its first code unit, or runs out of input before one is
 * whole (`vendor/ruby/v3.3.11/enc/trans/utf_16_32.trans:290,310`).
 */
function invalidByteSequence(
  errorBytes: Uint8Array,
  source: Encoding,
  destination: Encoding,
): InvalidByteSequenceError {
  const incompleteInput = errorBytes.length < (source.name === "UTF-16" ? 2 : 4);
  const dumped = rbStrDump(errorBytes);
  const mesg = incompleteInput ? `incomplete ${dumped} on ${source}` : `${dumped} on ${source}`;
  const exc = new InvalidByteSequenceError(mesg);
  exc._errorBytes = binaryString(errorBytes, errorBytes.length);
  exc._readagainBytes = null;
  exc._incompleteInput = incompleteInput;
  exc._sourceEncoding = source;
  exc._destinationEncoding = destination;
  return exc;
}

/** `BE` (`vendor/ruby/v3.3.11/enc/trans/utf_16_32.trans:281`). */
const BE = 1;

/** `LE` (`vendor/ruby/v3.3.11/enc/trans/utf_16_32.trans:282`). */
const LE = 2;

/**
 * `fun_si_from_utf_16` (`vendor/ruby/v3.3.11/enc/trans/utf_16_32.trans:278`) — the
 * state function MRI's dummy `UTF-16` decodes through: a leading `FE FF`
 * re-points the stream at the `UTF-16BE` seat and `FF FE` at the `UTF-16LE`
 * one, the BOM itself producing no output (`ZERObt`), and a stream carrying
 * neither takes the `INVALID` arm. The registry row stays `null` because
 * WHATWG's `utf-16` label is a plain alias of `utf-16le` and mojibakes
 * BE-BOM'd bytes; the BOM dispatch is what the row is missing, not a label.
 */
function funSiFromUtf16(s: Uint8Array): number {
  if (s.length >= 2) {
    if (s[0] === 0xfe && s[1] === 0xff) return BE;
    if (s[0] === 0xff && s[1] === 0xfe) return LE;
  }
  return 0;
}

/**
 * `fun_si_from_utf_32` (`vendor/ruby/v3.3.11/enc/trans/utf_16_32.trans:327`), the
 * four-byte twin of {@link funSiFromUtf16}: `00 00 FE FF` re-points at the
 * `UTF-32BE` seat and `FF FE 00 00` at the `UTF-32LE` one.
 */
function funSiFromUtf32(s: Uint8Array): number {
  if (s.length >= 4) {
    if (s[0] === 0 && s[1] === 0 && s[2] === 0xfe && s[3] === 0xff) return BE;
    if (s[0] === 0xff && s[1] === 0xfe && s[2] === 0 && s[3] === 0) return LE;
  }
  return 0;
}

/**
 * The `UTF-32BE` / `UTF-32LE` decode `TextDecoder` has no label for: four
 * bytes per code point (`vendor/ruby/v3.3.11/enc/utf_32le.c:44` `utf32le_mbc_to_code`,
 * `enc/utf_32be.c:43`), which is a small enough transcode to carry rather
 * than raising where MRI reads. A code point outside Unicode takes the
 * replacement character its sibling arm's `TextDecoder` substitutes for
 * malformed input, rather than `String.fromCodePoint`'s own `RangeError`.
 */
function utf32Str(bytes: Uint8Array, littleEndian: boolean): string {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let string = "";
  for (let at = 0; at + 4 <= view.byteLength; at += 4) {
    const code = view.getUint32(at, littleEndian);
    const valid = code <= 0x10ffff && (code < 0xd800 || code > 0xdfff);
    string += valid ? String.fromCodePoint(code) : "\ufffd";
  }
  return string;
}

/**
 * `do_writeconv` (`vendor/ruby/v3.3.11/io.c:1904`) over `NEED_WRITECONV`
 * (`io.c:714`): a stream carrying an external encoding other than ASCII-8BIT
 * transcodes the String to it (`common_encoding`, `io.c:1925-1926`), and one
 * carrying none — or carrying ASCII-8BIT — writes the String's own bytes,
 * which for a JS string, a UTF-8 String, is its UTF-8: binmode suppresses the
 * transcode and nothing else. An ASCII-8BIT String's bytes reach
 * {@link IO#write} as a `Uint8Array`.
 * `TextEncoder` produces UTF-8 and nothing else, so UTF-8 is the only
 * `common_encoding` the transcode arm can reach; every other raises what
 * `rb_econv_open` raises for a pair it has no converter for
 * (`rb_econv_open_exc`, `vendor/ruby/v3.3.11/transcode.c:2097-2105`) rather than
 * writing the bytes of an encoding the stream did not ask for.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function doWriteconv(string: string, enc: Encoding | null): Uint8Array {
  if (enc !== null && enc !== Encoding.ASCII_8BIT && enc !== Encoding.UTF_8) {
    throw new ConverterNotFoundError(`code converter not found (UTF-8 to ${enc})`);
  }
  if (/[\udc80-\udcff]/u.test(string)) return Uint8Array.from(strBytes(string));
  return new TextEncoder().encode(string);
}

/**
 * `FMODE_READABLE` (`vendor/ruby/v3.3.11/include/ruby/io.h:270`).
 *
 * @noRailsEquivalent PERMANENT — Ruby core `FMODE_READABLE`.
 */
export const FMODE_READABLE = 0x00000001;

/**
 * `FMODE_WRITABLE` (`vendor/ruby/v3.3.11/include/ruby/io.h:273`).
 *
 * @noRailsEquivalent PERMANENT — Ruby core `FMODE_WRITABLE`.
 */
export const FMODE_WRITABLE = 0x00000002;

/** `FMODE_READWRITE` (`vendor/ruby/v3.3.11/include/ruby/io.h:276`). */
const FMODE_READWRITE = FMODE_READABLE | FMODE_WRITABLE;

/**
 * `FMODE_BINMODE` (`vendor/ruby/v3.3.11/include/ruby/io.h:287`).
 *
 * @noRailsEquivalent PERMANENT — Ruby core `FMODE_BINMODE`.
 */
export const FMODE_BINMODE = 0x00000004;

/** `FMODE_SYNC` (`vendor/ruby/v3.3.11/include/ruby/io.h:294`). */
const FMODE_SYNC = 0x00000008;

/**
 * `FMODE_APPEND` (`vendor/ruby/v3.3.11/include/ruby/io.h:315`).
 *
 * @noRailsEquivalent PERMANENT — Ruby core `FMODE_APPEND`.
 */
export const FMODE_APPEND = 0x00000040;

/** `FMODE_CREATE` (`vendor/ruby/v3.3.11/include/ruby/io.h:323`). */
const FMODE_CREATE = 0x00000080;

/** `FMODE_EXCL` (`vendor/ruby/v3.3.11/include/ruby/io.h:331`). */
const FMODE_EXCL = 0x00000400;

/**
 * `FMODE_TRUNC` (`vendor/ruby/v3.3.11/include/ruby/io.h:337`).
 *
 * @noRailsEquivalent PERMANENT — Ruby core `FMODE_TRUNC`.
 */
export const FMODE_TRUNC = 0x00000800;

/** `FMODE_TEXTMODE` (`vendor/ruby/v3.3.11/include/ruby/io.h:351`). */
const FMODE_TEXTMODE = 0x00001000;

/** `FMODE_SETENC_BY_BOM` (`vendor/ruby/v3.3.11/include/ruby/io.h:368`). */
const FMODE_SETENC_BY_BOM = 0x00100000;

/** `bom_prefix` (`vendor/ruby/v3.3.11/io.c:6431`). */
const bomPrefix = "bom|";

/** `utf_prefix` (`vendor/ruby/v3.3.11/io.c:6432`). */
const utfPrefix = "utf-";

/** `bom_prefix_len` (`vendor/ruby/v3.3.11/io.c:6433`). */
const bomPrefixLen = bomPrefix.length;

/** `utf_prefix_len` (`vendor/ruby/v3.3.11/io.c:6434`). */
const utfPrefixLen = utfPrefix.length;

/** `io_encname_bom_p` (`vendor/ruby/v3.3.11/io.c:6437`). */
function ioEncnameBomP(name: string, len: number): boolean {
  return len > bomPrefixLen && name.slice(0, bomPrefixLen).toLowerCase() === bomPrefix;
}

/**
 * `rb_enc_warn` (`vendor/ruby/v3.3.11/error.c:443`), which writes nothing at all while
 * `$VERBOSE` is `nil` and terminates the message with a newline.
 */
function rbEncWarn(message: string): void {
  if (verbose() == null) return;
  stderr.write(`${message}\n`);
}

/**
 * `rb_io_modestr_fmode` (`vendor/ruby/v3.3.11/io.c:6443`) — the `FMODE_*` flags a mode
 * string names, which `rb_io_extract_modeenc` (`io.c:6881`) records on the
 * stream as `fptr->mode`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `rb_io_modestr_fmode` (`vendor/ruby/v3.3.11/io.c:6443`).
 */
export function rbIoModestrFmode(modestr: string): number {
  let fmode = 0;
  let m = 0;
  switch (modestr[m++]) {
    case "r":
      fmode |= FMODE_READABLE;
      break;
    case "w":
      fmode |= FMODE_WRITABLE | FMODE_TRUNC | FMODE_CREATE;
      break;
    case "a":
      fmode |= FMODE_WRITABLE | FMODE_APPEND | FMODE_CREATE;
      break;
    default:
      throw new ArgumentError(`invalid access mode ${modestr}`);
  }

  while (m < modestr.length) {
    const c = modestr[m++];
    switch (c) {
      case "b":
        fmode |= FMODE_BINMODE;
        break;
      case "t":
        fmode |= FMODE_TEXTMODE;
        break;
      case "+":
        fmode |= FMODE_READWRITE;
        break;
      case "x":
        if (modestr[0] !== "w") throw new ArgumentError(`invalid access mode ${modestr}`);
        fmode |= FMODE_EXCL;
        break;
      default:
        throw new ArgumentError(`invalid access mode ${modestr}`);
      case ":": {
        const p = modestr.indexOf(":", m);
        if (ioEncnameBomP(modestr.slice(m), (p === -1 ? modestr.length : p) - m)) {
          fmode |= FMODE_SETENC_BY_BOM;
        }
        m = modestr.length;
        break;
      }
    }
  }

  if (fmode & FMODE_BINMODE && fmode & FMODE_TEXTMODE) {
    throw new ArgumentError(`invalid access mode ${modestr}`);
  }

  return fmode;
}

/**
 * `rb_io_oflags_fmode` (`vendor/ruby/v3.3.11/io.c:6500`) — the `FMODE_*` flags an
 * Integer mode's `O_*` flags name.
 *
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _rbIoOflagsFmode(oflags: number): number {
  const { O_RDONLY, O_WRONLY, O_RDWR, O_APPEND, O_TRUNC, O_CREAT, O_EXCL } = getFs().constants;
  let fmode = 0;

  switch (oflags & (O_RDONLY | O_WRONLY | O_RDWR)) {
    case O_RDONLY:
      fmode = FMODE_READABLE;
      break;
    case O_WRONLY:
      fmode = FMODE_WRITABLE;
      break;
    case O_RDWR:
      fmode = FMODE_READWRITE;
      break;
  }

  if (oflags & O_APPEND) fmode |= FMODE_APPEND;
  if (oflags & O_TRUNC) fmode |= FMODE_TRUNC;
  if (oflags & O_CREAT) fmode |= FMODE_CREATE;
  if (oflags & O_EXCL) fmode |= FMODE_EXCL;

  return fmode;
}

/**
 * `rb_io_ext_int_to_encs` (`vendor/ruby/v3.3.11/io.c:6604`) — the pair of encodings a
 * stream records, given an external and an internal one. `enc` is the INTERNAL
 * of a transcoding pair and `enc2` the external, which is why
 * {@link IO#externalEncoding} answers `enc2` first.
 *
 * Ruby distinguishes `NULL` (no encoding given, so fall back to a default) from
 * `Qnil` (one was given and it means "no transcoding"); `undefined` is the
 * former here and `null` the latter.
 */
function rbIoExtIntToEncs(
  ext: Encoding | null | undefined,
  intern: Encoding | null | undefined,
  fmode = 0,
): { enc: Encoding | null; enc2: Encoding | null } {
  let defaultExt = false;
  if (ext == null) {
    ext = Encoding.defaultExternal;
    defaultExt = true;
  }
  if (ext === Encoding.ASCII_8BIT) {
    intern = undefined;
  } else if (intern === undefined) {
    intern = Encoding.defaultInternal;
  }
  if (intern == null || (!(fmode & FMODE_SETENC_BY_BOM) && intern === ext)) {
    return { enc: defaultExt && intern !== ext ? null : ext, enc2: null };
  }
  return { enc: intern, enc2: ext };
}

/**
 * `parse_mode_enc` (`vendor/ruby/v3.3.11/io.c:6657`), which reads one string as `"enc"`,
 * `"enc2:enc"` or `"enc:-"` — the form both a mode string's encoding half and
 * `IO#set_encoding`'s one-argument String take — and strips the `"bom|"` prefix
 * `rb_io_modestr_fmode` already flagged, keeping `FMODE_SETENC_BY_BOM` only for
 * a UTF encoding (`io.c:6671-6681`).
 *
 * MRI's `fmode_p` is an in/out pointer, `NULL` where the caller has no mode to
 * thread (`io_encoding_set`, `io.c:11706`); here it is the `fmode` argument and
 * the `fmode` the result carries back.
 */
function parseModeEnc(
  estr: string,
  fmodeIn = 0,
): { enc: Encoding | null; enc2: Encoding | null; fmode: number } {
  let fmode = fmodeIn;
  const p = estr.lastIndexOf(":");
  let start = 0;
  let len = p === -1 ? estr.length : p;
  if (fmode & FMODE_SETENC_BY_BOM || ioEncnameBomP(estr, len)) {
    start += bomPrefixLen;
    len -= bomPrefixLen;
    if (estr.slice(start, start + utfPrefixLen).toLowerCase() === utfPrefix) {
      fmode |= FMODE_SETENC_BY_BOM;
    } else {
      rbEncWarn(`BOM with non-UTF encoding ${estr.slice(start)} is nonsense`);
      fmode &= ~FMODE_SETENC_BY_BOM;
    }
  }
  const ext = len === 0 ? undefined : Encoding.find(estr.slice(start, start + len));

  let intern: Encoding | null | undefined;
  if (p !== -1) {
    const name = estr.slice(p + 1);
    if (name === "-") {
      intern = null;
    } else {
      const idx2 = Encoding.find(name);
      intern = !(fmode & FMODE_SETENC_BY_BOM) && idx2 === ext ? null : idx2;
    }
  }

  return { ...rbIoExtIntToEncs(ext, intern, fmode), fmode };
}

/**
 * The heap `os_obj_of` (`vendor/ruby/v3.3.11/gc.c:4162`) walks, for the one
 * hierarchy ruby-compat constructs itself.
 *
 * @noRailsEquivalent PERMANENT
 */
export const ioObjects = new Set<WeakRef<IO>>();
const ioObjectsSweep = new FinalizationRegistry<WeakRef<IO>>((ref) => ioObjects.delete(ref));

/**
 * `IO::EAGAINWaitReadable` (`vendor/ruby/v3.3.11/io.c:15389`), the
 * `Errno::EAGAIN` `read_nonblock` raises when a read would block.
 *
 * @noRailsEquivalent PERMANENT — Ruby core `IO::EAGAINWaitReadable`.
 */
class EAGAINWaitReadable extends Errno.EAGAIN {
  constructor(mesg?: string) {
    super(mesg);
    this.name = "IO::EAGAINWaitReadable";
  }
}

/**
 * `IO::WaitWritable` (`vendor/ruby/v3.3.11/io.c:15387`), the module
 * `IO::EAGAINWaitWritable` includes (`io.c:15393`), so `rescue
 * IO::WaitWritable` catches it.
 *
 * @noRailsEquivalent PERMANENT — Ruby core `IO::WaitWritable`.
 */
const WaitWritable = {
  [Symbol.hasInstance](error: unknown): boolean {
    return error instanceof EAGAINWaitWritable;
  },
};

/**
 * `IO::EAGAINWaitWritable` (`vendor/ruby/v3.3.11/io.c:15392`), the
 * `Errno::EAGAIN` `write_nonblock` raises when a write would block.
 *
 * @noRailsEquivalent PERMANENT — Ruby core `IO::EAGAINWaitWritable`.
 */
class EAGAINWaitWritable extends Errno.EAGAIN {
  constructor(mesg?: string) {
    super(mesg);
    this.name = "IO::EAGAINWaitWritable";
  }
}

/** A non-IO source `IO.copy_stream` accepts (`vendor/ruby/v3.3.11/io.c:13176-13189`). */
export interface CopyStreamSource {
  toPath?(): string;
  toIo?(): IO;
  readpartial?(maxlen: number): Uint8Array;
}

/**
 * `IO` (`vendor/ruby/v3.3.11/io.c:15371` `rb_cIO`), the sliver of it trails calls.
 *
 * Rails writes a credentials file through this class —
 * `IO.binwrite "#{content_path}.tmp", encrypt(contents)`
 * (`vendor/rails/v8.1.4.1/activesupport/lib/active_support/encrypted_file.rb:79`) — so
 * trails writes it through a class of the same name. The backend is the
 * `FsAdapter` contract in `./fs-adapter.js`, the same one `File` writes through.
 *
 * @noRailsEquivalent PERMANENT — Ruby core `IO` (`vendor/ruby/v3.3.11/io.c:15371`),
 * which Rails calls without defining, so no Rails or gem file declares the
 * class this file's export lives in.
 */
export class IO {
  /** @noRailsEquivalent PERMANENT — Ruby core `IO::SEEK_SET` (`vendor/ruby/v3.3.11/io.c:15506`). */
  static readonly SEEK_SET = 0;
  /** @noRailsEquivalent PERMANENT — Ruby core `IO::SEEK_CUR` (`vendor/ruby/v3.3.11/io.c:15508`). */
  static readonly SEEK_CUR = 1;
  /** @noRailsEquivalent PERMANENT — Ruby core `IO::SEEK_END` (`vendor/ruby/v3.3.11/io.c:15510`). */
  static readonly SEEK_END = 2;
  /** @noRailsEquivalent PERMANENT */
  static readonly EAGAINWaitReadable = EAGAINWaitReadable;
  /** @noRailsEquivalent PERMANENT */
  static readonly WaitWritable = WaitWritable;
  /** @noRailsEquivalent PERMANENT */
  static readonly EAGAINWaitWritable = EAGAINWaitWritable;
  /**
   * `IO::EWOULDBLOCKWaitWritable` (`vendor/ruby/v3.3.11/io.c:15400`), the
   * same class as {@link IO.EAGAINWaitWritable} where `EAGAIN == EWOULDBLOCK`,
   * as on every platform Node runs on.
   *
   * @noRailsEquivalent PERMANENT
   */
  static readonly EWOULDBLOCKWaitWritable = EAGAINWaitWritable;

  /**
   * `vendor/ruby/v3.3.11/file.c:7848` — `File::Constants::NULL`, which `IO`
   * includes (`file.c:7773`), so it is `IO::NULL` and `File::NULL`:
   * `ruby_null_device` (`file.c:6540`), `"NUL"` on a DOSISH build and
   * `"/dev/null"` everywhere else. The platform answer comes from the
   * registered path backend's separator, as `File::ALT_SEPARATOR` does.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO::NULL`.
   */
  static get NULL(): string {
    return getPath().sep === "\\" ? "NUL" : "/dev/null";
  }

  /**
   * `IO.default_console_size` (`vendor/ruby/v3.3.11/ext/io/console/lib/console/size.rb:3-8`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static defaultConsoleSize(): [number, number] {
    return [Number(rbStrToI(env.LINES ?? "")) || 25, Number(rbStrToI(env.COLUMNS ?? "")) || 80];
  }

  /**
   * `IO.console_size` (`vendor/ruby/v3.3.11/ext/io/console/lib/console/size.rb:17-21`).
   * Node exposes no `/dev/tty` handle (`console_dev`,
   * `vendor/ruby/v3.3.11/ext/io/console/console.c`), so `console.winsize` is read
   * off whichever of stdout and stderr is a TTY; with neither it is the
   * `NoMethodError` arm.
   *
   * @noRailsEquivalent PERMANENT
   */
  static consoleSize(): [number, number] {
    for (const console of [stdout, stderr]) {
      if (console.isTTY && console.columns != null && console.rows != null) {
        return [console.rows, console.columns];
      }
    }
    return IO.defaultConsoleSize();
  }

  /**
   * The descriptor `rb_io_s_open` (`vendor/ruby/v3.3.11/io.c:8148`) opened the stream
   * on, and the offset `rb_io_seek_m` (`io.c:2495`) moves — Ruby's `rb_io_t`
   * holds both.
   */
  protected fd: number;

  /** `fptr->pathv` (`vendor/ruby/v3.3.11/io.c:2943` reads it back as `IO#path`). */
  protected pathv: string | null;

  /** `fptr->mode`, the `FMODE_*` flags (`vendor/ruby/v3.3.11/io.c:6881`). */
  protected mode: number;

  protected enc: Encoding | null = null;

  /** `fptr->encs.enc2` (`vendor/ruby/v3.3.11/io.c:11718`). */
  protected enc2: Encoding | null = null;

  /**
   * `fptr->stdio_file` (`vendor/ruby/v3.3.11/io.c:9328`), the C stream `prep_stdio`
   * attaches to a standard descriptor. In trails the process adapter owns the
   * standard streams, so a write reaches them through it rather than the fs.
   */
  protected stdioFile: WriteStream | null = null;

  /** @internal */
  private _pos = 0;

  /**
   * `rb_io_initialize` (`vendor/ruby/v3.3.11/io.c:9207`), reached as `IO.new(fd)`. It
   * is protected because `File.open` (`io.c:8148`) is the only way trails
   * opens a stream, and a public TS constructor is measured surface.
   */
  protected constructor(fd: number, pathv: string | null = null, vmode: string | number = "r") {
    this.fd = fd;
    this.pathv = pathv;
    this.mode = typeof vmode === "number" ? _rbIoOflagsFmode(vmode) : rbIoModestrFmode(vmode);
    const ref = new WeakRef(this);
    ioObjects.add(ref);
    ioObjectsSweep.register(this, ref);
  }

  /**
   * `vendor/ruby/v3.3.11/io.c:2703` `rb_io_sync`: whether the stream is in sync
   * mode. {@link write} never buffers, so every stream behaves as a synced one.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO#sync`
   * (`vendor/ruby/v3.3.11/io.c:2703`).
   */
  get sync(): boolean {
    return (this.mode & FMODE_SYNC) !== 0;
  }

  /**
   * `vendor/ruby/v3.3.11/io.c:2740` `rb_io_set_sync`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO#sync=`
   * (`vendor/ruby/v3.3.11/io.c:2740`).
   */
  set sync(sync: unknown) {
    if (rtest(sync)) {
      this.mode |= FMODE_SYNC;
    } else {
      this.mode &= ~FMODE_SYNC;
    }
  }

  /**
   * `vendor/ruby/v3.3.11/io.c:6379` `rb_io_binmode_m`, which puts the stream in binary
   * mode and answers the stream. A String written to a binary stream goes out
   * as its own bytes rather than being transcoded, so after this {@link write}
   * takes an ASCII-8BIT String — one character per byte, the encoding
   * {@link IO#read} already answers in.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO#binmode`
   * (`vendor/ruby/v3.3.11/io.c:6379`).
   */
  binmode(): this {
    this.mode |= FMODE_BINMODE;
    this.mode &= ~FMODE_TEXTMODE;
    this.enc = Encoding.ASCII_8BIT;
    return this;
  }

  /**
   * `vendor/ruby/v3.3.11/io.c:13474` `rb_io_set_encoding` — the external encoding the
   * stream reads and writes through, which {@link binmode} also sets but which
   * carries no `FMODE_BINMODE` of its own, and, in the two-argument form, the
   * internal one it transcodes to. It answers the stream.
   *
   * `io_encoding_set` (`vendor/ruby/v3.3.11/io.c:11659`) records whatever
   * `find_encoding` answered, so a name that resolves to
   * `UNSPECIFIED_ENCODING` — the `internal` alias while
   * `Encoding.default_internal` is unset (`ruby -e 'p
   * STDOUT.set_encoding("internal").external_encoding'` answers `nil`) —
   * leaves the stream with no external encoding.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO#set_encoding`
   * (`vendor/ruby/v3.3.11/io.c:13474`).
   */
  setEncoding(extEnc: Encoding | string, intEnc?: Encoding | string): this {
    let enc: Encoding | null;
    let enc2: Encoding | null;
    if (intEnc != null) {
      enc2 = Encoding.find(extEnc);
      if (intEnc === "-") {
        enc = enc2;
        enc2 = null;
      } else {
        enc = Encoding.find(intEnc);
        if (enc === enc2) enc2 = null;
      }
      if (enc2 === Encoding.ASCII_8BIT) {
        enc = enc2;
        enc2 = null;
      }
    } else if (typeof extEnc === "string") {
      ({ enc, enc2 } = parseModeEnc(extEnc));
    } else {
      ({ enc, enc2 } = rbIoExtIntToEncs(Encoding.find(extEnc), undefined));
    }
    this.enc = enc;
    this.enc2 = enc2;
    return this;
  }

  /**
   * `rb_io_external_encoding` (`vendor/ruby/v3.3.11/io.c:13407`) — the transcoding
   * pair's source encoding, the recorded one on a writable stream, and
   * `io_read_encoding` (`io.c:1010`) on a readable one.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO#external_encoding`
   * (`vendor/ruby/v3.3.11/io.c:13407`).
   */
  externalEncoding(): Encoding | null {
    if (this.enc2) {
      return this.enc2;
    }
    if (this.mode & FMODE_WRITABLE) {
      if (this.enc) return this.enc;
      return null;
    }
    return this.ioReadEncoding();
  }

  /**
   * `rb_io_internal_encoding` (`vendor/ruby/v3.3.11/io.c:13440`) — the transcoding
   * pair's destination encoding, and `nil` where no conversion is specified.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO#internal_encoding`
   * (`vendor/ruby/v3.3.11/io.c:13440`).
   */
  internalEncoding(): Encoding | null {
    if (!this.enc2) return null;
    return this.ioReadEncoding();
  }

  /**
   * `vendor/ruby/v3.3.11/io.c:6400` `rb_io_binmode_p`, which answers whether
   * `FMODE_BINMODE` is set on the stream.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO#binmode?`
   * (`vendor/ruby/v3.3.11/io.c:6400`).
   */
  isBinmode(): boolean {
    return (this.mode & FMODE_BINMODE) !== 0;
  }

  /**
   * `vendor/ruby/v3.3.11/io.c:2943` `rb_io_path`, registered as both `IO#path` and
   * `IO#to_path` (`io.c:15544-15545`) — the path the stream was opened on.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO#path`
   * (`vendor/ruby/v3.3.11/io.c:2943`).
   */
  path(): string | null {
    return this.pathv;
  }

  /**
   * `vendor/ruby/v3.3.11/io.c:2943` `rb_io_path`, registered as `IO#to_path`
   * (`io.c:15545`).
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO#to_path`
   * (`vendor/ruby/v3.3.11/io.c:15545`).
   */
  toPath(): string | null {
    return this.pathv;
  }

  /**
   * `vendor/ruby/v3.3.11/io.c:5093` `rb_io_to_io`, which answers the stream itself.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO#to_io`
   * (`vendor/ruby/v3.3.11/io.c:5093`).
   */
  toIo(): this {
    return this;
  }

  /**
   * `vendor/ruby/v3.3.11/io.c:12121` `rb_io_s_readlines`, in its whole-file form:
   * every line of the file, each keeping its trailing separator.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO.readlines`
   * (`vendor/ruby/v3.3.11/io.c:12121`).
   */
  static readlines(name: string): string[] {
    const lines = getFs()
      .readFileSync(name, "utf-8")
      .split(/(?<=\n)/);
    if (lines[lines.length - 1] === "") lines.pop();
    return lines;
  }

  /**
   * {@link IO.readlines} over the backend's async `readFile`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO.readlines`
   * (`vendor/ruby/v3.3.11/io.c:12121`).
   */
  static async readlinesAsync(name: string): Promise<string[]> {
    const lines = (await getFs().readFile(name, "utf-8")).split(/(?<=\n)/);
    if (lines[lines.length - 1] === "") lines.pop();
    return lines;
  }

  /**
   * `vendor/ruby/v3.3.11/io.c:12242` `rb_io_s_binread`, which opens the stream
   * `FMODE_BINMODE` under `rb_ascii8bit_encoding()` (`io.c:12257`) and so
   * answers the file's BYTES, an ASCII-8BIT `Uint8Array`, never a decoded
   * String. `IO.read` (`io.c:12200`) is the member that decodes.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO.binread`
   * (`vendor/ruby/v3.3.11/io.c:12242`).
   */
  static binread(name: string | PathLike): Uint8Array {
    return Uint8Array.from(getFs().readFileSync(rbGetPath(name)));
  }

  /**
   * {@link IO.binread} over the backend's async `readFile`, with
   * `rb_io_s_binread`'s `length` and `offset` arguments (`io.c:12242-12270`):
   * `offset` seeks before the read and `length` bounds it, and a read that
   * starts at or past EOF with a positive `length` answers `nil`
   * (`io_read`, `io.c:3800`).
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO.binread`
   * (`vendor/ruby/v3.3.11/io.c:12242`).
   */
  static binreadAsync(name: string): Promise<Uint8Array>;
  static binreadAsync(
    name: string,
    length?: number | null,
    offset?: number | null,
  ): Promise<Uint8Array | null>;
  static async binreadAsync(
    name: string,
    length: number | null = null,
    offset: number | null = null,
  ): Promise<Uint8Array | null> {
    const bytes = Uint8Array.from(await getFs().readFile(name));
    const start = offset ?? 0;
    if (length == null) return bytes.subarray(start);
    if (length > 0 && start >= bytes.length) return null;
    return bytes.subarray(start, start + length);
  }

  /**
   * {@link IO.copyStream} into a destination named by path, which
   * `rb_io_s_copy_stream` opens for writing (`io.c:13232-13236`, `O_WRONLY |
   * O_CREAT | O_TRUNC`), written through the backend's async `writeFile`, so
   * that source is read to EOF first; an IO or any other `write` receiver gets
   * each chunk as it is read (`copy_stream_body`). Answers the byte total
   * (`io.c:13392`).
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO.copy_stream`
   * (`vendor/ruby/v3.3.11/io.c:13365`).
   */
  static async copyStreamAsync(
    src:
      | { read(length?: number): string | Uint8Array | null | Promise<string | Uint8Array | null> }
      | IO,
    dst: string | IO | { write(data: Uint8Array): unknown },
  ): Promise<number> {
    const chunks: Uint8Array[] = [];
    let total = 0;
    let data: string | Uint8Array | null;
    while (
      (data = await (src instanceof IO ? src.readAsync(16384) : src.read(16384))) != null &&
      data.length > 0
    ) {
      const chunk = typeof data === "string" ? doWriteconv(data, null) : data;
      if (typeof dst === "string") chunks.push(chunk);
      else if (dst instanceof IO) await dst.writeAsync(chunk);
      else await dst.write(chunk);
      total += chunk.length;
    }
    if (typeof dst !== "string") return total;
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    const fs = getFs();
    if (fs.writeFile) await fs.writeFile(dst, bytes);
    else fs.writeFileSync(dst, bytes);
    return total;
  }

  /**
   * `vendor/ruby/v3.3.11/io.c:12396` `rb_io_s_binwrite`, which is `IO.write`
   * (`io.c:12377`) with the stream opened in binary mode, which transcodes
   * nothing: a string is written as its own UTF-8 bytes and a `Uint8Array`, an
   * ASCII-8BIT String, as it is. The byte count is the return value (`io_s_write`, `io.c:12285`).
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO.binwrite`
   * (`vendor/ruby/v3.3.11/io.c:12396`).
   */
  static binwrite(name: string | PathLike, string: string | Uint8Array): number {
    const buffer = typeof string === "string" ? doWriteconv(string, null) : string;
    getFs().writeFileSync(rbGetPath(name), buffer);
    return buffer.length;
  }

  /**
   * `IO.popen` (`rb_io_s_popen`, `vendor/ruby/v3.3.11/io.c:7946-7966`) for the
   * Array command and block form Active Storage calls
   * (`vendor/rails/v8.1.4.1/activestorage/lib/active_storage/previewer.rb:82`):
   * `pname` is the program and its argv, exec'd with no shell
   * (`rb_execarg_new`, `io.c:7975`), and `err:` redirects the child's stderr
   * to an IO (`rb_execarg_extract_options`, `io.c:7988`). The block is
   * yielded a readable IO over the child's stdout and its value answered,
   * then the pipe is closed and `$?` set (`popen_finish`, `io.c:8020-8022`;
   * `pipe_finalize`, `io.c:7302`), readable as {@link Process.lastStatus}.
   * With no block the IO itself is answered (`popen_finish`, `io.c:8024`).
   * `in: IO::NULL` gives the streaming child `/dev/null` as stdin. A `"w"` mode's block writes stdin, `err: "out"` is `:err => :out`, and a
   * String `pname` runs under `/bin/sh -c` as `rb_exec_fillarg`
   * (`vendor/ruby/v3.3.11/process.c:2425`) decides.
   * A block is yielded a {@link PipeIO} over the running child, whose
   * {@link IO.pid} is the child's, and `$?` is set once the block returns and
   * the pipe is closed and the child waited (`pipe_close`, `io.c:8020`), so a
   * block that stops reading early, as a `Timeout` around `copy_stream` does,
   * can kill the child first. With no block, or a `"w"` mode, the child's
   * stdout is read whole first, so the IO is a binary `StringIO`. An adapter
   * with no `popenStream` reads it whole too, and yields a closed pipe over it.
   *
   * A program that cannot be spawned raises `Errno::ENOENT`, as the fork's
   * `execve` failure is raised in the parent (`pipe_open`, `io.c:7660-7668`),
   * after `rb_fork_async_signal_safe` has waited the child and left `$?` at
   * exit 127 (`io.c:7615`), and a host with no way to spawn raises
   * `NotImplementedError`, as `Open3.capture2e` does.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO.popen`
   * (`vendor/ruby/v3.3.11/io.c:7946`).
   */
  static async popen(
    pname: string | readonly unknown[],
    opt?: { chdir?: string; in?: string; err?: IO | "out" | null },
  ): Promise<StringIO<Uint8Array>>;
  static async popen<R>(
    pname: string | readonly unknown[],
    block: (port: PipeIO) => R | Promise<R>,
  ): Promise<R>;
  static async popen<R>(
    pname: string | readonly unknown[],
    opt: { chdir?: string; in?: string; err?: IO | "out" | null },
    block: (port: PipeIO) => R | Promise<R>,
  ): Promise<R>;
  static async popen<R>(
    pname: string | readonly unknown[],
    mode: `${string}w${string}`,
    opt: { chdir?: string; in?: string; err?: IO | "out" | null },
    block: (port: StringIO<Uint8Array>) => R | Promise<R>,
  ): Promise<R>;
  static async popen<R>(
    pname: string | readonly unknown[],
    mode: string,
    opt: { chdir?: string; in?: string; err?: IO | "out" | null },
    block: (port: PipeIO | StringIO<Uint8Array>) => R | Promise<R>,
  ): Promise<R>;
  static async popen<R>(
    pname: string | readonly unknown[],
    ...rest: unknown[]
  ): Promise<R | StringIO<Uint8Array>> {
    const mode = typeof rest[0] === "string" ? (rest.shift() as string) : "r";
    let opt = (rest[0] ?? {}) as { chdir?: string; in?: string; err?: IO | "out" | null };
    let block = rest[1] as ((port: StringIO<Uint8Array> | PipeIO) => R | Promise<R>) | undefined;
    if (typeof opt === "function") {
      block = opt;
      opt = {};
    }
    const execarg = rbExecargNew(typeof pname === "string" ? [pname] : pname);
    const env = execarg[1];
    let [command, , args] = execarg;
    if (typeof pname === "string" && args === null) {
      [command, args] = ["/bin/sh", ["-c", pname]];
    }
    const { getChildProcess } = await import("./child-process-adapter.js");
    const adapter = getChildProcess();
    if (adapter.popen === undefined) {
      throw new NotImplementedError("fork() function is unimplemented on this machine");
    }
    const { StringIO } = await import("./string-io.js");

    const err = opt.err === "out" ? "out" : (opt.err?.fileno() ?? null);
    if (block !== undefined && !mode.includes("w") && adapter.popenStream !== undefined) {
      const [port, outW] = IO.pipe();
      const { pid, error, wait } = await adapter.popenStream(
        command,
        args ?? [],
        env,
        err,
        outW,
        opt.chdir,
        opt.in === IO.NULL ? "ignore" : "inherit",
      );
      if (error !== undefined) {
        rbLastStatusSet(new Process.Status({ pid, status: 127, signal: null }));
        throw error;
      }
      port._pid = pid;
      try {
        return await block(port);
      } finally {
        port.close();
        rbLastStatusSet(new Process.Status(await wait));
      }
    }
    let input: StringIO<Uint8Array> | undefined;
    let value: R | undefined;
    if (mode.includes("w")) {
      input = new StringIO(new Uint8Array(0));
      if (block !== undefined) value = await block(input);
    }
    const [out, status] = await adapter.popen(
      command,
      args ?? [],
      env,
      err,
      input === undefined ? undefined : input.string(),
      opt.chdir,
    );
    if (status.error !== undefined) {
      rbLastStatusSet(new Process.Status({ pid: status.pid, status: 127, signal: null }));
      throw status.error;
    }
    if (input !== undefined && block !== undefined) {
      rbLastStatusSet(new Process.Status(status));
      return value as R;
    }
    if (block === undefined) {
      rbLastStatusSet(new Process.Status(status));
      return new StringIO(out);
    }
    const [port, outW] = IO.pipe();
    port._pid = status.pid;
    outW.write(out);
    outW.close();
    try {
      return await block(port);
    } finally {
      port.close();
      rbLastStatusSet(new Process.Status(status));
    }
  }

  /**
   * `IO.pipe` (`vendor/ruby/v3.3.11/io.c:11828` `rb_io_s_pipe`): a reader and a
   * writer over one in-process byte buffer standing in for the kernel's pipe,
   * whose capacity (Linux's default 64KiB) bounds what `write_nonblock` takes
   * before `IO::EAGAINWaitWritable`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO.pipe`
   * (`vendor/ruby/v3.3.11/io.c:11828`).
   */
  static pipe(): [PipeIO, PipeIO] {
    const pipe: PipeBuffer = {
      chunks: [],
      length: 0,
      readerClosed: false,
      writerClosed: false,
      writers: 1,
      waiting: [],
    };
    return [new PipeIO(pipe, "r"), new PipeIO(pipe, "w")];
  }

  /**
   * `vendor/ruby/v3.3.11/io.c:13365` `rb_io_s_copy_stream`, in the IO-to-IO form
   * `Entry_#copy_file` calls (`vendor/ruby/v3.3.11/lib/fileutils.rb:2280`). With no
   * `src_length` and no `src_offset`, `nogvl_copy_stream_read_write`
   * (`io.c:12997-13050`) reads the source 16 KiB at a time until EOF and writes
   * each chunk to the destination, so the bytes pass through unchanged
   * whatever either stream's encoding. It answers the byte total
   * (`io.c:13392`).
   *
   * A source that answers `to_path` (a `File`, a `Tempfile`) is read
   * through its `to_io` (`rb_io_check_io`, `io.c:13186-13189`); any other
   * (a `StringIO`) goes through `copy_stream_fallback_body` (`io.c:13088`),
   * which `readpartial`s 16 KiB at a time until `EOFError` (`io.c:13096`).
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO.copy_stream`
   * (`vendor/ruby/v3.3.11/io.c:13365`).
   */
  static copyStream(src: IO | CopyStreamSource, dst: { write(data: Uint8Array): unknown }): number {
    let total = 0;
    const source = src as CopyStreamSource;
    if (typeof source.toPath === "function" && typeof source.toIo === "function") {
      src = source.toIo();
    } else if (!(src instanceof IO)) {
      try {
        for (;;) {
          const chunk = src.readpartial!(1024 * 16);
          dst.write(chunk);
          total += chunk.length;
        }
      } catch (error) {
        if (error instanceof EOFError) return total;
        throw error;
      }
    }
    const buf = new Uint8Array(1024 * 16);
    for (;;) {
      const ss = getFs().readSync(src.fd, buf, 0, buf.length, src._pos);
      if (ss <= 0) return total;
      src._pos += ss;
      dst.write(buf.subarray(0, ss));
      total += ss;
    }
  }

  /**
   * `vendor/ruby/v3.3.11/io.c:2858` `rb_io_fileno` — the integer descriptor the
   * stream was opened on.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO#fileno`
   * (`vendor/ruby/v3.3.11/io.c:2858`).
   */
  fileno(): number {
    return this.fd;
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _pid: number | null = null;

  /**
   * `vendor/ruby/v3.3.11/io.c:2919` `rb_io_pid`: the process ID of the child
   * `IO.popen` started for this stream, or `nil` for any other stream.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO#pid`
   * (`vendor/ruby/v3.3.11/io.c:2919`).
   */
  pid(): number | null {
    return this._pid;
  }

  /**
   * `vendor/ruby/v3.3.11/io.c:2495` `rb_io_seek_m`: `whence` defaults to
   * `IO::SEEK_SET`, the absolute offset the next read starts at; `SEEK_CUR` is
   * relative to the current position and `SEEK_END` to the stream's size.
   * It answers `0`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO#seek`
   * (`vendor/ruby/v3.3.11/io.c:2495`).
   */
  seek(amount: number, whence: number = IO.SEEK_SET): number {
    if (whence === IO.SEEK_CUR) amount += this._pos;
    else if (whence === IO.SEEK_END) amount += this.stat().size;
    this._pos = amount;
    return 0;
  }

  /**
   * `vendor/ruby/v3.3.11/io.c:2039` `rb_io_tell` — the offset the next read or write
   * starts at, which is what `Rack::Test::UploadedFile#append_to` leaves at `0`
   * (`vendor/rack-test/v2.2.0/lib/rack/test/uploaded_file.rb:66`).
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO#pos`
   * (`vendor/ruby/v3.3.11/io.c:2039`).
   */
  get pos(): number {
    return this._pos;
  }

  /**
   * `vendor/ruby/v3.3.11/io.c:2565` `rb_io_rewind` — the offset goes back to the start
   * of the stream, and it answers `0`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO#rewind`
   * (`vendor/ruby/v3.3.11/io.c:2565`).
   */
  rewind(): number {
    return this.seek(0);
  }

  /**
   * `vendor/ruby/v3.3.11/io.c:5842` `rb_io_closed_p`, which is `fptr->fd < 0` — the
   * same test `rb_io_close_m` (`io.c:5779`) short-circuits on.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO#closed?`
   * (`vendor/ruby/v3.3.11/io.c:5842`).
   */
  isClosed(): boolean {
    return this.fd < 0;
  }

  /**
   * `IO#tty?` (`vendor/ruby/v3.3.11/io.c:5270` `rb_io_isatty`): whether the
   * descriptor is a terminal. Only a standard stream's adapter can tell.
   *
   * @noRailsEquivalent PERMANENT
   */
  isTty(): boolean {
    return this.stdioFile?.isTTY ?? false;
  }

  /**
   * `vendor/ruby/v3.3.11/io.c:2075` `rb_io_stat` — `fstat(2)` of the descriptor, where
   * `File.stat` names a path. It raises on a closed stream, and on an adapter
   * with no `fstat` there is no descriptor identity to answer with.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO#stat`
   * (`vendor/ruby/v3.3.11/io.c:2075`).
   */
  stat(): FsStatResult {
    const fstatSync = getFs().fstatSync;
    if (this.fd < 0) throw new IOError("closed stream");
    if (!fstatSync) throw new IOError("fstat is unavailable in this runtime");
    return fstatSync(this.fd);
  }

  /**
   * `vendor/ruby/v3.3.11/io.c:3774` `io_read`, which behaves like C's `fread` and so
   * retries `read(2)` until `length` bytes are in hand or the stream hits EOF
   * (`io.c:3760-3763`) — a short read is not an answer. It answers `nil` —
   * never `""` — once the stream is at EOF and `length` is positive. The bytes
   * come back as a binary String, one character per byte, whatever the
   * stream's mode: the `length` arm buffers into `rb_str_new`
   * (`io_setstrbuf`, `io.c:3278`), which is ASCII-8BIT, and never re-tags it —
   * only the no-argument arm reaches the external encoding. It is assembled a
   * character at a time because no `TextDecoder` encoding gives ASCII-8BIT:
   * its "latin1" is windows-1252, and that remaps 0x80-0x9F.
   *
   * The `str` buffer of `io_read`'s two-argument form (`io.c:3778`
   * `rb_scan_args`) receives the bytes, as `io_setstrbuf` (`io.c:3278`) fills
   * it. Ruby resizes the String to the byte count it read; a `Uint8Array` cannot
   * be resized, so it is filled up to its own length instead and the bytes
   * still come back as the return value; at EOF, where `rb_str_resize(str, 0)`
   * (`io.c:3800`) empties the String before the `nil`, it is zero-filled.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO#read`
   * (`vendor/ruby/v3.3.11/io.c:3774`).
   */
  read(): string | Uint8Array;
  read(length: null, str?: Uint8Array | null): string | Uint8Array;
  read(length: number, str?: Uint8Array | null): Uint8Array | null;
  read(length: number | null, str?: Uint8Array | null): string | Uint8Array | null;
  read(length?: number | null, str?: Uint8Array | null): string | Uint8Array | null {
    if (length == null) {
      const all = this.readAll();
      if (str) str.set(b(all).subarray(0, str.length));
      return all;
    }

    const buffer = new Uint8Array(length);
    let n = 0;
    while (n < length) {
      const read = getFs().readSync(this.fd, buffer, n, length - n, this._pos + n);
      if (read === 0) break;
      n += read;
    }
    if (n === 0) {
      if (str) str.fill(0);
      return length === 0 ? new Uint8Array(0) : null;
    }
    this._pos += n;
    if (str) str.set(buffer.subarray(0, Math.min(n, str.length)));
    return buffer.slice(0, n);
  }

  /**
   * {@link read} over the backend's async read: with no length, the rest of
   * the stream in the external encoding, as {@link readAll}.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO#read`
   * (`vendor/ruby/v3.3.11/io.c:3774`).
   */
  async readAsync(length?: null): Promise<string | Uint8Array>;
  async readAsync(length: number): Promise<Uint8Array | null>;
  async readAsync(length?: number | null): Promise<string | Uint8Array | null> {
    if (length == null) {
      const chunk = new Uint8Array(READ_CHUNK);
      const chunks: Uint8Array[] = [];
      let total = 0;
      for (;;) {
        const read = await getFs().readAsync(this.fd, chunk, 0, chunk.length, this._pos);
        if (read === 0) break;
        this._pos += read;
        chunks.push(chunk.slice(0, read));
        total += read;
      }
      const bytes = new Uint8Array(total);
      let at = 0;
      for (const c of chunks) {
        bytes.set(c, at);
        at += c.length;
      }
      if (this.enc2 === null) return ioEncStr(bytes, total, this.ioReadEncoding());
      return ioEncStr(bytes, total, this.enc2, this.ioReadEncoding());
    }

    const buffer = new Uint8Array(length);
    let n = 0;
    while (n < length) {
      const read = await getFs().readAsync(this.fd, buffer, n, length - n, this._pos + n);
      if (read === 0) break;
      n += read;
    }
    if (n === 0) return length === 0 ? new Uint8Array(0) : null;
    this._pos += n;
    return buffer.slice(0, n);
  }

  /**
   * `rb_io_pread` (`vendor/ruby/v3.3.11/io.c:6202`): `maxlen` bytes read at
   * `offset` without moving the stream's position, raising `EOFError` when
   * nothing is there to read.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO#pread`
   * (`vendor/ruby/v3.3.11/io.c:6202`).
   */
  pread(maxlen: number, offset: number): Uint8Array {
    const str = new Uint8Array(maxlen);
    if (maxlen === 0) return str;
    if (this.fd < 0) throw new IOError("closed stream");
    const n = getFs().readSync(this.fd, str, 0, maxlen, offset);
    if (n === 0) throw new EOFError("end of file reached");
    return str.slice(0, n);
  }

  /**
   * `IO#each_line` (`vendor/ruby/v3.3.11/io.c:4649` `rb_io_each_line`) with the
   * default separator: each line of the rest of the stream yielded to the
   * block and the receiver returned, or — with no block — a generator standing
   * for `RETURN_ENUMERATOR` (`io.c:4655`), read when it is iterated.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO#each_line`
   * (`vendor/ruby/v3.3.11/io.c:4649`).
   */
  eachLine(): Generator<string | Uint8Array>;
  eachLine(block: (line: string | Uint8Array) => void): this;
  eachLine(block?: (line: string | Uint8Array) => void): this | Generator<string | Uint8Array> {
    const lines = function* (io: IO): Generator<string | Uint8Array> {
      const all = io.readAll();
      if (typeof all === "string") {
        yield* all.match(/[^\n]*\n|[^\n]+$/g) ?? [];
        return;
      }
      let start = 0;
      for (let i = 0; i < all.length; i++) {
        if (all[i] !== 0x0a) continue;
        yield all.slice(start, i + 1);
        start = i + 1;
      }
      if (start < all.length) yield all.slice(start);
    };
    if (!block) return lines(this);
    for (const line of lines(this)) block(line);
    return this;
  }

  /**
   * `IO#each` (`vendor/ruby/v3.3.11/io.c:15462`), defined onto `rb_io_each_line`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO#each`
   * (`vendor/ruby/v3.3.11/io.c:15462`).
   */
  each(): Generator<string | Uint8Array>;
  each(block: (line: string | Uint8Array) => void): this;
  each(block?: (line: string | Uint8Array) => void): this | Generator<string | Uint8Array> {
    return block ? this.eachLine(block) : this.eachLine();
  }

  /**
   * {@link each} over the backend's async read: each line of the rest of the
   * stream, its separator retained, read in chunks and never whole. Lines are
   * split as bytes, so a character straddling two chunks survives.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO#each`
   * (`vendor/ruby/v3.3.11/io.c:15462`).
   */
  async *eachAsync(): AsyncGenerator<string | Uint8Array> {
    const buffer = new Uint8Array(READ_CHUNK);
    const enc = (str: Uint8Array): string | Uint8Array =>
      this.enc2 === null
        ? ioEncStr(str, str.length, this.ioReadEncoding())
        : ioEncStr(str, str.length, this.enc2, this.ioReadEncoding());
    let rest = new Uint8Array(0);
    for (;;) {
      const read = await getFs().readAsync(this.fd, buffer, 0, buffer.length, this._pos);
      if (read === 0) break;
      this._pos += read;
      const bytes = new Uint8Array(rest.length + read);
      bytes.set(rest);
      bytes.set(buffer.subarray(0, read), rest.length);
      let start = 0;
      for (let i = rest.length; i < bytes.length; i++) {
        if (bytes[i] !== 0x0a) continue;
        yield enc(bytes.slice(start, i + 1));
        start = i + 1;
      }
      rest = bytes.slice(start);
    }
    if (rest.length > 0) yield enc(rest);
  }

  /**
   * `rb_io_gets_m` (`vendor/ruby/v3.3.11/io.c:4363`): the bytes up to and
   * including the next `sep` (`$/`, `"\n"`, by default), or the rest of the stream,
   * in the external encoding as {@link readAll} answers it; `nil` at EOF.
   * `limit` caps the bytes read (`""` for 0), and `chomp: true` drops the
   * trailing `sep`, with a `\r` before the default `"\n"`
   * (`rb_io_getline_0`, `vendor/ruby/v3.3.11/io.c:4128`).
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO#gets`
   * (`vendor/ruby/v3.3.11/io.c:4363`).
   */
  gets(
    sep: string | number | { chomp?: boolean } = "\n",
    limit: number | null | { chomp?: boolean } = null,
    opts: { chomp?: boolean } = {},
  ): string | Uint8Array | null {
    if (typeof sep === "object") {
      opts = sep;
      sep = "\n";
    } else if (typeof limit === "object" && limit !== null) {
      opts = limit;
      limit = null;
    }
    if (typeof sep === "number") {
      limit = sep;
      sep = "\n";
    }
    const chomp = opts.chomp != null && opts.chomp !== false;
    const rsptr = new TextEncoder().encode(sep);
    const bytes: number[] = [];
    let b: number | null;
    if (limit === 0) return "";
    while ((b = this.getbyte()) !== null) {
      bytes.push(b);
      if (
        (typeof limit === "number" && limit >= 0 && bytes.length >= limit) ||
        (bytes.length >= rsptr.length &&
          rsptr.every((c, i) => bytes[bytes.length - rsptr.length + i] === c))
      )
        break;
    }
    if (bytes.length === 0) return null;
    if (
      chomp &&
      bytes.length >= rsptr.length &&
      rsptr.every((c, i) => bytes[bytes.length - rsptr.length + i] === c)
    ) {
      bytes.length -= rsptr.length;
      if (sep === "\n" && bytes[bytes.length - 1] === 0x0d) bytes.length -= 1;
    }
    const str = Uint8Array.from(bytes);
    if (this.enc2 === null) return ioEncStr(str, str.length, this.ioReadEncoding());
    return ioEncStr(str, str.length, this.enc2, this.ioReadEncoding());
  }

  /**
   * `rb_io_readlines` (`vendor/ruby/v3.3.11/io.c:4518`) through `io_readlines`
   * (`io.c:4527`): every remaining line, read as {@link gets} reads one.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO#readlines`
   * (`vendor/ruby/v3.3.11/io.c:4518`).
   */
  readlines(
    sep: string | number | { chomp?: boolean } = "\n",
    limit: number | null | { chomp?: boolean } = null,
    opts: { chomp?: boolean } = {},
  ): (string | Uint8Array)[] {
    if (limit === 0 || sep === 0) throw new ArgumentError("invalid limit: 0 for readlines");
    const ary: (string | Uint8Array)[] = [];
    let line: string | Uint8Array | null;
    while ((line = this.gets(sep, limit, opts)) !== null) {
      ary.push(line);
    }
    return ary;
  }

  /**
   * `IO#readline` (`vendor/ruby/v3.3.11/io.rb:133`):
   * `io_readline` (`vendor/ruby/v3.3.11/io.c:4414`) is {@link gets} that raises
   * `EOFError` through `rb_eof_error` where `gets` answers `nil`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO#readline`
   * (`vendor/ruby/v3.3.11/io.rb:133`).
   */
  readline(sep = "\n"): string | Uint8Array {
    const line = this.gets(sep);
    if (line === null) throw new EOFError("end of file reached");
    return line;
  }

  /**
   * `vendor/ruby/v3.3.11/io.c:3317` `read_all`, which `io_read` (`io.c:3774`) takes
   * when `length` is `nil`: the rest of the stream, and `""` rather than `nil`
   * at EOF. Ruby sizes the read from `remain_size(fptr)`, an `fstat` the
   * `FsAdapter` contract has no member for, so the bytes come in chunks.
   *
   * This is the arm that answers the external encoding — `io_enc_str`
   * (`io.c:3123`) over `io_read_encoding` (`io.c:1010`) — where the `length`
   * arm answers ASCII-8BIT whatever the mode. A binary
   * stream keeps the bytes. The chunks are joined before decoding because a
   * multi-byte character can straddle two of them.
   */
  private readAll(): string | Uint8Array {
    const buffer = new Uint8Array(READ_CHUNK);
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      let read: number;
      try {
        read = getFs().readSync(this.fd, buffer, 0, buffer.length, this._pos);
      } catch (error) {
        if (error instanceof Errno.EISDIR) throw new Errno.EISDIR(this.pathv, "io_fread");
        throw error;
      }
      if (read === 0) break;
      this._pos += read;
      chunks.push(buffer.slice(0, read));
      total += read;
    }
    const bytes = new Uint8Array(total);
    let at = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, at);
      at += chunk.length;
    }
    if (this.enc2 === null) return ioEncStr(bytes, total, this.ioReadEncoding());
    return ioEncStr(bytes, total, this.enc2, this.ioReadEncoding());
  }

  /**
   * `rb_io_getbyte` (`vendor/ruby/v3.3.11/io.c:5056`) — the next byte, or `nil` at EOF.
   */
  private getbyte(): number | null {
    const buffer = new Uint8Array(1);
    let r: number;
    try {
      r = getFs().readSync(this.fd, buffer, 0, 1, this._pos);
    } catch (error) {
      if (error instanceof Errno.EISDIR) {
        throw new Errno.EISDIR(`fd:${this.fd} ${this.pathv ?? ""}`, "io_fillbuf");
      }
      throw error;
    }
    if (r === 0) return null;
    this._pos += 1;
    return buffer[0];
  }

  /**
   * `rb_io_ungetbyte` (`vendor/ruby/v3.3.11/io.c:5150`). There is no read buffer behind
   * an `FsAdapter` to push `b` into, so the offset steps back over it instead,
   * which is the same stream for the byte {@link getbyte} just answered — the
   * only byte `io_strip_bom` ever ungets.
   */
  private ungetbyte(b: number | null): void {
    if (b === null) return;
    this._pos -= 1;
  }

  /** `io_strip_bom` (`vendor/ruby/v3.3.11/io.c:7085-7145`). */
  private ioStripBom(): Encoding | null {
    let b2: number | null, b3: number | null, b4: number | null;
    if (!(this.mode & FMODE_READABLE)) return null;
    const b1 = this.getbyte();
    if (b1 === null) return null;
    switch (b1) {
      case 0xef:
        if ((b2 = this.getbyte()) === null) break;
        if (b2 === 0xbb && (b3 = this.getbyte()) !== null) {
          if (b3 === 0xbf) {
            return Encoding.UTF_8;
          }
          this.ungetbyte(b3);
        }
        this.ungetbyte(b2);
        break;

      case 0xfe:
        if ((b2 = this.getbyte()) === null) break;
        if (b2 === 0xff) {
          return Encoding.find("UTF-16BE");
        }
        this.ungetbyte(b2);
        break;

      case 0xff:
        if ((b2 = this.getbyte()) === null) break;
        if (b2 === 0xfe) {
          b3 = this.getbyte();
          if (b3 === 0 && (b4 = this.getbyte()) !== null) {
            if (b4 === 0) {
              return Encoding.find("UTF-32LE");
            }
            this.ungetbyte(b4);
          }
          this.ungetbyte(b3);
          return Encoding.find("UTF-16LE");
        }
        this.ungetbyte(b2);
        break;

      case 0:
        if ((b2 = this.getbyte()) === null) break;
        if (b2 === 0 && (b3 = this.getbyte()) !== null) {
          if (b3 === 0xfe && (b4 = this.getbyte()) !== null) {
            if (b4 === 0xff) {
              return Encoding.find("UTF-32BE");
            }
            this.ungetbyte(b4);
          }
          this.ungetbyte(b3);
        }
        this.ungetbyte(b2);
        break;
    }
    this.ungetbyte(b1);
    return null;
  }

  /**
   * `io_set_encoding_by_bom` (`vendor/ruby/v3.3.11/io.c:7148-7163`), which
   * `rb_file_open_generic` runs under `FMODE_SETENC_BY_BOM` (`io.c:7196`).
   */
  protected ioSetEncodingByBom(): Encoding | null {
    const extenc = this.ioStripBom();

    if (extenc) {
      this.setEncoding(extenc, this.internalEncoding() ?? undefined);
    } else {
      this.enc2 = null;
    }
    return extenc;
  }

  /**
   * `io_read_encoding` (`vendor/ruby/v3.3.11/io.c:1010`) — the encoding a read tags
   * its String with: the stream's own external encoding, or
   * `Encoding.default_external` where none was recorded.
   */
  private ioReadEncoding(): Encoding {
    if (this.enc) {
      return this.enc;
    }
    return Encoding.defaultExternal;
  }

  /**
   * `vendor/ruby/v3.3.11/io.c:3590` `io_readpartial`, which is `io_getpartial` with a
   * `rb_eof_error()` (`io.c:756`) where that answers `nil` — so it reads at
   * most `maxlen` bytes and raises `EOFError` rather than returning `nil` at
   * the end of the stream. `outbuf` is the buffer `io_getpartial` fills, the
   * same `str` {@link read} takes.
   *
   * A blocking descriptor read already returns what is available, so
   * `io_getpartial`'s short read IS {@link read}'s length arm here.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO#readpartial`
   * (`vendor/ruby/v3.3.11/io.c:3590`).
   */
  readpartial(maxlen: number, outbuf?: Uint8Array | null): Uint8Array {
    const ret = this.read(maxlen, outbuf);
    if (ret === null) throw new EOFError("end of file reached");
    return ret;
  }

  /**
   * `vendor/ruby/v3.3.11/io.c:2668` `rb_io_eof` — true when `io_fillbuf` cannot get a
   * byte at the current offset. There is no read buffer behind an `FsAdapter`,
   * so the two `READ_*_PENDING` short-circuits (`io.c:2674-2675`) have nothing
   * to answer for and the fill is a one-byte read that leaves the offset alone.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO#eof?`
   * (`vendor/ruby/v3.3.11/io.c:2668`).
   */
  isEof(): boolean {
    if (this.fd < 0) throw new IOError("closed stream");
    return getFs().readSync(this.fd, new Uint8Array(1), 0, 1, this._pos) === 0;
  }

  /**
   * `IO#<<` (`vendor/ruby/v3.3.11/io.c:15501` `rb_io_addstr`, `io.c:2323-2327`).
   *
   * @noRailsEquivalent PERMANENT
   */
  append(str: string | Uint8Array): this {
    this.write(str);
    return this;
  }

  /**
   * `vendor/ruby/v3.3.11/io.c:2263` `io_write_m` in its one-argument form, which
   * answers the number of bytes written. On a binary stream — {@link binmode},
   * or a mode carrying `b` (`rb_io_binmode`, `io.c:6311`) — `string` goes out
   * as its own bytes, its UTF-8; otherwise `do_writeconv` (`io.c:1904`)
   * transcodes it to the external encoding. A `Uint8Array` is a String's bytes
   * already and goes out unchanged, which is how an ASCII-8BIT producer hands
   * over its bytes.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO#write`
   * (`vendor/ruby/v3.3.11/io.c:2263`).
   */
  write(string: string | Uint8Array): number {
    const buffer = typeof string === "string" ? doWriteconv(string, this.enc) : string;
    if (this.stdioFile != null) {
      this.stdioFile.write(new TextDecoder().decode(buffer));
      return buffer.length;
    }
    let n = 0;
    while (n < buffer.length) {
      n += getFs().writeSync(this.fd, buffer, n, buffer.length - n, this._pos + n);
    }
    this._pos += n;
    return n;
  }

  /**
   * {@link write} over the backend's async write.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO#write`
   * (`vendor/ruby/v3.3.11/io.c:2263`).
   */
  async writeAsync(string: string | Uint8Array): Promise<number> {
    const buffer = typeof string === "string" ? doWriteconv(string, this.enc) : string;
    if (this.stdioFile != null) {
      this.stdioFile.write(new TextDecoder().decode(buffer));
      return buffer.length;
    }
    let n = 0;
    while (n < buffer.length) {
      n += await getFs().writeAsync(this.fd, buffer, n, buffer.length - n, this._pos + n);
    }
    this._pos += n;
    return n;
  }

  /**
   * `vendor/ruby/v3.3.11/io.c:2379` `rb_io_flush`, which answers the stream.
   * {@link write} holds no buffer.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO#flush`
   * (`vendor/ruby/v3.3.11/io.c:2379`).
   */
  flush(): this {
    return this;
  }

  /**
   * @noRailsEquivalent PERMANENT — Ruby core `IO#puts`
   * (`vendor/ruby/v3.3.11/io.c:15459`).
   */
  puts = puts;

  /**
   * @noRailsEquivalent PERMANENT — Ruby core `IO#print`
   * (`vendor/ruby/v3.3.11/io.c:15457`).
   */
  print = print;

  /**
   * `vendor/ruby/v3.3.11/io.c:5777` `rb_io_close_m`, which answers `nil` — and answers
   * it without closing anything when `fptr->fd < 0` (`io.c:5779-5781`), so a
   * second close is a no-op rather than an error — which `atomic_write` leans
   * on, closing the temp file at `core_ext/file/atomic.rb:30` inside a
   * `Tempfile.open` whose `ensure` closes it again (`tempfile.rb:372`).
   *
   * @noRailsEquivalent PERMANENT — Ruby core `IO#close`
   * (`vendor/ruby/v3.3.11/io.c:5777`).
   */
  close(): null {
    if (this.fd < 0) return null;
    if (this.fd > 2) getFs().closeSync(this.fd);
    this.fd = -1;
    return null;
  }

  /**
   * `IO#reopen(other_io)` (`vendor/ruby/v3.3.11/io.c:8316` `io_reopen`). JS has
   * no `dup2(2)`, so the stream takes `other_io`'s descriptor rather than a copy
   * of it, and `other_io` has to stay open for as long as this stream writes to
   * it. A descriptor's kernel offset is shared but `pos` is per IO and writes
   * are positional, so the two IOs do not advance each other. A child
   * spawned with inherited stdio gets {@link STDOUT} and {@link STDERR} by
   * {@link fileno}, so it follows the reopen as it follows the `dup2` in Ruby.
   *
   * @noRailsEquivalent PERMANENT
   */
  reopen(nfile: { toIo(): IO }): this {
    const orig = nfile.toIo();
    if (this.isClosed() || orig.isClosed()) throw new IOError("closed stream");
    if (orig === this) return this;
    if (
      (this === STDIN && !(orig.mode & FMODE_READABLE)) ||
      ((this === STDOUT || this === STDERR) && !(orig.mode & FMODE_WRITABLE))
    ) {
      throw new ArgumentError(
        `${this.pathv} can't change access mode from "${rbIoFmodeModestr(this.mode)}" to "${rbIoFmodeModestr(orig.mode)}"`,
      );
    }
    if (this.mode & FMODE_WRITABLE) this.flush();
    if (orig.mode & FMODE_WRITABLE) orig.flush();
    this.mode = orig.mode;
    if (orig.pathv != null) this.pathv = orig.pathv;
    this.fd = orig.fd;
    this.stdioFile = orig.stdioFile;
    this._pos = orig._pos;
    return this;
  }
}

/**
 * `rb_io_fmode_modestr` (`vendor/ruby/v3.3.11/io.c:6408`), without its binary
 * and text spellings.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbIoFmodeModestr(fmode: number): string {
  if (fmode & FMODE_APPEND) {
    if ((fmode & FMODE_READWRITE) === FMODE_READWRITE) return "a+";
    return "a";
  }
  switch (fmode & FMODE_READWRITE) {
    case FMODE_READABLE:
      return "r";
    case FMODE_WRITABLE:
      return "w";
    case FMODE_READWRITE:
      if (fmode & FMODE_CREATE) return "w+";
      return "r+";
    default:
      throw new ArgumentError(`invalid access fmode 0x${fmode.toString(16)}`);
  }
}

/**
 * `prep_stdio` (`vendor/ruby/v3.3.11/io.c:9313`): an `IO` over a standard descriptor,
 * `rb_io_open_descriptor` (`io.c:9290`) standing in for trails' protected
 * constructor.
 */
function prepStdio(
  f: WriteStream | null,
  fd: number,
  fmode: string,
  klass: typeof IO,
  path: string,
): IO {
  const io = new (klass as unknown as new (fd: number, pathv: string | null, vmode: string) => IO)(
    fd,
    path,
    fmode,
  );
  (io as unknown as { stdioFile: WriteStream | null }).stdioFile = f;
  return io;
}

/**
 * `STDIN` / `$stdin`, `rb_io_prep_stdin` (`vendor/ruby/v3.3.11/io.c:9332`): an
 * `IO` over descriptor 0. Its adapter answers `isatty(0)` from the process
 * stdin and refuses a write as `rb_io_check_writable` (`vendor/ruby/v3.3.11/io.c:1028`) does.
 *
 * @noRailsEquivalent PERMANENT
 */
export const STDIN: IO = prepStdio(
  {
    get isTTY() {
      return stdin.isTTY;
    },
    write() {
      throw new IOError("not opened for writing");
    },
  },
  0,
  "r",
  IO,
  "<STDIN>",
);

/**
 * `STDOUT` / `$stdout`, `rb_io_prep_stdout` (`vendor/ruby/v3.3.11/io.c:9338`), defined
 * at `io.c:15586`: an `IO` answering `write` / `puts` / `print` over the process
 * adapter's stdout.
 *
 * @noRailsEquivalent PERMANENT — Ruby core `STDOUT` (`vendor/ruby/v3.3.11/io.c:15586`).
 */
export const STDOUT: IO = prepStdio(stdout, 1, "w", IO, "<STDOUT>");

/**
 * `STDERR` / `$stderr`, `rb_io_prep_stderr` (`vendor/ruby/v3.3.11/io.c:9344`), defined
 * at `io.c:15588`: an `IO` answering `write` / `puts` / `print` over the process
 * adapter's stderr.
 *
 * @noRailsEquivalent PERMANENT — Ruby core `STDERR` (`vendor/ruby/v3.3.11/io.c:15588`).
 */
export const STDERR: IO = prepStdio(stderr, 2, "w", IO, "<STDERR>");

const PIPE_CAPACITY = 64 * 1024;

/**
 * The copy of a pipe's writer a forked child holds (`rb_fork_ruby`,
 * `vendor/ruby/v3.3.11/process.c:4249`, duplicates every descriptor): the
 * reader sees end of file only once this copy is closed too. `write` is what
 * the child wrote to it.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function pipeWriterDup(writer: PipeIO): { write(bytes: Uint8Array): void; close(): void } {
  const pipe = (writer as unknown as { _pipe: PipeBuffer })._pipe;
  pipe.writers++;
  let closed = false;
  return {
    write(bytes) {
      if (closed || pipe.readerClosed || bytes.length === 0) return;
      pipe.chunks.push(bytes);
      pipe.length += bytes.length;
      for (const wake of pipe.waiting.splice(0)) wake();
    },
    close() {
      if (closed) return;
      closed = true;
      if (--pipe.writers === 0) pipe.writerClosed = true;
      for (const wake of pipe.waiting.splice(0)) wake();
    },
  };
}

interface PipeBuffer {
  chunks: Uint8Array[];
  length: number;
  readerClosed: boolean;
  writerClosed: boolean;
  writers: number;
  waiting: (() => void)[];
}

/**
 * One end of an {@link IO.pipe}: the reader opened `"r"`, the writer `"w"`,
 * as `rb_io_s_pipe` opens them (`vendor/ruby/v3.3.11/io.c:11845-11858`).
 *
 * @noRailsEquivalent PERMANENT — Ruby core `IO` over a `pipe(2)` descriptor.
 */
export class PipeIO extends IO {
  private readonly _pipe: PipeBuffer;
  private _closed = false;

  /** @noRailsEquivalent PERMANENT */
  constructor(pipe: PipeBuffer, vmode: "r" | "w") {
    super(-1, null, vmode);
    this.binmode();
    this._pipe = pipe;
  }

  /**
   * `IO#read` (`vendor/ruby/v3.3.11/io.c:3731` `io_read`) over the bytes
   * written so far: all of them with no length, else at most `length`, and
   * `nil` once the writer is closed and the buffer is empty. Where `io_read`
   * would block — the writer still open and fewer than `length` bytes (or, with
   * no length, end of file not yet reached) — a JS caller cannot be parked, so
   * it raises `IO::EAGAINWaitReadable`; {@link waitReadable} is the wait. `str`
   * is filled up to its own length, since a `Uint8Array` cannot be resized.
   *
   * @noRailsEquivalent PERMANENT
   */
  override read(): string | Uint8Array;
  override read(length: null, str?: Uint8Array | null): string | Uint8Array;
  override read(length: number, str?: Uint8Array | null): Uint8Array | null;
  override read(length: number | null, str?: Uint8Array | null): string | Uint8Array | null;
  override read(length?: number | null, str?: Uint8Array | null): string | Uint8Array | null {
    this._checkReadable();
    if (!this._pipe.writerClosed && (length == null || this._pipe.length < length)) {
      throw new IO.EAGAINWaitReadable("read would block");
    }
    if (length == null) length = this._pipe.length;
    else if (this._pipe.length === 0 && length > 0) {
      if (str) str.fill(0);
      return null;
    }
    const out = this._shift(length);
    if (str) str.set(out.subarray(0, str.length));
    return out;
  }

  /**
   * `IO#read_nonblock` (`vendor/ruby/v3.3.11/io.rb:62`, `io.c:3611`
   * `io_read_nonblock`): at most `len` of the bytes written so far. A
   * non-boolean `exception` raises `ArgumentError`. With none buffered it
   * raises `IO::EAGAINWaitReadable` ("read would block", `io.c:3648`), or
   * answers `:wait_readable` (`io.c:3647`); once the writer is closed it
   * raises `EOFError`, or answers `nil` (`io.c:3656-3659`). `buf` is filled
   * up to its own length and zeroed at end of file, as `BasicSocket`'s
   * is: a `Uint8Array` cannot be resized to the bytes read.
   *
   * @noRailsEquivalent PERMANENT
   */
  readNonblock(
    len: number,
    buf: Uint8Array | null = null,
    { exception = true }: { exception?: boolean } = {},
  ): Uint8Array | "wait_readable" | null {
    if (len < 0) throw new ArgumentError(`negative length ${len} given`);
    if (exception !== true && exception !== false) {
      throw new ArgumentError(`expected true or false as exception: ${rbInspect(exception)}`);
    }
    this._checkReadable();
    if (len === 0) return new Uint8Array(0);
    if (this._pipe.length === 0) {
      if (!this._pipe.writerClosed) {
        if (!exception) return "wait_readable";
        throw new IO.EAGAINWaitReadable("read would block");
      }
      if (buf) buf.fill(0);
      if (!exception) return null;
      throw new EOFError("end of file reached");
    }
    const out = this._shift(len);
    if (buf) buf.set(out.subarray(0, buf.length));
    return out;
  }

  /**
   * `IO#wait_readable` (`vendor/ruby/v3.3.11/io.c:9742` `io_wait_readable`):
   * resolves with the reader once a byte or end of file can be read, or with
   * `nil` once `timeout` seconds pass first (`io.c:9710-9716`). A reader
   * closed during the wait raises `IOError` (`io.c:1451-1458`).
   *
   * @noRailsEquivalent PERMANENT
   */
  async waitReadable(timeout: number | null = null): Promise<this | null> {
    this._checkReadable();
    if (timeout !== null && timeout < 0)
      throw new ArgumentError("time interval must not be negative");
    if (this._pipe.length > 0 || this._pipe.writerClosed) return this;
    const ready = await this._wait(timeout);
    if (this._closed) throw new IOError("closed stream");
    return ready ? this : null;
  }

  /**
   * {@link gets} awaited where `rb_io_gets_m` (`vendor/ruby/v3.3.11/io.c:4363`)
   * blocks: the bytes up to and including the next `sep`, or the rest once the
   * writer is closed, as a String; `nil` at end of file.
   *
   * @noRailsEquivalent PERMANENT
   */
  async getsAsync(sep = "\n"): Promise<string | null> {
    const rsptr = new TextEncoder().encode(sep);
    for (;;) {
      this._checkReadable();
      const buffered = this._peek();
      let take = -1;
      for (let i = 0; i + rsptr.length <= buffered.length; i++) {
        if (rsptr.every((c, j) => buffered[i + j] === c)) {
          take = i + rsptr.length;
          break;
        }
      }
      if (take === -1 && this._pipe.writerClosed) take = buffered.length;
      if (take === 0) return null;
      if (take > 0) return new TextDecoder().decode(this._shift(take));
      await this._wait();
    }
  }

  /**
   * {@link read} awaited where `io_read` (`vendor/ruby/v3.3.11/io.c:3731`)
   * blocks: with no length, once the writer is closed.
   *
   * @noRailsEquivalent PERMANENT
   */
  override async readAsync(length?: null): Promise<string | Uint8Array>;
  override async readAsync(length: number): Promise<Uint8Array | null>;
  override async readAsync(length?: number | null): Promise<string | Uint8Array | null> {
    this._checkReadable();
    while (!this._pipe.writerClosed && (length == null || this._pipe.length < length)) {
      await this._wait();
      this._checkReadable();
    }
    return this.read(length ?? null);
  }

  /**
   * `IO#write` (`vendor/ruby/v3.3.11/io.c:2263` `io_write_m`); a pipe whose
   * reader is closed raises `Errno::EPIPE`, as `write(2)` does.
   *
   * @noRailsEquivalent PERMANENT
   */
  override write(string: string | Uint8Array): number {
    this._checkWritable();
    const bytes = typeof string === "string" ? doWriteconv(string, null) : string;
    this._push(bytes);
    return bytes.length;
  }

  /**
   * `IO#write_nonblock` (`vendor/ruby/v3.3.11/io.rb:120`, `io.c:3666`
   * `io_write_nonblock`): `buf` is sent `to_s` (`io.c:3671-3672`), a
   * non-boolean `exception` raises `ArgumentError` (`io.c:3673`), and as many
   * bytes as the pipe has room for are written. With no room it raises
   * `IO::EAGAINWaitWritable` ("write would block", `io.c:3693`), or answers
   * `:wait_writable` (`io.c:3690`).
   *
   * @noRailsEquivalent PERMANENT
   */
  writeNonblock(
    buf: unknown,
    { exception = true }: { exception?: boolean } = {},
  ): number | "wait_writable" {
    const str: string | Uint8Array = rbObjAsString(buf);
    if (exception !== true && exception !== false) {
      throw new ArgumentError(`expected true or false as exception: ${rbInspect(exception)}`);
    }
    this._checkWritable();
    const bytes = typeof str === "string" ? doWriteconv(str, null) : str;
    if (bytes.length === 0) return 0;
    const room = PIPE_CAPACITY - this._pipe.length;
    if (room <= 0) {
      if (!exception) return "wait_writable";
      throw new IO.EAGAINWaitWritable("write would block");
    }
    const written = Math.min(room, bytes.length);
    this._push(bytes.slice(0, written));
    return written;
  }

  /** @noRailsEquivalent PERMANENT */
  override isClosed(): boolean {
    return this._closed;
  }

  /**
   * `IO#close` (`vendor/ruby/v3.3.11/io.c:5777`): closing the writer is end of
   * file to the reader; closing the reader drops what it had not read.
   *
   * @noRailsEquivalent PERMANENT
   */
  override close(): null {
    if (this._closed) return null;
    this._closed = true;
    if (this.mode & FMODE_WRITABLE) {
      if (--this._pipe.writers === 0) this._pipe.writerClosed = true;
    } else {
      this._pipe.readerClosed = true;
      this._pipe.chunks = [];
      this._pipe.length = 0;
    }
    for (const wake of this._pipe.waiting.splice(0)) wake();
    return null;
  }

  private _wait(timeout: number | null = null): Promise<boolean> {
    return Thread.blockingRegion<boolean>((resume) => {
      const forget = (): void => {
        if (timer !== null) clearTimeout(timer);
        const at = this._pipe.waiting.indexOf(wake);
        if (at >= 0) this._pipe.waiting.splice(at, 1);
      };
      const wake = (): void => {
        forget();
        resume(true);
      };
      const timer =
        timeout === null
          ? null
          : setTimeout(() => {
              forget();
              resume(false);
            }, timeout * 1000);
      this._pipe.waiting.push(wake);
      return forget;
    });
  }

  private _checkReadable(): void {
    if (this._closed) throw new IOError("closed stream");
    if (!(this.mode & FMODE_READABLE)) throw new IOError("not opened for reading");
  }

  private _checkWritable(): void {
    if (this._closed) throw new IOError("closed stream");
    if (!(this.mode & FMODE_WRITABLE)) throw new IOError("not opened for writing");
    if (this._pipe.readerClosed) throw new Errno.EPIPE();
  }

  private _push(bytes: Uint8Array): void {
    if (bytes.length === 0) return;
    this._pipe.chunks.push(bytes);
    this._pipe.length += bytes.length;
    for (const wake of this._pipe.waiting.splice(0)) wake();
  }

  private _peek(): Uint8Array {
    const out = new Uint8Array(this._pipe.length);
    let n = 0;
    for (const chunk of this._pipe.chunks) {
      out.set(chunk, n);
      n += chunk.length;
    }
    return out;
  }

  private _shift(length: number): Uint8Array {
    const pipe = this._pipe;
    const out = new Uint8Array(Math.min(length, pipe.length));
    let n = 0;
    while (n < out.length) {
      const chunk = pipe.chunks[0];
      const take = Math.min(chunk.length, out.length - n);
      out.set(chunk.subarray(0, take), n);
      n += take;
      if (take === chunk.length) pipe.chunks.shift();
      else pipe.chunks[0] = chunk.subarray(take);
    }
    pipe.length -= n;
    return out;
  }
}
classpaths.set(IO, { path: "IO", permanent: true });
TopLevel.IO = IO;
