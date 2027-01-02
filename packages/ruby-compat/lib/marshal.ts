import { ArgumentError } from "./argument-error.js";
import { Encoding } from "./encoding.js";
import { Exception } from "./exception.js";
import { Hash } from "./hash.js";
import { extend, prepend, rbDefineAllocFunc, rbGetAllocFunc, rbObjIsKindOf } from "./include.js";
import { Range, rangeDumper, rangeLoader } from "./range.js";

import { warn } from "./kernel-warn.js";
import { rbBigNorm, rbDbl2num, rbFloatTypeP, rbIntegerTypeP } from "./numeric.js";
import { Rational, nuratDumper, nuratLoader } from "./rational.js";
import {
  FL_SINGLETON,
  T_ICLASS,
  rbFSend,
  rbInspect,
  rbModName,
  rbModSingletonP,
  rbModToS,
  rbObjAsString,
  rbObjClass,
  rbObjClassname,
  rbObjInstanceVariables,
  rbObjIvarDefined,
  rbObjIvarGet,
  rbObjIvarSet,
  RObject,
  rbIvarForeach,
  rbIvarIsPlainObject,
  rbIvarSet,
  rbObjRespondTo,
  rbObjSingletonClass,
  rtest,
  rbCClass,
  rbCModule,
} from "./object.js";
import { RuntimeError } from "./runtime-error.js";
import { Set } from "./set.js";
import { forceEncoding, isValidEncoding } from "./string/force-encoding.js";
import { rbCheckStringType, stringValue } from "./string/support.js";
import { type StructInstance, isStruct, rbStructInitialize, rstructGet } from "./struct.js";
import { temporalTag } from "./temporal-tag.js";
import { TypeError } from "./type-error.js";
import { constGet, rbPathToClass } from "./variable.js";
import { verbose } from "./verbose.js";

const extendedKeys = Symbol.for("@blazetrails/ruby-compat:extendedKeys");
const includedModulesKey = Symbol.for("@blazetrails/ruby-compat:includedModules");

const MARSHAL_MAJOR = 4;
const MARSHAL_MINOR = 8;

const TYPE_NIL = 0x30;
const TYPE_TRUE = 0x54;
const TYPE_FALSE = 0x46;
const TYPE_FIXNUM = 0x69;

const TYPE_UCLASS = 0x43;
const TYPE_STRUCT = 0x53;
const TYPE_OBJECT = 0x6f;
const TYPE_EXTENDED = 0x65;
const TYPE_USERDEF = 0x75;
const TYPE_USRMARSHAL = 0x55;
const TYPE_FLOAT = 0x66;
const TYPE_BIGNUM = 0x6c;
const TYPE_STRING = 0x22;
const TYPE_ARRAY = 0x5b;
const TYPE_HASH = 0x7b;
const TYPE_HASH_DEF = 0x7d;
const TYPE_CLASS = 0x63;
const TYPE_MODULE = 0x6d;

const TYPE_SYMBOL = 0x3a;
const TYPE_SYMLINK = 0x3b;

const TYPE_IVAR = 0x49;
const TYPE_LINK = 0x40;

const FIXNUM_MAX = 2n ** 62n - 1n;
const FIXNUM_MIN = -(2n ** 62n);

/** The `arg->data` key of `-0.0`, a heap Float apart from the flonum `0.0` (`vendor/ruby/v3.3.11/marshal.c:896`). */
const NEGATIVE_ZERO = Symbol("-0.0");

type AnyClass = abstract new (...args: never) => unknown;
type Encname = boolean | string | null;
type AllocFunc = NonNullable<ReturnType<typeof rbGetAllocFunc>>;

/** `marshal_compat_t` (`vendor/ruby/v3.3.11/marshal.c:120`). */
interface MarshalCompat {
  newclass: AnyClass;
  oldclass: AnyClass;
  dumper(obj: object): object;
  loader(obj: object, v: unknown): unknown;
}

/** `compat_allocator_tbl` (`vendor/ruby/v3.3.11/marshal.c:127`). */
const compatAllocatorTbl = new Map<AllocFunc, MarshalCompat>();

/**
 * `rb_marshal_define_compat` (`vendor/ruby/v3.3.11/marshal.c:151`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbMarshalDefineCompat<N extends object, O extends object>(
  newclass: abstract new (...args: never) => N,
  oldclass: abstract new (...args: never) => O,
  dumper: (obj: N) => object,
  loader: (obj: N, v: O) => unknown,
): void {
  const allocator = rbGetAllocFunc(newclass);

  if (!allocator) {
    throw new TypeError("no allocator");
  }

  const compat: MarshalCompat = { newclass, oldclass, dumper, loader };

  compatAllocatorTbl.set(allocator, compat);
}

/** `struct dump_arg` (`vendor/ruby/v3.3.11/marshal.c:171`). */
interface DumpArg {
  str: number[];
  symbols: Map<string, number>;
  data: Map<unknown, number>;
  numEntries: number;
  compatTbl: Map<object, object> | null;
  /** `rb_init_identtable` (`vendor/ruby/v3.3.11/marshal.c:944`). */
  userdefs: globalThis.Set<object> | null;
  /** @noRailsEquivalent PERMANENT */
  markPlainObjects: boolean;
}

/** `struct load_arg` (`vendor/ruby/v3.3.11/marshal.c:1267`). */
interface LoadArg {
  src: string;
  offset: number;
  symbols: string[];
  data: Map<number, unknown>;
  compatTbl: Map<object, object> | null;
  links: Set<number>;
}

/** `RB_TYPE_P(obj, T_OBJECT)` (`vendor/ruby/v3.3.11/include/ruby/internal/value_type.h:96`). */
function tObjectP(obj: unknown): obj is Set<unknown> | Record<string, unknown> {
  return (
    obj instanceof Set ||
    obj instanceof Exception ||
    (Object.prototype.toString.call(obj) === "[object Object]" && rbObjClass(obj) !== Hash)
  );
}

/** `must_not_be_anonymous` (`vendor/ruby/v3.3.11/marshal.c:256`). */
function mustNotBeAnonymous(type: string, path: string): string {
  if (path[0] === "#") {
    throw new TypeError(`can't dump anonymous ${type} ${path}`);
  }
  return path;
}

/**
 * `class2path` (`vendor/ruby/v3.3.11/marshal.c:273`). Every caller hands it
 * a class that is not a singleton, which `rb_class_real` answers unchanged.
 */
function class2path(klass: AnyClass | object): string {
  const path = rbModName(klass) ?? rbModToS(klass as AnyClass);

  mustNotBeAnonymous(typeof klass === "function" ? "class" : "module", path);
  if (rbPathToClass(path) !== klass) {
    throw new TypeError(`${path} can't be referred to`);
  }
  return path;
}

/** `w_nbyte` (`vendor/ruby/v3.3.11/marshal.c:290`). */
function wNbyte(s: ArrayLike<number>, n: number, arg: DumpArg): void {
  for (let i = 0; i < n; i++) arg.str.push(s[i]);
}

/** `w_byte` (`vendor/ruby/v3.3.11/marshal.c:301`). */
function wByte(c: number, arg: DumpArg): void {
  wNbyte([c & 0xff], 1, arg);
}

/** `w_bytes` (`vendor/ruby/v3.3.11/marshal.c:307`). */
function wBytes(s: ArrayLike<number>, n: number, arg: DumpArg): void {
  wLong(n, arg);
  wNbyte(s, n, arg);
}

/** `w_cstr` (`vendor/ruby/v3.3.11/marshal.c:313`). */
function wCstr(s: string, arg: DumpArg): void {
  const bytes = new TextEncoder().encode(s);
  wBytes(bytes, bytes.length, arg);
}

/** `w_short` (`vendor/ruby/v3.3.11/marshal.c:316`). */
function wShort(x: number, arg: DumpArg): void {
  wByte((x >> 0) & 0xff, arg);
  wByte((x >> 8) & 0xff, arg);
}

/** `w_long` (`vendor/ruby/v3.3.11/marshal.c:323`). */
function wLong(x: number, arg: DumpArg): void {
  const buf: number[] = [];
  const i = rubyMarshalWriteLong(x, buf);
  if (i < 0) {
    throw new TypeError("long too big to dump");
  }
  wNbyte(buf, i, arg);
}

/** `ruby_marshal_write_long` (`vendor/ruby/v3.3.11/marshal.c:334`). */
function rubyMarshalWriteLong(x: number, buf: number[]): number {
  let i: number;

  if (x < -0x80000000 || x > 0x7fffffff) {
    return -1;
  }

  if (x === 0) {
    buf[0] = 0;
    return 1;
  }
  if (0 < x && x < 123) {
    buf[0] = x + 5;
    return 1;
  }
  if (-124 < x && x < 0) {
    buf[0] = (x - 5) & 0xff;
    return 1;
  }
  for (i = 1; i < 5; i++) {
    buf[i] = x & 0xff;
    x = x >> 8;
    if (x === 0) {
      buf[0] = i;
      break;
    }
    if (x === -1) {
      buf[0] = -i & 0xff;
      break;
    }
  }
  return i + 1;
}

/** `w_float` (`vendor/ruby/v3.3.11/marshal.c:427`). */
function wFloat(d: number, arg: DumpArg): void {
  if (d === Infinity || d === -Infinity) {
    if (d < 0) wCstr("-inf", arg);
    else wCstr("inf", arg);
  } else if (Number.isNaN(d)) {
    wCstr("nan", arg);
  } else if (d === 0.0) {
    if (Object.is(d, -0)) wCstr("-0", arg);
    else wCstr("0", arg);
  } else {
    let buf = "";
    const [mant, exp] = Math.abs(d).toExponential().split("e");
    const p = mant.replace(".", "");
    const decpt = Number(exp) + 1;
    const digs = p.length;
    if (d < 0) buf += "-";
    if (decpt < -3 || decpt > digs) {
      buf += p[0];
      if (digs - 1 > 0) buf += ".";
      buf += p.slice(1);
      buf += `e${decpt - 1}`;
    } else if (decpt > 0) {
      buf += p.slice(0, decpt);
      if (digs - decpt > 0) {
        buf += ".";
        buf += p.slice(decpt);
      }
    } else {
      buf += "0";
      buf += ".";
      if (decpt) {
        buf += "0".repeat(-decpt);
      }
      buf += p;
    }
    wCstr(buf, arg);
  }
}

/** `is_ascii_string` (`vendor/ruby/v3.3.11/marshal.c:484`, `rb_enc_str_asciionly_p`). */
function isAsciiString(str: string): boolean {
  for (let i = 0; i < str.length; i++) {
    if (str.charCodeAt(i) > 0x7f) return false;
  }
  return true;
}

/** `w_encivar` (`vendor/ruby/v3.3.11/marshal.c:480`). */
function wEncivar(str: string, arg: DumpArg): Encname {
  const encname = encodingName(str);
  if (encname === null || isAsciiString(str)) {
    return null;
  }
  wByte(TYPE_IVAR, arg);
  return encname;
}

/** `w_encname` (`vendor/ruby/v3.3.11/marshal.c:492`). */
function wEncname(encname: Encname, arg: DumpArg): void {
  if (encname !== null) {
    wLong(1, arg);
    wEncoding(encname, arg, 1);
  }
}

/** `w_symbol` (`vendor/ruby/v3.3.11/marshal.c:504`). */
function wSymbol(sym: string, arg: DumpArg): void {
  const num = arg.symbols.get(sym);

  if (num !== undefined) {
    wByte(TYPE_SYMLINK, arg);
    wLong(num, arg);
  } else {
    const encname = wEncivar(sym, arg);
    wByte(TYPE_SYMBOL, arg);
    wCstr(sym, arg);
    arg.symbols.set(sym, arg.symbols.size);
    wEncname(encname, arg);
  }
}

/** `w_unique` (`vendor/ruby/v3.3.11/marshal.c:528`). */
function wUnique(s: string, arg: DumpArg): void {
  mustNotBeAnonymous("class", s);
  wSymbol(s, arg);
}

/** `hash_each` (`vendor/ruby/v3.3.11/marshal.c:537`). */
function hashEach(key: unknown, value: unknown, arg: DumpArg, limit: number): void {
  wObject(key, arg, limit);
  wObject(value, arg, limit);
}

/**
 * `check_userdump_arg` (`vendor/ruby/v3.3.11/marshal.c:198`), under
 * `dump_funcall` (`marshal.c:210`). `check_dump_arg` (`marshal.c:188`) guards
 * a `dump_arg` a re-entered `Marshal.dump` freed, which a JS object never is.
 */
function dumpFuncall(obj: object, sym: string, name: string, ...args: unknown[]): unknown {
  const ret = rbFSend(obj, sym, ...args);
  const klass = Object.getPrototypeOf(obj) as object | null;
  if (ret !== null && typeof ret === "object" && Object.getPrototypeOf(ret) === klass) {
    throw new RuntimeError(`${rbModToS(rbObjClass(obj))}#${name} returned same class instance`);
  }
  return ret;
}

/**
 * `SINGLETON_DUMP_UNABLE_P` (`vendor/ruby/v3.3.11/marshal.c:545`): `klass` is
 * the singleton class's method table, its prototype, whose `constructor` seat
 * `rbObjSingletonClass` writes is not a method, nor is any Symbol-keyed seat
 * (`FL_SINGLETON`, the modules an `extend` tracks there).
 */
function singletonDumpUnableP(klass: object): boolean {
  return (
    Object.getOwnPropertyNames(klass).some((mid) => mid !== "constructor") ||
    Object.keys((klass as Record<symbol, object>)[FL_SINGLETON]).length > 0
  );
}

/**
 * `w_extended` (`vendor/ruby/v3.3.11/marshal.c:550`), over the prototype
 * chain `CLASS_OF(obj)` heads. Nothing is prepended to a singleton class, so
 * `RCLASS_ORIGIN` is the class itself: the `origin != klass` half of the
 * singleton check and the `RICLASS_IS_ORIGIN` guard (`marshal.c:561-562`) have
 * no iclass to meet. `rb_class_name` answers an anonymous module's temporary
 * path, which `w_unique` refuses (`must_not_be_anonymous`, `marshal.c:530`).
 * A plain-object module `extend` copied onto `obj` is recorded on `obj`
 * itself, and stands for the iclass `extend` puts beneath the singleton class.
 */
function wExtended(obj: object, arg: DumpArg, check: boolean): void {
  let klass = Object.getPrototypeOf(obj) as object | null;
  if (check && klass !== null && Object.hasOwn(klass, FL_SINGLETON)) {
    if (singletonDumpUnableP(klass)) {
      throw new TypeError("singleton can't be dumped");
    }
    klass = Object.getPrototypeOf(klass) as object | null;
  }
  if (Object.hasOwn(obj, extendedKeys) && Object.hasOwn(obj, includedModulesKey)) {
    for (const m of [...(obj as Record<symbol, Set<object>>)[includedModulesKey]].reverse()) {
      wByte(TYPE_EXTENDED, arg);
      wUnique(rbModName(m) ?? rbModToS(m as AnyClass), arg);
    }
  }
  while (klass !== null && Object.hasOwn(klass, T_ICLASS)) {
    const m = (klass as Record<symbol, AnyClass | object>)[T_ICLASS];
    const path = rbModName(m) ?? rbModToS(m as AnyClass);
    wByte(TYPE_EXTENDED, arg);
    wUnique(path, arg);
    klass = Object.getPrototypeOf(klass) as object | null;
  }
}

/**
 * `w_class` (`vendor/ruby/v3.3.11/marshal.c:572`). `obj.constructor` is
 * `rb_class_real(CLASS_OF(obj))`: a singleton class's prototype keeps the
 * real class there. A Temporal value has no class of its own: it is the seat
 * of a core class ({@link rbObjClass}), and the class its path names is the
 * constant seated there, which reopens it (`class Date extends rbCDate`).
 *
 * @inventedArm if — PERMANENT
 */
function wClass(type: number, obj: object, arg: DumpArg, check: boolean): void {
  const realObj = arg.compatTbl?.get(obj);
  if (realObj !== undefined) {
    obj = realObj;
  }
  let klass = (Object.getPrototypeOf(obj) as object).constructor as AnyClass;
  if (temporalTag(obj) !== null) {
    klass = constGet(Object, rbModToS(rbObjClass(obj))) as AnyClass;
  }
  wExtended(obj, arg, check);
  wByte(type, arg);
  const path = class2path(klass);
  wUnique(path, arg);
}

/** `w_uclass` (`vendor/ruby/v3.3.11/marshal.c:590`). */
function wUclass(obj: object, sup: AnyClass, arg: DumpArg): void {
  const klass = (Object.getPrototypeOf(obj) as object | null)?.constructor as AnyClass | undefined;

  wExtended(obj, arg, true);
  if (klass !== undefined && klass !== sup) {
    wByte(TYPE_UCLASS, arg);
    wUnique(class2path(klass), arg);
  }
}

/** `encoding_name` (`vendor/ruby/v3.3.11/marshal.c:661`). */
function encodingName(obj: unknown): Encname {
  if (typeof obj === "string") {
    return true;
  } else {
    return null;
  }
}

/** `w_encoding` (`vendor/ruby/v3.3.11/marshal.c:694`). */
function wEncoding(encname: Encname, arg: DumpArg, limit: number): number {
  if (limit >= 0) ++limit;
  switch (encname) {
    case false:
    case true:
      wSymbol("E", arg);
      wObject(encname, arg, limit);
      return 1;
    case null:
      return 0;
  }
  wSymbol("encoding", arg);
  wObject(encname, arg, limit);
  return 1;
}

/** @noRailsEquivalent PERMANENT */
const PLAIN_OBJECT_IVAR = "@__trails_object";

/**
 * `has_ivars` (`vendor/ruby/v3.3.11/marshal.c:713`). Only a boxed `String` (the
 * ASCII-8BIT String a `_dump` answers) holds ivars, as its own non-index properties.
 *
 * @inventedArm if — PERMANENT
 */
function hasIvars(obj: unknown, encname: Encname, arg: DumpArg): number {
  let num = encname !== null ? 1 : 0;
  if (obj instanceof String) num += Object.keys(obj).length - obj.length;
  else if (arg.markPlainObjects && !(obj instanceof Map) && rbObjIsKindOf(obj, Hash)) num += 1;
  return num;
}

/**
 * `w_ivar_each` (`vendor/ruby/v3.3.11/marshal.c:736`) over `w_obj_each` (`marshal.c:629`).
 *
 * @inventedArm if — PERMANENT
 */
function wIvarEach(obj: object, num: number, arg: DumpArg, limit: number): void {
  if (!num) return;
  if (obj instanceof String) {
    for (const id of Object.keys(obj).slice(obj.length)) {
      wSymbol(id, arg);
      wObject((obj as unknown as Record<string, unknown>)[id], arg, limit);
    }
    return;
  }
  if (arg.markPlainObjects && !(obj instanceof Map) && rbObjIsKindOf(obj, Hash)) {
    wSymbol(PLAIN_OBJECT_IVAR, arg);
    wObject(true, arg, limit);
    return;
  }
  rbIvarForeach(obj, (id, value) => {
    wSymbol(id, arg);
    wObject(value, arg, limit);
  });
}

/** `w_ivar` (`vendor/ruby/v3.3.11/marshal.c:763`). */
function wIvar(
  num: number,
  ivobj: object | undefined,
  encname: Encname,
  arg: DumpArg,
  limit: number,
): void {
  wLong(num, arg);
  num -= wEncoding(encname, arg, limit);
  if (ivobj !== undefined && num) {
    wIvarEach(ivobj, num, arg, limit);
  }
}

/** `w_objivar` (`vendor/ruby/v3.3.11/marshal.c:780`). */
function wObjivar(obj: object, arg: DumpArg, limit: number): void {
  let num = 0;
  rbIvarForeach(obj, () => num++);

  wLong(num, arg);
  wIvarEach(obj, num, arg, limit);
}

/** `w_bigfixnum` (`vendor/ruby/v3.3.11/marshal.c:792`). */
function wBigfixnum(obj: bigint, arg: DumpArg): void {
  wByte(TYPE_BIGNUM, arg);

  let num = obj;

  const sign = num < 0n ? 0x2d : 0x2b;
  wByte(sign, arg);

  if (num < 0n) num = -num;

  let slen = 0;
  {
    let slenNum = num;
    while (slenNum) {
      slen++;
      slenNum = slenNum >> 16n;
    }
  }

  wLong(slen, arg);

  for (let i = 0; i < slen; i++) {
    wShort(Number(num & 0xffffn), arg);
    num = num >> 16n;
  }

  arg.numEntries++;
}

/** `w_remember` (`vendor/ruby/v3.3.11/marshal.c:840`). */
function wRemember(obj: unknown, arg: DumpArg): void {
  arg.data.set(obj, arg.numEntries++);
}

/** `w_object` (`vendor/ruby/v3.3.11/marshal.c:846`). */
function wObject(obj: unknown, arg: DumpArg, limit: number): void {
  let hasiv = 0;
  let encname: Encname = null;

  if (limit === 0) {
    throw new ArgumentError("exceed depth limit");
  }

  if (obj === null || obj === undefined) {
    wByte(TYPE_NIL, arg);
  } else if (obj === true) {
    wByte(TYPE_TRUE, arg);
  } else if (obj === false) {
    wByte(TYPE_FALSE, arg);
  } else if (rbIntegerTypeP(obj) && FIXNUM_MIN <= BigInt(obj) && BigInt(obj) <= FIXNUM_MAX) {
    if (-0x40000000 <= obj && obj <= 0x3fffffff) {
      wByte(TYPE_FIXNUM, arg);
      wLong(Number(obj), arg);
    } else {
      wBigfixnum(BigInt(obj), arg);
    }
  } else if (typeof obj === "symbol") {
    wSymbol(obj.description!, arg);
  } else {
    if (rbFloatTypeP(obj)) obj = obj.valueOf();
    else if (rbIntegerTypeP(obj)) obj = BigInt(obj);

    const key = Object.is(obj, -0) ? NEGATIVE_ZERO : obj;
    const num = arg.data.get(key);
    if (num !== undefined) {
      wByte(TYPE_LINK, arg);
      wLong(num, arg);
      return;
    }

    if (limit > 0) limit--;

    if (typeof obj === "number") {
      wRemember(key, arg);
      wByte(TYPE_FLOAT, arg);
      wFloat(obj, arg);
      return;
    }

    if (rbObjRespondTo(obj, "marshalDump")) {
      wRemember(obj, arg);

      const v = dumpFuncall(obj as object, "marshalDump", "marshal_dump");
      wClass(TYPE_USRMARSHAL, obj as object, arg, false);
      wObject(v, arg, limit);
      return;
    }
    if (rbObjRespondTo(obj, "_dump")) {
      let ivobj: object | undefined;

      if (arg.userdefs && arg.userdefs.has(obj as object)) {
        throw new RuntimeError("can't dump recursive object using _dump()");
      }
      const v = dumpFuncall(obj as object, "_dump", "_dump", limit);
      if (!(typeof v === "string" || v instanceof String)) {
        throw new TypeError("_dump() must return string");
      }
      hasiv = hasIvars(obj, (encname = encodingName(obj)), arg);
      const encname2 = encodingName(v);
      const hasiv2 = hasIvars(v, encname2, arg);
      if (hasiv2) {
        hasiv = hasiv2;
        ivobj = v as object;
        encname = encname2;
      }
      if (hasiv) wByte(TYPE_IVAR, arg);
      wClass(TYPE_USERDEF, obj as object, arg, false);
      if (typeof v === "string") {
        wCstr(v, arg);
      } else {
        const bytes = Array.from({ length: v.length }, (_, i) => v.charCodeAt(i));
        wBytes(bytes, bytes.length, arg);
      }
      if (hasiv) {
        (arg.userdefs ??= new globalThis.Set()).add(obj as object);
        wIvar(hasiv, ivobj, encname, arg, limit);
        arg.userdefs.delete(obj as object);
      }
      wRemember(obj, arg);
      return;
    }

    wRemember(key, arg);

    if (rbObjClass(obj) === globalThis.Set) obj = new Set(obj as globalThis.Set<unknown>);

    hasiv = hasIvars(obj, (encname = encodingName(obj)), arg);
    {
      const allocator = rbGetAllocFunc(rbObjClass(obj));
      const compat = allocator === undefined ? undefined : compatAllocatorTbl.get(allocator);
      if (compat !== undefined) {
        const realObj = obj as object;
        obj = compat.dumper(realObj);
        if (!arg.compatTbl) {
          arg.compatTbl = new Map();
        }
        arg.compatTbl.set(obj as object, realObj);
        if (obj !== realObj && encname === null) hasiv = 0;
      }
    }
    if (hasiv) wByte(TYPE_IVAR, arg);

    if (typeof obj === "function" && rbObjClass(obj) === rbCClass) {
      if (rbModSingletonP(obj)) {
        throw new TypeError("singleton class can't be dumped");
      }
      {
        const path = class2path(obj);
        const encname = wEncivar(path, arg);
        wByte(TYPE_CLASS, arg);
        wCstr(path, arg);
        wEncname(encname, arg);
      }
    } else if (rbObjClass(obj) === rbCModule) {
      const path = class2path(obj as object);
      const encname = wEncivar(path, arg);
      wByte(TYPE_MODULE, arg);
      wCstr(path, arg);
      wEncname(encname, arg);
    } else if (typeof obj === "bigint") {
      wByte(TYPE_BIGNUM, arg);
      {
        const sign = obj >= 0n ? 0x2b : 0x2d;
        const d: number[] = [];

        for (let num = obj < 0n ? -obj : obj; num; num = num >> 16n) {
          d.push(Number(num & 0xffffn));
        }

        wByte(sign, arg);
        wLong(d.length, arg);
        for (let j = 0; j < d.length; j++) {
          wShort(d[j], arg);
        }
      }
    } else if (typeof obj === "string") {
      wByte(TYPE_STRING, arg);
      wCstr(obj, arg);
    } else if (obj instanceof Uint8Array) {
      wByte(TYPE_STRING, arg);
      wBytes(obj, obj.length, arg);
    } else if (Array.isArray(obj)) {
      wUclass(obj, Array, arg);
      wByte(TYPE_ARRAY, arg);
      {
        const len = obj.length;

        wLong(len, arg);
        for (let i = 0; i < obj.length; i++) {
          wObject(obj[i], arg, limit);
          if (len !== obj.length) {
            throw new RuntimeError("array modified during dump");
          }
        }
      }
    } else if (obj instanceof Map || rbObjIsKindOf(obj, Hash)) {
      wUclass(obj as object, obj instanceof Hash ? Hash : obj instanceof Map ? Map : Object, arg);
      if (obj instanceof Hash && obj.isCompareByIdentity()) {
        wByte(TYPE_UCLASS, arg);
        wSymbol("Hash", arg);
      }
      const ifnone = obj instanceof Hash ? (obj.defaultProc() ?? obj.default()) : undefined;
      if (ifnone == null) {
        wByte(TYPE_HASH, arg);
      } else if (obj instanceof Hash && obj.defaultProc() !== undefined) {
        throw new TypeError("can't dump hash with default proc");
      } else {
        wByte(TYPE_HASH_DEF, arg);
      }
      const pairs = obj instanceof Map ? [...obj] : Object.entries(obj as object);
      wLong(pairs.length, arg);
      for (const [key, value] of pairs) hashEach(key, value, arg, limit);
      if (ifnone != null) {
        wObject(ifnone, arg, limit);
      }
    } else if (isStruct(obj)) {
      wClass(TYPE_STRUCT, obj, arg, true);
      {
        const mem = obj.members();
        const len = mem.length;

        wLong(len, arg);
        for (let i = 0; i < len; i++) {
          wSymbol(mem[i], arg);
          wObject(rstructGet(obj, i), arg, limit);
        }
      }
    } else if (tObjectP(obj)) {
      wClass(TYPE_OBJECT, obj, arg, true);
      wObjivar(obj, arg, limit);
    } else {
      throw new TypeError(`no _dump_data is defined for class ${rbObjClassname(obj)}`);
    }
  }
  if (hasiv) {
    wIvar(
      hasiv,
      arg.markPlainObjects && !(obj instanceof Map) && rbObjIsKindOf(obj, Hash)
        ? (obj as object)
        : undefined,
      encname,
      arg,
      limit,
    );
  }
}

/** `rb_marshal_dump_limited` (`vendor/ruby/v3.3.11/marshal.c:1228`). */
function rbMarshalDumpLimited(obj: unknown, limit: number, markPlainObjects: boolean): Uint8Array {
  const arg: DumpArg = {
    str: [],
    symbols: new Map(),
    data: new Map(),
    numEntries: 0,
    compatTbl: null,
    userdefs: null,
    markPlainObjects,
  };

  wByte(MARSHAL_MAJOR, arg);
  wByte(MARSHAL_MINOR, arg);

  wObject(obj, arg, limit);

  return Uint8Array.from(arg.str);
}

/** `too_short` (`vendor/ruby/v3.3.11/marshal.c:1337`). */
function tooShort(): never {
  throw new ArgumentError("marshal data too short");
}

/** `r_prepare` (`vendor/ruby/v3.3.11/marshal.c:1343`); `undefined` is `Qundef`. */
function rPrepare(arg: LoadArg): number {
  const idx = arg.data.size;

  arg.data.set(idx, undefined);
  return idx;
}

/** `r_byte` (`vendor/ruby/v3.3.11/marshal.c:1370`), the String-source arm. */
function rByte(arg: LoadArg): number {
  let c: number;

  if (arg.src.length > arg.offset) {
    c = arg.src.charCodeAt(arg.offset++) & 0xff;
  } else {
    tooShort();
  }
  return c;
}

/** `long_toobig` (`vendor/ruby/v3.3.11/marshal.c:1398`). */
function longToobig(size: number): never {
  throw new TypeError(`long too big for this architecture (size 8, given ${size})`);
}

/**
 * `r_long` (`vendor/ruby/v3.3.11/marshal.c:1405`). JS's bitwise operators are
 * 32-bit, so the bytes are summed; the negative arm's mask-and-or over `-1` is
 * the same value less `256 ** c`. `w_long` writes four bytes at most; a wider
 * payload is exact up to `2 ** 53`, where a C `long` is to `2 ** 63`.
 */
function rLong(arg: LoadArg): number {
  let x: number;
  let c = (rByte(arg) << 24) >> 24;

  if (c === 0) return 0;
  if (c > 0) {
    if (4 < c && c < 128) {
      return c - 5;
    }
    if (c > 8) longToobig(c);
    x = 0;
    for (let i = 0; i < c; i++) {
      x += rByte(arg) * 256 ** i;
    }
  } else {
    if (-129 < c && c < -4) {
      return c + 5;
    }
    c = -c;
    if (c > 8) longToobig(c);
    x = -(256 ** c);
    for (let i = 0; i < c; i++) {
      x += rByte(arg) * 256 ** i;
    }
  }
  return x;
}

/** `r_bytes` (`vendor/ruby/v3.3.11/marshal.c:1507`). */
function rBytes(arg: LoadArg): string {
  return rBytes0(rLong(arg), arg);
}

/** `r_bytes0` (`vendor/ruby/v3.3.11/marshal.c:1510`), the String-source arm: an ASCII-8BIT String. */
function rBytes0(len: number, arg: LoadArg): string {
  let str: string;

  if (len === 0) return "";
  if (arg.src.length - arg.offset >= len) {
    str = arg.src.slice(arg.offset, arg.offset + len);
    arg.offset += len;
  } else {
    tooShort();
  }
  return str;
}

/**
 * `sym2encidx` (`vendor/ruby/v3.3.11/marshal.c:1543`); `null` is its `-1`, which
 * `rb_enc_find_index` also answers for a name that is not registered. Like
 * `Encoding.find`, it resolves the `external` and `locale` aliases.
 */
function sym2encidx(sym: string, val: unknown): Encoding | null {
  if (!isAsciiString(sym)) return null;
  if (sym.length <= 0) return null;
  if (sym === "encoding") {
    const name = stringValue(val);
    if (name.includes("\0")) throw new ArgumentError("string contains null byte");
    try {
      return Encoding.find(name);
    } catch (e) {
      if (!(e instanceof ArgumentError)) throw e;
      return null;
    }
  }
  if (sym === "E") {
    if (val === false) return Encoding.US_ASCII;
    else if (val === true) return Encoding.UTF_8;
  }
  return null;
}

/** `r_symlink` (`vendor/ruby/v3.3.11/marshal.c:1580`). */
function rSymlink(arg: LoadArg): string {
  const num = rLong(arg);
  const sym = arg.symbols[num];

  if (sym === undefined) {
    throw new ArgumentError("bad symbol");
  }
  return sym;
}

/**
 * `r_symreal` (`vendor/ruby/v3.3.11/marshal.c:1592`). Its US-ASCII tag for an
 * ascii-only symbol (`marshal.c:1598`) has no JS string to sit on.
 */
function rSymreal(arg: LoadArg, ivar: boolean): string {
  let s = rBytes(arg);
  let idx: Encoding | null = null;
  const n = arg.symbols.length;

  arg.symbols[n] = s;
  if (ivar) {
    let num = rLong(arg);
    while (num-- > 0) {
      const sym = rSymbol(arg);
      idx = sym2encidx(sym, rObject(arg));
    }
  }
  if (idx !== null && idx !== Encoding.ASCII_8BIT) {
    if (!isValidEncoding(s, idx)) {
      throw new ArgumentError(`invalid byte sequence in ${idx.name}: ${rbInspect(s)}`);
    }
    arg.symbols[n] = s = forceEncoding(s, idx);
  }

  return s;
}

/** `r_symbol` (`vendor/ruby/v3.3.11/marshal.c:1620`). */
function rSymbol(arg: LoadArg): string {
  let type: number;
  let ivar = false;

  for (;;) {
    switch ((type = rByte(arg))) {
      default:
        throw new ArgumentError(`dump format error for symbol(0x${type.toString(16)})`);
      case TYPE_IVAR:
        ivar = true;
        continue;
      case TYPE_SYMBOL:
        return rSymreal(arg, ivar);
      case TYPE_SYMLINK:
        if (ivar) {
          throw new ArgumentError("dump format error (symlink with encoding)");
        }
        return rSymlink(arg);
    }
  }
}

/** `r_unique` (`vendor/ruby/v3.3.11/marshal.c:1642`). */
function rUnique(arg: LoadArg): string {
  return rSymbol(arg);
}

/** `r_string` (`vendor/ruby/v3.3.11/marshal.c:1648`). */
function rString(arg: LoadArg): string {
  return rBytes(arg);
}

/** `r_entry0` (`vendor/ruby/v3.3.11/marshal.c:1654`). */
function rEntry0<T>(v: T, num: number, arg: LoadArg): T {
  let realObj: unknown = v;
  if (arg.compatTbl) {
    realObj = arg.compatTbl.get(v as object) ?? v;
  }
  arg.data.set(num, realObj);
  return v;
}

/** `r_fixup_compat` (`vendor/ruby/v3.3.11/marshal.c:1667`). */
function rFixupCompat(v: unknown, arg: LoadArg): unknown {
  const realObj = arg.compatTbl?.get(v as object);
  if (realObj !== undefined) {
    arg.compatTbl!.delete(v as object);
    const allocator = rbGetAllocFunc(rbObjClass(realObj));
    const compat = allocator === undefined ? undefined : compatAllocatorTbl.get(allocator);
    if (compat !== undefined) {
      compat.loader(realObj, v);
    }
    v = realObj;
  }
  return v;
}

/**
 * `r_leave` (`vendor/ruby/v3.3.11/marshal.c:1693`). `arg->partial_objects`,
 * `arg->freeze` and `r_post_proc` serve `Marshal.load`'s `proc` and `freeze:`,
 * which are not ported.
 */
function rLeave(v: unknown, arg: LoadArg): unknown {
  v = rFixupCompat(v, arg);
  return v;
}

/** `r_entry` (`vendor/ruby/v3.3.11/marshal.c:1331`). */
function rEntry<T>(v: T, arg: LoadArg): T {
  return rEntry0(v, arg.data.size, arg);
}

/**
 * `r_ivar_encoding` (`vendor/ruby/v3.3.11/marshal.c:1734`). `rb_enc_associate_index`
 * retags a Ruby String in place; a JS string is immutable, so the re-read
 * string is answered, and `undefined` is the C `FALSE`.
 */
function rIvarEncoding(
  obj: unknown,
  arg: LoadArg,
  sym: string,
  val: unknown,
): string | Uint8Array | undefined {
  const idx = sym2encidx(sym, val);
  if (idx !== null) {
    if (obj instanceof Uint8Array) {
      let str = "";
      for (const byte of obj) str += String.fromCharCode(byte);
      return forceEncoding(str, idx);
    } else if (typeof obj === "string") {
      return forceEncoding(obj, idx);
    } else if (obj instanceof String) {
      return new String(forceEncoding(obj.valueOf(), idx)) as unknown as string;
    } else {
      throw new ArgumentError(`${rbObjAsString(obj)} is not enc_capable`);
    }
  }
  return undefined;
}

/**
 * `r_encname` (`vendor/ruby/v3.3.11/marshal.c:1750`). `obj` holds the String
 * `rb_enc_associate_index` retags in place, and is left holding the re-read one.
 */
function rEncname(obj: { value: string | Uint8Array }, arg: LoadArg): number {
  let len = rLong(arg);
  if (len > 0) {
    const sym = rSymbol(arg);
    const val = rObject(arg);
    const str = rIvarEncoding(obj.value, arg, sym, val);
    if (str !== undefined) obj.value = str;
    len -= str !== undefined ? 1 : 0;
  }
  return len;
}

/**
 * `r_ivar` (`vendor/ruby/v3.3.11/marshal.c:1762`), answering `obj` as
 * {@link rIvarEncoding} left it. `rb_hash_ruby2_keywords` flags a Hash as
 * keyword arguments, which a JS call has no slot for.
 *
 * @inventedArm if — PERMANENT
 */
function rIvar(
  obj: unknown,
  hasEncoding: { value: boolean } | null,
  arg: LoadArg,
  idx = -1,
): unknown {
  let len = rLong(arg);
  if (len > 0) {
    do {
      const sym = rSymbol(arg);
      const val = rObject(arg);
      const str = rIvarEncoding(obj, arg, sym, val);
      if (str !== undefined) {
        if (hasEncoding) hasEncoding.value = true;
        obj = str;
      } else if (sym === "K") {
        if (!(obj instanceof Map)) {
          throw new ArgumentError(
            `ruby2_keywords flag is given but ${rbObjAsString(obj)} is not a Hash`,
          );
        }
      } else if (sym === PLAIN_OBJECT_IVAR && obj instanceof Hash) {
        if (!arg.links.has(idx) && [...obj.keys()].every((key) => typeof key === "string")) {
          obj = Object.fromEntries(obj);
        }
      } else if (obj instanceof String) {
        (obj as unknown as Record<string, unknown>)[sym] = val;
      } else {
        const plain = (v: unknown): unknown => {
          if (Array.isArray(v)) return v.map(plain);
          if (!(v instanceof Hash) || [...v.keys()].some((k) => typeof k !== "string")) return v;
          return Object.fromEntries([...v].map(([k, value]) => [k, plain(value)]));
        };
        rbIvarSet(obj as object, sym, rbIvarIsPlainObject(obj as object, sym) ? plain(val) : val);
      }
    } while (--len > 0);
  }
  return obj;
}

/**
 * `r_copy_ivar` (`vendor/ruby/v3.3.11/marshal.c:1727`), over `copy_ivar_i`
 * (`marshal.c:1716`). Only a `T_OBJECT` carries ivars here: a JS Array, Hash
 * or String has no ivar table.
 *
 * @inventedArm if — PERMANENT
 */
function rCopyIvar(v: object, data: unknown): object {
  if (tObjectP(data)) {
    for (const vid of rbObjInstanceVariables(data)) {
      if (!rbObjIvarDefined(v, vid)) rbObjIvarSet(v, vid, rbObjIvarGet(data, vid));
    }
  }
  return v;
}

/** `path2class` (`vendor/ruby/v3.3.11/marshal.c:1790`). */
function path2class(path: string): AnyClass {
  const v = rbPathToClass(path);

  if (!(typeof v === "function" && rbObjClass(v) === rbCClass)) {
    throw new ArgumentError(`${path} does not refer to class`);
  }
  return v as AnyClass;
}

/** `must_be_module` (`vendor/ruby/v3.3.11/marshal.c:1803`), under `path2module` (`marshal.c:1800`). */
function mustBeModule(v: unknown, path: string): object {
  if (rbObjClass(v) !== rbCModule) {
    throw new ArgumentError(`${path} does not refer to module`);
  }
  return v as object;
}

/**
 * `rb_obj_alloc` (`vendor/ruby/v3.3.11/object.c:2117`): the class's allocator
 * (`rb_get_alloc_func`), never `initialize`. `rb_class_allocate_instance`
 * (`vendor/ruby/v3.3.11/gc.c:3120`), the allocator of `Object`, is `Object.create`.
 */
function rbObjAlloc(klass: AnyClass): object {
  const allocator = rbGetAllocFunc(klass);
  if (allocator) return allocator(klass);
  return Object.create(klass.prototype as object) as object;
}

/** `obj_alloc_by_klass` (`vendor/ruby/v3.3.11/marshal.c:1812`). */
function objAllocByKlass(
  klass: AnyClass,
  arg: LoadArg,
  oldclass: { value: AnyClass | null } | null,
): object {
  const allocator = rbGetAllocFunc(klass);
  const compat = allocator === undefined ? undefined : compatAllocatorTbl.get(allocator);
  if (compat !== undefined) {
    const realObj = rbObjAlloc(klass);
    const obj = rbObjAlloc(compat.oldclass);
    if (oldclass) oldclass.value = compat.oldclass;

    if (!arg.compatTbl) {
      arg.compatTbl = new Map();
    }
    arg.compatTbl.set(obj, realObj);
    return obj;
  }

  return rbObjAlloc(klass);
}

/** `obj_alloc_by_path` (`vendor/ruby/v3.3.11/marshal.c:1835`). */
function objAllocByPath(path: string, arg: LoadArg): object {
  return objAllocByKlass(path2class(path), arg, null);
}

/** `append_extmod` (`vendor/ruby/v3.3.11/marshal.c:1841`). */
function appendExtmod(obj: object, extmod: object[]): object {
  let i = extmod.length;
  while (i > 0) {
    const m = extmod[--i];
    extend(obj, m);
  }
  return obj;
}

/** `prohibit_ivar` (`vendor/ruby/v3.3.11/marshal.c:1852`). */
function prohibitIvar(type: string, str: string, ivp: { value: boolean } | null): void {
  if (!ivp || !ivp.value) return;
  throw new TypeError(`can't override instance variable of ${type} \`${str}'`);
}

/** `r_object0` (`vendor/ruby/v3.3.11/marshal.c:1861`). */
function rObject0(arg: LoadArg, ivp: { value: boolean } | null, extmod: object[] | null): unknown {
  const type = rByte(arg);
  return rObjectFor(arg, ivp, extmod, type);
}

/**
 * `r_object_for` (`vendor/ruby/v3.3.11/marshal.c:1868`). The loop stands in
 * for `goto type_hash`. `Marshal.load`'s `proc` and `freeze:` are not ported,
 * which leaves `r_leave` (`marshal.c:1693`) its `r_fixup_compat`. `load_mantissa`
 * (`marshal.c:386`) reads the mantissa bytes format 4.8 no longer writes, and
 * `rb_integer_unpack` and `ULONG2NUM` are the BigInt shifts. `TYPE_IVAR`
 * re-enters at its `arg->data` index the String `r_ivar` re-read, where
 * `rb_enc_associate_index` retags a Ruby String in place; a linked String has
 * no entry of its own to re-enter. `TYPE_UCLASS` reaches a String, an Array,
 * a Hash or a Module, and `TYPE(v) != TYPE(tmp)` compares those. The arms
 * {@link wObject} does not write are not read either, and take the `default:`
 * arm.
 *
 * @inventedArm rEntry0 — PERMANENT
 */
function rObjectFor(
  arg: LoadArg,
  ivp: { value: boolean } | null,
  extmod: object[] | null,
  type: number,
): unknown {
  let v: unknown;
  let hashNewWithSize = (): Hash<unknown, unknown> => new Hash();

  for (;;) {
    switch (type) {
      case TYPE_LINK: {
        const id = rLong(arg);
        if (!arg.data.has(id)) {
          throw new ArgumentError("dump format error (unlinked)");
        }
        v = arg.data.get(id);
        arg.links.add(id);
        break;
      }

      case TYPE_IVAR: {
        const ivar = { value: true };
        const idx = arg.data.size;
        v = rObject0(arg, ivar, extmod);
        if (ivar.value) {
          const obj = rIvar(v, null, arg, idx);
          if (obj !== v && arg.data.get(idx) === v) v = rEntry0(obj, idx, arg);
        }
        break;
      }

      case TYPE_EXTENDED: {
        const path = rUnique(arg);
        let m = rbPathToClass(path);
        if (extmod === null) extmod = [];

        if (typeof m === "function" && rbObjClass(m) === rbCClass) {
          v = rObject0(arg, null, null);
          const c = Object.getPrototypeOf(v) as object | null;
          if (c !== (m as AnyClass).prototype) {
            throw new ArgumentError(
              `prepended class ${path} differs from class ${rbObjClassname(v)}`,
            );
          }
          const singleton = rbObjSingletonClass(v as object);
          while (extmod.length > 0) {
            m = extmod.pop();
            prepend(singleton, m as object);
          }
        } else {
          mustBeModule(m, path);
          extmod.push(m as object);

          v = rObject0(arg, null, extmod);
          while (extmod.length > 0) {
            m = extmod.pop();
            extend(v as object, m as object);
          }
        }
        v = rLeave(v, arg);
        break;
      }

      case TYPE_UCLASS: {
        const c = path2class(rUnique(arg));

        if (rbModSingletonP(c)) {
          throw new TypeError("singleton can't be loaded");
        }
        type = rByte(arg);
        if (c === Hash && (type === TYPE_HASH || type === TYPE_HASH_DEF)) {
          hashNewWithSize = () => new Hash().compareByIdentity();
          continue;
        }
        v = rObjectFor(arg, null, extmod, type);
        if (v === null || typeof v !== "object" || rbFloatTypeP(v) || tObjectP(v)) {
          throw new ArgumentError("dump format error (user class)");
        }
        const klass = rbObjClass(v);
        const proto = c.prototype as object;
        if (klass === rbCModule || !(c === klass || proto instanceof klass)) {
          const tmp = objAllocByKlass(c, arg, null);

          if (
            klass === rbCModule ||
            Array.isArray(v) !== tmp instanceof Array ||
            v instanceof Map !== tmp instanceof Map
          ) {
            throw new ArgumentError("dump format error (user class)");
          }
        }
        Object.setPrototypeOf(v, proto);
        break;
      }

      case TYPE_NIL:
        v = null;
        v = rLeave(v, arg);
        break;

      case TYPE_TRUE:
        v = true;
        v = rLeave(v, arg);
        break;

      case TYPE_FALSE:
        v = false;
        v = rLeave(v, arg);
        break;

      case TYPE_FIXNUM: {
        const i = rLong(arg);
        v = i;
        v = rLeave(v, arg);
        break;
      }

      case TYPE_FLOAT: {
        let d: number;
        const ptr = rBytes(arg);

        if (ptr === "nan") {
          d = NaN;
        } else if (ptr === "inf") {
          d = Infinity;
        } else if (ptr === "-inf") {
          d = -Infinity;
        } else {
          d = Number.parseFloat(ptr);
        }
        v = rbDbl2num(d);
        v = rEntry(v, arg);
        v = rLeave(v, arg);
        break;
      }

      case TYPE_BIGNUM: {
        const sign = rByte(arg);
        const len = rLong(arg);
        let num = 0n;

        if (len <= 4) {
          for (let i = 0; i < len; i++) {
            num |= BigInt(rByte(arg)) << BigInt(i * 16);
            num |= BigInt(rByte(arg)) << BigInt(i * 16 + 8);
          }
          if (sign === 0x2d) num = -num;
        } else {
          const data = rBytes0(len * 2, arg);
          for (let i = data.length - 1; i >= 0; i--) {
            num = (num << 8n) | BigInt(data.charCodeAt(i));
          }
          if (sign === 0x2d) num = -num;
        }
        v = rbBigNorm(num);
        v = rEntry(v, arg);
        v = rLeave(v, arg);
        break;
      }

      case TYPE_STRING:
        v = rEntry(
          Uint8Array.from(rString(arg), (c) => c.charCodeAt(0)),
          arg,
        );
        v = rLeave(v, arg);
        break;

      case TYPE_ARRAY: {
        let len = rLong(arg);
        const ary: unknown[] = [];

        v = rEntry(ary, arg);
        while (len--) {
          ary.push(rObject(arg));
        }
        v = rLeave(v, arg);
        break;
      }

      case TYPE_HASH:
      case TYPE_HASH_DEF: {
        let len = rLong(arg);
        const hash = hashNewWithSize();

        v = rEntry(hash, arg);
        while (len--) {
          const key = rObject(arg);
          const value = rObject(arg);
          hash.set(key, value);
        }
        if (type === TYPE_HASH_DEF) {
          hash.setDefault(rObject(arg));
        }
        v = rLeave(v, arg);
        break;
      }

      case TYPE_STRUCT: {
        const idx = rPrepare(arg);
        const klass = path2class(rUnique(arg));
        const len = rLong(arg);

        v = rbObjAlloc(klass);
        if (!isStruct(v)) {
          throw new TypeError(`class ${rbModToS(klass)} not a struct`);
        }
        const mem = v.members();
        if (mem.length !== len) {
          throw new TypeError(`struct ${rbModToS(klass)} not compatible (struct size differs)`);
        }

        v = rEntry0(v, idx, arg);
        const values: unknown[] = [];
        for (let i = 0; i < len; i++) {
          const n = mem[i];
          const slot = rSymbol(arg);

          if (n !== slot) {
            throw new TypeError(`struct ${rbModToS(klass)} not compatible (:${slot} for :${n})`);
          }
          values.push(rObject(arg));
        }
        rbStructInitialize(v as StructInstance, values);
        v = rLeave(v, arg);
        break;
      }

      case TYPE_USERDEF: {
        const name = rUnique(arg);
        const klass = path2class(name);

        if (!rbObjRespondTo(klass, "_load")) {
          throw new TypeError(`class ${name} needs to have method \`_load'`);
        }
        let data: string | typeof String.prototype = rString(arg);
        if (ivp) {
          data = rIvar(new String(data), null, arg) as typeof String.prototype;
          ivp.value = false;
        }
        v = rbFSend(klass, "_load", data);
        v = rEntry(v, arg);
        const allocator = rbGetAllocFunc(klass);
        const compat = allocator === undefined ? undefined : compatAllocatorTbl.get(allocator);
        if (compat !== undefined) {
          v = compat.loader(klass, v);
        }
        break;
      }

      case TYPE_USRMARSHAL: {
        const name = rUnique(arg);
        const klass = path2class(name);

        const oldclass: { value: AnyClass | null } = { value: null };

        v = objAllocByKlass(klass, arg, oldclass);
        if (extmod !== null) {
          appendExtmod(v as object, extmod);
        }
        if (!rbObjRespondTo(v, "marshalLoad")) {
          throw new TypeError(`instance of ${name} needs to have method \`marshal_load'`);
        }
        v = rEntry(v, arg);
        const data = rObject(arg);
        rbFSend(v, "marshalLoad", data);
        v = rFixupCompat(v, arg);
        v = rCopyIvar(v as object, data);
        if (extmod !== null) {
          if (oldclass.value) appendExtmod(v as object, extmod);
          extmod.length = 0;
        }
        break;
      }

      case TYPE_OBJECT: {
        const idx = rPrepare(arg);
        v = objAllocByPath(rUnique(arg), arg);
        if (!tObjectP(v)) {
          throw new ArgumentError("dump format error");
        }
        v = rEntry0(v, idx, arg);
        rIvar(v, null, arg);
        v = rLeave(v, arg);
        break;
      }

      case TYPE_CLASS: {
        const str = { value: rBytes(arg) };

        if (ivp && ivp.value) ivp.value = rEncname(str, arg) > 0;
        v = path2class(str.value);
        prohibitIvar("class", str.value, ivp);
        v = rEntry(v, arg);
        v = rLeave(v, arg);
        break;
      }

      case TYPE_MODULE: {
        const str = { value: rBytes(arg) };

        if (ivp && ivp.value) ivp.value = rEncname(str, arg) > 0;
        v = mustBeModule(rbPathToClass(str.value), str.value);
        prohibitIvar("module", str.value, ivp);
        v = rEntry(v, arg);
        v = rLeave(v, arg);
        break;
      }

      case TYPE_SYMBOL:
        if (ivp) {
          v = rSymreal(arg, ivp.value);
          ivp.value = false;
        } else {
          v = rSymreal(arg, false);
        }
        v = Symbol.for(v as string);
        v = rLeave(v, arg);
        break;

      case TYPE_SYMLINK:
        v = Symbol.for(rSymlink(arg));
        v = rLeave(v, arg);
        break;

      default:
        throw new ArgumentError(`dump format error(0x${type.toString(16)})`);
    }
    break;
  }

  if (v === undefined) {
    throw new ArgumentError("dump format error (bad link)");
  }

  return v;
}

/** `r_object` (`vendor/ruby/v3.3.11/marshal.c:2349`). */
function rObject(arg: LoadArg): unknown {
  return rObject0(arg, null, null);
}

/** `rb_marshal_load_with_proc` (`vendor/ruby/v3.3.11/marshal.c:2378`), for a String `port`. */
function rbMarshalLoadWithProc(port: unknown): unknown {
  let v: string | null;
  if (port instanceof Uint8Array) {
    v = "";
    for (const byte of port) v += String.fromCharCode(byte);
  } else {
    v = rbCheckStringType(port);
  }
  if (v === null) {
    throw new TypeError("instance of IO needed");
  }
  const arg: LoadArg = {
    src: v,
    offset: 0,
    symbols: [],
    data: new Map(),
    compatTbl: null,
    links: new Set(),
  };

  const major = rByte(arg);
  const minor = rByte(arg);
  if (major !== MARSHAL_MAJOR || minor > MARSHAL_MINOR) {
    throw new TypeError(
      `incompatible marshal file format (can't be read)\n\tformat version ${MARSHAL_MAJOR}.${MARSHAL_MINOR} required; ${major}.${minor} given`,
    );
  }
  if (rtest(verbose()) && minor !== MARSHAL_MINOR) {
    warn(
      `incompatible marshal file format (can be read)\n\tformat version ${MARSHAL_MAJOR}.${MARSHAL_MINOR} required; ${major}.${minor} given`,
    );
  }

  return rObject(arg);
}

/**
 * Ruby's `Marshal` (`vendor/ruby/v3.3.11/marshal.c:2555`), format 4.8. The
 * marshalled data is an ASCII-8BIT String, one character per byte.
 *
 * @noRailsEquivalent PERMANENT — Ruby core `Marshal`
 * (`vendor/ruby/v3.3.11/marshal.c:2555`), which Rails calls without defining.
 */
export const Marshal = {
  /**
   * `Marshal.dump(obj, limit = -1)` (`marshal_dump`,
   * `vendor/ruby/v3.3.11/marshal.c:1207`, over `w_object`, `marshal.c:846`), for the types a
   * schema-cache dump holds
   * (`vendor/rails/v8.1.4.1/activerecord/lib/active_record/connection_adapters/schema_cache.rb:416-418`):
   * `nil`, `true`, `false`, Integer, Float, String, Symbol, Array, Hash and a
   * plain ivar object, plus Class and Module, and an object answering
   * `marshal_dump` (`TYPE_USRMARSHAL`, `marshal.c:910`). Any other value takes
   * the `T_DATA` arm's `TypeError`, and an object whose singleton class holds
   * a method or an ivar takes `w_extended`'s (`marshal.c:556`), which is what
   * `DebugHelper#debug` probes for
   * (`vendor/rails/v8.1.4.1/actionview/lib/action_view/helpers/debug_helper.rb:29`).
   *
   * @boundary: a JS string carries no encoding tag, so `encoding_name`
   *  (`marshal.c:661`) answers UTF-8 for every String and `has_ivars`
   *  (`marshal.c:713`) finds no ivars on a String, Array or Hash. `arg->data`
   *  is an identity table, and a JS string, Float or Integer has no identity
   *  apart from its value, so equal ones are one entry and the second is a
   *  `TYPE_LINK`, as a deduplicated Ruby String's is; `-0.0` is keyed apart
   *  from `0.0`, which a `Map` reads as one key. `ruby_dtoa(d, 0, …)`
   *  (`marshal.c:444`) is the shortest round-tripping digit string, which
   *  `toExponential()` also answers. A whole-valued `number` is an Integer
   *  (`rbObjClassname`), so a Float `1.0` dumps as a Float only when boxed
   *  (`rbDbl2num`). A JS string is UTF-16, and `TextEncoder` writes a lone
   *  surrogate as U+FFFD where a Ruby String's bytes are written as they are.
   *  `T_OBJECT` is a value `Object.prototype.toString` answers
   *  `[object Object]` for that is not a plain hash, so a JS built-in with
   *  internal slots, a Temporal value, or an instance of a class carrying
   *  `Symbol.toStringTag` is `T_DATA` and takes its `TypeError`.
   *
   * `_dump` (`TYPE_USERDEF`, `marshal.c:918`) answers a String, or a boxed `String`
   * for an ASCII-8BIT one carrying ivars, as `Time#_dump` does.
   *
   * `markPlainObjects` gives each plain-object Hash the `@__trails_object` ivar,
   * so `Marshal.load` answers a plain object for it; Ruby's own dumps never set it.
   *
   * Not ported: the `anIO` argument; and the Regexp arm, which nothing calls.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Marshal.dump` (`vendor/ruby/v3.3.11/marshal.c:1207`).
   */
  dump(obj: unknown, limit: number = -1, markPlainObjects: boolean = false): Uint8Array {
    return rbMarshalDumpLimited(obj, limit, markPlainObjects);
  },

  /**
   * `Marshal.load(source)` (`marshal_load`, `vendor/ruby/v3.3.11/marshal.c:2434`,
   * over `r_object_for`, `marshal.c:1868`), for a String source holding what
   * {@link Marshal.dump} writes. `TYPE_USRMARSHAL` (`marshal.c:2217`) allocates the
   * class and sends it `marshal_load`.
   *
   * @boundary: a String with no `E` / `encoding` ivar loads as its bytes, one
   *  character per byte, and one with the ivar is re-read through
   *  `forceEncoding`. A Hash loads as ruby-compat's `Hash`, a whole-valued
   *  Float loads boxed (`rbDbl2num`), and a Bignum goes through `rbBigNorm`.
   *  `rb_obj_alloc` runs the class's allocator (`rbDefineAllocFunc`), else it
   *  is `Object.create(klass.prototype)`, so no constructor runs. A class
   *  with a compat entry ({@link rbMarshalDefineCompat}), as `Rational` has,
   *  loads through it. `TYPE_UCLASS` re-classes an Array or Hash with `Object.setPrototypeOf`;
   *  a JS string has no class to set, so a String subclass is a format error,
   *  and no ivar table, so a String, Float or Bignum dumped with an ivar of its
   *  own raises `FrozenError`. A class path resolves through `rbPathToClass`.
   *
   * Not ported: the `proc` and `freeze:` arguments and an IO source; and
   * `TYPE_DATA` and Regexp, which nothing calls. `TYPE_USERDEF` hands `_load` a boxed
   * `String` holding the String's ivars, which carries no encoding ivar. A Struct has
   * no `keyword_init`, so `TYPE_STRUCT` reads positional values only.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Marshal.load` (`vendor/ruby/v3.3.11/marshal.c:2434`).
   */
  load(source: unknown): unknown {
    return rbMarshalLoadWithProc(source);
  },
};

rbMarshalDefineCompat(Rational, Rational.compatible, nuratDumper, nuratLoader);
rbDefineAllocFunc(Range, (klass) => Object.create(klass.prototype) as Range);
rbDefineAllocFunc(Exception, (klass) => Reflect.construct(Error, [], klass) as Exception);
rbMarshalDefineCompat(Range, RObject, rangeDumper, rangeLoader);
