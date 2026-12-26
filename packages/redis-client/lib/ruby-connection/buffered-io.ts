import { EOFError } from "@blazetrails/ruby-compat/eof-error";
import { Errno } from "@blazetrails/ruby-compat/errno";
import { rbDbl2num } from "@blazetrails/ruby-compat/numeric";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { Process } from "@blazetrails/ruby-compat/process";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { b } from "@blazetrails/ruby-compat/string/b";
import { strNew } from "@blazetrails/ruby-compat/string/bytes";
import { Thread } from "@blazetrails/ruby-compat/thread";
import {
  DeadlineExceededError,
  ReadTimeoutError,
  type Timeout,
  WriteTimeoutError,
} from "../redis-client.js";

/** @noRailsEquivalent PERMANENT */
export interface BufferedIOSource {
  readNonblock(
    maxlen: number,
    buf: Uint8Array | null,
    kwargs: { exception: false },
  ): Uint8Array | "wait_readable" | "wait_writable" | null;
  writeNonblock(
    string: Uint8Array,
    kwargs: { exception: false },
  ): number | "wait_readable" | "wait_writable" | null;
  toIo(): {
    close(): unknown;
    isClosed(): boolean;
    waitReadable(timeout: number | null): Promise<unknown>;
    waitWritable(timeout: number | null): Promise<unknown>;
  };
  isEof(): boolean;
}

const EOL = "\r\n";
const EOL_SIZE = 2;
const TRAILING_HEADER = /(?:^|\n)[$=!*~%>|][1-9]\d*\r\n$/;

export class BufferedIO {
  static readonly EOL = EOL;
  static readonly EOL_SIZE = EOL_SIZE;

  readTimeout: Timeout;
  writeTimeout: Timeout;
  /** @internal */
  private _io: BufferedIOSource;
  /** @internal */
  private _buffer: Buffer;
  /** @internal */
  private _grown: Buffer | null = null;
  /** @internal */
  private _bytesize: number;
  /** @internal */
  private _offset: number;
  /** @internal */
  private _chunkSize: number;
  /** @internal */
  private _blockingReads: boolean;

  constructor(
    io: BufferedIOSource,
    {
      readTimeout,
      writeTimeout,
      chunkSize = 4096,
    }: { readTimeout: Timeout; writeTimeout: Timeout; chunkSize?: number },
  ) {
    this._io = io;
    this._buffer = Buffer.alloc(0);
    this._bytesize = 0;
    this._offset = 0;
    this._chunkSize = chunkSize;
    this.readTimeout = readTimeout;
    this.writeTimeout = writeTimeout;
    this._blockingReads = false;
  }

  getsChomp(deadline: number | null = null): string | Promise<string> {
    const filled = this.ensureLine(deadline);
    if (filled) return filled.then(() => this.getsChomp(deadline));

    const eolIndex = this._buffer.indexOf(EOL, this._offset);
    const line = _decode(this._buffer, this._offset, eolIndex);
    this._offset = eolIndex + EOL_SIZE;
    return line;
  }

  readChomp(bytes: number, deadline: number | null = null): string | Promise<string> {
    const filled = this.ensureRemaining(bytes + EOL_SIZE, deadline);
    if (filled) return filled.then(() => this.readChomp(bytes, deadline));

    const str = _decode(this._buffer, this._offset, this._offset + bytes);
    this._offset += bytes + EOL_SIZE;
    return str;
  }

  /** @internal */
  private ensureLine(deadline: number | null): void | Promise<void> {
    if (this._offset >= this._bytesize) {
      const filled = this.fillBuffer(false, this._chunkSize, deadline);
      if (filled) return filled.then(() => this.ensureLine(deadline));
    }
    let eolIndex: number;
    while (
      (eolIndex = this._buffer.indexOf(EOL, this._offset)) < 0 ||
      eolIndex + EOL_SIZE > this._bytesize
    ) {
      const filled = this.fillBuffer(false, this._chunkSize, deadline);
      if (filled) return filled.then(() => this.ensureLine(deadline));
    }
  }

  close(): unknown {
    return this._io.toIo().close();
  }

  isClosed(): boolean {
    return this._io.toIo().isClosed();
  }

  isEof(): boolean {
    return this._offset >= this._bytesize && this._io.isEof();
  }

  async withTimeout<T>(newTimeout: Timeout, block: () => T | Promise<T>): Promise<T> {
    if (newTimeout === 0) newTimeout = false;

    const previousReadTimeout = this.readTimeout;
    const previousBlockingReads = this._blockingReads;

    if (newTimeout !== null && newTimeout !== false) {
      this.readTimeout = newTimeout;
    } else {
      this._blockingReads = true;
    }

    try {
      return await block();
    } finally {
      this.readTimeout = previousReadTimeout;
      this._blockingReads = previousBlockingReads;
    }
  }

  skip(offset: number, deadline: number | null = null): null | Promise<null> {
    const filled = this.ensureRemaining(offset, deadline);
    if (filled) return filled.then(() => this.skip(offset, deadline));

    this._offset += offset;
    return null;
  }

  /** @inventedArm if — PERMANENT */
  async write(string: string | Uint8Array, deadline: number | null = null): Promise<number> {
    const ints = Thread.checkInts();
    if (ints) await ints;
    string = b(string);
    const total = string.length;
    let remaining = total;
    for (;;) {
      const bytesWritten = this._io.writeNonblock(string, { exception: false });
      if (typeof bytesWritten === "number") {
        remaining -= bytesWritten;
        if (remaining > 0) {
          string = string.subarray(bytesWritten);
        } else {
          return total;
        }
      } else if (bytesWritten === "wait_readable") {
        const readTimeout = this.clamp(this.readTimeout, deadline);
        if (!(await this._io.toIo().waitReadable(readTimeout === false ? null : readTimeout))) {
          this.checkDeadlineBang(deadline);
          if (readTimeout === this.readTimeout) {
            throw new ReadTimeoutError(
              `Waited ${rbInspect(rbDbl2num(readTimeout as number))} seconds`,
            );
          }
        }
      } else if (bytesWritten === "wait_writable") {
        const writeTimeout = this.clamp(this.writeTimeout, deadline);
        if (!(await this._io.toIo().waitWritable(writeTimeout === false ? null : writeTimeout))) {
          this.checkDeadlineBang(deadline);
          if (writeTimeout === this.writeTimeout) {
            throw new WriteTimeoutError(
              `Waited ${rbInspect(rbDbl2num(writeTimeout as number))} seconds`,
            );
          }
        }
      } else if (bytesWritten === null) {
        throw new Errno.ECONNRESET();
      } else {
        throw new RuntimeError(`Unexpected \`write_nonblock\` return: ${rbInspect(bytesWritten)}`);
      }
    }
  }

  getbyte(deadline: number | null = null): number | Promise<number> {
    if (this._offset >= this._bytesize) {
      const filled = this.ensureRemaining(1, deadline);
      if (filled) return filled.then(() => this._buffer[this._offset++]);
    }
    const byte = this._buffer[this._offset];
    this._offset += 1;
    return byte;
  }

  /** @missingRailsCall getbyte — PERMANENT */
  getsInteger(deadline: number | null = null): number | bigint | Promise<number | bigint> {
    let int = 0;
    let offset = this._offset;
    for (;;) {
      if (offset < this._bytesize) {
        const chr = this._buffer[offset];
        if (chr === 13) {
          const start = this._offset;
          this._offset = offset + 2;
          if (int > Number.MAX_SAFE_INTEGER) return BigInt(_decode(this._buffer, start, offset));
          break;
        } else {
          int = int * 10 + (chr - 48);
        }
        offset += 1;
      } else {
        const filled = this.ensureLine(deadline);
        if (filled) return filled.then(() => this.getsInteger(deadline));
        return this.getsInteger(deadline);
      }
    }

    return int;
  }

  getsSignedInteger(deadline: number | null = null): number | bigint | Promise<number | bigint> {
    const byte = this.getbyte(deadline);
    if (typeof byte !== "number") {
      return byte.then(() => {
        this._offset -= 1;
        return this.getsSignedInteger(deadline);
      });
    }
    if (byte === 45) {
      const int = this.getsInteger(deadline);
      return int instanceof Promise ? int.then(_negate) : _negate(int);
    } else {
      this._offset -= 1;
      return this.getsInteger(deadline);
    }
  }

  /** @internal */
  private ensureRemaining(bytes: number, deadline: number | null): void | Promise<void> {
    const needed = bytes - (this._bytesize - this._offset);
    if (needed > 0) {
      return this.fillBuffer(true, needed, deadline);
    }
  }

  /**
   * @internal
   * @missingRailsArgs read_nonblock — PERMANENT
   * @inventedArm if — PERMANENT
   */
  private fillBuffer(strict: boolean, size: number, deadline: number | null): void | Promise<void> {
    let remaining = size;
    const start = this._offset - this._bytesize;
    let emptyBuffer = start >= 0;

    const read = (): "wait_readable" | "wait_writable" | null => {
      for (;;) {
        const bytes = this._io.readNonblock(Math.max(remaining, this._chunkSize), null, {
          exception: false,
        });

        if (bytes === "wait_readable" || bytes === "wait_writable") {
          return bytes;
        } else if (bytes === null) {
          throw new EOFError();
        } else {
          if (emptyBuffer) {
            this._offset = start;
            emptyBuffer = false;
            const chunk = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length);
            if (
              this._grown !== null &&
              !(strict && chunk.length < remaining) &&
              chunk.length < this._chunkSize &&
              _isWhole(chunk)
            ) {
              this._grown = null;
            }
            this._buffer = chunk;
            this._bytesize = bytes.length;
          } else {
            this._append(bytes, strict ? remaining : bytes.length);
          }
          remaining -= bytes.length;
          if (!strict || remaining <= 0) {
            return null;
          }
        }
      }
    };

    let bytes = read();
    if (bytes === null) return;

    return (async () => {
      while (bytes !== null) {
        if (bytes === "wait_readable") {
          const readTimeout = this.clamp(this.readTimeout, deadline);
          if (!(await this._io.toIo().waitReadable(readTimeout === false ? null : readTimeout))) {
            this.checkDeadlineBang(deadline);
            if (!this._blockingReads && readTimeout === this.readTimeout) {
              throw new ReadTimeoutError(
                `Waited ${rbInspect(rbDbl2num(readTimeout as number))} seconds`,
              );
            }
          }
        } else {
          const writeTimeout = this.clamp(this.writeTimeout, deadline);
          if (!(await this._io.toIo().waitWritable(writeTimeout === false ? null : writeTimeout))) {
            this.checkDeadlineBang(deadline);
            if (writeTimeout === this.writeTimeout) {
              throw new WriteTimeoutError(
                `Waited ${rbInspect(rbDbl2num(writeTimeout as number))} seconds`,
              );
            }
          }
        }
        bytes = read();
      }
    })();
  }

  /**
   * @internal
   * @perf 17% — PERMANENT
   */
  private _append(bytes: Uint8Array, needed: number): void {
    const bytesize = this._bytesize + bytes.length;
    if (bytesize > this._buffer.length) {
      const live = this._bytesize - this._offset;
      const size = live + Math.max(needed, bytes.length, live);
      const grown =
        this._grown !== null &&
        this._grown !== this._buffer &&
        this._grown.length >= size &&
        this._grown.length <= size * 2
          ? this._grown
          : Buffer.allocUnsafe(size);
      this._buffer.copy(grown, 0, this._offset, this._bytesize);
      this._buffer = this._grown = grown;
      this._bytesize = live;
      this._offset = 0;
    }
    this._buffer.set(bytes, this._bytesize);
    this._bytesize += bytes.length;
  }

  /** @internal */
  private clamp(timeout: Timeout, deadline: number | null): Timeout {
    if (deadline === null) return timeout;

    const remaining = this.checkDeadlineBang(deadline);
    return timeout !== null && timeout !== false && timeout < remaining ? timeout : remaining;
  }

  /** @internal */
  private checkDeadlineBang(deadline: number | null): number {
    if (deadline === null) return Infinity;

    const remaining = deadline - Process.clockGettime(Process.CLOCK_MONOTONIC);
    if (remaining <= 0.0) throw new DeadlineExceededError("Deadline exceeded");

    return remaining;
  }
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _decode(buffer: Buffer, start: number, end: number): string {
  const str = buffer.toString("utf8", start, end);
  return str.includes("\ufffd") ? strNew(buffer.subarray(start, end)) : str;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 * @perf 9% — PERMANENT
 */
function _isWhole(chunk: Buffer): boolean {
  return (
    chunk.toString("latin1", chunk.length - EOL_SIZE) === EOL &&
    !TRAILING_HEADER.test(chunk.toString("latin1", chunk.length - 24))
  );
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _negate(int: number | bigint): number | bigint {
  if (typeof int === "bigint") return -int;
  return int === 0 ? 0 : -int;
}
