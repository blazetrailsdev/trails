import { Time } from "@blazetrails/date";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { EOFError } from "@blazetrails/ruby-compat/eof-error";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rbBigNorm, rbDbl2num } from "@blazetrails/ruby-compat/numeric";
import { rbFSend, rbObjClassname, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { rbRegInitStr } from "@blazetrails/ruby-compat/regexp";
import { stringValue } from "@blazetrails/ruby-compat/string/support";
import { URI } from "@blazetrails/ruby-compat/uri";
import { Buffer, concat } from "./buffer.js";
import { MalformedFormatError, StackError, TypeError, UnpackError } from "./error.js";
import { CBOR } from "./namespaces.js";
import { Simple } from "./simple.js";
import { Tagged } from "./tagged.js";

export interface UnpackerOptions {
  symbolizeKeys?: boolean | null;
  reconstructFromTags?:
    | readonly number[]
    | ReadonlySet<number>
    | ReadonlyMap<number, unknown>
    | Readonly<Record<number, unknown>>
    | { isInclude(tag: number): unknown }
    | null;
}

const PRIMITIVE_BREAK = 2;
const PRIMITIVE_CONTAINER_START = 1;
const PRIMITIVE_OBJECT_COMPLETE = 0;
const PRIMITIVE_EOF = -1;
const PRIMITIVE_INVALID_BYTE = -2;
const PRIMITIVE_STACK_TOO_DEEP = -3;
const PRIMITIVE_UNEXPECTED_TYPE = -4;

const MSGPACK_UNPACKER_STACK_CAPACITY = 128;

const MT_UNSIGNED = 0;
const MT_NEGATIVE = 1;
const MT_BYTES = 2;
const MT_TEXT = 3;
const MT_ARRAY = 4;
const MT_MAP = 5;
const MT_TAG = 6;
const MT_PRIM = 7;

const AI_1 = 24;
const AI_2 = 25;
const AI_4 = 26;
const AI_8 = 27;
const AI_INDEF = 31;

const VAL_FALSE = 20;
const VAL_TRUE = 21;
const VAL_NIL = 22;

const IB_ARRAY = 0x80;
const IB_MAP = 0xa0;
const IB_NIL = 0xf6;
const HEAD_BYTE_REQUIRED = 0xdf;

const TAG_TIME_EPOCH = 1;
const TAG_BIGNUM = 2;
const TAG_BIGNUM_NEG = 3;
const TAG_URI = 32;
const TAG_RE = 35;

const STACK_TYPE_ARRAY = 0;
const STACK_TYPE_MAP_KEY = 1;
const STACK_TYPE_MAP_VALUE = 2;
const STACK_TYPE_TAG = 3;
const STACK_TYPE_MAP_VALUE_INDEF = 4;
const STACK_TYPE_MAP_KEY_INDEF = 5;
const STACK_TYPE_ARRAY_INDEF = 6;
const STACK_TYPE_STRING_INDEF = 7;

interface StackEntry {
  count: number;
  type: number;
  object: unknown;
  key: unknown;
  tag: number | bigint;
}

const utf8 = new TextDecoder("utf-8", { ignoreBOM: true });
const utf8Encoder = new TextEncoder();
const castbuf = new DataView(new ArrayBuffer(8));

function rbIntegerUnpack(bytes: Uint8Array): bigint {
  if (bytes.length === 0) return 0n;
  const hex: string[] = [];
  for (const byte of bytes) hex.push(byte.toString(16).padStart(2, "0"));
  return BigInt(`0x${hex.join("")}`);
}

function hashFromPairs(pairs: [unknown, unknown][]): object {
  const object: Record<string, unknown> = {};
  let i = 0;
  for (; i < pairs.length; i++) {
    const key = pairs[i][0];
    if (typeof key !== "string" || key === "__proto__") break;
    object[key] = pairs[i][1];
  }
  if (i === pairs.length) return object;
  const hash = new Hash<unknown, unknown>();
  for (const [key, value] of pairs) hash.set(key, value);
  return hash;
}

export class Unpacker {
  readonly buffer: Buffer;
  private headByte = HEAD_BYTE_REQUIRED;
  private stack: StackEntry[] = [];
  private lastObject: unknown = null;
  private lastString: Uint8Array | null = null;
  private readingRaw: Uint8Array[] | null = null;
  private readingRawRemaining: number | bigint = 0;
  private textflag = false;
  private keysAsSymbols = false;
  private reconstructRegexp = false;
  private reconstructUri = false;
  private val: number | bigint = 0;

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
        throw new ArgumentError(`expected Hash but found ${rbObjClassname(options)}.`);
      }
    } else {
      throw new ArgumentError(`wrong number of arguments (${args.length} for 0..1)`);
    }

    this.buffer = new Buffer();
    if (io != null || options != null) {
      this.buffer.setOptions(io, options);
      if (options != null) {
        const v = (options as UnpackerOptions).symbolizeKeys;
        this.setKeysAsSymbols(v != null && v !== false);
        this.setReconstructFromTags(options);
      }
    }
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  setKeysAsSymbols(keysAsSymbols: boolean): void {
    this.keysAsSymbols = keysAsSymbols;
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  setReconstructFromTags(options: unknown): void {
    if (!rbObjIsKindOf(options, Hash)) return;
    const tags = (options as UnpackerOptions).reconstructFromTags;
    const includeP = "isInclude";
    if (tags != null && rbObjRespondTo(tags, includeP)) {
      const regexp = rbFSend(tags, includeP, TAG_RE);
      this.reconstructRegexp = regexp != null && regexp !== false;
      const uri = rbFSend(tags, includeP, TAG_URI);
      this.reconstructUri = uri != null && uri !== false;
    }
  }

  /** @returnsUnknown PERMANENT */
  read(): unknown {
    const r = this.unpackerRead(0);
    if (r < 0) {
      this.raiseUnpackerError(r);
    }

    return this.lastObject;
  }

  /** @returnsUnknown PERMANENT */
  unpack(): unknown {
    return this.read();
  }

  skip(): null {
    const r = this.unpackerSkip(0);
    if (r < 0) {
      this.raiseUnpackerError(r);
    }

    return null;
  }

  skipNil(): boolean {
    const b = this.getHeadByte();
    if (b < 0) {
      this.raiseUnpackerError(b);
    }

    return b === IB_NIL;
  }

  readArrayHeader(): number | bigint {
    const r = this.readContainerHeader(IB_ARRAY);
    if (r < 0) {
      this.raiseUnpackerError(r);
    }

    return this.val;
  }

  readMapHeader(): number | bigint {
    const r = this.readContainerHeader(IB_MAP);
    if (r < 0) {
      this.raiseUnpackerError(r);
    }

    return this.val;
  }

  feed(data: string | Uint8Array): this {
    if (!(data instanceof Uint8Array)) {
      data = stringValue(data);
    }

    this.buffer.write(data);

    return this;
  }

  each(): Generator<unknown, void>;
  each(block: (obj: unknown) => void): null;
  each(block?: (obj: unknown) => void): null | Generator<unknown, void>;
  each(block?: (obj: unknown) => void): null | Generator<unknown, void> {
    if (block === undefined) {
      return this.enumFor();
    }

    if (this.buffer.io != null) {
      try {
        return this.eachImpl(block);
      } catch (error) {
        if (!(error instanceof EOFError)) throw error;
        return null;
      }
    } else {
      return this.eachImpl(block);
    }
  }

  feedEach(data: string | Uint8Array): Generator<unknown, void>;
  feedEach(data: string | Uint8Array, block: (obj: unknown) => void): null;
  feedEach(
    data: string | Uint8Array,
    block?: (obj: unknown) => void,
  ): null | Generator<unknown, void> {
    this.feed(data);
    return this.each(block);
  }

  reset(): null {
    this.buffer.clear();

    this.headByte = HEAD_BYTE_REQUIRED;

    this.stack.length = 0;

    this.lastObject = null;
    this.readingRaw = null;
    this.readingRawRemaining = 0;
    return null;
  }

  private *enumFor(): Generator<unknown, void> {
    try {
      while (true) {
        const r = this.unpackerRead(0);
        if (r < 0) {
          if (r === PRIMITIVE_EOF) return;
          this.raiseUnpackerError(r);
        }
        yield this.lastObject;
      }
    } catch (error) {
      if (this.buffer.io == null || !(error instanceof EOFError)) throw error;
    }
  }

  private eachImpl(block: (obj: unknown) => void): null {
    while (true) {
      const r = this.unpackerRead(0);
      if (r < 0) {
        if (r === PRIMITIVE_EOF) {
          return null;
        }
        this.raiseUnpackerError(r);
      }
      const v = this.lastObject;
      block(v);
    }
  }

  private raiseUnpackerError(r: number): never {
    switch (r) {
      case PRIMITIVE_EOF:
        throw new EOFError("end of buffer reached");
      case PRIMITIVE_INVALID_BYTE:
        throw new MalformedFormatError("invalid byte");
      case PRIMITIVE_STACK_TOO_DEEP:
        throw new StackError("stack level too deep");
      case PRIMITIVE_UNEXPECTED_TYPE:
        throw new TypeError("unexpected type");
      default:
        throw new UnpackError(`logically unknown error ${r}`);
    }
  }

  private readHeadByte(): number {
    const r = this.buffer.readByte();
    if (r === -1) {
      return PRIMITIVE_EOF;
    }
    return (this.headByte = r);
  }

  private getHeadByte(): number {
    let b = this.headByte;
    if (b === HEAD_BYTE_REQUIRED) {
      b = this.readHeadByte();
    }
    return b;
  }

  private resetHeadByte(): void {
    this.headByte = HEAD_BYTE_REQUIRED;
  }

  private objectComplete(object: unknown): number {
    this.lastObject = object;
    this.resetHeadByte();
    return PRIMITIVE_OBJECT_COMPLETE;
  }

  private objectCompleteString(str: Uint8Array, textflag: boolean): number {
    this.lastString = str;
    return this.objectComplete(textflag ? utf8.decode(str) : str);
  }

  private stackPushTag(type: number, count: number, object: unknown, tag: number | bigint): number {
    this.resetHeadByte();

    if (MSGPACK_UNPACKER_STACK_CAPACITY - this.stack.length <= 0) {
      return PRIMITIVE_STACK_TOO_DEEP;
    }

    this.stack.push({ count, type, object, key: null, tag });
    return PRIMITIVE_CONTAINER_START;
  }

  private stackPush(type: number, count: number, object: unknown): number {
    return this.stackPushTag(type, count, object, 0);
  }

  private stackPop(): number {
    this.stack.pop();
    return this.stack.length;
  }

  private isStackEmpty(): boolean {
    return this.stack.length === 0;
  }

  private isReadingMapKey(): boolean {
    const top = this.stack.at(-1);
    return top?.type === STACK_TYPE_MAP_KEY || top?.type === STACK_TYPE_MAP_KEY_INDEF;
  }

  private readRawBodyCont(textflag: boolean): number {
    let length = this.readingRawRemaining;

    if (this.readingRaw == null) {
      this.readingRaw = [];
    }

    do {
      const n = this.buffer.readToString(this.readingRaw, length);
      if (n === 0) {
        return PRIMITIVE_EOF;
      }
      length = typeof length === "bigint" ? rbBigNorm(length - BigInt(n)) : length - n;
      this.readingRawRemaining = length;
    } while (length > 0);

    this.objectCompleteString(concat(this.readingRaw), textflag);
    this.readingRaw = null;
    return PRIMITIVE_OBJECT_COMPLETE;
  }

  private readRawBodyBegin(textflag: boolean): number {
    this.textflag = textflag;

    const length = this.readingRawRemaining;
    if (length <= this.buffer.topReadableSize()) {
      const willFreeze = this.isReadingMapKey();
      const asSymbol = willFreeze && textflag && this.keysAsSymbols;
      const text = textflag && !asSymbol ? this.buffer._readTopAsAscii(Number(length)) : null;
      if (text != null) {
        this.lastString = null;
        this.readingRawRemaining = 0;
        return this.objectComplete(text);
      }
      const string = this.buffer.readTopAsString(Number(length), willFreeze, asSymbol);
      if (asSymbol) {
        this.objectComplete(string);
      } else {
        this.objectCompleteString(string as Uint8Array, textflag);
      }

      this.readingRawRemaining = 0;
      return PRIMITIVE_OBJECT_COMPLETE;
    }

    return this.readRawBodyCont(textflag);
  }

  private readVal(ai: number): boolean {
    const n = 1 << (ai & 3);
    const cb = this.buffer.readCastBlock(n);
    if (cb == null) {
      return false;
    }
    switch (n) {
      case 1:
        this.val = cb.getUint8(0);
        break;
      case 2:
        this.val = cb.getUint16(0);
        break;
      case 4:
        this.val = cb.getUint32(0);
        break;
      default:
        this.val = rbBigNorm(cb.getBigUint64(0));
    }
    return true;
  }

  private readPrimitive(): number {
    if (this.readingRawRemaining > 0) {
      return this.readRawBodyCont(this.textflag);
    }

    const ib = this.getHeadByte();
    if (ib < 0) {
      return ib;
    }

    const ai = ib & 0x1f;
    const textflag = ib >> 5 === MT_TEXT;
    this.val = ai;

    switch (Math.max(ib >> 2, (ib >> 5) * 8 + 5)) {
      case MT_UNSIGNED * 8 + 5:
        return this.objectComplete(ai);
      case MT_UNSIGNED * 8 + 6:
        if (!this.readVal(ai)) return PRIMITIVE_EOF;
        return this.objectComplete(this.val);
      case MT_NEGATIVE * 8 + 5:
        return this.objectComplete(~ai);
      case MT_NEGATIVE * 8 + 6:
        if (!this.readVal(ai)) return PRIMITIVE_EOF;
        return this.objectComplete(
          this.val < Number.MAX_SAFE_INTEGER ? -1 - Number(this.val) : ~BigInt(this.val),
        );
      case MT_BYTES * 8 + 6:
      case MT_TEXT * 8 + 6:
      case MT_BYTES * 8 + 5:
      case MT_TEXT * 8 + 5:
        if (ai >= AI_1 && !this.readVal(ai)) return PRIMITIVE_EOF;
        if (this.val === 0) {
          return this.objectCompleteString(new Uint8Array(0), textflag);
        }
        this.readingRawRemaining = this.val;
        return this.readRawBodyBegin(textflag);
      case MT_ARRAY * 8 + 6:
      case MT_ARRAY * 8 + 5:
        if (ai >= AI_1 && !this.readVal(ai)) return PRIMITIVE_EOF;
        if (this.val === 0) {
          return this.objectComplete([]);
        }
        return this.stackPush(STACK_TYPE_ARRAY, Number(this.val), []);
      case MT_MAP * 8 + 6:
      case MT_MAP * 8 + 5:
        if (ai >= AI_1 && !this.readVal(ai)) return PRIMITIVE_EOF;
        if (this.val === 0) {
          return this.objectComplete({});
        }
        return this.stackPush(
          STACK_TYPE_MAP_KEY,
          Number(BigInt.asUintN(64, BigInt(this.val) * 2n)),
          [],
        );
      case MT_TAG * 8 + 6:
      case MT_TAG * 8 + 5:
        if (ai >= AI_1 && !this.readVal(ai)) return PRIMITIVE_EOF;
        return this.stackPushTag(STACK_TYPE_TAG, 1, null, this.val);
      case MT_PRIM * 8 + 5:
        switch (ai) {
          case VAL_NIL:
            return this.objectComplete(null);
          case VAL_FALSE:
            return this.objectComplete(false);
          case VAL_TRUE:
            return this.objectComplete(true);
        }
        return this.objectComplete(new Simple(ai));
      case MT_PRIM * 8 + 6: {
        if (!this.readVal(ai)) return PRIMITIVE_EOF;
        const val = Number(this.val);
        switch (ai) {
          case AI_2: {
            const exp = (val >> 10) & 0x1f;
            const mant = val & 0x3ff;
            let res: number;
            if (exp === 0) res = mant * 2 ** -24;
            else if (exp !== 31) res = (mant + 1024) * 2 ** (exp - 25);
            else {
              if (mant === 0) res = Infinity;
              else {
                castbuf.setUint32(0, ((val & 0x8000) << 16) | 0x7ff00000 | (mant << 10));
                castbuf.setUint32(4, 0);
                return this.objectComplete(castbuf.getFloat64(0));
              }
            }
            return this.objectComplete(rbDbl2num(val & 0x8000 ? -res : res));
          }
          case AI_4: {
            castbuf.setUint32(0, val);
            const f = castbuf.getFloat32(0);
            if (!Number.isNaN(f)) {
              return this.objectComplete(rbDbl2num(f));
            } else {
              const mant = val & 0x7fffff;
              castbuf.setUint32(0, (val & 0x80000000) | 0x7ff00000 | (mant >> 3));
              castbuf.setUint32(4, mant << 29);
              return this.objectComplete(castbuf.getFloat64(0));
            }
          }
          case AI_8:
            castbuf.setBigUint64(0, BigInt(this.val));
            return this.objectComplete(rbDbl2num(castbuf.getFloat64(0)));
          default:
            return this.objectComplete(new Simple(val));
        }
      }
      case MT_BYTES * 8 + 7:
      case MT_TEXT * 8 + 7:
        if (ai === AI_INDEF) return this.stackPush(STACK_TYPE_STRING_INDEF, textflag ? 1 : 0, []);
        break;
      case MT_ARRAY * 8 + 7:
        if (ai === AI_INDEF) return this.stackPush(STACK_TYPE_ARRAY_INDEF, 0, []);
        break;
      case MT_MAP * 8 + 7:
        if (ai === AI_INDEF) return this.stackPush(STACK_TYPE_MAP_KEY_INDEF, 0, []);
        break;
      case MT_PRIM * 8 + 7:
        if (ai === AI_INDEF) return PRIMITIVE_BREAK;
        break;
    }
    return PRIMITIVE_INVALID_BYTE;
  }

  private readContainerHeader(ib: number): number {
    const b = this.getHeadByte();
    if (b < 0) {
      return b;
    }

    if (ib <= b && b < ib + AI_1) {
      this.val = b & 0x1f;
    } else if ((b & ~0x3) === ib + AI_1) {
      if (!this.readVal(b)) {
        return PRIMITIVE_EOF;
      }
    } else {
      return PRIMITIVE_UNEXPECTED_TYPE;
    }

    this.resetHeadByte();
    return 0;
  }

  private processTag(tag: number | bigint, v: unknown): unknown {
    switch (tag) {
      case TAG_TIME_EPOCH:
        return Time.at(v);
      case TAG_RE:
        if (!this.reconstructRegexp) break;
        return v instanceof RegExp ? v : rbRegInitStr(v as string | Uint8Array);
      case TAG_URI:
        if (!this.reconstructUri) break;
        return URI.parse(v as string | Uint8Array);
      case TAG_BIGNUM_NEG:
      case TAG_BIGNUM: {
        if (!(v instanceof Uint8Array)) break;
        const res = rbIntegerUnpack(v);
        return rbBigNorm(tag === TAG_BIGNUM ? res : ~res);
      }
    }
    return new Tagged(tag, v);
  }

  private unpackerRead(targetStackDepth: number): number {
    read: while (true) {
      let r = this.readPrimitive();
      if (r < 0) {
        return r;
      }
      if (r === PRIMITIVE_CONTAINER_START) {
        continue;
      }

      if (this.isStackEmpty()) {
        if (r === PRIMITIVE_BREAK) {
          return PRIMITIVE_INVALID_BYTE;
        }
        return PRIMITIVE_OBJECT_COMPLETE;
      }

      while (true) {
        const top = this.stack.at(-1)!;
        if (top.type <= STACK_TYPE_MAP_VALUE_INDEF && r === PRIMITIVE_BREAK) {
          return PRIMITIVE_INVALID_BYTE;
        }
        done: {
          complete: {
            switch (top.type) {
              case STACK_TYPE_ARRAY:
                (top.object as unknown[]).push(this.lastObject);
                break;
              case STACK_TYPE_MAP_KEY:
                top.key = this.lastObject;
                top.type = STACK_TYPE_MAP_VALUE;
                break;
              case STACK_TYPE_MAP_VALUE:
                (top.object as [unknown, unknown][]).push([top.key, this.lastObject]);
                top.type = STACK_TYPE_MAP_KEY;
                break;
              case STACK_TYPE_TAG:
                this.objectComplete(this.processTag(top.tag, this.lastObject));
                break done;
              case STACK_TYPE_ARRAY_INDEF:
                if (r === PRIMITIVE_BREAK) break complete;
                (top.object as unknown[]).push(this.lastObject);
                continue read;
              case STACK_TYPE_MAP_KEY_INDEF:
                if (r === PRIMITIVE_BREAK) break complete;
                top.key = this.lastObject;
                top.type = STACK_TYPE_MAP_VALUE_INDEF;
                continue read;
              case STACK_TYPE_MAP_VALUE_INDEF:
                (top.object as [unknown, unknown][]).push([top.key, this.lastObject]);
                top.type = STACK_TYPE_MAP_KEY_INDEF;
                continue read;
              case STACK_TYPE_STRING_INDEF:
                if (r === PRIMITIVE_BREAK) {
                  this.objectCompleteString(concat(top.object as Uint8Array[]), top.count === 1);
                  break done;
                }
                if (
                  typeof this.lastObject !== "string" &&
                  !(this.lastObject instanceof Uint8Array)
                ) {
                  return PRIMITIVE_INVALID_BYTE;
                }
                if ((typeof this.lastObject === "string") !== (top.count === 1)) {
                  return PRIMITIVE_INVALID_BYTE;
                }
                (top.object as Uint8Array[]).push(
                  this.lastString ?? utf8Encoder.encode(this.lastObject as string),
                );
                continue read;
            }
            const count = --top.count;

            if (count !== 0) continue read;
          }
          this.objectComplete(
            top.type === STACK_TYPE_MAP_KEY || top.type === STACK_TYPE_MAP_KEY_INDEF
              ? hashFromPairs(top.object as [unknown, unknown][])
              : top.object,
          );
        }
        if (this.stackPop() <= targetStackDepth) {
          return PRIMITIVE_OBJECT_COMPLETE;
        }
        r = PRIMITIVE_OBJECT_COMPLETE;
      }
    }
  }

  private unpackerSkip(targetStackDepth: number): number {
    skip: while (true) {
      let r = this.readPrimitive();
      if (r < 0) {
        return r;
      }
      if (r === PRIMITIVE_CONTAINER_START) {
        continue;
      }

      if (this.isStackEmpty()) {
        if (r === PRIMITIVE_BREAK) {
          return PRIMITIVE_INVALID_BYTE;
        }
        return PRIMITIVE_OBJECT_COMPLETE;
      }

      while (true) {
        const top = this.stack.at(-1)!;
        if (top.type <= STACK_TYPE_MAP_VALUE_INDEF && r === PRIMITIVE_BREAK) {
          return PRIMITIVE_INVALID_BYTE;
        }
        let object: unknown = null;
        switch (top.type) {
          case STACK_TYPE_ARRAY_INDEF:
            if (r === PRIMITIVE_BREAK) break;
            continue skip;
          case STACK_TYPE_MAP_KEY_INDEF:
            if (r === PRIMITIVE_BREAK) break;
            top.type = STACK_TYPE_MAP_VALUE_INDEF;
            continue skip;
          case STACK_TYPE_MAP_VALUE_INDEF:
            top.type = STACK_TYPE_MAP_KEY_INDEF;
            continue skip;
          case STACK_TYPE_STRING_INDEF:
            if (r === PRIMITIVE_BREAK) {
              object = top.count === 1 ? "" : new Uint8Array(0);
              break;
            }
            if (typeof this.lastObject !== "string" && !(this.lastObject instanceof Uint8Array)) {
              return PRIMITIVE_INVALID_BYTE;
            }
            if ((typeof this.lastObject === "string") !== (top.count === 1)) {
              return PRIMITIVE_INVALID_BYTE;
            }
            continue skip;
          default: {
            const count = --top.count;

            if (count !== 0) continue skip;
          }
        }

        this.objectComplete(object);
        if (this.stackPop() <= targetStackDepth) {
          return PRIMITIVE_OBJECT_COMPLETE;
        }
        r = PRIMITIVE_OBJECT_COMPLETE;
      }
    }
  }
}

CBOR.Unpacker = Unpacker;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Unpacker, null, "CBOR::Unpacker"]]);
