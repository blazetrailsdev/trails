import { constSet } from "./include.js";
import { TopLevel, rbObjRespondTo } from "./object.js";
import { File } from "./file.js";
import type { Tempfile } from "./tempfile.js";
import type { StringIO } from "./string-io.js";
import { getZlib, type ZStream } from "./zlib-adapter.js";
import { b } from "./string/b.js";
import { binaryBytes, binaryString } from "./io.js";
import { StandardError } from "./standard-error.js";
import { ArgumentError } from "./argument-error.js";

class ZError extends StandardError {}

/** `cBufError` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:4652`). */
class BufError extends ZError {}

/** `cGzError` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:4828`). */
class GzError extends ZError {}

/** `cNoFooter` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:4834`). */
class NoFooter extends GzError {}

/** `cCRCError` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:4835`). */
class CRCError extends GzError {}

/** `cLengthError` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:4836`). */
class LengthError extends GzError {}

const GZ_MAGIC1 = 0x1f;
const GZ_MAGIC2 = 0x8b;
const GZ_METHOD_DEFLATE = 8;
const GZ_FLAG_MULTIPART = 0x2;
const GZ_FLAG_EXTRA = 0x4;
const GZ_FLAG_ORIG_NAME = 0x8;
const GZ_FLAG_COMMENT = 0x10;
const GZ_FLAG_ENCRYPT = 0x20;
const GZ_FLAG_UNKNOWN_MASK = 0xc0;
const GZ_EXTRAFLAG_FAST = 0x4;
const GZ_EXTRAFLAG_SLOW = 0x2;
const Z_BEST_SPEED = 1;
const Z_BEST_COMPRESSION = 9;

/** `GZFILE_READ_SIZE` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:2376`). */
const GZFILE_READ_SIZE = 2048;

/**
 * `Zlib::GzipFile` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:4838`). `gzfile_s_open`
 * (`zlib.c:3233`) opens `filename` in the subclass' mode and hands the stream
 * to `gzfile_wrap` (`zlib.c:3178`), which closes it on the way out of a block.
 */
class GzipFile<IO extends { close(): void } = File> {
  static Error = GzError;
  static NoFooter = NoFooter;
  static CRCError = CRCError;
  static LengthError = LengthError;

  /** `GZFILE_FLAG_HEADER_FINISHED` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:2369`), set by `gzfile_make_header`. */
  protected headerFinished = false;

  /** `GZFILE_FLAG_FOOTER_FINISHED` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:2370`). */
  protected footerFinished = false;

  /** `ZSTREAM_FLAG_CLOSING` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:578`), set by `gzfile_writer_end`. */
  protected zstreamClosing = false;

  /** `ZSTREAM_FLAG_READY` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:575`), cleared by `zstream_end`. */
  protected zstreamReady = true;

  /** `GZFILE_FLAG_SYNC` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:2368`). */
  protected syncFlag = false;

  /** `gz->level` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:2350`). */
  declare protected level: number;

  /** `gz->mtime`, `nil` until it is set or read (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:2352`). */
  protected _mtime: number | null = null;

  /** `gz->orig_name` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:2353`). */
  protected origName: Uint8Array | null = null;

  /** `gz->comment` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:2354`). */
  protected comment: Uint8Array | null = null;

  /** `gz->crc` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:2355`). */
  protected crc = 0;

  /** `gz->end`, the endfunc `gzfile_init` seats (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:2443`). */
  declare protected end: () => void;

  constructor(
    protected io: IO,
    protected z: ZStream,
  ) {}

  /** `rb_gzfile_sync` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:3514`). */
  get sync(): boolean {
    return this.syncFlag;
  }

  /** `rb_gzfile_set_sync` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:3529`). */
  set sync(mode: boolean) {
    this.syncFlag = mode;
  }

  /** `rb_gzfile_close` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:3446`). */
  close(): IO | null {
    if (!this.zstreamReady) {
      return null;
    }
    const io = this.io;
    this.gzfileClose(true);
    return io;
  }

  /** `rb_gzfile_finish` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:3468`): ends the stream and answers the io, unclosed. */
  finish(): IO {
    this.getGzfile();
    const io = this.io;
    this.gzfileClose(false);
    return io;
  }

  /** `gzfile_get16` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:2588`). */
  protected static gzfileGet16(src: Uint8Array): number {
    return new DataView(src.buffer, src.byteOffset, 2).getUint16(0, true);
  }

  /** `gzfile_get32` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:2597`). */
  protected static gzfileGet32(src: Uint8Array): number {
    return new DataView(src.buffer, src.byteOffset, 4).getUint32(0, true);
  }

  /** `gzfile_set32` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:2608`). */
  protected static gzfileSet32(n: number, dst: Uint8Array): void {
    new DataView(dst.buffer, dst.byteOffset, 4).setUint32(0, n >>> 0, true);
  }

  /** `get_gzfile` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:3100`). */
  protected getGzfile(): this {
    if (!this.zstreamReady) {
      throw new GzError("closed gzip stream");
    }
    return this;
  }

  /** `gzfile_close` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:2482`). */
  protected gzfileClose(closeflag: boolean): void {
    const io = this.io;
    this.end();
    this.origName = null;
    this.comment = null;
    if (closeflag && rbObjRespondTo(io, "close")) {
      io.close();
    }
  }

  /** `zstream_ensure_end` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:1006`), run whether or not the endfunc raised. */
  protected zstreamEnsureEnd(): void {
    this.zstreamReady = false;
  }
}

/**
 * `Zlib::GzipReader` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:4877`); `open` is
 * `gzfile_s_open(argc, argv, klass, "rb")` (`zlib.c:3871`).
 */
class GzipReader extends GzipFile<File | StringIO<Uint8Array>> {
  /** `rb_gzreader_initialize` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:3944`). */
  constructor(io: File | StringIO<Uint8Array>) {
    super(io, getZlib().inflateZStream(-Zlib.MAX_WBITS));
    this.end = () => this.gzfileReaderEnd();
    this.gzfileReadHeader();
  }

  /**
   * `rb_gzfile_mtime` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:3272`), as seconds
   * since the epoch, the number `GzipWriter#mtime` answers too.
   */
  get mtime(): number {
    return this._mtime!;
  }

  /** `rb_gzfile_s_wrap` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:3222`). */
  static wrap<T>(
    io: File | StringIO<Uint8Array>,
    block: (gz: GzipReader) => T | Promise<T>,
  ): Promise<T> {
    return gzfileWrap(new GzipReader(io), block);
  }

  static open(filename: string): GzipReader;
  static open<T>(filename: string, block: (gz: GzipReader) => T | Promise<T>): Promise<T>;
  static open<T>(
    filename: string,
    block?: (gz: GzipReader) => T | Promise<T>,
  ): Promise<T> | GzipReader {
    const io = File.open(filename, "rb");
    const gz = new GzipReader(io);
    if (!block) return gz;
    return gzfileWrap(gz, block);
  }

  /**
   * `rb_gzreader_read` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:4009`): with no
   * length `gzfile_read_all` (`zlib.c:2946`), otherwise `gzfile_read`
   * (`zlib.c:2894`), which answers `nil` at the end of the stream. The bytes
   * are one character per byte; `gzfile_newstr` (`zlib.c:2859`) tags them
   * with the default external encoding without converting them, and a JS
   * string carries no tag, so a text reader takes them through `forceEncoding`.
   */
  read(len?: null): string;
  read(len: number): string | null;
  read(len: number | null = null): string | null {
    this.getGzfile();
    if (len == null) {
      return this.gzfileReadAll();
    }
    if (len < 0) {
      throw new ArgumentError(`negative length ${len} given`);
    }
    return this.gzfileRead(len);
  }

  /** `gzfile_reader_end` / `gzfile_reader_end_run` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:3048-3068`). */
  private gzfileReaderEnd(): void {
    if (this.zstreamClosing) return;
    this.zstreamClosing = true;
    try {
      if (this.isGzfileFinished() && !this.footerFinished) {
        this.gzfileCheckFooter();
      }
    } finally {
      this.zstreamEnsureEnd();
    }
  }

  /** `GZFILE_IS_FINISHED` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:2373`). */
  private isGzfileFinished(): boolean {
    return this.z.isFinished() && this.z.buf.length === 0;
  }

  /** `gzfile_read_raw` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:2537`). */
  private gzfileReadRaw(): Uint8Array | null {
    const str = this.io.read(GZFILE_READ_SIZE);
    if (str == null) return null;
    return typeof str === "string" ? binaryBytes(str) : str;
  }

  /** `gzfile_read_raw_ensure` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:2551`). */
  private gzfileReadRawEnsure(size: number): boolean {
    while (this.z.input.length < size) {
      const str = this.gzfileReadRaw();
      if (str == null) return false;
      this.z.appendInput(str);
    }
    return true;
  }

  /** `gzfile_read_raw_until_zero` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:2568`). */
  private gzfileReadRawUntilZero(offset: number): number {
    let p: number;
    for (;;) {
      p = this.z.input.indexOf(0, offset);
      if (p >= 0) break;
      const str = this.gzfileReadRaw();
      if (str == null) {
        throw new GzError("unexpected end of file");
      }
      offset = this.z.input.length;
      this.z.appendInput(str);
    }
    return p;
  }

  /** `gzfile_read_header` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:2702`). */
  private gzfileReadHeader(): void {
    if (!this.gzfileReadRawEnsure(10)) {
      throw new GzError("not in gzip format");
    }
    const head = this.z.input;
    if (head[0] !== GZ_MAGIC1 || head[1] !== GZ_MAGIC2) {
      throw new GzError("not in gzip format");
    }
    if (head[2] !== GZ_METHOD_DEFLATE) {
      throw new GzError(`unsupported compression method ${head[2]}`);
    }
    const flags = head[3];
    if (flags & GZ_FLAG_MULTIPART) {
      throw new GzError("multi-part gzip file is not supported");
    } else if (flags & GZ_FLAG_ENCRYPT) {
      throw new GzError("encrypted gzip file is not supported");
    } else if (flags & GZ_FLAG_UNKNOWN_MASK) {
      throw new GzError(`unknown flags 0x${flags.toString(16).padStart(2, "0")}`);
    }
    if (head[8] & GZ_EXTRAFLAG_FAST) {
      this.level = Z_BEST_SPEED;
    } else if (head[8] & GZ_EXTRAFLAG_SLOW) {
      this.level = Z_BEST_COMPRESSION;
    } else {
      this.level = Zlib.DEFAULT_COMPRESSION;
    }
    this._mtime = GzipFile.gzfileGet32(head.subarray(4));
    this.z.input = head.slice(10);

    if (flags & GZ_FLAG_EXTRA) {
      if (!this.gzfileReadRawEnsure(2)) {
        throw new GzError("unexpected end of file");
      }
      const len = GzipFile.gzfileGet16(this.z.input);
      if (!this.gzfileReadRawEnsure(2 + len)) {
        throw new GzError("unexpected end of file");
      }
      this.z.input = this.z.input.slice(2 + len);
    }
    if (flags & GZ_FLAG_ORIG_NAME) {
      if (!this.gzfileReadRawEnsure(1)) {
        throw new GzError("unexpected end of file");
      }
      const len = this.gzfileReadRawUntilZero(0);
      this.origName = this.z.input.slice(0, len);
      this.z.input = this.z.input.slice(len + 1);
    }
    if (flags & GZ_FLAG_COMMENT) {
      if (!this.gzfileReadRawEnsure(1)) {
        throw new GzError("unexpected end of file");
      }
      const len = this.gzfileReadRawUntilZero(0);
      this.comment = this.z.input.slice(0, len);
      this.z.input = this.z.input.slice(len + 1);
    }

    if (this.z.input.length > 0) {
      this.z.run(new Uint8Array(), Zlib.SYNC_FLUSH);
    }
  }

  /** `gzfile_check_footer` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:2780`). */
  private gzfileCheckFooter(): void {
    this.footerFinished = true;
    if (!this.gzfileReadRawEnsure(8)) {
      throw new NoFooter("footer is not found");
    }
    const crc = GzipFile.gzfileGet32(this.z.input);
    const length = GzipFile.gzfileGet32(this.z.input.subarray(4));
    this.z.totalIn += 8;
    this.z.input = this.z.input.slice(8);
    if (this.crc !== crc) {
      throw new CRCError("invalid compressed data -- crc error");
    }
    if (this.z.totalOut >>> 0 !== length) {
      throw new LengthError("invalid compressed data -- length error");
    }
  }

  /** `gzfile_read_more` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:2823`). */
  private gzfileReadMore(): number {
    while (!this.z.isFinished()) {
      const str = this.gzfileReadRaw();
      if (str == null) {
        if (!this.z.isFinished(true)) {
          throw new GzError("unexpected end of file");
        }
        break;
      }
      if (str.length > 0) {
        this.z.run(str, Zlib.SYNC_FLUSH);
      }
      if (this.z.buf.length > 0) break;
    }
    return this.z.buf.length;
  }

  /** `gzfile_calc_crc` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:2846`). */
  private gzfileCalcCrc(str: Uint8Array): void {
    this.crc = Zlib.crc32(str, this.crc);
  }

  /** `gzfile_fill` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:2875`). */
  private gzfileFill(len: number): number {
    if (len === 0) return 0;
    while (!this.z.isFinished() && this.z.buf.length < len) {
      this.gzfileReadMore();
    }
    if (this.isGzfileFinished()) {
      if (!this.footerFinished) {
        this.gzfileCheckFooter();
      }
      return -1;
    }
    return len < this.z.buf.length ? len : this.z.buf.length;
  }

  /** `gzfile_read` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:2894`). */
  private gzfileRead(len: number): string | null {
    len = this.gzfileFill(len);
    if (len === 0) return "";
    if (len < 0) return null;
    const dst = this.z.shiftBuffer(len);
    this.gzfileCalcCrc(dst);
    return binaryString(dst);
  }

  /** `gzfile_read_all` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:2946`). */
  private gzfileReadAll(): string {
    while (!this.z.isFinished()) {
      this.gzfileReadMore();
    }
    if (this.isGzfileFinished()) {
      if (!this.footerFinished) {
        this.gzfileCheckFooter();
      }
      return "";
    }
    const dst = this.z.detachBuffer();
    this.gzfileCalcCrc(dst);
    return binaryString(dst);
  }
}

/**
 * `Zlib::GzipWriter` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:4859`); `open` is
 * `gzfile_s_open(argc, argv, klass, "wb")` (`zlib.c:3661`).
 */
class GzipWriter extends GzipFile<File | Tempfile | StringIO<Uint8Array>> {
  /** `rb_gzwriter_initialize` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:3680`). */
  constructor(
    io: File | Tempfile | StringIO<Uint8Array>,
    level: number | null = null,
    strategy: number | null = null,
  ) {
    const lvl = level ?? Zlib.DEFAULT_COMPRESSION;
    super(io, getZlib().deflateZStream(lvl, -Zlib.MAX_WBITS, strategy ?? Zlib.DEFAULT_STRATEGY));
    this.level = lvl;
    this.end = () => this.gzfileWriterEnd();
  }

  /**
   * `rb_gzfile_mtime` / `rb_gzfile_set_mtime`
   * (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:3356,3576`) — the MTIME field of the gzip
   * header, which `SchemaCache#open` zeroes so two dumps of the same cache are
   * byte-identical (`schema_cache.rb:468`).
   */
  get mtime(): number | null {
    return this._mtime;
  }

  set mtime(mtime: number | null) {
    if (this.headerFinished) {
      throw new GzipFile.Error("header is already written");
    }
    this._mtime = mtime;
  }

  /** `rb_gzfile_s_wrap` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:3222`). */
  static wrap<T>(
    io: File | Tempfile | StringIO<Uint8Array>,
    block: (gz: GzipWriter) => T | Promise<T>,
  ): Promise<T> {
    return gzfileWrap(new GzipWriter(io), block);
  }

  static open(filename: string): GzipWriter;
  static open<T>(filename: string, block: (gz: GzipWriter) => T | Promise<T>): Promise<T>;
  static open<T>(
    filename: string,
    block?: (gz: GzipWriter) => T | Promise<T>,
  ): Promise<T> | GzipWriter {
    const io = File.open(filename, "wb");
    const gz = new GzipWriter(io);
    if (!block) return gz;
    return gzfileWrap(gz, block);
  }

  /**
   * `rb_gzwriter_write` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:3745`). A
   * `Uint8Array` is an ASCII-8BIT String's bytes, as for `IO#write`.
   */
  write(string: string | Uint8Array): number {
    this.getGzfile();
    const str = typeof string === "string" ? new TextEncoder().encode(string) : string;
    this.gzfileWrite(str);
    return str.length;
  }

  /** `rb_gzwriter_flush` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:3721`). */
  async flush(flush: number = Zlib.SYNC_FLUSH): Promise<this> {
    this.getGzfile();
    if (flush !== Zlib.NO_FLUSH) {
      this.z.run(new Uint8Array(), flush);
    }
    this.gzfileWriteRaw();
    if (rbObjRespondTo(this.io, "flush")) {
      this.io.flush();
    }
    return this;
  }

  /** `gzfile_writer_end` / `gzfile_writer_end_run` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:3023-3045`). */
  private gzfileWriterEnd(): void {
    if (this.zstreamClosing) return;
    this.zstreamClosing = true;
    try {
      if (!this.headerFinished) {
        this.gzfileMakeHeader();
      }
      this.z.run(new Uint8Array(), Zlib.FINISH);
      this.gzfileMakeFooter();
      this.gzfileWriteRaw();
    } finally {
      this.zstreamEnsureEnd();
    }
  }

  /** `gzfile_make_header` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:2647`). */
  private gzfileMakeHeader(): void {
    let extraflags = 0;
    if (this._mtime == null) {
      this._mtime = Math.floor(Date.now() / 1000);
    }
    if (this.level === Z_BEST_SPEED) {
      extraflags |= GZ_EXTRAFLAG_FAST;
    } else if (this.level === Z_BEST_COMPRESSION) {
      extraflags |= GZ_EXTRAFLAG_SLOW;
    }
    const buf = new Uint8Array(10);
    buf[0] = GZ_MAGIC1;
    buf[1] = GZ_MAGIC2;
    buf[2] = GZ_METHOD_DEFLATE;
    buf[3] = 0;
    GzipFile.gzfileSet32(this._mtime, buf.subarray(4));
    buf[8] = extraflags;
    buf[9] = OS_CODE;
    this.z.appendBuffer(buf);
    this.headerFinished = true;
  }

  /** `gzfile_make_footer` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:2691`). */
  private gzfileMakeFooter(): void {
    const buf = new Uint8Array(8);
    GzipFile.gzfileSet32(this.crc, buf);
    GzipFile.gzfileSet32(this.z.totalIn, buf.subarray(4));
    this.z.appendBuffer(buf);
    this.footerFinished = true;
  }

  /** `gzfile_write` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:2808`). */
  private gzfileWrite(str: Uint8Array): void {
    if (!this.headerFinished) {
      this.gzfileMakeHeader();
    }
    if (str.length > 0 || this.syncFlag) {
      this.crc = Zlib.crc32(str, this.crc);
      this.z.run(str, this.syncFlag ? Zlib.SYNC_FLUSH : Zlib.NO_FLUSH);
    }
    this.gzfileWriteRaw();
  }

  /** `gzfile_write_raw` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:2496`). */
  private gzfileWriteRaw(): void {
    if (this.z.buf.length > 0) {
      const str = this.z.detachBuffer();
      this.io.write(str);
      if (this.syncFlag && rbObjRespondTo(this.io, "flush")) {
        this.io.flush();
      }
    }
  }
}

/** `OS_CODE` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:2337`), `OS_UNIX`, the code zlib's own gzip writer and Node's put in the header. */
const OS_CODE = 0x03;

/**
 * `Zlib::Deflate` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:4713`). Its one-shot
 * `deflate` (`rb_deflate_s_deflate`, `zlib.c:1730`) answers a binary
 * String. An instance (`rb_deflate_initialize`, `zlib.c:1650`) deflates a chunk
 * at a time; `window_bits` is negative for raw and `MAX_WBITS + 16` for gzip.
 */
class Deflate {
  private readonly z: ZStream;

  constructor(level = -1, windowBits = 15) {
    this.z = getZlib().deflateZStream(level, windowBits, Zlib.DEFAULT_STRATEGY);
  }

  static deflate(src: string | Uint8Array, level = -1): Uint8Array {
    return b(getZlib().deflate(src instanceof Uint8Array ? src : b(src), level));
  }

  /** `rb_deflate_deflate` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:1794`). */
  deflate(src: string | Uint8Array, flush: number = Zlib.NO_FLUSH): Uint8Array {
    const bytes = b(src);
    if (flush !== Zlib.NO_FLUSH || bytes.length > 0) this.z.run(bytes, flush);
    return this.z.detachBuffer();
  }

  /** `rb_zstream_finish` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:1409`). */
  finish(): Uint8Array {
    if (!this.z.isFinished()) this.z.run(new Uint8Array(), Zlib.FINISH);
    return this.z.detachBuffer();
  }

  /** `rb_zstream_finished_p` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:1533`). */
  isFinished(): boolean {
    return this.z.isFinished();
  }

  /** `rb_zstream_end` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:1382`). */
  close(): null {
    return null;
  }
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _gzipMember(): ZStream {
  const z = getZlib().inflateZStream(-Zlib.MAX_WBITS);
  const { run, isFinished } = z;
  let state: "head" | "body" | "check" | "done" = "head";
  let crc = 0;
  let length = 0;
  const shiftInput = (len: number): void => {
    z.input = z.input.slice(len);
    z.totalIn += len;
  };
  z.run = (src, flush) => {
    z.appendInput(src);
    if (state === "head") {
      const head = _gzipHeadLength(z.input);
      if (head === null) return;
      shiftInput(head);
      state = "body";
    }
    if (state === "body") {
      const at = z.buf.length;
      run(new Uint8Array(), flush);
      crc = Zlib.crc32(z.buf.subarray(at), crc);
      length = (length + z.buf.length - at) >>> 0;
      if (!isFinished()) return;
      state = "check";
    }
    if (state === "check" && z.input.length >= 8) {
      const check = new DataView(z.input.buffer, z.input.byteOffset, 8);
      if (check.getUint32(0, true) !== crc) throw new ZError("incorrect data check");
      if (check.getUint32(4, true) !== length) throw new ZError("incorrect length check");
      shiftInput(8);
      state = "done";
    }
    if (flush === Zlib.FINISH && state !== "done") throw new ZError("buffer error");
  };
  z.isFinished = () => state === "done";
  return z;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _gzipHeadLength(head: Uint8Array): number | null {
  if (head.length >= 2 && (head[0] !== GZ_MAGIC1 || head[1] !== GZ_MAGIC2)) {
    throw new ZError("incorrect header check");
  }
  if (head.length < 10) return null;
  if (head[2] !== GZ_METHOD_DEFLATE) throw new ZError("unknown compression method");
  const flags = head[3];
  if (flags & (GZ_FLAG_UNKNOWN_MASK | GZ_FLAG_ENCRYPT))
    throw new ZError("unknown header flags set");
  let at = 10;
  if (flags & GZ_FLAG_EXTRA) at += 2 + (head[at] | (head[at + 1] << 8));
  for (const flag of [GZ_FLAG_ORIG_NAME, GZ_FLAG_COMMENT]) {
    if (flags & flag) at = head.indexOf(0, at) + 1 || Infinity;
  }
  if (!(flags & GZ_FLAG_MULTIPART)) return head.length < at ? null : at;
  if (head.length < at + 2) return null;
  if ((head[at] | (head[at + 1] << 8)) !== (Zlib.crc32(head.subarray(0, at)) & 0xffff)) {
    throw new ZError("header crc mismatch");
  }
  return at + 2;
}

/**
 * `Zlib::Inflate` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:4725`). Its one-shot
 * `inflate` (`rb_inflate_s_inflate`, `zlib.c:2044`) answers the inflated bytes
 * as a binary String, held as its bytes, raising `Zlib::Error` on a malformed
 * stream. An instance (`rb_inflate_initialize`, `zlib.c:1991`) inflates a
 * stream a chunk at a time, answering what each chunk completes.
 */
class Inflate {
  private readonly z: ZStream;
  private readonly windowBits: number;
  private readonly fed: Uint8Array[] = [];

  constructor(windowBits = 15) {
    this.windowBits = windowBits;
    this.z =
      windowBits > Zlib.MAX_WBITS && windowBits <= Zlib.MAX_WBITS + 16
        ? _gzipMember()
        : getZlib().inflateZStream(windowBits);
  }

  static inflate(src: string | Uint8Array): Uint8Array {
    try {
      return getZlib().inflate(
        typeof src === "string" ? Uint8Array.from(src, (c) => c.charCodeAt(0)) : src,
      );
    } catch (error) {
      throw new ZError((error as Error).message);
    }
  }

  /** `rb_inflate_inflate` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:2145`). */
  inflate(src: string | Uint8Array | null): Uint8Array {
    let dst: Uint8Array;
    if (this.z.isFinished()) {
      if (src == null) {
        dst = this.z.detachBuffer();
      } else {
        this.z.appendBuffer(typeof src === "string" ? binaryBytes(src) : src);
        dst = new Uint8Array();
      }
    } else {
      const totalIn = this.z.totalIn;
      this.doInflate(src);
      if (this.z.isFinished() && this.z.totalIn === totalIn) {
        this.zstreamPassthroughInput();
        dst = new Uint8Array();
      } else {
        dst = this.z.detachBuffer();
        if (this.z.isFinished()) this.zstreamPassthroughInput();
      }
    }
    return dst;
  }

  /** `zstream_passthrough_input` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:942`). */
  private zstreamPassthroughInput(): void {
    if (this.z.input.length > 0) {
      this.z.appendBuffer(this.z.input);
      this.z.input = new Uint8Array();
    }
  }

  /** `do_inflate` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:2064`). */
  private doInflate(src: string | Uint8Array | null): void {
    if (src == null) {
      try {
        this.z.run(new Uint8Array(), Zlib.FINISH);
      } catch {
        throw new BufError("buffer error");
      }
      return;
    }
    const bytes = typeof src === "string" ? binaryBytes(src) : src;
    this.fed.push(bytes);
    try {
      this.z.run(bytes, Zlib.SYNC_FLUSH);
    } catch (error) {
      throw new ZError((error as Error).message);
    }
  }

  /** `rb_zstream_total_in` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:1505`). */
  totalIn(): number {
    return this.z.totalIn;
  }

  /**
   * `rb_zstream_finished_p` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:1533`).
   * Node reports no `Z_STREAM_END`, and a `Z_FINISH` probe on a stream that
   * has not ended destroys it, so a zlib-format stream whose input ran out is
   * asked by inflating everything fed so far in one step.
   */
  isFinished(): boolean {
    if (this.z.isFinished()) return true;
    if (this.windowBits !== Zlib.MAX_WBITS) return this.z.isFinished(true);

    try {
      const all = new Uint8Array(this.fed.reduce((n, b) => n + b.length, 0));
      let at = 0;
      for (const b of this.fed) {
        all.set(b, at);
        at += b.length;
      }
      getZlib().inflate(all);
      return true;
    } catch {
      return false;
    }
  }

  /** `rb_zstream_end` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:1382`). */
  close(): null {
    return null;
  }

  /** `rb_zstream_total_out` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:1514`). */
  totalOut(): number {
    return this.z.totalOut;
  }

  /**
   * `rb_zstream_finish` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:1409`): its
   * `Z_FINISH` run raises `Zlib::BufError` on a stream that has not ended,
   * and otherwise answers the output still held in the buffer.
   */
  finish(): Uint8Array {
    if (!this.z.isFinished(true)) throw new BufError("buffer error");
    return this.z.detachBuffer();
  }

  /**
   * `rb_inflate_addstr` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:2210`), `Zlib::Inflate#<<`:
   * inflates the chunk and leaves its output in the buffer; once the stream
   * has ended, input is passed through to the buffer as it is.
   */
  append(src: string | Uint8Array | null): this {
    if (this.z.isFinished()) {
      if (src != null) this.z.appendBuffer(typeof src === "string" ? binaryBytes(src) : src);
    } else {
      this.doInflate(src);
      if (this.z.isFinished()) this.zstreamPassthroughInput();
    }
    return this;
  }
}

/** `gzfile_ensure_close` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:3165-3175`). */
function gzfileEnsureClose(gz: GzipReader | GzipWriter): void {
  if (gz["zstreamReady"]) {
    gz.close();
  }
}

async function gzfileWrap<G extends GzipReader | GzipWriter, T>(
  gz: G,
  block: (gz: G) => T | Promise<T>,
): Promise<T> {
  try {
    return await block(gz);
  } finally {
    gzfileEnsureClose(gz);
  }
}

/**
 * `Zlib` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:4659`), the sliver of it trails calls.
 *
 * Rails reaches this module from more than one file — `Zlib.crc32(db_name_hash)`
 * for the advisory-lock id in
 * `vendor/rails/v8.1.4.1/activerecord/lib/active_record/migration.rb:1627`, and
 * `host % (Zlib.crc32(source) % 4)` in
 * `vendor/rails/v8.1.4.1/actionview/lib/action_view/helpers/asset_url_helper.rb:295`
 * (its `require "zlib"` at `asset_url_helper.rb:3`) — and Ruby has exactly one
 * `Zlib`, so trails has exactly one too.
 *
 * @noRailsEquivalent PERMANENT — Ruby stdlib `Zlib`
 * (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:4659`), which Rails calls without defining, so
 * no Rails or gem file declares the module this file's single export lives in.
 */
export const Zlib = {
  /**
   * `rb_define_singleton_method(mZlib, "deflate", rb_deflate_s_deflate, -1)`
   * (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:4715`): `Zlib::Deflate.deflate`.
   *
   * @noRailsEquivalent PERMANENT — Ruby stdlib `Zlib.deflate`.
   */
  deflate(src: string | Uint8Array, level = -1): Uint8Array {
    return Deflate.deflate(src, level);
  },

  /**
   * `rb_define_singleton_method(mZlib, "inflate", rb_inflate_s_inflate, 1)`
   * (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:4727`): `Zlib::Inflate.inflate`.
   *
   * @noRailsEquivalent PERMANENT — Ruby stdlib `Zlib.inflate`.
   */
  inflate(src: string | Uint8Array): Uint8Array {
    return Inflate.inflate(src);
  },

  /**
   * `vendor/ruby/v3.3.11/ext/zlib/zlib.c:1004` — zlib.h's `Z_DEFAULT_COMPRESSION`, the
   * level `ActiveSupport::Gzip.compress` defaults to (`gzip.rb:32`).
   *
   * @noRailsEquivalent PERMANENT — Ruby stdlib `Zlib::DEFAULT_COMPRESSION`.
   */
  DEFAULT_COMPRESSION: -1,

  /**
   * `vendor/ruby/v3.3.11/ext/zlib/zlib.c:4740` — zlib.h's `Z_NO_COMPRESSION`.
   *
   * @noRailsEquivalent PERMANENT — Ruby stdlib `Zlib::NO_COMPRESSION`.
   */
  NO_COMPRESSION: 0,

  /**
   * `vendor/ruby/v3.3.11/ext/zlib/zlib.c:4742` — zlib.h's `Z_BEST_SPEED`.
   *
   * @noRailsEquivalent PERMANENT — Ruby stdlib `Zlib::BEST_SPEED`.
   */
  BEST_SPEED: 1,

  /**
   * `vendor/ruby/v3.3.11/ext/zlib/zlib.c:4744` — zlib.h's `Z_BEST_COMPRESSION`.
   *
   * @noRailsEquivalent PERMANENT — Ruby stdlib `Zlib::BEST_COMPRESSION`.
   */
  BEST_COMPRESSION: 9,

  /**
   * `vendor/ruby/v3.3.11/ext/zlib/zlib.c:1035` — zlib.h's `Z_DEFAULT_STRATEGY`
   * (`gzip.rb:32`).
   *
   * @noRailsEquivalent PERMANENT — Ruby stdlib `Zlib::DEFAULT_STRATEGY`.
   */
  DEFAULT_STRATEGY: 0,

  /**
   * `vendor/ruby/v3.3.11/ext/zlib/zlib.c:4827` `cGzipFile`.
   *
   * @noRailsEquivalent PERMANENT — Ruby stdlib `Zlib::GzipFile`.
   */
  GzipFile,

  /**
   * `vendor/ruby/v3.3.11/ext/zlib/zlib.c:4877` `rb_cGzipReader`.
   *
   * @noRailsEquivalent PERMANENT — Ruby stdlib `Zlib::GzipReader`.
   */
  GzipReader,

  /**
   * `vendor/ruby/v3.3.11/ext/zlib/zlib.c:4859` `rb_cGzipWriter`.
   *
   * @noRailsEquivalent PERMANENT — Ruby stdlib `Zlib::GzipWriter`.
   */
  GzipWriter,

  /**
   * `Zlib::Error` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:4646` `cZError`), a `StandardError`.
   *
   * @noRailsEquivalent PERMANENT — Ruby stdlib `Zlib::Error`.
   */
  Error: ZError,

  /**
   * `Zlib::BufError` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:4652` `cBufError`).
   *
   * @noRailsEquivalent PERMANENT — Ruby stdlib `Zlib::BufError`.
   */
  BufError,

  /**
   * `vendor/ruby/v3.3.11/ext/zlib/zlib.c:4713` `cDeflate`.
   *
   * @noRailsEquivalent PERMANENT — Ruby stdlib `Zlib::Deflate`.
   */
  Deflate,

  /**
   * `Zlib::Inflate` (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:4725`), whose one-shot
   * `inflate` (`rb_inflate_s_inflate`, `zlib.c:2044`) answers the inflated bytes
   * as a binary String, held as its bytes, raising `Zlib::Error` on a malformed stream.
   *
   * @noRailsEquivalent PERMANENT — Ruby stdlib `Zlib::Inflate`.
   */
  Inflate,

  /**
   * `vendor/ruby/v3.3.11/ext/zlib/zlib.c:4797` — zlib.h's `Z_NO_FLUSH`.
   *
   * @noRailsEquivalent PERMANENT — Ruby stdlib `Zlib::NO_FLUSH`.
   */
  NO_FLUSH: 0,

  /**
   * `vendor/ruby/v3.3.11/ext/zlib/zlib.c:4804` — zlib.h's `Z_SYNC_FLUSH`.
   *
   * @noRailsEquivalent PERMANENT — Ruby stdlib `Zlib::SYNC_FLUSH`.
   */
  SYNC_FLUSH: 2,

  /**
   * `vendor/ruby/v3.3.11/ext/zlib/zlib.c:4815` — zlib.h's `Z_FINISH`.
   *
   * @noRailsEquivalent PERMANENT — Ruby stdlib `Zlib::FINISH`.
   */
  FINISH: 4,

  /**
   * `vendor/ruby/v3.3.11/ext/zlib/zlib.c:4783` — zlib.h's `MAX_WBITS`.
   *
   * @noRailsEquivalent PERMANENT — Ruby stdlib `Zlib::MAX_WBITS`.
   */
  MAX_WBITS: 15,

  /**
   * `vendor/ruby/v3.3.11/ext/zlib/zlib.c:507` `rb_zlib_crc32`, which is
   * `do_checksum(argc, argv, crc32)` (`zlib.c:410`): `crc` seeds `sum`, an
   * omitted `string` answers that seed unchanged (`zlib.c:428`), and otherwise
   * `sum` is folded over the String's BYTES (`zlib.c:441`) — so a multibyte
   * String is digested as its UTF-8 encoding.
   *
   * @noRailsEquivalent PERMANENT — Ruby stdlib `Zlib.crc32`
   * (`vendor/ruby/v3.3.11/ext/zlib/zlib.c:507`).
   */
  crc32(string: string | Uint8Array = "", crc = 0): number {
    let sum = ~crc >>> 0;
    for (const byte of typeof string === "string" ? new TextEncoder().encode(string) : string) {
      sum ^= byte;
      for (let i = 0; i < 8; i++) {
        sum = (sum >>> 1) ^ (sum & 1 ? 0xedb88320 : 0);
      }
    }
    return (sum ^ 0xffffffff) >>> 0;
  },
};

constSet(TopLevel, "Zlib", Zlib);
constSet(Zlib, "Error", ZError);
