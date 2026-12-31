import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rbFSend, rbObjClassname } from "@blazetrails/ruby-compat/object";
import { RangeError } from "@blazetrails/ruby-compat/range-error";
import { num2long } from "@blazetrails/ruby-compat/string/support";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { Buffer } from "./buffer.js";
import { CBOR } from "./namespaces.js";
import type { Simple } from "./simple.js";
import type { Tagged } from "./tagged.js";

const IB_UNSIGNED = 0x00;
const IB_NEGATIVE = 0x20;
const IB_BYTES = 0x40;
const IB_TEXT = 0x60;
const IB_ARRAY = 0x80;
const IB_MAP = 0xa0;
const IB_TAG = 0xc0;
const IB_PRIM = 0xe0;

const IB_BIGNUM = IB_TAG + 2;
const IB_BIGNUM_NEG = IB_TAG + 3;

const IB_NIL = IB_PRIM + 22;
const IB_FALSE = IB_PRIM + 20;
const IB_TRUE = IB_PRIM + 21;

const IB_FLOAT2 = IB_PRIM + 25;
const IB_FLOAT4 = IB_PRIM + 26;
const IB_FLOAT8 = IB_PRIM + 27;

const utf8 = new TextEncoder();
const castbuf = new DataView(new ArrayBuffer(8));

function num2uint(n: unknown): number {
  if (n == null) throw new TypeError("no implicit conversion of nil into Integer");
  const num = num2long(n);
  if (num > 0xffffffff || num < -0x80000000) {
    throw new RangeError(
      `integer ${typeof n === "bigint" ? n : num} too ${num < 0 ? "small" : "big"} to convert to \`unsigned int'`,
    );
  }
  return num >>> 0;
}

function num2ulong(n: unknown): bigint {
  if (n == null) throw new TypeError("no implicit conversion of nil into Integer");
  if (typeof n === "number" && Number.isInteger(n)) n = BigInt(n);
  if (typeof n === "bigint") {
    if (n > 0xffff_ffff_ffff_ffffn) {
      throw new RangeError("bignum too big to convert into `unsigned long'");
    }
    if (n < -0x8000_0000_0000_0000n) {
      throw new RangeError("bignum out of range of unsigned long");
    }
    return n;
  }
  return BigInt(num2long(n));
}

export class Packer {
  readonly buffer: Buffer;
  private readonly toMsgpackMethod = "toCbor";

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

    this.buffer = new Buffer();
    if (io != null || options != null) {
      this.buffer.setOptions(io, options);
    }
  }

  write(obj: unknown): this {
    if (obj == null) {
      this.writeNil();
    } else if (obj === true) {
      this.writeTrue();
    } else if (obj === false) {
      this.writeFalse();
    } else if (Number.isSafeInteger(obj)) {
      this.writeFixnumValue(obj as number);
    } else if (typeof obj === "symbol") {
      this.writeSymbolValue(obj);
    } else if (typeof obj === "string" || obj instanceof Uint8Array) {
      this.writeStringValue(obj);
    } else if (Array.isArray(obj)) {
      this.writeArrayValue(obj);
    } else if (obj instanceof Map || rbObjIsKindOf(obj, Hash)) {
      this.writeHashValue(obj);
    } else if (typeof obj === "bigint" || Number.isInteger(obj)) {
      this.writeBignumValue(BigInt(obj as number | bigint));
    } else if (typeof obj === "number" || obj instanceof Number) {
      this.writeFloatValue(obj as number);
    } else {
      this.writeOtherValue(obj);
    }
    return this;
  }

  pack(obj: unknown): this {
    return this.write(obj);
  }

  writeNil(): this {
    this.writeInitialByte(IB_NIL);
    return this;
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  writeTrue(): void {
    this.writeInitialByte(IB_TRUE);
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  writeFalse(): void {
    this.writeInitialByte(IB_FALSE);
  }

  writeArrayHeader(n: number): this {
    this.encoderWriteHead(IB_ARRAY, num2uint(n));
    return this;
  }

  writeMapHeader(n: number): this {
    this.encoderWriteHead(IB_MAP, num2uint(n));
    return this;
  }

  flush(): this {
    this.buffer.flush();
    return this;
  }

  clear(): null {
    return this.buffer.clear();
  }

  size(): number {
    return this.buffer.size();
  }

  isEmpty(): boolean {
    return this.buffer.isEmpty();
  }

  /** @noRailsEquivalent PERMANENT */
  toStr(): Uint8Array {
    return this.buffer.toStr();
  }

  toString(): Uint8Array {
    return this.toStr();
  }

  toA(): Uint8Array[] {
    return this.buffer.toA();
  }

  writeTo(io: unknown): number {
    return this.buffer.flushToIo(io, "write", true);
  }

  private writeInitialByte(ib: number): void {
    this.buffer.ensureWritable(1);
    this.buffer.write(Uint8Array.of(ib));
  }

  private encoderWriteHead(ib: number, n: number | bigint): void {
    if (typeof n === "bigint") {
      n = BigInt.asUintN(64, n);
      if (n < 0x100000000n) n = Number(n);
    }
    if (n < 24) {
      this.buffer.ensureWritable(1);
      this.buffer.write(Uint8Array.of(ib + Number(n)));
    } else if (n < 256) {
      this.buffer.ensureWritable(3);
      this.buffer.write(Uint8Array.of(ib + 24, Number(n)));
    } else if (n < 65536) {
      this.buffer.ensureWritable(3);
      this.buffer.write(Uint8Array.of(ib + 25, Number(n) >> 8, Number(n)));
    } else if (n < 0x100000000) {
      const bytes = new Uint8Array(5);
      bytes[0] = ib + 26;
      new DataView(bytes.buffer).setUint32(1, Number(n));
      this.buffer.ensureWritable(5);
      this.buffer.write(bytes);
    } else {
      const bytes = new Uint8Array(9);
      bytes[0] = ib + 27;
      new DataView(bytes.buffer).setBigUint64(1, BigInt(n));
      this.buffer.ensureWritable(9);
      this.buffer.write(bytes);
    }
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  writeFixnumValue(v: number): void {
    this.writeLong(v);
  }

  private writeLong(v: number): void {
    this.writeLongLong64(v);
  }

  private writeLongLong64(v: number): void {
    const mt = v < 0 ? IB_NEGATIVE : IB_UNSIGNED;
    const ui = v < 0 ? -1 - v : v;
    this.encoderWriteHead(mt, ui);
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  writeBignumValue(v: bigint): void {
    let ib = IB_UNSIGNED;
    if (v < 0n) {
      v = ~v;
      ib = IB_NEGATIVE;
    }

    if (v > 0xffff_ffff_ffff_ffffn) {
      let hex = v.toString(16);
      if (hex.length % 2 !== 0) hex = `0${hex}`;
      const buf = new Uint8Array(hex.length / 2);
      for (let i = 0; i < buf.length; i++) {
        buf[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
      }
      this.writeInitialByte(ib === IB_UNSIGNED ? IB_BIGNUM : IB_BIGNUM_NEG);
      this.encoderWriteHead(IB_BYTES, buf.length);
      this.buffer.ensureWritable(buf.length);
      this.buffer.write(buf);
    } else {
      this.encoderWriteHead(ib, v);
    }
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  writeFloatValue(v: number): void {
    this.writeDouble(Number(v));
  }

  private writeDouble(v: number): void {
    const fv = Math.fround(v);
    if (fv === v) {
      castbuf.setFloat32(0, fv);
      const b32 = castbuf.getUint32(0);
      float32: if ((b32 & 0x1fff) === 0) {
        let s16 = (b32 >>> 16) & 0x8000;
        const exp = (b32 >>> 23) & 0xff;
        const mant = b32 & 0x7fffff;
        if (exp !== 0 || mant !== 0) {
          if (exp >= 113 && exp <= 142) {
            s16 += ((exp - 112) << 10) + (mant >> 13);
          } else if (exp >= 103 && exp < 113) {
            if (mant & ((1 << (126 - exp)) - 1)) break float32;
            s16 += (mant + 0x800000) >> (126 - exp);
          } else if (exp === 255 && mant === 0) {
            s16 += 0x7c00;
          } else {
            break float32;
          }
        }
        this.buffer.ensureWritable(3);
        this.buffer.write(Uint8Array.of(IB_FLOAT2, s16 >> 8, s16));
        return;
      }
      this.buffer.ensureWritable(5);
      this.buffer.write(Uint8Array.of(IB_FLOAT4, b32 >>> 24, b32 >>> 16, b32 >>> 8, b32));
    } else {
      castbuf.setFloat64(0, v);
      const hi = castbuf.getUint32(0);
      const lo = castbuf.getUint32(4);
      if (Number.isNaN(v) && (lo & 0x1fffffff) === 0) {
        const sign = hi >>> 31;
        const mant = hi & 0xfffff;
        if (lo === 0 && (mant & 0x3ff) === 0) {
          this.encoderWriteHead(IB_PRIM, (sign << 15) | 0x7c00 | (mant >> 10));
        } else {
          this.encoderWriteHead(
            IB_PRIM,
            ((sign << 31) | 0x7f800000 | (mant << 3) | (lo >>> 29)) >>> 0,
          );
        }
      } else {
        const bytes = new Uint8Array(9);
        bytes[0] = IB_FLOAT8;
        bytes.set(new Uint8Array(castbuf.buffer), 1);
        this.buffer.ensureWritable(9);
        this.buffer.write(bytes);
      }
    }
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  writeStringValue(v: string | Uint8Array): void {
    const mt = typeof v === "string" ? IB_TEXT : IB_BYTES;
    const bytes = typeof v === "string" ? utf8.encode(v) : v;
    this.encoderWriteHead(mt, bytes.length);
    this.buffer.write(bytes);
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  writeSymbolValue(v: symbol): void {
    this.writeStringValue(v.valueOf().description!);
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  writeArrayValue(v: unknown[]): void {
    this.encoderWriteHead(IB_ARRAY, v.length);
    for (const e of v) this.write(e);
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  writeHashValue(v: object): void {
    const pairs = v instanceof Map ? [...(v as Map<unknown, unknown>)] : Object.entries(v);
    this.encoderWriteHead(IB_MAP, pairs.length);
    for (const [key, value] of pairs) {
      this.write(key);
      this.write(value);
    }
  }

  private writeOtherValue(v: unknown): void {
    rbFSend(v, this.toMsgpackMethod, this);
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  writeSimpleValue(v: Simple): void {
    this.encoderWriteHead(IB_PRIM, BigInt(num2long(v.value)));
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  writeTaggedValue(v: Tagged): void {
    this.encoderWriteHead(IB_TAG, num2ulong(v.tag));
    this.write(v.value);
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  writeProcessedValue<T>(v: T, method: string | ((v: T) => unknown), tag: number): void {
    this.encoderWriteHead(IB_TAG, tag);
    this.write(typeof method === "string" ? rbFSend(v, method) : method(v));
  }
}

CBOR.Packer = Packer;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Packer, null, "CBOR::Packer"]]);
