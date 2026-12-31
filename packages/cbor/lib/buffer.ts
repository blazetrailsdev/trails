import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { EOFError } from "@blazetrails/ruby-compat/eof-error";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { num2ulong, rbBigNorm } from "@blazetrails/ruby-compat/numeric";
import { rbFSend, rbObjClassname, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { stringValue } from "@blazetrails/ruby-compat/string/support";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { CBOR } from "./namespaces.js";

const MSGPACK_BUFFER_STRING_WRITE_REFERENCE_DEFAULT = 512 * 1024;
const MSGPACK_BUFFER_STRING_WRITE_REFERENCE_MINIMUM = 256;
const MSGPACK_BUFFER_STRING_READ_REFERENCE_DEFAULT = 256;
const MSGPACK_BUFFER_STRING_READ_REFERENCE_MINIMUM = 256;
const MSGPACK_BUFFER_IO_BUFFER_SIZE_DEFAULT = 32 * 1024;
const MSGPACK_BUFFER_IO_BUFFER_SIZE_MINIMUM = 1024;
const MSGPACK_RMEM_PAGE_SIZE = 4 * 1024;

interface Chunk {
  mem: Uint8Array;
  first: number;
  last: number;
  mappedString: boolean;
}

const castBlock = new Uint8Array(8);
const castBlockView = new DataView(castBlock.buffer);
const utf8 = new TextEncoder();
const strictUtf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

function CHECK_STRING_TYPE(value: unknown): void {
  if (typeof value !== "string" && !(value instanceof Uint8Array)) {
    throw new TypeError("instance of String needed");
  }
}

function toBytes(string: string | Uint8Array): Uint8Array {
  if (typeof string !== "string") {
    return string;
  }
  const bytes = new Uint8Array(string.length);
  for (let i = 0; i < string.length; i++) {
    bytes[i] = string.charCodeAt(i);
  }
  return bytes;
}

function rbStrIntern(bytes: Uint8Array): symbol {
  try {
    return Symbol.for(strictUtf8.decode(bytes));
  } catch (error) {
    if (!(error instanceof globalThis.TypeError)) throw error;
    return Symbol.for(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
  }
}

function long2num(length: number | bigint): number {
  return Number(BigInt.asIntN(64, BigInt(length)));
}

function fix2ulong(n: number): number | bigint {
  return n < 0 ? BigInt.asUintN(64, BigInt(n)) : n;
}

/** @internal */
export function concat(string: Uint8Array[]): Uint8Array {
  const all = new Uint8Array(string.reduce((size, chunk) => size + chunk.length, 0));
  let offset = 0;
  for (const chunk of string) {
    all.set(chunk, offset);
    offset += chunk.length;
  }
  return all;
}

/** @perf 3x — PERMANENT */
const SHORT_ASCII_MAXIMUM = 64;

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 * @perf 3.8x — PERMANENT
 */
export function _isShortAscii(string: string): boolean {
  if (string.length > SHORT_ASCII_MAXIMUM) {
    return false;
  }
  for (let i = 0; i < string.length; i++) {
    if (string.charCodeAt(i) > 0x7f) {
      return false;
    }
  }
  return true;
}

function chunkString(chunk: Chunk): Uint8Array {
  return chunk.mem.subarray(chunk.first, chunk.last);
}

function getPartialReadMethod(io: unknown): string {
  if (io != null && rbObjRespondTo(io, "readpartial")) {
    return "readpartial";
  }
  return "read";
}

function getWriteAllMethod(io: unknown): string {
  if (io != null) {
    if (rbObjRespondTo(io, "write")) {
      return "write";
    } else if (rbObjRespondTo(io, "append")) {
      return "append";
    }
  }
  return "write";
}

export class Buffer {
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  chunks: Chunk[] = [];
  private _io: unknown = null;
  private ioPartialReadMethod = "read";
  private ioWriteAllMethod = "write";
  private writeReferenceThreshold: number | bigint = MSGPACK_BUFFER_STRING_WRITE_REFERENCE_DEFAULT;
  private readReferenceThreshold: number | bigint = MSGPACK_BUFFER_STRING_READ_REFERENCE_DEFAULT;
  private ioBufferSize: number | bigint = MSGPACK_BUFFER_IO_BUFFER_SIZE_DEFAULT;

  constructor(...args: unknown[]) {
    let io: unknown = null;
    let options: object | null = null;

    if (args.length === 0 || (args.length === 1 && args[0] == null)) {
      io = null;
    } else if (args.length === 1) {
      const v = args[0];
      if (rbObjIsKindOf(v, Hash)) {
        options = v as object;
      } else {
        io = v;
      }
    } else if (args.length === 2) {
      io = args[0];
      options = args[1] as object | null;
      if (!rbObjIsKindOf(options, Hash)) {
        throw new ArgumentError(`expected Hash but found ${rbObjClassname(io)}.`);
      }
    } else {
      throw new ArgumentError(`wrong number of arguments (${args.length} for 0..1)`);
    }

    this.setOptions(io, options);
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  setOptions(io: unknown, options: object | null): void {
    this._io = io;
    this.ioPartialReadMethod = getPartialReadMethod(io);
    this.ioWriteAllMethod = getWriteAllMethod(io);

    if (options != null) {
      let v = (options as { readReferenceThreshold?: number | null }).readReferenceThreshold;
      if (v != null) {
        this.setReadReferenceThreshold(rbBigNorm(num2ulong(v)));
      }

      v = (options as { writeReferenceThreshold?: number | null }).writeReferenceThreshold;
      if (v != null) {
        this.setWriteReferenceThreshold(rbBigNorm(num2ulong(v)));
      }

      v = (options as { ioBufferSize?: number | null }).ioBufferSize;
      if (v != null) {
        this.setIoBufferSize(rbBigNorm(num2ulong(v)));
      }
    }
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  setWriteReferenceThreshold(length: number | bigint): void {
    if (length < MSGPACK_BUFFER_STRING_WRITE_REFERENCE_MINIMUM) {
      length = MSGPACK_BUFFER_STRING_WRITE_REFERENCE_MINIMUM;
    }
    this.writeReferenceThreshold = length;
  }

  private setReadReferenceThreshold(length: number | bigint): void {
    if (length < MSGPACK_BUFFER_STRING_READ_REFERENCE_MINIMUM) {
      length = MSGPACK_BUFFER_STRING_READ_REFERENCE_MINIMUM;
    }
    this.readReferenceThreshold = length;
  }

  private setIoBufferSize(length: number | bigint): void {
    if (length < MSGPACK_BUFFER_IO_BUFFER_SIZE_MINIMUM) {
      length = MSGPACK_BUFFER_IO_BUFFER_SIZE_MINIMUM;
    }
    this.ioBufferSize = length;
  }

  clear(): null {
    this.chunks = [];
    return null;
  }

  size(): number {
    return this.chunks.reduce((size, chunk) => size + (chunk.last - chunk.first), 0);
  }

  isEmpty(): boolean {
    return this.topReadableSize() === 0;
  }

  write(data: string | Uint8Array): number {
    if (!(data instanceof Uint8Array)) {
      data = stringValue(data);
    }

    const length = this.appendString(data);

    return length;
  }

  append(data: string | Uint8Array): this {
    if (!(data instanceof Uint8Array)) {
      data = stringValue(data);
    }

    this.appendString(data);

    return this;
  }

  skip(n: number): number {
    const length = fix2ulong(n);
    if (length === 0) {
      return 0;
    }

    return this.readUntilEof(null, length);
  }

  skipAll(n: number): this {
    const length = fix2ulong(n);
    if (length === 0) {
      return this;
    }

    if (!this.ensureReadable(length)) {
      throw new EOFError("end of buffer reached");
    }

    this.skipNonblock(length);

    return this;
  }

  readAll(n?: number, buffer: string | Uint8Array | null = null): Uint8Array {
    if (buffer != null) {
      CHECK_STRING_TYPE(buffer);
    }

    if (n === undefined) {
      return this.bufferReadAll(buffer);
    }
    const length = fix2ulong(n);

    if (length === 0) {
      return new Uint8Array(0);
    }

    if (!this.ensureReadable(length)) {
      throw new EOFError("end of buffer reached");
    }

    const string: Uint8Array[] = [];
    this.readToStringNonblock(string, length);

    return concat(string);
  }

  read(n?: number, buffer: string | Uint8Array | null = null): Uint8Array | null {
    if (buffer != null) {
      CHECK_STRING_TYPE(buffer);
    }

    if (n === undefined) {
      return this.bufferReadAll(buffer);
    }
    const length = fix2ulong(n);

    if (length === 0) {
      return new Uint8Array(0);
    }

    if (this._io == null && buffer == null && this.size() <= length) {
      const str = this.toString();
      this.clear();

      if (str.length === 0) {
        return null;
      } else {
        return str;
      }
    }

    const string: Uint8Array[] = [];
    this.readUntilEof(string, length);

    if (string.length === 0) {
      return null;
    } else {
      return concat(string);
    }
  }

  /** @returnsUnknown PERMANENT */
  get io(): unknown {
    return this._io;
  }

  flush(): this {
    if (this._io != null) {
      this.flushToIo(this._io, this.ioWriteAllMethod, true);
    }
    return this;
  }

  /** @returnsUnknown PERMANENT */
  close(): unknown {
    if (this._io != null) {
      return (this._io as { close(): unknown }).close();
    }
    return null;
  }

  writeTo(io: unknown): number {
    return this.flushToIo(io, "write", true);
  }

  toString(): Uint8Array {
    if (this.chunks.length === 0) {
      return new Uint8Array(0);
    }
    if (this.chunks.length === 1) {
      return new Uint8Array(chunkString(this.chunks[0]));
    }
    return concat(this.chunks.map(chunkString));
  }

  toA(): Uint8Array[] {
    if (this.chunks.length === 0) {
      return [this.toString()];
    }
    return this.chunks.map((chunk) => new Uint8Array(chunkString(chunk)));
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  ensureReadable(require: number | bigint): boolean {
    if (this.topReadableSize() < require) {
      let sz = this.size();
      if (sz < require) {
        if (this._io == null) {
          return false;
        }
        do {
          const rl = this.feedFromIo();
          sz += rl;
        } while (sz < require);
      }
    }
    return true;
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  flushToIo(io: unknown, writeMethod: string, consume: boolean): number {
    if (this.topReadableSize() === 0) {
      return 0;
    }

    let s = chunkString(this.chunks[0]);
    rbFSend(io, writeMethod, s);
    let sz = s.length;

    if (consume) {
      while (this.shiftChunk()) {
        s = chunkString(this.chunks[0]);
        rbFSend(io, writeMethod, s);
        sz += s.length;
      }
      return sz;
    } else {
      for (s of this.chunks.slice(1).map(chunkString)) {
        rbFSend(io, writeMethod, s);
        sz += s.length;
      }
      return sz;
    }
  }

  private feedFromIo(): number {
    let ioBuffer = rbFSend(this._io, this.ioPartialReadMethod, long2num(this.ioBufferSize)) as
      string | Uint8Array | null;
    if (ioBuffer == null) {
      throw new EOFError("IO reached end of file");
    }
    ioBuffer = toBytes(ioBuffer);

    const len = ioBuffer.length;
    if (len === 0) {
      throw new EOFError("IO reached end of file");
    }

    this.appendNonblock(ioBuffer);

    return len;
  }

  private appendString(string: string | Uint8Array): number {
    const bytes = typeof string === "string" ? utf8.encode(string) : string;
    const length = bytes.length;

    if (length > this.writeReferenceThreshold) {
      this.appendLongString(bytes);
    } else {
      this.bufferAppend(bytes);
    }

    return length;
  }

  private appendLongString(string: Uint8Array): void {
    if (this._io != null) {
      this.flush();
      rbFSend(this._io, this.ioWriteAllMethod, string);
    } else {
      this.appendReference(string);
    }
  }

  private appendReference(string: Uint8Array): void {
    this.chunks.push({
      mem: new Uint8Array(string),
      first: 0,
      last: string.length,
      mappedString: true,
    });
  }

  private writableSize(): number {
    if (this.chunks.length === 0) {
      return 0;
    }
    const tail = this.chunks[this.chunks.length - 1];
    return tail.mem.length - tail.last;
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  ensureWritable(require: number): void {
    if (this.writableSize() < require) {
      this.expand(null, require, true);
    }
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  write1(byte: number): void {
    const tail = this.chunks[this.chunks.length - 1];
    tail.mem[tail.last++] = byte;
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  write2(byte1: number, byte2: number): void {
    const tail = this.chunks[this.chunks.length - 1];
    tail.mem[tail.last++] = byte1;
    tail.mem[tail.last++] = byte2;
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  writeByteAndData(byte: number, data: Uint8Array, length: number): void {
    const tail = this.chunks[this.chunks.length - 1];
    tail.mem[tail.last++] = byte;
    for (let i = 0; i < length; i++) {
      tail.mem[tail.last++] = data[i];
    }
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   * @perf 3.8x — PERMANENT
   */
  _appendAscii(string: string): void {
    if (string.length > this.writableSize()) {
      this.bufferAppend(utf8.encode(string));
      return;
    }
    const tail = this.chunks[this.chunks.length - 1];
    for (let i = 0; i < string.length; i++) {
      tail.mem[tail.last++] = string.charCodeAt(i);
    }
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   * @perf 3x — PERMANENT
   */
  _readTopAsAscii(length: number): string | null {
    if (length > SHORT_ASCII_MAXIMUM) {
      return null;
    }
    if (length === 0) {
      return "";
    }
    const { mem, first } = this.chunks[0];
    let string = "";
    for (let i = first; i < first + length; i++) {
      if (mem[i] > 0x7f) {
        return null;
      }
      string += String.fromCharCode(mem[i]);
    }
    this.consumed(length);
    return string;
  }

  private bufferAppend(data: Uint8Array): void {
    this.appendImpl(data, data.length, true);
  }

  private appendNonblock(data: Uint8Array): void {
    this.appendImpl(data, data.length, false);
  }

  private appendImpl(data: Uint8Array, length: number, flushToIo: boolean): void {
    if (length === 0) {
      return;
    }

    if (length <= this.writableSize()) {
      const tail = this.chunks[this.chunks.length - 1];
      tail.mem.set(data, tail.last);
      tail.last += length;
      return;
    }

    this.expand(data, length, flushToIo);
  }

  private chunkMalloc(requiredSize: number): Uint8Array {
    if (requiredSize <= MSGPACK_RMEM_PAGE_SIZE) {
      return new Uint8Array(MSGPACK_RMEM_PAGE_SIZE);
    }

    return new Uint8Array(requiredSize);
  }

  private chunkRealloc(mem: Uint8Array, requiredSize: number, currentSize: number): Uint8Array {
    let nextSize = currentSize * 2;
    while (nextSize < requiredSize) {
      nextSize *= 2;
    }
    const realloced = new Uint8Array(nextSize);
    realloced.set(mem);
    return realloced;
  }

  private expand(data: Uint8Array | null, length: number, flushToIo: boolean): void {
    if (flushToIo && this._io != null) {
      this.flush();
      if (this.writableSize() >= length) {
        if (data != null) {
          const tail = this.chunks[this.chunks.length - 1];
          const tailAvail = this.writableSize();
          tail.mem.set(data, tail.last);
          tail.last += tailAvail;
        }
        return;
      }
    }

    const tail = this.chunks.length === 0 ? null : this.chunks[this.chunks.length - 1];

    if (data != null && tail != null) {
      const tailAvail = this.writableSize();
      tail.mem.set(data.subarray(0, tailAvail), tail.last);
      tail.last += tailAvail;
      data = data.subarray(tailAvail);
      length -= tailAvail;
    }

    const capacity = tail == null ? 0 : tail.last;

    if (tail == null || tail.mappedString || capacity <= MSGPACK_RMEM_PAGE_SIZE) {
      const mem = this.chunkMalloc(length);
      let last = 0;
      if (data != null) {
        mem.set(data);
        last += length;
      }

      this.chunks.push({ mem, first: 0, last, mappedString: false });
    } else {
      const tailFilled = tail.last;
      const mem = this.chunkRealloc(
        tail.mem.subarray(0, tailFilled),
        tailFilled + length,
        capacity,
      );
      let last = tailFilled;
      if (data != null) {
        mem.set(data, last);
        last += length;
      }

      tail.mem = mem;
      tail.last = last;
    }
  }

  private readUntilEof(out: Uint8Array[] | null, max: number | bigint): number {
    if (this._io != null) {
      let sz = 0;
      try {
        while (true) {
          let rl: number;
          if (max === 0) {
            if (out == null) {
              rl = this.bufferSkip(this.ioBufferSize);
            } else {
              rl = this.readToString(out, this.ioBufferSize);
            }
            if (rl === 0) {
              break;
            }
            sz += rl;
          } else {
            if (out == null) {
              rl = this.bufferSkip(max);
            } else {
              rl = this.readToString(out, max);
            }
            if (rl === 0) {
              break;
            }
            sz += rl;
            if (max <= rl) {
              break;
            } else {
              max = typeof max === "bigint" ? max - BigInt(rl) : max - rl;
            }
          }
        }
      } catch (error) {
        if (!(error instanceof EOFError)) throw error;
      }
      return sz;
    } else {
      if (max === 0) {
        max = Number.MAX_SAFE_INTEGER;
      }
      if (out == null) {
        return this.skipNonblock(max);
      } else {
        return this.readToStringNonblock(out, max);
      }
    }
  }

  private bufferReadAll(out: unknown): Uint8Array {
    if (out == null && this._io == null) {
      const str = this.toString();
      this.clear();
      return str;
    }

    const string: Uint8Array[] = [];
    this.readUntilEof(string, 0);
    return concat(string);
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  topReadableSize(): number {
    return this.chunks.length === 0 ? 0 : this.chunks[0].last - this.chunks[0].first;
  }

  private shiftChunk(): boolean {
    this.chunks.shift();
    return this.chunks.length > 0;
  }

  private consumed(length: number): void {
    if (this.chunks.length === 0) {
      return;
    }
    const head = this.chunks[0];
    head.first += length;
    if (head.first === head.last) {
      this.shiftChunk();
    }
  }

  private readToStringNonblock(string: Uint8Array[], length: number | bigint): number {
    let avail = this.topReadableSize();
    if (typeof length === "bigint") length = Number.MAX_SAFE_INTEGER;

    if (
      length <= avail &&
      string.length === 0 &&
      this.chunks[0].mappedString &&
      length >= this.readReferenceThreshold
    ) {
      string.push(chunkString(this.chunks[0]).subarray(0, length));
      this.consumed(length);
      return length;
    }

    const lengthOrig = length;

    while (true) {
      if (length <= avail) {
        if (length > 0) string.push(chunkString(this.chunks[0]).subarray(0, length));
        this.consumed(length);
        return lengthOrig;
      }

      if (avail > 0) string.push(chunkString(this.chunks[0]));
      length -= avail;

      if (!this.shiftChunk()) {
        return lengthOrig - length;
      }

      avail = this.topReadableSize();
    }
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  readToString(string: Uint8Array[], length: number | bigint): number {
    if (length === 0) {
      return 0;
    }

    const avail = this.topReadableSize();
    if (avail > 0) {
      return this.readToStringNonblock(string, length);
    } else if (this._io != null) {
      return this.readFromIoToString(string, length);
    } else {
      return 0;
    }
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  readTopAsString(length: number, willBeFrozen: boolean, asSymbol: boolean): Uint8Array | symbol {
    if (!willBeFrozen && this.chunks[0].mappedString && length >= this.readReferenceThreshold) {
      const result = chunkString(this.chunks[0]).subarray(0, length);
      this.consumed(length);
      return result;
    }

    const head = this.chunks[0];
    const string = head.mem.slice(head.first, head.first + length);
    const result = asSymbol ? rbStrIntern(string) : string;
    this.consumed(length);
    return result;
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  readCastBlock(n: number): DataView | null {
    if (!this.ensureReadable(n)) {
      return null;
    }
    for (let i = 0; i < n; i++) {
      castBlock[i] = this.readByte();
    }
    return castBlockView;
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  readByte(): number {
    if (this.topReadableSize() <= 0) {
      if (this._io == null) {
        return -1;
      }
      this.feedFromIo();
    }
    const r = this.chunks[0].mem[this.chunks[0].first];
    this.consumed(1);
    return r;
  }

  private bufferSkip(length: number | bigint): number {
    if (length === 0) {
      return 0;
    }

    const avail = this.topReadableSize();
    if (avail > 0) {
      return this.skipNonblock(length);
    } else if (this._io != null) {
      return this.skipFromIo(length);
    } else {
      return 0;
    }
  }

  private readFromIoToString(string: Uint8Array[], length: number | bigint): number {
    const ret = rbFSend(this._io, this.ioPartialReadMethod, long2num(length)) as
      string | Uint8Array | null;
    if (ret == null) {
      return 0;
    }
    const rl = ret.length;

    if (rl > 0) string.push(toBytes(ret));
    return rl;
  }

  private skipFromIo(length: number | bigint): number {
    const ret = rbFSend(this._io, this.ioPartialReadMethod, long2num(length)) as
      string | Uint8Array | null;
    if (ret == null) {
      return 0;
    }
    return ret.length;
  }

  private skipNonblock(length: number | bigint): number {
    if (typeof length === "bigint") length = Number.MAX_SAFE_INTEGER;
    const lengthOrig = length;

    while (true) {
      const avail = this.topReadableSize();

      if (length <= avail) {
        this.consumed(length);
        return lengthOrig;
      }

      length -= avail;

      if (!this.shiftChunk()) {
        return lengthOrig - length;
      }
    }
  }
}

CBOR.Buffer = Buffer;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Buffer, null, "CBOR::Buffer"]]);
