import { EOFError } from "@blazetrails/ruby-compat/eof-error";
import { IOError } from "@blazetrails/ruby-compat/io-error";

/** @noRailsEquivalent PERMANENT */
export class Read {
  private _offset = 0;

  /** @noRailsEquivalent PERMANENT */
  constructor(private readonly _bytes: Uint8Array) {}

  /** @noRailsEquivalent PERMANENT */
  readbytes(n: number): Uint8Array {
    const left = this._bytes.length - this._offset;
    if (n > 0 && left === 0) throw new EOFError("End of file reached");
    if (left < n) throw new IOError("data truncated");
    return this._bytes.slice(this._offset, (this._offset += n));
  }

  /** @noRailsEquivalent PERMANENT */
  readUint(length: 1 | 2 | 4): number {
    const bytes = this.readbytes(length);
    const view = new DataView(bytes.buffer, bytes.byteOffset, length);
    return length === 1 ? view.getUint8(0) : length === 2 ? view.getUint16(0) : view.getUint32(0);
  }

  /** @noRailsEquivalent PERMANENT */
  readbits(nbits: 8 | 16 | 32): number {
    let val = 0;
    for (let i = 0; i < nbits; i += 8) val = val * 256 + this.readbytes(1)[0];
    return val;
  }

  /** @noRailsEquivalent PERMANENT */
  bytesRemaining(): number {
    return this._bytes.length - this._offset;
  }

  /** @noRailsEquivalent PERMANENT */
  readAll(): Uint8Array {
    return this._bytes.slice(this._offset, (this._offset = this._bytes.length));
  }
}

/** @noRailsEquivalent PERMANENT */
export function uint(value: number, length: 1 | 2 | 4): Uint8Array {
  const clamped = Math.min(Math.max(value, 0), 2 ** (8 * length) - 1);
  const view = new DataView(new ArrayBuffer(4));
  view.setUint32(0, clamped);
  return new Uint8Array(view.buffer).slice(4 - length);
}

/** @noRailsEquivalent PERMANENT */
export function concat(...strings: (Uint8Array | string)[]): Uint8Array {
  const parts = strings.map((string) =>
    typeof string === "string" ? new TextEncoder().encode(string) : string,
  );
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}

/** @noRailsEquivalent PERMANENT */
export abstract class Record {
  /** @noRailsEquivalent PERMANENT */
  constructor(
    /** @noRailsEquivalent PERMANENT */
    readonly debugName = "obj",
  ) {}

  /** @noRailsEquivalent PERMANENT */
  static read<T extends Record>(this: new () => T, io: Uint8Array | null | undefined): T {
    if (io == null) throw new IOError("not opened for reading");
    const record = new this();
    record.doRead(new Read(io));
    return record;
  }

  /** @noRailsEquivalent PERMANENT */
  abstract doRead(io: Read): void;

  /** @noRailsEquivalent PERMANENT */
  abstract toBinaryS(): Uint8Array;
}
