import { EOFError } from "@blazetrails/ruby-compat/eof-error";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { rbStrBytesize } from "@blazetrails/ruby-compat/string/byte-methods";
import { Dalli } from "../dalli.js";
import { ConnectionManager } from "./connection-manager.js";
import { COMPACT_THRESHOLD } from "./response-buffer.js";

type Bytes = Uint8Array;

export interface HeldRepliesSocket {
  readNonblock(maxlen: number, outbuf: Bytes, options: { exception: false }): Bytes | string | null;
}

class Invalid extends StandardError {}

export class HeldReplies {
  static readonly Invalid = Invalid;

  static readonly READ_BYTES = 256 * 1024;

  /** @internal */
  private _maxValueBytes: number;
  /** @internal */
  private _buffer: Bytes;
  /** @internal */
  private _offset: number;
  /** @internal */
  private _chunk: Bytes | null;
  /** @internal */
  private _line: Bytes;
  /** @internal */
  private _counting = false;
  /** @internal */
  private _countedBytes = 0;
  /** @internal */
  private _lines = 0;
  /** @internal */
  private _replies = 0;
  /** @internal */
  private _valueLeft = 0;

  constructor(maxValueBytes: number) {
    this._maxValueBytes = maxValueBytes;
    this._buffer = new Uint8Array(0);
    this._offset = 0;
    this._chunk = null;
    this._line = new Uint8Array(0);
    this.resetAccounting();
  }

  isCounting(): boolean {
    return this._counting;
  }

  countLines(data: string | Bytes): boolean {
    this._counting = true;
    this._countedBytes += rbStrBytesize(data);
    for (const c of typeof data === "string" ? new TextEncoder().encode(data) : data) {
      if (c === 0x0a) this._lines += 1;
    }
    return true;
  }

  resetAccounting(): void {
    this._counting = false;
    this._countedBytes = 0;
    this._lines = 0;
    this._replies = 0;
    this._valueLeft = 0;
    this._line = new Uint8Array(0);
  }

  readFrom(sock: HeldRepliesSocket, unansweredBytes: number): string | null {
    let from: number;
    let result: Bytes | string | null;
    if (this.isEmpty()) {
      this._offset = 0;
      from = 0;
      result = sock.readNonblock(HeldReplies.READ_BYTES, this._buffer, { exception: false });
      if (result instanceof Uint8Array) this._buffer = result;
    } else {
      this.compact();
      from = this._buffer.length;
      result = sock.readNonblock(HeldReplies.READ_BYTES, (this._chunk ??= new Uint8Array(0)), {
        exception: false,
      });
      if (result instanceof Uint8Array) {
        const buffer = new Uint8Array(this._buffer.length + result.length);
        buffer.set(this._buffer);
        buffer.set(result, this._buffer.length);
        this._buffer = buffer;
      }
    }
    if (result == null) throw new EOFError("EOF while sending");
    if (!(result instanceof Uint8Array)) return result;

    this.check(from, unansweredBytes);
    return null;
  }

  isEmpty(): boolean {
    return this._offset === this._buffer.length;
  }

  bytesize(): number {
    return this._buffer.length - this._offset;
  }

  nextLineLength(): [number, boolean] {
    let eol = this._buffer.indexOf(0x0d, this._offset);
    while (eol !== -1 && this._buffer[eol + 1] !== 0x0a) eol = this._buffer.indexOf(0x0d, eol + 1);
    return eol !== -1 ? [eol + 2 - this._offset, true] : [this.bytesize(), false];
  }

  take(count: number): Bytes {
    let part: Bytes;
    if (this._offset + count < this._buffer.length) {
      part = this._buffer.subarray(this._offset, this._offset + count);
      this._offset += count;
    } else {
      part = this._buffer.slice(this._offset, this._offset + count);
      this.clear();
    }
    return part;
  }

  clear(): void {
    this._buffer = new Uint8Array(0);
    this._offset = 0;
  }

  /** @internal */
  compact(): void {
    if (!(this._offset > COMPACT_THRESHOLD && this._offset > this._buffer.length / 2)) return;

    this._buffer = this._buffer.slice(this._offset);
    this._offset = 0;
  }

  /** @internal */
  check(pos: number, unansweredBytes: number): void {
    const size = this._buffer.length;
    while (pos < size) {
      if (this._valueLeft > 0) {
        const step = Math.min(this._valueLeft, size - pos);
        this._valueLeft -= step;
        pos += step;
        continue;
      }

      const found = this._buffer.indexOf(0x0a, pos);
      const eol = found === -1 ? null : found;
      const part = this._buffer.subarray(pos, eol != null ? eol + 1 : size);
      const line = new Uint8Array(this._line.length + part.length);
      line.set(this._line);
      line.set(part, this._line.length);
      this._line = line;
      if (this._line.length > ConnectionManager.MAX_LINE_BYTES) this.lineTooLongBang();
      if (eol == null) return;

      pos = eol + 1;
      this.checkReply(this._line, unansweredBytes);
      this._line = new Uint8Array(0);
    }
  }

  /** @internal */
  checkReply(line: Bytes, unansweredBytes: number): void {
    if (!(line.at(-2) === 0x0d && line.at(-1) === 0x0a)) this.lineTooLongBang();

    this._replies += 1;
    if (this._replies > unansweredBytes - this._countedBytes + this._lines) {
      throw new Invalid("more replies than requests while they were being sent");
    }
    const text = new TextDecoder("latin1").decode(line);
    if (!text.startsWith("VA ")) return;

    const match = /^VA (\d+)[ \r]/.exec(text);
    const size = match ? parseInt(match[1], 10) : null;
    if (!(size != null && size <= this._maxValueBytes)) {
      throw new Invalid("a value larger than max_response_bytes while a request was being sent");
    }

    this._valueLeft = size + 2;
  }

  /** @internal */
  lineTooLongBang(): never {
    throw new Invalid(
      `a reply line without CRLF in the first ${ConnectionManager.MAX_LINE_BYTES} bytes`,
    );
  }
}

Dalli.Protocol.HeldReplies = HeldReplies;
