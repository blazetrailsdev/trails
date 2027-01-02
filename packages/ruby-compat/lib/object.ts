import { classModule } from "./class-module.js";
import { LocalJumpError } from "./local-jump-error.js";
import { classpaths, rbClassPath, isModuleObject, TopLevel } from "./classpath.js";
import { ARRAY_METHOD_TABLE, aryIncludes, arySlice, each as aryEach } from "./array.js";
import { Enumerable } from "./enumerable.js";
import { hasKey, hashAref, hashAset, hashClear, hashDelete, fetch } from "./hash.js";
import { rbEncIsprint, stringInspect } from "./string/inspect.js";
import {
  checkArity,
  num2int,
  rbCheckStringType,
  rbErrorArity,
  stringValue,
} from "./string/support.js";
import { NilClass } from "./nil-class.js";
import { rbFloatTypeP, rbPlus, toF, toI } from "./numeric.js";
import { Rational } from "./rational.js";
import { BINARY_METHOD_TABLE, STRING_METHOD_TABLE, rbStrSend } from "./string/method-table.js";
import { isSymbol, stringToSym, symbolToS } from "./symbol.js";
import { cmp, rbCmpint } from "./comparable.js";
import { rbEql, rbEqual } from "./rb-equal.js";
import { Thread } from "./thread.js";
import { ArgumentError } from "./argument-error.js";
import { TypeError } from "./type-error.js";
import { NameError } from "./name-error.js";
import { FrozenError } from "./frozen-error.js";
import { hiddenIvarGet, hiddenIvarSet, hiddenIvars } from "./ivar-table.js";
import { temporalTag } from "./temporal-tag.js";
import { rbRegToS } from "./regexp.js";
import { NoMethodError } from "./no-method-error.js";
import { Hash } from "./hash.js";
import { toEnum } from "./enumerator.js";
import {
  _reopenableIncluders,
  isWriteThroughCopy,
  reopenable,
  _superSlot,
  _cacheThrough,
  methodCacheSerial,
  rbClearMethodCache,
  rbModDefineMethod,
  rbSeatSuper,
  superSlotFor,
  superSlots,
  ABSENT_HALVES,
  DEFINED_METHODS,
  FILLED_HALVES,
  _ownHalves,
  isAbsentHalf,
} from "./method-cache.js";
export { isAbsentHalf } from "./method-cache.js";
import { rbCFloat, rbCInteger, rbCNumeric, rbDefineClass } from "./numeric-class.js";
import { env } from "./process-adapter.js";

export { TopLevel, type TopLevelConstants, type ConstantTable } from "./classpath.js";

type Klass = abstract new (...args: never) => unknown;

/**
 * `rb_obj_class` (`vendor/ruby/v3.3.11/object.c:265`), `Object#class`: the
 * class object, read as `rb_class_of`
 * (`vendor/ruby/v3.3.11/include/ruby/internal/globals.h:172`) reads it for the
 * immediates Ruby answers a class for without a heap object, and otherwise
 * the constructor, which a singleton class leaves naming the real class.
 *
 * @boundary: a JS `number` is the seat for both `Integer` and `Float`, so
 *  which one it is is read off the value; a `Uint8Array` is the binary
 *  `String` seat, and an instance of a `Uint8Array` subclass is an instance of
 *  that String subclass, whose ancestry `class_search_ancestor` continues
 *  into `String`'s at `Uint8Array.prototype`; a Temporal value carrying an instant
 *  is a Ruby `Time`, by the same reading `cmp` orders it with, and so are a JS
 *  `Date` and a `Temporal.PlainTime`. A function is a `Class` when its
 *  `prototype` is non-writable and a `Proc` otherwise. `Temporal.PlainDate` and
 *  `Temporal.PlainDateTime` are the seats of `Date` and `DateTime`, and a
 *  record whose prototype chain holds no class is a `Hash`, or a `Module` when
 *  `const_set` or `defineModule` marked it (`rb_obj_class`,
 *  `vendor/ruby/v3.3.11/object.c:296`). `-0` is a whole
 *  `number` and so an `Integer`, though Ruby has no negative Integer zero: JS
 *  integer arithmetic answers `-0` (`Math.round(-0.4)`, `0 * -1`) where Ruby
 *  answers `0`, so reading it as `-0.0` would turn those into Floats. The
 *  Float `-0.0` is the boxed `new Number(-0)`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbObjClass(obj: unknown): Klass {
  if (typeof obj === "string") return rbCString;
  if (typeof obj === "symbol") return rbCSymbol;
  if (obj === null || obj === undefined) return rbCNilClass;
  if (typeof obj === "boolean") return obj ? rbCTrueClass : rbCFalseClass;
  if (typeof obj === "bigint") return rbCInteger;
  if (typeof obj === "number") return Number.isInteger(obj) ? rbCInteger : rbCFloat;
  if (obj instanceof Number) return rbCFloat;
  if (typeof obj === "function") {
    if (Object.hasOwn(obj, classModule)) return rbCModule;
    return Object.getOwnPropertyDescriptor(obj, "prototype")?.writable === false
      ? rbCClass
      : rbCProc;
  }
  const tag = temporalTag(obj);
  if (tag === null) {
    const klass = obj.constructor as Klass | undefined;
    if (
      typeof klass === "function" &&
      klass !== Date &&
      klass !== Object &&
      klass !== String &&
      klass !== Uint8Array &&
      klass !== (globalThis as { Buffer?: unknown }).Buffer &&
      klass.prototype === Object.getPrototypeOf(obj)
    ) {
      return klass;
    }
  }
  if (obj instanceof String && obj.constructor === String) return rbCString;
  if (obj instanceof Uint8Array) {
    const klass = obj.constructor;
    const nodeBuffer = (globalThis as { Buffer?: unknown }).Buffer;
    return klass === Uint8Array || klass === nodeBuffer ? rbCString : (klass as Klass);
  }
  if (
    tag !== null &&
    typeof (obj as { epochNanoseconds?: unknown }).epochNanoseconds === "bigint"
  ) {
    return reopened(rbCTime) as Klass;
  }
  if (tag === "Temporal.PlainDate") return reopened(rbCDate) as Klass;
  if (tag === "Temporal.PlainDateTime") return reopened(rbCDateTime) as Klass;
  if (tag === "Temporal.PlainTime") return reopened(rbCTime) as Klass;
  if (isPlainHash(obj)) return isModuleObject(obj) ? rbCModule : Hash;
  const klass = obj.constructor as Klass | undefined;
  if (klass === Date) return reopened(rbCTime) as Klass;
  return typeof klass === "function" ? klass : Object;
}

/**
 * The receiver phrase of `name_err_mesg_to_str`
 * (`vendor/ruby/v3.3.11/error.c:2325-2390`), the `%3$s%4$s` of an
 * `undefined method '…' for …` message: `nil`, `true` or `false` for those
 * receivers, `module M` / `class C` for a module or class, and
 * `an instance of C` otherwise.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function nameErrMesgReceiver(obj: unknown): string {
  switch (obj) {
    case null:
    case undefined:
      return "nil";
    case true:
      return "true";
    case false:
      return "false";
  }
  if (
    (typeof obj === "object" && obj !== null && isModuleObject(obj)) ||
    (typeof obj === "function" && Object.hasOwn(obj, classModule))
  ) {
    return `module ${rbModToS(obj)}`;
  }
  if (rbObjClass(obj) === rbCClass) return `class ${rbModToS(obj as new () => unknown)}`;
  return `an instance of ${rbObjClassname(obj)}`;
}

/**
 * `rb_obj_classname` (`vendor/ruby/v3.3.11/variable.c:498`): the
 * {@link rbModToS} of the class {@link rbObjClass} answers, which is how Ruby
 * interpolates `obj.class`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbObjClassname(x: unknown): string {
  return rbModToS(rbObjClass(x));
}

/**
 * `rb_set_class_path_string` (`vendor/ruby/v3.3.11/variable.c:407`), by which
 * `declare_under` (`vendor/ruby/v3.3.11/vm_insnhelper.c:5375`) paths a class
 * after the cbase it is declared in: `under`'s path, `::`, and `name`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbSetClassPathString(
  klass: abstract new (...args: never) => unknown,
  under: { readonly name: string | null },
  name: string,
): void {
  const permanent =
    typeof under === "function"
      ? (classpaths.get(under)?.permanent ?? Boolean(under.name))
      : under.name != null;
  const str = typeof under === "function" ? rbModToS(under) : (under.name ?? rbAnyToS(under));
  classpaths.set(klass, { path: `${str}::${name}`, permanent });
}

Object.defineProperty(TopLevel, "ENV", { enumerable: true, get: () => env });

/**
 * The one class object a core class has once a gem reopens it
 * (`class Date extends rbCDate`, seated on `TopLevel`): MRI has one
 * `cDate` (`vendor/ruby/v3.3.11/ext/date/date_core.c:9604`), so the seat and
 * the class reopening it are the same class. A class nothing reopens is
 * answered as it is.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function reopened(klass: object): object {
  const path = classpaths.get(klass)?.path;
  return path === undefined ? klass : ((TopLevel as Record<string, object>)[path] ?? klass);
}

const includedModulesKey = Symbol.for("@blazetrails/ruby-compat:includedModules");
const extendedKeys = Symbol.for("@blazetrails/ruby-compat:extendedKeys");

/** @perf 1.8x — PERMANENT */
function _isExtended(obj: object): boolean {
  return Object.hasOwn(obj, extendedKeys) && Object.hasOwn(obj, includedModulesKey);
}

/**
 * `FL_SINGLETON` (`vendor/ruby/v3.3.11/include/ruby/internal/fl_type.h:58`), the
 * flag marking a class as some object's singleton class.
 *
 * @noRailsEquivalent PERMANENT
 */
export const FL_SINGLETON = Symbol.for("@blazetrails/ruby-compat:FL_SINGLETON");

/**
 * `rb_obj_singleton_class` (`vendor/ruby/v3.3.11/object.c:288`), Ruby's
 * `Kernel#singleton_class`, over `singleton_class_of` (`vendor/ruby/v3.3.11/class.c:2215`):
 * the receiver's own class, created on first call and inserted between the
 * object and its class. The JS seat is a subclass of `obj.constructor` that
 * becomes the object's prototype. Its `prototype.constructor` stays the
 * attached object's class, because `rb_obj_class` skips a singleton class
 * (`vendor/ruby/v3.3.11/object.c:296`): `obj.constructor` keeps answering Ruby's
 * `obj.class`. Ruby gives a class receiver a metaclass
 * (`vendor/ruby/v3.3.11/class.c:2240`); a JS class has none apart from its own
 * statics, so a class receiver is unsupported here and raises `TypeError`,
 * a trails limitation rather than Ruby behavior.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbObjSingletonClass<C extends abstract new (...args: never) => object>(obj: {
  constructor: C;
}): C;
/**
 * `rb_obj_singleton_class` (`vendor/ruby/v3.3.11/object.c:288`).
 *
 * @noRailsEquivalent PERMANENT
 */
export function rbObjSingletonClass(obj: object): abstract new (...args: never) => object;
/**
 * `rb_obj_singleton_class` (`vendor/ruby/v3.3.11/object.c:288`).
 *
 * @noRailsEquivalent PERMANENT
 */
export function rbObjSingletonClass(obj: object): abstract new (...args: never) => object {
  if (typeof obj === "function") throw new TypeError("can't define singleton");
  const proto = Object.getPrototypeOf(obj);
  if (proto !== null && Object.hasOwn(proto, FL_SINGLETON)) {
    return proto[FL_SINGLETON] as abstract new (...args: never) => object;
  }
  const superclass = (proto === null ? rbObjClass(obj) : obj.constructor) as ObjectConstructor;
  const klass = class extends superclass {};
  Object.defineProperty(klass, FL_SINGLETON, { value: obj });
  Object.defineProperty(klass.prototype, FL_SINGLETON, { value: klass });
  Object.defineProperty(klass, "toString", { value: () => rbModToS(klass) });
  Object.defineProperty(klass.prototype, "constructor", {
    value: superclass,
    writable: true,
    configurable: true,
  });
  Object.setPrototypeOf(klass.prototype, proto);
  if (_isExtended(obj)) {
    Object.defineProperty(klass.prototype, includedModulesKey, {
      value: new Set((obj as Record<symbol, Set<unknown>>)[includedModulesKey]),
      writable: true,
      configurable: true,
    });
  }
  Object.setPrototypeOf(obj, klass.prototype);
  return klass;
}

/**
 * `rb_singleton_class` (`vendor/ruby/v3.3.11/class.c:2286`). An object
 * receiver answers {@link rbObjSingletonClass}. A class receiver answers its
 * metaclass (`make_metaclass`, `vendor/ruby/v3.3.11/class.c:757`): a JS class's
 * singleton methods are its own statics, so the metaclass's method table, its
 * `prototype`, is the class itself, and `prepend` onto it writes the statics.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbSingletonClass(obj: object): abstract new (...args: never) => object {
  if (typeof obj !== "function") return rbObjSingletonClass(obj);
  const cached = _metaclasses.get(obj);
  if (cached) return cached;
  const metaclass = function () {};
  metaclass.prototype = obj;
  Object.defineProperty(metaclass, FL_SINGLETON, { value: obj });
  const klass = metaclass as unknown as abstract new (...args: never) => object;
  _metaclasses.set(obj, klass);
  return klass;
}

const _metaclasses = new WeakMap<object, abstract new (...args: never) => object>();

/**
 * `rb_class_of` (`vendor/ruby/v3.3.11/include/ruby/internal/globals.h:172`):
 * the singleton class when the object has one, where {@link rbObjClass}
 * skips it, and the class {@link rbObjClass} answers otherwise.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbClassOf(obj: unknown): Klass {
  if (typeof obj === "object" && obj !== null) {
    const proto = Object.getPrototypeOf(obj);
    if (proto !== null && Object.hasOwn(proto, FL_SINGLETON)) {
      return proto[FL_SINGLETON] as Klass;
    }
    if (_isExtended(obj)) return rbObjSingletonClass(obj);
  }
  return rbObjClass(obj);
}

/**
 * `T_ICLASS` (`vendor/ruby/v3.3.11/include/ruby/internal/value_type.h:140`), the
 * type of the hidden class an `include` or `extend` splices into an ancestry. A link
 * carries the module it stands for under this key.
 *
 * @noRailsEquivalent PERMANENT
 */
export const T_ICLASS = Symbol.for("@blazetrails/ruby-compat:T_ICLASS");

/**
 * `rb_class_superclass` (`vendor/ruby/v3.3.11/object.c:2191`), `Class#superclass`:
 * the next `T_CLASS` in the ancestry, so the iclass an `extend` put above the
 * class is skipped, where `Object.getPrototypeOf` answers it.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbClassSuperclass<T extends object>(klass: T): T | null {
  let superclass = Object.getPrototypeOf(klass) as object | null;
  while (superclass && Object.hasOwn(superclass, T_ICLASS)) {
    superclass = Object.getPrototypeOf(superclass) as object | null;
  }
  return superclass === Function.prototype ? null : (superclass as T | null);
}

export { classpaths };
export { rbCFloat, rbCInteger, rbCNumeric };
export { _superSlot, rbModDefineMethod, rbSeatSuper, superSlotFor, superSlots };

/**
 * `rb_cBasicObject` (`vendor/ruby/v3.3.11/object.c:4200`). `Object.prototype`
 * is the seat of `Object`, so this prototype has no parent.
 * @noRailsEquivalent PERMANENT
 */
export const rbCBasicObject = rbDefineClass("BasicObject");
Object.setPrototypeOf(rbCBasicObject.prototype, null);
TopLevel.BasicObject = rbCBasicObject;

/**
 * `rb_cModule` (`vendor/ruby/v3.3.11/object.c:4202`), `Class`'s superclass: the
 * class of a plain-object or class module.
 * @noRailsEquivalent PERMANENT
 */
export const rbCModule = rbDefineClass("Module");

/**
 * `rb_cClass` (`vendor/ruby/v3.3.11/object.c:4203`), a subclass of `Module`.
 * @noRailsEquivalent PERMANENT
 */
export const rbCClass = rbDefineClass("Class");
Object.setPrototypeOf(rbCClass, rbCModule);
Object.setPrototypeOf(rbCClass.prototype, rbCModule.prototype);

/**
 * `rb_cString` (`vendor/ruby/v3.3.11/string.c:12121`).
 * @noRailsEquivalent PERMANENT
 */
export const rbCString = rbDefineClass("String");

/**
 * `rb_cSymbol` (`vendor/ruby/v3.3.11/string.c:12290`).
 * @noRailsEquivalent PERMANENT
 */
export const rbCSymbol = rbDefineClass("Symbol");
TopLevel.Symbol = rbCSymbol;

/**
 * `rb_cTime` (`vendor/ruby/v3.3.11/time.c:5832`).
 * @noRailsEquivalent PERMANENT
 */
export const rbCTime = rbDefineClass("Time");

/**
 * `cDate` (`vendor/ruby/v3.3.11/ext/date/date_core.c:9604`).
 * @noRailsEquivalent PERMANENT
 */
export const rbCDate = rbDefineClass("Date");

/**
 * `cDateTime` (`vendor/ruby/v3.3.11/ext/date/date_core.c:9984`).
 * @noRailsEquivalent PERMANENT
 */
export const rbCDateTime = rbDefineClass("DateTime", rbCDate);

/**
 * `rb_cNilClass` (`vendor/ruby/v3.3.11/object.c:4412`).
 * @noRailsEquivalent PERMANENT
 */
export const rbCNilClass = rbDefineClass("NilClass");

/**
 * `rb_check_to_integer(val, "to_int")` (`vendor/ruby/v3.3.11/object.c:3219-3230`):
 * an Integer, a Float's or another object's `to_int` when it answers one, else `nil`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbCheckToInteger(val: unknown): number | bigint | null {
  if (typeof val === "bigint") return val;
  if (typeof val === "number") return Number.isInteger(val) ? val : Math.trunc(val);
  const toInt = (val as { toInt?: unknown } | null)?.toInt;
  if (typeof toInt !== "function") return null;
  const v: unknown = toInt.call(val);
  return typeof v === "number" || typeof v === "bigint" ? v : null;
}

/**
 * `rb_cTrueClass` (`vendor/ruby/v3.3.11/object.c:4498`).
 * @noRailsEquivalent PERMANENT
 */
export const rbCTrueClass = rbDefineClass("TrueClass");

/**
 * `rb_cFalseClass` (`vendor/ruby/v3.3.11/object.c:4510`).
 * @noRailsEquivalent PERMANENT
 */
export const rbCFalseClass = rbDefineClass("FalseClass");

/**
 * `Integer#integer?` (`vendor/ruby/v3.3.11/numeric.rb:178`).
 * @noRailsEquivalent PERMANENT
 */
rbModDefineMethod(rbCInteger, "isInteger", () => true);

/**
 * `rb_cArray` (`vendor/ruby/v3.3.11/array.c:8605`): the seat a reopened
 * `class Array` defines its methods on, since a JS array's prototype is the
 * global `Array.prototype`.
 * @noRailsEquivalent PERMANENT
 */
export const rbCArray = rbDefineClass("Array");
/**
 * `rb_cRegexp` (`vendor/ruby/v3.3.11/re.c:4752`): the seat a reopened
 * `class Regexp` defines its methods on, since a JS regular expression's
 * prototype is the global `RegExp.prototype`.
 * @noRailsEquivalent PERMANENT
 */
export const rbCRegexp = rbDefineClass("Regexp");
/**
 * `rb_cProc` (`vendor/ruby/v3.3.11/proc.c:4290`).
 * @noRailsEquivalent PERMANENT
 */
export const rbCProc = rbDefineClass("Proc");

const SPECIAL_CONST_CLASSES: ReadonlySet<unknown> = new Set([
  rbCNilClass,
  rbCTrueClass,
  rbCFalseClass,
  rbCInteger,
  rbCFloat,
  rbCString,
  rbCSymbol,
]);

const HASH_CLASS_BODY = Symbol.for("@blazetrails/ruby-compat:HASH_CLASS_BODY");

function reopenedSeatMethod(
  recv: unknown,
  mid: string,
): ((...args: unknown[]) => unknown) | undefined {
  if (Array.isArray(recv) || recv instanceof RegExp) {
    for (
      let o: object | null = (Array.isArray(recv) ? rbCArray : rbCRegexp).prototype;
      o && o !== Object.prototype;
      o = Object.getPrototypeOf(o) as object | null
    ) {
      const desc = Object.getOwnPropertyDescriptor(o, mid);
      if (typeof desc?.value === "function") return desc.value as (...args: unknown[]) => unknown;
    }
  } else if (isPlainHash(recv) || recv instanceof Map) {
    const classBody = (Hash.prototype as { [HASH_CLASS_BODY]?: Set<string> })[HASH_CLASS_BODY];
    if (classBody?.has(mid) !== false) return undefined;
    const desc = Object.getOwnPropertyDescriptor(Hash.prototype, mid);
    if (typeof desc?.value === "function") return desc.value as (...args: unknown[]) => unknown;
  }
  return undefined;
}

/**
 * `rb_mod_singleton_p` (`vendor/ruby/v3.3.11/object.c:3050`), `Module#singleton_class?`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbModSingletonP(klass: unknown): boolean {
  return typeof klass === "function" && Object.hasOwn(klass, FL_SINGLETON);
}

/**
 * `rb_class_attached_object` (`vendor/ruby/v3.3.11/class.c:1707-1714`),
 * `Class#attached_object`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbClassAttachedObject(klass: abstract new (...args: never) => unknown): unknown {
  if (!rbModSingletonP(klass)) {
    throw new TypeError(`\`${rbModToS(klass)}' is not a singleton class`);
  }

  return (klass as unknown as { [FL_SINGLETON]: unknown })[FL_SINGLETON];
}

/**
 * `rb_mod_to_s` (`vendor/ruby/v3.3.11/object.c:1710-1742`), `Module#to_s` /
 * `Module#inspect`: a singleton class renders `#<Class:` plus its attached
 * object — `rb_inspect` for a class or module, `rb_any_to_s` otherwise — and
 * `>`; any other class renders `rb_class_name`: its name, or for an anonymous
 * class the `#<Class:0x…>` path `make_temporary_path`
 * (`vendor/ruby/v3.3.11/variable.c:320-336`) gives it. Ruby's refinement arm
 * has no JS seat.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbModToS(klass: object): string {
  if (typeof klass !== "function") {
    return rbClassPath(klass) ?? `#<Module:${objAddress(klass)}>`;
  }
  if (rbModSingletonP(klass)) {
    let s = "#<Class:";
    const v = (klass as unknown as { [FL_SINGLETON]: object })[FL_SINGLETON];

    if (typeof v === "function") {
      s += rbInspect(v);
    } else {
      s += rbAnyToS(v);
    }
    s += ">";

    return s;
  }
  return (
    classpaths.get(klass)?.path ??
    (Object.hasOwn(klass, "toString") ? String(klass) : undefined) ??
    rbModName(klass) ??
    `#<Class:${objAddress(klass)}>`
  );
}

/**
 * `rb_mod_name` (`vendor/ruby/v3.3.11/variable.c:122-127`), `Module#name`: the
 * classpath a `const_set` or a module-eval seat gave the class, else the path
 * its package's generated table holds (RFC 0205), else the name its
 * definition gave it, or `nil` while it is anonymous.
 *
 * A class expression with no identifier is Ruby's `Class.new`, which JS names
 * after the binding it is assigned to. Like Ruby, that names the class only
 * when the binding is a constant name (`Foo = Class.new`), not a local
 * (`klass = Class.new`).
 *
 * A minifier that mangles class names is out of scope, as it is for every
 * reader of `name`. A bundle keeps its classes named by preserving names
 * (esbuild `keepNames`) or by seating them.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbModName(klass: object): string | null {
  const path = rbClassPath(klass);
  if (path !== undefined) return path;
  const name = (klass as { name?: string | null }).name;
  if (!name) return null;
  if (typeof klass !== "function" || /^[\p{Lu}\p{Lt}]/u.test(name)) return name;
  const source = Function.prototype.toString.call(klass);
  return /^class(?:\s|\/\*[\s\S]*?\*\/|\/\/.*)*(?:extends\b|\{)/.test(source) ? null : name;
}

/**
 * The methods a package defines on `Object`, as `rb_define_method` on
 * `rb_cObject` (`vendor/ruby/v3.3.11/class.c:2134`) does, keyed by the camelCased Ruby
 * name, which {@link rbFSend} dispatches for a receiver whose own class
 * defines none: ActiveSupport's `Object#in?`
 * (`activesupport/lib/active_support/core_ext/object/inclusion.rb:15`) is
 * reached by `value.public_send(:in?, range)` on an Integer.
 *
 * @noRailsEquivalent PERMANENT
 */
export const OBJECT_METHOD_TABLE: Record<string, (self: never, ...args: never[]) => unknown> =
  Object.create(null);

/**
 * `BasicObject#instance_exec` (`rb_obj_instance_exec`,
 * `vendor/ruby/v3.3.11/vm_eval.c:2089`): yields `args` to the trailing block
 * with `self` as the receiver.
 */
OBJECT_METHOD_TABLE.instanceExec = (self: unknown, ...args: unknown[]): unknown => {
  const blk = args.at(-1);
  if (typeof blk !== "function") throw new LocalJumpError("no block given (yield)");
  return (blk as (...a: unknown[]) => unknown).apply(self, args.slice(0, -1));
};

/**
 * `Kernel#to_s` (`vendor/ruby/v3.3.11/object.c:4387`), which every
 * receiver answers, each by its own class's `to_s`; an Integer's takes a base
 * (`rb_int_to_s`, `vendor/ruby/v3.3.11/numeric.c:3917`). It is keyed by the Ruby
 * name, as an entry keyed `toS` would make {@link rbObjAsString} find a `to_s`
 * on every receiver.
 */
OBJECT_METHOD_TABLE.to_s = (self: unknown, ...args: unknown[]): unknown => {
  const own = (self as { toS?: unknown } | null | undefined)?.toS;
  if (typeof own === "function") return own.apply(self, args);
  const isInteger = typeof self === "bigint" || Number.isInteger(self);
  checkArity(args.length, 0, isInteger ? 1 : 0);
  if (args.length === 0) return toS(self);
  const base = num2int(args[0]);
  if (base < 2 || base > 36) throw new ArgumentError(`invalid radix ${base}`);
  return (self as number | bigint).toString(base);
};

/**
 * The methods a package defines on `Enumerable`, keyed by the camelCased Ruby
 * name, which {@link rbFSend} dispatches and {@link basicObjRespondTo} answers
 * for on the receivers `each` is bound for: a JS array, a `Set`, and a `Map`
 * or plain hash, whose Ruby classes include `Enumerable`
 * (`vendor/ruby/v3.3.11/array.c:8606`, `lib/set.rb:221`, `hash.c:7184`), and
 * an object that defines `Symbol.iterator`, a class's
 * `include Enumerable` (`enum.c:5061`).
 * ActiveSupport's `Enumerable#maximum`
 * (`activesupport/lib/active_support/core_ext/enumerable.rb:40`) is reached by
 * `object.try(:maximum, :updated_at)` on an Array of records.
 *
 * @noRailsEquivalent PERMANENT
 */
export const ENUMERABLE_METHOD_TABLE: Record<string, (self: never, ...args: never[]) => unknown> =
  Object.create(null);

/**
 * `rb_include_module(rb_cArray, rb_mEnumerable)` (`vendor/ruby/v3.3.11/array.c:8606`):
 * the ported `Enumerable` module, which {@link rbFSend} dispatches and
 * {@link basicObjRespondTo} answers for on an Array that has no member or
 * `ARRAY_METHOD_TABLE` entry of that name.
 */
const enumerableModule = (): Record<string, AnyFunction> =>
  Enumerable.prototype as unknown as Record<string, AnyFunction>;

/**
 * `rb_obj_is_proc` (`vendor/ruby/v3.3.11/proc.c:120`): a function that is not
 * a class, which is what a block or a lambda is.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbObjIsProc(proc: unknown): proc is AnyFunction {
  return typeof proc === "function" && rbObjClass(proc) === rbCProc;
}

/**
 * Ruby's `callable.call(*args)`: `rb_proc_call` (`vendor/ruby/v3.3.11/proc.c:990`)
 * applies a proc to the arguments, where JS `Function.prototype.call` would
 * take the first as `this`; any other receiver answers its own `call`, and one
 * with no `call` member is sent `call`, so it reaches `method_missing` or
 * raises `NoMethodError` as {@link rbFSend} does.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbProcCall(callable: unknown, ...args: unknown[]): unknown {
  if (rbObjIsProc(callable)) return callable(...args);
  const call = (callable as { call?: unknown } | null | undefined)?.call;
  if (typeof call === "function") return (call as AnyFunction).apply(callable, args);
  return sendInternal(args.length + 1, ["call", ...args], callable);
}

/**
 * The methods a package defines on `Class`, as `rb_define_method` on
 * `rb_cClass` (`vendor/ruby/v3.3.11/class.c:2134`) does, keyed by the camelCased Ruby
 * name, which {@link basicObjRespondTo} answers for a class receiver:
 * ActiveSupport's `Class#class_attribute`
 * (`activesupport/lib/active_support/core_ext/class/attribute.rb:86`) is what
 * `respond_to?(:class_attribute)` asks of a class and not of a module.
 * It also holds the `rb_cModule` methods a JS class answers, such as `Module#<`
 * (`rb_mod_lt`, `vendor/ruby/v3.3.11/object.c:1842`). Every
 * class-shaped receiver reads them, a class module included, and
 * {@link rbFSend} dispatches them. A plain-object module does not.
 *
 * @noRailsEquivalent PERMANENT
 */
export const CLASS_METHOD_TABLE: Record<string, (self: never, ...args: never[]) => unknown> =
  Object.create(null);

/**
 * The methods bound on a Temporal seat, keyed by its `Symbol.toStringTag` and
 * then by the camelCased Ruby name, which {@link rbFSend} dispatches and
 * {@link basicObjRespondTo} answers for: a Temporal value's prototype carries
 * none of them. `to_date` is Ruby's own, for Date and DateTime
 * (`date_to_date` and `datetime_to_date`,
 * `vendor/ruby/v3.3.11/ext/date/date_core.c:10054,10058`). A package that
 * reopens one of those classes, as ActiveSupport's `core_ext/date_time` does,
 * assigns an entry, as it does on `STRING_METHOD_TABLE`. A JS `Date`, which
 * spells a Ruby Time at the boundary and has no such tag, is keyed `"Date"`:
 * the date package seats `Time#utc?`, `#getutc` and `#getlocal`
 * (`vendor/ruby/v3.3.11/time.c:4340,4425,4374`) there and on
 * `Temporal.Instant`. An instance of {@link rbCDate} (the date package's
 * `Date` and its subclasses) is keyed `"rbCDate"`, for the private methods
 * `Date` defines (`hour` and the rest, `date_core.c:9758-9762`): they answer
 * `send` but not a JS `name in object`, and a subclass's own member, such as
 * `DateTime#hour`, is found first.
 *
 * @noRailsEquivalent PERMANENT
 */
export const TEMPORAL_METHOD_TABLE: Record<
  string,
  Record<string, (self: never, ...args: never[]) => unknown>
> = {
  "Temporal.PlainDate": { toDate: (self: unknown) => self },
  "Temporal.PlainDateTime": { toDate: (self: { toPlainDate(): unknown }) => self.toPlainDate() },
  "Temporal.ZonedDateTime": { toDate: (self: { toPlainDate(): unknown }) => self.toPlainDate() },
  rbCDate: {},
};

function temporalMethod(obj: unknown, mid: string): ((...args: unknown[]) => unknown) | undefined {
  if (obj instanceof rbCDate) {
    const table = TEMPORAL_METHOD_TABLE.rbCDate;
    return !(mid in obj) && Object.hasOwn(table, mid)
      ? (table[mid] as (...args: unknown[]) => unknown)
      : undefined;
  }
  const table =
    obj == null
      ? undefined
      : TEMPORAL_METHOD_TABLE[temporalTag(obj) ?? (obj instanceof Date ? "Date" : "")];
  return table !== undefined && Object.hasOwn(table, mid)
    ? (table[mid] as (...args: unknown[]) => unknown)
    : undefined;
}

/**
 * `basic_obj_respond_to` (`vendor/ruby/v3.3.11/vm_method.c:2864`) — the default
 * `Object#respond_to?`, which answers whether the receiver's class defines the
 * method. A JS object answers a name whether it carries a method or a
 * property, so the prototype-chain lookup is the whole `method_boundp` here,
 * and an own `undefined` value is its `2` (undefined method) case. An unbound
 * name falls through to the receiver's `respond_to_missing?`
 * (`basic_obj_respond_to_missing`, `vm_method.c:2850-2861`).
 * Like `callable_method_entry` there, the entry is found by descriptor lookup,
 * never by a property read a `methodMissingPrototype` `get` trap would answer.
 * `isEmpty` is bound for the core receivers `ruby-empty.ts`'s `isEmpty` answers
 * `empty?` for (`array.c:2686`, `hash.c:3023`, `string.c:2243`), whose JS
 * values carry no such member. `isInclude` is bound for the same receivers and
 * `Set`, which define `include?` (`array.c:8679`, `hash.c:7255`,
 * `string.c:12215`, `lib/set.rb:393`), and `toSym` for every JS string
 * (`string.c:12212`), which spells both a Ruby String and a Ruby Symbol
 * (`":name"`); Symbol answers `to_sym` too (`symbol.rb:8`). `toAry` is bound for a JS array
 * (`array.c:8619`), whose prototype carries no such member. `each` is bound
 * for a JS array, a `Set`, and a `Map` or plain hash (`array.c:8642`,
 * `lib/set.rb:499`, `hash.c:7219`), and `eachPair` for a `Map` or plain hash
 * (`hash.c:7218`). `isInfinite` and
 * `isFinite` are bound for a JS number and bigint, which spell Float
 * (`numeric.c:6376-6377`) and Integer (`numeric.rb:39-48`). `toYaml` is bound for
 * every receiver: Psych defines `to_yaml` on `Object` (`ext/psych/lib/psych/core_ext.rb:12-14`),
 * and trails ports it as the free `toYaml` in `psych/core-ext.ts`. An operator is
 * bound by its Ruby name (`">"`) for the receivers {@link rbFSend} answers it for. A Temporal seat answers for the methods
 * {@link TEMPORAL_METHOD_TABLE} binds on it.
 *
 * A class receiver (a non-writable `prototype`, which a plain function, the
 * JS spelling of a `Proc`, does not have) answers `Module#respond_to?`: its static data fields hold
 * what Ruby keeps in class-level ivars, not methods, and the lookup stops
 * short of `Function.prototype`, whose `call` / `apply` / `bind` no Ruby
 * `Module` defines. A plain function's own `length` and `name` are its JS
 * arity and function name, which no Ruby `Proc` defines.
 *
 * A writer `name=` is answered by a JS accessor's setter or by a `setName`
 * method, the conventions table's two writer spellings and the entries
 * {@link rbFSend} dispatches it to. An underscore-prefixed writer
 * (`_reflections=`) is a `class_attribute` storage slot and has no `set*`
 * spelling.
 *
 * `method_boundp` (`vm_method.c:1788-1818`) answers `0` for a PRIVATE entry,
 * and under `BOUND_RESPONDS` a PROTECTED one, when `pub` is set. A JS entry
 * carries no visibility, so there is no `pub` to pass (see docs/porting/visibility.md, "Method
 * visibility is compile-time only").
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `basic_obj_respond_to`
 * (`vendor/ruby/v3.3.11/vm_method.c:2864`).
 */
export function basicObjRespondTo(obj: unknown, mid: string): boolean {
  if (mid === "toYaml") {
    if (typeof obj === "object" || typeof obj === "function") {
      for (let o = obj; o; o = Object.getPrototypeOf(o) as object | null) {
        if (!Object.hasOwn(o, mid)) continue;
        return !(
          (o as Record<string, unknown>)[mid] === undefined && UNDEF_METHOD_NAMES.get(o)?.has(mid)
        );
      }
    }
    return true;
  }
  const bound = _methodBound(obj, mid);
  if (bound || (bound === null && _operatorBound(obj, mid))) return true;
  const respondToMissing = _chainEntry(obj, "respondToMissing");
  if (typeof respondToMissing !== "function") return false;
  const ret = (respondToMissing as (mid: string) => unknown).call(obj, mid);
  return ret != null && ret !== false;
}

/** @perf 3.7x — PERMANENT */
function _methodBound(obj: unknown, mid: string): boolean | null {
  if (typeof obj === "string") return _stringBound(obj, mid);
  if (typeof obj !== "object" || obj === null) return methodBoundp(obj, mid);
  const proto = Object.getPrototypeOf(obj) as object | null;
  const attr = mid.endsWith("=") ? mid.slice(0, -1) : undefined;
  const writer = writerSpelling(attr);
  if (Object.hasOwn(obj, mid)) return _ownBound(obj, mid);
  if (
    proto === null ||
    Object.hasOwn(obj, Symbol.toStringTag) ||
    Object.hasOwn(obj, Symbol.iterator) ||
    (attr !== undefined && Object.hasOwn(obj, attr)) ||
    (writer !== undefined && Object.hasOwn(obj, writer))
  ) {
    return methodBoundp(obj, mid);
  }
  let entries = _boundEntries.get(proto);
  if (entries === undefined || entries.serial !== methodCacheSerial) {
    entries = { serial: methodCacheSerial, bound: new Map() };
    _boundEntries.set(proto, entries);
    _cacheThrough(proto);
  }
  let bound = entries.bound.get(mid);
  if (bound === undefined) entries.bound.set(mid, (bound = methodBoundp(obj, mid)));
  return bound ?? (Object.hasOwn(OBJECT_METHOD_TABLE, mid) || null);
}

/** @perf 5x — PERMANENT */
function _stringBound(obj: string, mid: string): boolean | null {
  const seat = rbCString.prototype as object;
  if (mid.endsWith("=") || mid in String.prototype || mid in seat) return methodBoundp(obj, mid);
  return Object.hasOwn(STRING_METHOD_TABLE, mid) || Object.hasOwn(OBJECT_METHOD_TABLE, mid) || null;
}

/** @perf 2x — PERMANENT */
function _ownBound(obj: object, mid: string): boolean | null {
  const own = Object.getOwnPropertyDescriptor(obj, mid)!;
  return "value" in own && own.value !== undefined ? true : methodBoundp(obj, mid);
}

/** @perf 3.7x — PERMANENT */
const _boundEntries = new WeakMap<object, { serial: number; bound: Map<string, boolean | null> }>();

type MethodEntry = AnyFunction | false | null;

type MethodTable = (recv: unknown, mid: string) => MethodEntry;

const eachEntry = (self: unknown, block?: unknown): unknown =>
  typeof block === "function"
    ? (aryEach as AnyFunction)(self, block)
    : toEnum(self as object, "each");

const HASH_ENTRIES: Record<string, AnyFunction> = {
  each: eachEntry,
  eachPair: eachEntry,
  toHash: (self) => self,
  toS: (self) => rbInspect(self),
  store: (self, key, value) => hashAset(self as object, key, value),
  set: (self, key, value) => hashAset(self as object, key, value),
  fetch: (self, ...args) => (fetch as AnyFunction)(self, ...args),
  delete: (self, ...args) => (hashDelete as AnyFunction)(self, ...args),
  clear: (self) => hashClear(self as object),
  get: (self, key) => hashAref(self as object, key),
  isEmpty: (self) =>
    self instanceof Map ? self.size === 0 : Object.keys(self as object).length === 0,
  isInclude: (self, key) =>
    self instanceof Map
      ? SET_ENTRIES.isInclude(self, key)
      : hasKey(self as object, key as PropertyKey),
};

const ARRAY_ENTRIES: Record<string, AnyFunction> = {
  each: eachEntry,
  get: (self, ...args) => (arySlice as AnyFunction)(self, ...args),
  isEmpty: (self) => (self as unknown[]).length === 0,
  isInclude: aryIncludes as AnyFunction,
};

const SET_ENTRIES: Record<string, AnyFunction> = {
  each: eachEntry,
  isEmpty: (self) => (self as Set<unknown>).size === 0,
  isInclude: (self, item) => {
    const set = self as Set<unknown>;
    if (set.has(item) || item === null || typeof item !== "object") return set.has(item);
    return [...set.keys()].some((key) => rbEql(key, item));
  },
};

const SYMBOL_ENTRIES: Record<string, AnyFunction> = {
  toS: (self) => (self as symbol).description!,
  name: (self) => (self as symbol).description!,
  id2name: (self) => (self as symbol).description!,
  toSym: (self) => self,
  toProc:
    (self) =>
    (recv: unknown, ...args: unknown[]) =>
      rbFSend(recv, self, ...args),
  inspect: (self) => rbInspect(self),
  compareTo: (self, other) => cmp(self, other),
  ...Object.fromEntries(
    ["casecmp", "isCasecmp", "matchOperator", "match", "isMatch", "get", "slice", "length"]
      .concat(["size", "isEmpty", "encoding", "isStartWith", "isEndWith"])
      .map((mid): [string, AnyFunction] => [
        mid,
        (self, ...args) =>
          /casecmp$/i.test(mid) && typeof args[0] !== "symbol"
            ? null
            : rbStrSend(
                (self as symbol).description!,
                mid,
                ...args.map((arg) => (typeof arg === "symbol" ? arg.description! : arg)),
              )[0],
      ]),
  ),
  ...Object.fromEntries(
    ["succ", "next", "upcase", "downcase", "capitalize", "swapcase"].map(
      (mid): [string, AnyFunction] => [
        mid,
        (self, ...args) =>
          Symbol.for(rbStrSend((self as symbol).description!, mid, ...args)[0] as string),
      ],
    ),
  ),
};

const NUMERIC_ENTRIES: Record<string, AnyFunction> = {
  isInfinite: (self) => {
    const value = (self as number | bigint).valueOf();
    return value === Infinity ? 1 : value === -Infinity ? -1 : null;
  },
  isFinite: (self) => typeof self === "bigint" || Number.isFinite((self as number).valueOf()),
  isOdd: (self) => BigInt(self as number | bigint) % 2n !== 0n,
  isEven: (self) => BigInt(self as number | bigint) % 2n === 0n,
  toF: (self) => toF(self),
  toI: (self) => toI(self),
};

/**
 * The method tables of the core classes whose JS values carry none of their
 * Ruby methods, keyed by the class {@link rbObjClass} answers (or one of its
 * superclasses): `rb_cString` (`vendor/ruby/v3.3.11/string.c:12121`),
 * `rb_cArray` (`array.c:8605`), `rb_cHash` (`hash.c:7140`, a `Map`), `Set`
 * (`lib/set.rb:216`), `rb_cNumeric` (`numeric.c:6156`),
 * `rb_cSymbol` (`vendor/ruby/v3.3.11/string.c:12290`, a JS symbol), `cDate`, `rb_cTime` and a JS `Date` (`ext/date/date_core.c:9604`, `time.c:5832`), and
 * `rb_cProc` (`proc.c:4290`), whose JS `length` and `name` are no Ruby method.
 * Each answers the {@link MethodEntry} its class holds for the name.
 */
const CORE_METHOD_TABLES: Map<unknown, MethodTable> = new Map<unknown, MethodTable>([
  [
    rbCString,
    (recv, mid) =>
      typeof recv === "string" || (recv instanceof String && mid === "actsLikeString")
        ? Object.hasOwn(STRING_METHOD_TABLE, mid)
          ? (self: unknown, ...args: unknown[]) =>
              rbStrSend(self instanceof String ? self.valueOf() : (self as string), mid, ...args)[0]
          : null
        : recv instanceof Uint8Array && Object.hasOwn(BINARY_METHOD_TABLE, mid)
          ? (BINARY_METHOD_TABLE[mid] as AnyFunction)
          : null,
  ],
  [
    String,
    (recv, mid) =>
      mid === "actsLikeString" ? CORE_METHOD_TABLES.get(rbCString)!(recv, mid) : null,
  ],
  [
    Uint8Array,
    (_recv, mid) =>
      Object.hasOwn(BINARY_METHOD_TABLE, mid) ? (BINARY_METHOD_TABLE[mid] as AnyFunction) : null,
  ],
  [
    Array,
    (_recv, mid) =>
      Object.hasOwn(ARRAY_METHOD_TABLE, mid)
        ? (ARRAY_METHOD_TABLE[mid] as AnyFunction)
        : Object.hasOwn(ARRAY_ENTRIES, mid)
          ? ARRAY_ENTRIES[mid]
          : null,
  ],
  [
    Map,
    (recv, mid) =>
      Object.hasOwn(HASH_ENTRIES, mid)
        ? HASH_ENTRIES[mid]
        : !(recv instanceof Map)
          ? _hashClassMethod(recv, mid)
          : null,
  ],
  [Set, (_recv, mid) => (Object.hasOwn(SET_ENTRIES, mid) ? SET_ENTRIES[mid] : null)],
  [
    rbCNumeric,
    (recv, mid) =>
      (typeof recv === "number" || typeof recv === "bigint" || recv instanceof Number) &&
      Object.hasOwn(NUMERIC_ENTRIES, mid) &&
      (typeof recv === "bigint" || Number.isInteger(recv) || (mid !== "isOdd" && mid !== "isEven"))
        ? NUMERIC_ENTRIES[mid]
        : null,
  ],
  [
    rbCNilClass,
    (_recv, mid) =>
      Object.hasOwn(NilClass, mid)
        ? (_self: unknown, ...args: unknown[]) => NilClass[mid](...args)
        : null,
  ],
  [
    rbCSymbol,
    (recv, mid) =>
      typeof recv === "symbol" && Object.hasOwn(SYMBOL_ENTRIES, mid) ? SYMBOL_ENTRIES[mid] : null,
  ],
  [Date, (recv, mid) => temporalMethod(recv, mid) ?? null],
  [rbCTime, (recv, mid) => temporalMethod(recv, mid) ?? null],
  [rbCDate, (recv, mid) => temporalMethod(recv, mid) ?? null],
  [
    rbCProc,
    (_recv, mid) =>
      mid === "call" ? rbProcCall : mid === "length" || mid === "name" ? false : null,
  ],
]);

function _hashClassMethod(recv: unknown, mid: string): MethodEntry {
  const proto = (rbObjClass(recv) as { prototype?: object }).prototype;
  if (proto === undefined || !DEFINED_METHODS.get(proto)?.has(mid)) return null;
  const entry = Object.getOwnPropertyDescriptor(proto, mid)!;
  if (!("value" in entry)) {
    const get = entry.get;
    return (self, ...args) => {
      if (args.length > 0) rbErrorArity(args.length, 0, 0);
      return get?.call(self);
    };
  }
  const value: unknown = entry.value;
  return typeof value === "function"
    ? (self: unknown, ...args: unknown[]) => (value as AnyFunction).apply(self, args)
    : null;
}

/** @perf 10% — PERMANENT */
function _coreMethodTable(klass: object): MethodTable | null {
  let table = _resolvedTables.get(klass);
  if (table !== undefined) return table;
  table = null;
  for (let k: unknown = klass; table === null && typeof k === "function";) {
    table = CORE_METHOD_TABLES.get(k) ?? null;
    k = Object.getPrototypeOf(k) as unknown;
  }
  _resolvedTables.set(klass, table);
  return table;
}

/** @perf 10% — PERMANENT */
const _resolvedTables = new WeakMap<object, MethodTable | null>();

const CORE_PROTOTYPES: ReadonlySet<unknown> = new Set([
  String.prototype,
  Number.prototype,
  BigInt.prototype,
  Symbol.prototype,
  Boolean.prototype,
  Array.prototype,
  Map.prototype,
  Set.prototype,
  Date.prototype,
  Uint8Array.prototype,
  Object.getPrototypeOf(Uint8Array.prototype),
  Function.prototype,
  Object.prototype,
  (globalThis as { Buffer?: { prototype: object } }).Buffer?.prototype,
]);

/**
 * `rb_method_entry` (`vendor/ruby/v3.3.11/vm_method.c:1229`): the entry the
 * receiver's ancestry holds for `mid`, which `method_boundp`
 * (`vm_method.c:1788-1818`) reads for `respond_to?` and `rb_f_send`
 * (`vm_eval.c:1330`) calls. The walk is the receiver's prototype chain, with
 * its class's core table read at the core prototype that stands for that
 * class, then `Enumerable`, the `Class` / `Module` table, the class seats,
 * `Object`'s table and the reopened seats.
 *
 * @noRailsEquivalent PERMANENT — Ruby core `rb_method_entry`.
 */
function rbMethodEntry(obj: unknown, mid: string): MethodEntry {
  if (typeof obj === "string" && Object.hasOwn(STRING_METHOD_TABLE, mid)) {
    return CORE_METHOD_TABLES.get(rbCString)!(obj, mid);
  }
  const rbClass = rbObjClass(obj);
  const table = CORE_METHOD_TABLES.get(rbClass) ?? _coreMethodTable(rbClass);
  let tabled = table === null;
  const klass = typeof obj === "function" && rbClass !== rbCProc;
  const attr = mid.endsWith("=") ? mid.slice(0, -1) : undefined;
  const writer = writerSpelling(attr);
  for (
    let o: object | null =
      typeof obj === "object" || typeof obj === "function"
        ? Object(obj)
        : Object.getPrototypeOf(Object(obj));
    o && !(klass && o === Function.prototype);
    o = Object.getPrototypeOf(o) as object | null
  ) {
    if (
      !tabled &&
      (o === obj ? rbClass === rbCProc : CORE_PROTOTYPES.has(o) || temporalTag(o) !== null)
    ) {
      tabled = true;
      const found = table!(obj, mid);
      if (found !== null) return found;
    }
    if (o === Uint8Array.prototype || o === Object.getPrototypeOf(Uint8Array.prototype)) continue;
    const entry = Object.hasOwn(o, mid) ? Object.getOwnPropertyDescriptor(o, mid) : undefined;
    if (UNDEF_HALVES.has(entry?.get as object)) return false;
    if (entry && !isAbsentHalf(entry.get)) {
      if (!("value" in entry)) {
        const get = entry.get;
        return (self, ...args) => {
          if (args.length > 0) rbErrorArity(args.length, 0, 0);
          return get?.call(self);
        };
      }
      const value: unknown = entry.value;
      if (typeof value === "function") {
        return (self, ...args) => (value as AnyFunction).apply(self, args);
      }
      if (value === undefined && UNDEF_METHOD_NAMES.get(o)?.has(mid)) return false;
      const reader: AnyFunction = (self, ...args) => {
        if (args.length > 0 && isPlainHash(self)) {
          throw new NoMethodError(
            `undefined method '${mid}' for ${nameErrMesgReceiver(self)}`,
            mid,
            args,
            false,
            { receiver: self },
          );
        }
        if (args.length > 0) rbErrorArity(args.length, 0, 0);
        return value;
      };
      if (klass || value === undefined) _dataReaders.add(reader);
      return reader;
    }
    const setter = attr === undefined ? undefined : Object.getOwnPropertyDescriptor(o, attr)?.set;
    if (setter !== undefined && !isAbsentHalf(setter)) {
      return (self, value) => setter.call(self, value);
    }
    const set = writer === undefined ? undefined : Object.getOwnPropertyDescriptor(o, writer);
    if (typeof set?.value === "function") {
      return (self, ...args) => (set.value as AnyFunction).apply(self, args);
    }
  }
  if (!tabled) {
    const found = table!(obj, mid);
    if (found !== null) return found;
  }
  if (Array.isArray(obj) && mid !== "constructor" && Object.hasOwn(enumerableModule(), mid)) {
    return (self, ...args) =>
      enumerableModule()[mid].call(
        { each: (block: (i: unknown) => void) => (self as unknown[]).forEach((i) => block(i)) },
        ...args,
      );
  }
  if (
    Object.hasOwn(ENUMERABLE_METHOD_TABLE, mid) &&
    (Array.isArray(obj) ||
      obj instanceof Set ||
      obj instanceof Map ||
      isPlainHash(obj) ||
      (typeof obj === "object" &&
        obj !== null &&
        typeof (obj as { [Symbol.iterator]?: unknown })[Symbol.iterator] === "function"))
  ) {
    return ENUMERABLE_METHOD_TABLE[mid] as AnyFunction;
  }
  if (klass && Object.hasOwn(CLASS_METHOD_TABLE, mid)) {
    return CLASS_METHOD_TABLE[mid] as AnyFunction;
  }
  for (
    let o: object | null =
      typeof obj === "function" ||
      (typeof obj === "object" &&
        obj !== null &&
        !(obj instanceof Number || obj instanceof Uint8Array))
        ? null
        : SPECIAL_CONST_CLASSES.has(rbClass)
          ? (rbClass.prototype as object)
          : null;
    o && o !== Object.prototype;
    o = Object.getPrototypeOf(o) as object | null
  ) {
    const value: unknown = Object.getOwnPropertyDescriptor(o, mid)?.value;
    if (typeof value === "function") {
      return (self, ...args) => (value as AnyFunction).apply(self, args);
    }
  }
  if (Object.hasOwn(OBJECT_METHOD_TABLE, mid)) return OBJECT_METHOD_TABLE[mid] as AnyFunction;
  const seated = reopenedSeatMethod(obj, mid);
  return seated === undefined ? null : (self, ...args) => seated.apply(self, args);
}

/**
 * `method_boundp` (`vendor/ruby/v3.3.11/vm_method.c:1788-1818`): whether
 * {@link rbMethodEntry} finds a bound entry. Answers `true` for a bound entry,
 * `false` for an undef entry and `null` where there is none.
 *
 * @noRailsEquivalent PERMANENT — Ruby core `method_boundp`.
 */
function methodBoundp(obj: unknown, mid: string): boolean | null {
  const entry = rbMethodEntry(obj, mid);
  return entry === null ? null : entry !== false && !_dataReaders.has(entry);
}

const _dataReaders = new WeakSet<AnyFunction>();

/** @perf 3.7x — PERMANENT */
function _chainEntry(obj: unknown, name: string): unknown {
  if (typeof obj === "string" && !(name in String.prototype)) return undefined;
  const proto =
    typeof obj === "object" && obj !== null && !Object.hasOwn(obj, name)
      ? (Object.getPrototypeOf(obj) as object | null)
      : null;
  let entries = proto === null ? undefined : _chainEntries.get(proto);
  if (proto !== null && (entries === undefined || entries.serial !== methodCacheSerial)) {
    entries = { serial: methodCacheSerial, values: new Map() };
    _chainEntries.set(proto, entries);
    _cacheThrough(proto);
  }
  if (entries !== undefined) {
    const cached = entries.values.get(name);
    if (cached !== undefined) return cached === _chainMiss ? undefined : cached;
  }
  let value: unknown;
  for (let o: object | null = Object(obj); o; o = Object.getPrototypeOf(o) as object | null) {
    if (Object.hasOwn(o, name)) {
      value = Object.getOwnPropertyDescriptor(o, name)?.value;
      break;
    }
  }
  entries?.values.set(name, value === undefined ? _chainMiss : value);
  return value;
}

/** @perf 16% — PERMANENT */
const _chainMiss: unique symbol = Symbol("chainMiss");

/** @perf 3.7x — PERMANENT */
const _chainEntries = new WeakMap<object, { serial: number; values: Map<string, unknown> }>();

/**
 * `Object#respond_to_missing?` (`obj_respond_to_missing`,
 * `vendor/ruby/v3.3.11/vm_method.c:3009`), the default a class's own
 * `respond_to_missing?` reaches through `super`: it answers false for every
 * name.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `obj_respond_to_missing`
 * (`vendor/ruby/v3.3.11/vm_method.c:3009`).
 */
export function objRespondToMissing(_obj: unknown, _mid: string, _priv: boolean): boolean {
  return false;
}

const writerSpellings = new Map<string, string>();

/**
 * The `setName` method that answers a Ruby writer `name=` (`rb_id_attrset`,
 * `vendor/ruby/v3.3.11/vm_method.c:1895`) when it is not a JS accessor's
 * setter, as {@link rbFSend} and {@link rbObjRespondTo} look it up.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function writerSpelling(attr: string | undefined): string | undefined {
  if (attr === undefined || attr.startsWith("_")) return undefined;
  let writer = writerSpellings.get(attr);
  if (writer === undefined) writerSpellings.set(attr, (writer = camelized(`set_${attr}`)));
  return writer;
}

/**
 * The `snake_case` to `camelCase` spelling of a Ruby ID `rb_f_send`
 * (`vendor/ruby/v3.3.11/vm_eval.c:1330`) would dispatch.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function camelized(name: string): string {
  return name.replace(/_([a-zA-Z\d])/g, (_, c: string) => c.toUpperCase());
}

/**
 * Thor's `name.tr("-", "_")` reversed (`rb_str_tr`,
 * `vendor/ruby/v3.3.11/string.c:8226`) for a CLI name: RFC 0171 decision 6.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function kebabCase(name: string): string {
  if (name.startsWith("_")) return name;
  return name
    .replace(/([a-z\d])([A-Z])/g, "$1-$2")
    .replace(/([A-Z])([A-Z][a-z])/g, "$1-$2")
    .replace(/[-_]+/g, "-")
    .toLowerCase();
}

function checkDefinition(mod: { prototype: object }, mid: string, inherit = true): boolean {
  const attr = mid.endsWith("=") ? mid.slice(0, -1) : undefined;
  const writer = writerSpelling(attr);
  for (
    let o: object | null = mod.prototype;
    o && o !== Object.prototype;
    o = inherit ? (Object.getPrototypeOf(o) as object | null) : null
  ) {
    const me = Object.getOwnPropertyDescriptor(o, mid);
    if (UNDEF_HALVES.has(me?.get as object)) return false;
    if (me && !isAbsentHalf(me.get)) return typeof me.value === "function" || me.get !== undefined;
    const setter = attr === undefined ? undefined : Object.getOwnPropertyDescriptor(o, attr)?.set;
    if (setter !== undefined && !isAbsentHalf(setter)) return true;
    if (
      writer !== undefined &&
      typeof Object.getOwnPropertyDescriptor(o, writer)?.value === "function"
    ) {
      return true;
    }
  }
  return inherit && mid === "toYaml";
}

const moduleIncludesKey = Symbol.for("@blazetrails/ruby-compat:moduleIncludes");

/**
 * `Module#method_defined?` (`rb_mod_method_defined`,
 * `vendor/ruby/v3.3.11/vm_method.c:2055`). A JS entry carries no visibility, so
 * every defined entry answers. A writer `name=` is
 * answered by a JS accessor's setter or a `setName` method, the entries
 * {@link rbFSend} dispatches to. A false `inherit` answers for `mod`'s
 * own method table only (`check_definition_visibility`, `vm_method.c:2000-2013`).
 * A receiver that defines `isMethodDefined` answers through it. A
 * plain-object module answers for its own
 * enumerable members, its instance methods, and with `inherit` for the
 * modules it recorded including.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbModMethodDefined(
  mod: { prototype: object } | { isMethodDefined(mid: string): boolean } | object,
  mid: string,
  inherit = true,
): boolean {
  if ("prototype" in mod) return checkDefinition(mod, mid, inherit);
  if ("isMethodDefined" in mod) return mod.isMethodDefined(mid);
  const me = Object.getOwnPropertyDescriptor(mod, mid);
  if (me?.enumerable) return typeof me.value === "function" || me.get !== undefined;
  if (!inherit) return false;
  const included = (mod as Record<symbol, Set<object> | undefined>)[moduleIncludesKey];
  return [...(included ?? [])].some((m) => rbModMethodDefined(m, mid));
}

/**
 * `Module#instance_methods` on a plain-object or class module
 * (`rb_class_instance_methods`, `vendor/ruby/v3.3.11/class.c:1889`): its own
 * instance methods, then with `includeSuper` those of the modules it recorded
 * including, leaving out a name it undefines.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbClassInstanceMethods(mod: object, includeSuper = true): string[] {
  if ("instanceMethods" in mod && typeof mod.instanceMethods === "function") {
    return mod.instanceMethods(includeSuper) as string[];
  }
  const table = typeof mod === "function" ? (mod as { prototype: object }).prototype : mod;
  const ary =
    table === mod
      ? Object.keys(mod).filter((mid) => rbModMethodDefined(mod, mid, false))
      : Object.getOwnPropertyNames(table).filter(
          (mid) =>
            mid !== "constructor" && checkDefinition(mod as { prototype: object }, mid, false),
        );
  if (!includeSuper) return ary;
  const included = (mod as Record<symbol, Set<object> | undefined>)[moduleIncludesKey];
  for (const m of included ?? []) {
    const mids =
      "prototype" in m
        ? Object.getOwnPropertyNames(m.prototype).filter(
            (mid) =>
              mid !== "constructor" && checkDefinition(m as { prototype: object }, mid, false),
          )
        : rbClassInstanceMethods(m);
    for (const mid of mids) {
      if (!ary.includes(mid) && !Object.hasOwn(table, mid)) ary.push(mid);
    }
  }
  return ary;
}

const UNDEF_HALVES = new WeakSet<object>();

function nextHalf(
  start: object | null,
  id: string,
  write: boolean,
): PropertyDescriptor | undefined {
  for (let o = start; o; o = Object.getPrototypeOf(o) as object | null) {
    const entry = Object.getOwnPropertyDescriptor(o, id);
    if (entry === undefined) continue;
    if ("value" in entry) return entry;
    const half = write ? entry.set : entry.get;
    if (half !== undefined && !isAbsentHalf(half)) return entry;
  }
  return undefined;
}

function absentHalf(id: string, write: boolean): (this: object, value?: unknown) => unknown {
  const owner = (recv: object): object | null => {
    for (let o: object | null = recv; o; o = Object.getPrototypeOf(o) as object | null) {
      const entry = Object.getOwnPropertyDescriptor(o, id);
      if ((write ? entry?.set : entry?.get) === half) return o;
    }
    return null;
  };
  const half = write
    ? function (this: object, value: unknown): void {
        const from = owner(this);
        const entry = nextHalf(from && Object.getPrototypeOf(from), id, true);
        if (!entry?.set) {
          throw new globalThis.TypeError(
            `Cannot set property ${id} of ${String(this)} which has only a getter`,
          );
        }
        entry.set.call(this, value);
      }
    : function (this: object): unknown {
        const from = owner(this);
        const entry = nextHalf(from && Object.getPrototypeOf(from), id, false);
        if (entry === undefined) return undefined;
        return "value" in entry ? entry.value : entry.get!.call(this);
      };
  ABSENT_HALVES.add(half);
  return half;
}

/**
 * Seats one half of the accessor `name` on `target`, the JS spelling of adding
 * the method entry `name` or `name=` to a method table (`rb_add_method`,
 * `vendor/ruby/v3.3.11/vm_method.c:1224`). A JS accessor is one descriptor, so
 * the half not given keeps `target`'s own, and where `target` has none it
 * defers to the next table up the prototype chain, as Ruby's method search
 * does for an entry the table lacks. `enumerable` is set on a plain-object
 * module, whose enumerable members are the instance methods `include()` copies
 * (docs/porting/modules.md, "A Ruby module is a JS object or a JS class").
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function defineAccessorHalf(
  target: object,
  name: string,
  half: { get?: () => unknown; set?: (value: unknown) => void; enumerable?: boolean },
): void {
  const existing = Object.getOwnPropertyDescriptor(target, name);
  Object.defineProperty(target, name, {
    configurable: true,
    enumerable: existing?.enumerable ?? half.enumerable ?? false,
    get: half.get ?? existing?.get ?? absentHalf(name, false),
    set: half.set ?? existing?.set ?? absentHalf(name, true),
  });
  rbClearMethodCache();
}

/**
 * `Module#undef_method` (`rb_mod_undef_method`,
 * `vendor/ruby/v3.3.11/vm_method.c:1973`). An undefined name raises `NameError`.
 * `name` and `name=` are one JS descriptor, so `name=` is undefined by a `"name="`
 * entry, which every lookup reads first, and `name` by a reader half that stops
 * the search and keeps the writer. On a plain-object module the undef entry
 * is an enumerable `undefined` member, written through to a reopenable
 * module's includers as {@link rbModDefineMethod} writes a method.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbModUndefMethod<K extends object>(klass: K, ...names: string[]): K {
  if ("undefMethod" in klass && typeof klass.undefMethod === "function") {
    klass.undefMethod(...names);
    return klass;
  }
  if (!("prototype" in klass)) {
    for (const name of names) {
      if (!rbModMethodDefined(klass, name)) {
        throw new NameError(`undefined method '${name}' for module '${rbModName(klass)}'`, name);
      }
      const inherited = new Set<unknown>();
      const ancestors: object[] = Object.hasOwn(klass, name) ? [] : [klass];
      for (let mod = ancestors.pop(); mod !== undefined; mod = ancestors.pop()) {
        if (!Object.hasOwn(mod, moduleIncludesKey)) continue;
        for (const nested of (mod as Record<symbol, Set<object>>)[moduleIncludesKey]) {
          const table =
            typeof nested === "function" ? (nested as { prototype: object }).prototype : nested;
          const me = Object.getOwnPropertyDescriptor(table, name);
          const copy: unknown = me?.value ?? me?.get;
          if (copy !== undefined) inherited.add(copy);
          ancestors.push(nested);
        }
      }
      let undefs = UNDEF_METHOD_NAMES.get(klass);
      if (!undefs) UNDEF_METHOD_NAMES.set(klass, (undefs = new Set()));
      undefs.add(name);
      rbModDefineMethod(klass, name, { value: undefined, writable: true, enumerable: true });
      for (const proto of _reopenableIncluders(klass)) {
        const own = Object.getOwnPropertyDescriptor(proto, name);
        if (own && inherited.has(own.value ?? own.get)) {
          Object.defineProperty(proto, name, {
            value: undefined,
            writable: true,
            configurable: true,
          });
        }
        const entry = Object.getOwnPropertyDescriptor(proto, name);
        if (!entry || !("value" in entry) || entry.value !== undefined) continue;
        let protoUndefs = UNDEF_METHOD_NAMES.get(proto);
        if (!protoUndefs) UNDEF_METHOD_NAMES.set(proto, (protoUndefs = new Set()));
        protoUndefs.add(name);
      }
    }
    return klass;
  }
  const mod = klass as K & { prototype: object };
  const proto = mod.prototype;
  for (const name of names) {
    if (!checkDefinition(mod, name)) {
      throw new NameError(`undefined method '${name}' for class '${rbModName(klass)}'`, name);
    }
    let undefs = UNDEF_METHOD_NAMES.get(proto);
    if (!undefs) UNDEF_METHOD_NAMES.set(proto, (undefs = new Set()));
    undefs.add(name);
    if (name.endsWith("=")) {
      Object.defineProperty(proto, name, { value: undefined, writable: true, configurable: true });
      continue;
    }
    let set: PropertyDescriptor["set"];
    for (let o: object | null = proto; o; o = Object.getPrototypeOf(o) as object | null) {
      const half = Object.getOwnPropertyDescriptor(o, name)?.set;
      if (half !== undefined && !isAbsentHalf(half)) {
        set = half;
        break;
      }
    }
    _ownHalves(proto, name, set === undefined ? ["get", "set"] : ["get"]);
    if (set !== undefined) {
      const get = (): undefined => undefined;
      UNDEF_HALVES.add(get);
      Object.defineProperty(proto, name, { configurable: true, get, set });
    } else {
      Object.defineProperty(proto, name, { value: undefined, writable: true, configurable: true });
    }
  }
  rbClearMethodCache();
  return klass;
}

const DISPLACED_INCLUDED = Symbol.for("@blazetrails/ruby-compat:displacedIncluded");
const INCLUDED_KEYS = Symbol.for("@blazetrails/ruby-compat:includedKeys");

/**
 * Mirrors: Ruby's Module#remove_method — vendor/ruby/v3.3.11/vm_method.c:1728
 * `rb_mod_remove_method`, on a plain-object or class module. On a
 * {@link reopenable} module `mid` also leaves every live includer whose own
 * `mid` is still the module's copy, and the method that copy displaced, a
 * lower module's or a prepender's own, is restored, as Ruby's includers share
 * the module's method table (`rb_include_module`, vendor/ruby/v3.3.11/class.c:1179).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — a Ruby core method, not a Rails one.
 */
export function rbModRemoveMethod<M extends object>(mod: M, ...mids: string[]): M {
  const table = (
    typeof mod === "function" ? (mod as { prototype: object }).prototype : mod
  ) as Record<string, unknown>;
  for (const mid of mids) {
    const removed = Object.getOwnPropertyDescriptor(table, mid);
    if (
      removed === undefined ||
      mid === "constructor" ||
      !(
        typeof removed.value === "function" ||
        removed.get !== undefined ||
        removed.set !== undefined
      ) ||
      (table === mod && !removed.enumerable)
    ) {
      throw new NameError(`method '${mid}' not defined in ${rbModName(mod) ?? "#<Module>"}`, mid);
    }
    rbClearMethodCache();
    delete table[mid];
    FILLED_HALVES.get(table)?.delete(mid);
    const displaced = Object.hasOwn(table, DISPLACED_INCLUDED)
      ? (table as Record<symbol, Record<string, unknown>>)[DISPLACED_INCLUDED]
      : undefined;
    const included =
      displaced === undefined ? undefined : Object.getOwnPropertyDescriptor(displaced, mid);
    if (included !== undefined) delete displaced![mid];
    const restore = (
      proto: object,
      isRestored: (fn: object) => boolean,
      included?: PropertyDescriptor,
    ): boolean => {
      const below = (half: "value" | "get" | "set"): unknown => {
        const fn = removed[half] as unknown;
        if (typeof fn !== "function") return undefined;
        const slot = superSlotFor(fn as (...args: never[]) => unknown, mid).slot;
        const seated: unknown = Object.hasOwn(proto, slot) ? Reflect.get(proto, slot) : undefined;
        return typeof seated === "function" && isRestored(seated) ? seated : undefined;
      };
      const value = below("value");
      const get = below("get");
      const set = below("set");
      if (value !== undefined) {
        Object.defineProperty(proto, mid, { value, writable: true, configurable: true });
      } else if (get !== undefined || set !== undefined) {
        Object.defineProperty(proto, mid, {
          get: (get ?? included?.get) as (() => unknown) | undefined,
          set: (set ?? included?.set) as ((v: unknown) => void) | undefined,
          configurable: true,
        });
      } else {
        return false;
      }
      return true;
    };
    const restored = restore(table, (value) => isWriteThroughCopy({ value }), included);
    if (!restored && included !== undefined) Object.defineProperty(table, mid, included);
    if (restored || included !== undefined) {
      (table as Record<symbol, Set<string> | undefined>)[INCLUDED_KEYS]?.add(mid);
    }
    for (const proto of _reopenableIncluders(mod)) {
      const own = Object.getOwnPropertyDescriptor(proto, mid);
      if (
        own === undefined ||
        own.value !== removed.value ||
        own.get !== removed.get ||
        own.set !== removed.set
      ) {
        continue;
      }
      if (!restore(proto, () => true)) delete (proto as Record<string, unknown>)[mid];
    }
  }
  return mod;
}

/**
 * `rb_attr` (`vendor/ruby/v3.3.11/vm_method.c:1863`). The half not being
 * defined is left to the next table ({@link defineAccessorHalf}); the ivar
 * lives in the `_`-prefixed field ({@link rbDeclareIvar}).
 */
function rbAttr(klass: object, id: string, read: boolean, write: boolean): void {
  const attriv = `_${id}`;
  const table: object = "prototype" in klass ? (klass.prototype as object) : klass;
  rbDeclareIvar(
    { prototype: table },
    `@${id.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)}`,
    attriv,
  );
  const previous = Object.getOwnPropertyDescriptor(table, id);
  if (table !== klass) _ownHalves(table, id, [read ? "get" : "set"]);
  defineAccessorHalf(table, id, {
    enumerable: table.constructor?.prototype !== table,
    ...(read
      ? {
          get(this: Record<string, unknown>) {
            return this[attriv] ?? null;
          },
        }
      : {}),
    ...(write
      ? {
          set(this: Record<string, unknown>, val: unknown) {
            this[attriv] = val;
          },
        }
      : {}),
  });
  if (table === klass && Object.hasOwn(klass, reopenable)) {
    const next = Object.getOwnPropertyDescriptor(klass, id)!;
    if (previous) Object.defineProperty(klass, id, previous);
    else delete (klass as Record<string, unknown>)[id];
    rbModDefineMethod(klass, id, next);
    for (const proto of _reopenableIncluders(klass)) {
      rbDeclareIvar(
        { prototype: proto },
        `@${id.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)}`,
        attriv,
      );
    }
  }
}

/**
 * `Module#attr_reader` (`rb_mod_attr_reader`, `vendor/ruby/v3.3.11/object.c:2279`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbModAttrReader(klass: object, ...argv: string[]): void {
  for (const id of argv) {
    rbAttr(klass, id, true, false);
  }
}

/**
 * `Module#attr_writer` (`rb_mod_attr_writer`, `vendor/ruby/v3.3.11/object.c:2335`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbModAttrWriter(klass: object, ...argv: string[]): void {
  for (const id of argv) {
    rbAttr(klass, id, false, true);
  }
}

/**
 * Ruby's `obj.to_sym` send: `String#to_sym` (`rb_str_intern`,
 * `vendor/ruby/v3.3.11/symbol.c:862`, bound at `vendor/ruby/v3.3.11/string.c:12212`)
 * and `Symbol#to_sym` (`vendor/ruby/v3.3.11/symbol.rb:8`). A JS string, a
 * binary String's bytes and a JS symbol answer the Symbol's code-only spelling
 * (`":name"`); no other core receiver defines `to_sym`, so the send dispatches
 * to a receiver's own `toSym` and otherwise raises `NoMethodError`. It is for a
 * position a developer writes, where `":name"` is already the Symbol and is its
 * own `to_sym`. A string that is data is always a String, `":name"` included:
 * {@link stringToSym} is `rb_str_intern` on it, as `rbStrToI` is to `toI`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function toSym(obj: unknown): string {
  if (typeof obj === "string") return isSymbol(obj) ? obj : stringToSym(obj);
  if (typeof obj === "symbol") return stringToSym(obj.description!);
  if (obj instanceof Uint8Array) return stringToSym(stringValue(obj));
  if (obj == null) throw new NoMethodError("undefined method 'to_sym' for nil", "to_sym");
  const own = (obj as { toSym?: unknown }).toSym;
  if (typeof own === "function") return own.call(obj) as string;
  throw new NoMethodError(
    `undefined method 'to_sym' for an instance of ${rbObjClassname(obj)}`,
    "to_sym",
    [],
    false,
    { receiver: obj },
  );
}

/**
 * Ruby's `obj.to_s` send, which answers as {@link rbObjAsString} does:
 * `String#to_s` (`rb_str_to_s`, `vendor/ruby/v3.3.11/string.c:6648`) is the
 * String unchanged, whatever it starts with, and `Symbol#to_s` (`rb_sym_to_s`,
 * `vendor/ruby/v3.3.11/string.c:11734`) is the name of a JS symbol. The name of
 * a code-only Symbol (`":name"`) is {@link symbolToS}.
 *
 * @nativeForm `x` kinds=string
 * @noRailsEquivalent PERMANENT
 */
export function toS(obj: string): string;
/** @noRailsEquivalent PERMANENT — Ruby core `rb_str_to_s` (`vendor/ruby/v3.3.11/string.c:6648`). */
export function toS(obj: Uint8Array): Uint8Array;
/** @noRailsEquivalent PERMANENT — Ruby core `rb_str_to_s` (`vendor/ruby/v3.3.11/string.c:6648`). */
export function toS(obj: string | Uint8Array): string | Uint8Array;
/** @noRailsEquivalent PERMANENT — Ruby core `rb_str_to_s` (`vendor/ruby/v3.3.11/string.c:6648`). */
export function toS(obj: unknown): string;
/** @noRailsEquivalent PERMANENT — Ruby core `rb_str_to_s` (`vendor/ruby/v3.3.11/string.c:6648`). */
export function toS(obj: unknown): string | Uint8Array {
  return rbObjAsString(obj);
}

/**
 * `Kernel#send` (`rb_f_send`, `vendor/ruby/v3.3.11/vm_eval.c:1330`): calls the nearest
 * entry for `mid` whatever its visibility. A zero-argument reader ported as a
 * JS accessor or a field answers through its getter or its value, as the Ruby
 * reader it ports would. `infinite?` is dispatched for a JS number and bigint,
 * whose prototypes carry no such member: `Float#infinite?`
 * (`rb_flo_is_infinite_p`, `vendor/ruby/v3.3.11/numeric.c:1992`) answers `1` /
 * `-1` for an infinity and `nil` otherwise, as `Integer#infinite?`
 * (`vendor/ruby/v3.3.11/numeric.rb:48`) always does. `odd?` and `even?` are
 * dispatched for an Integer alone (`rb_int_odd_p` / `rb_int_even_p`,
 * `vendor/ruby/v3.3.11/numeric.c:3564,3588`): a Float defines neither. A
 * predicate sent by its Ruby name (`:odd?`, the value Rails' `NUMBER_CHECKS`
 * holds) reaches those two arms and `OBJECT_METHOD_TABLE` by its `is`-prefixed
 * TS spelling; every other lookup, `method_missing` included, sees the name as
 * sent. An operator is sent by its
 * Ruby name (`">"`), which has no TS method spelling. `==` is {@link rbEqual},
 * which sends the receiver's own `==`, and `!=` its negation
 * (`rb_obj_not_equal`, `vendor/ruby/v3.3.11/object.c:248`). The four ordering
 * operators answer for the receivers that define them in Ruby: between two
 * numbers they are `Integer`'s and `Float`'s own (`rb_int_gt`,
 * `vendor/ruby/v3.3.11/numeric.c:4743`, and `rb_float_gt`, `:1753`), false for
 * a NaN operand and never raising; a number against
 * anything else, and any other `Comparable` receiver (a String, a Time or
 * Date, or an object defining `<=>`), go through `cmpint`
 * (`vendor/ruby/v3.3.11/compar.c:105-147`) and raise `ArgumentError` for a pair
 * `<=>` cannot place. Any other receiver, `nil` included, has no such method
 * and raises `NoMethodError`. `include?` is dispatched for the core receivers
 * {@link basicObjRespondTo} binds it for, when no entry of their own answers
 * (`vendor/ruby/v3.3.11/string.c:12215`, `array.c:8679`, `hash.c:7255`,
 * `lib/set.rb:393`). A Set or Hash looks a member up by `eql?`
 * (`rb_hash_has_key`, `hash.c:3671`), so an object a
 * JS `has` misses by identity is compared with `rb_eql` against each key.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `Kernel#send` (`vendor/ruby/v3.3.11/vm_eval.c:1330`).
 */
export function rbFSend(recv: unknown, mid: unknown, ...args: unknown[]): unknown {
  if (typeof mid === "string") {
    const ary = _aryMethod(recv, mid);
    if (ary !== undefined) return ary(recv, ...args);
    if (typeof recv === "string" && Object.hasOwn(STRING_METHOD_TABLE, mid)) {
      return rbStrSend(recv, mid, ...args)[0];
    }
  }
  if (args.length === 1 && typeof mid === "string" && typeof recv === "object" && recv !== null) {
    const write = _writerFor(recv, mid);
    if (write !== null) return write.call(recv, args[0]);
  }
  if (typeof mid === "string" && typeof recv === "object" && recv !== null) {
    if (args.length === 0) {
      const reader = _readerFor(recv, mid);
      if (reader !== null) return reader.call(recv);
    }
    const method = _methodFor(recv, mid);
    if (method !== null) return method.apply(recv, args);
  }
  return sendInternal(args.length + 1, [mid, ...args], recv);
}

/**
 * A method call at a ported call site whose receiver may be of a class without
 * the method, where `raise_method_missing` (`vendor/ruby/v3.3.11/vm_eval.c:971`)
 * raises `NoMethodError`. Answers `recv` when it defines `mid`, so the call
 * site reads `rbMethodCheck(unpacker, "read").read()`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbMethodCheck<T>(recv: T, mid: string): NonNullable<T> {
  if (recv != null && typeof (recv as Record<string, unknown>)[mid] === "function") return recv;
  throw new NoMethodError(
    `undefined method '${mid}' for ${nameErrMesgReceiver(recv)}`,
    mid,
    [],
    false,
    { receiver: recv },
  );
}

/**
 * `conversion_mismatch` (`vendor/ruby/v3.3.11/object.c:3132`): the `TypeError`
 * a conversion method raises for answering the wrong type.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function conversionMismatch(
  val: unknown,
  tname: string,
  method: string,
  result: unknown,
): never {
  const cname = rbObjClassname(val);
  throw new TypeError(
    `can't convert ${cname} to ${tname} (${cname}#${method} gives ${rbObjClassname(result)})`,
  );
}

/**
 * `rb_convert_type` (`vendor/ruby/v3.3.11/object.c:3141`): `val` itself when it
 * is a `type`, and otherwise what its `method` answers.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbConvertType<T>(
  val: unknown,
  type: abstract new (...args: never[]) => T,
  tname: string,
  method: string,
): T {
  if (val instanceof type) return val;
  const v = rbCheckFuncall(
    val,
    method.replace(/_(\w)/g, (_, c: string) => c.toUpperCase()),
  );
  if (v === undefined) {
    throw new TypeError(`can't convert ${rbBuiltinClassName(val)} into ${tname}`);
  }
  if (!(v instanceof type)) return conversionMismatch(val, tname, method, v);
  return v;
}

const RELOPS = new Map<string, (c: number) => boolean>([
  [">", (c) => c > 0],
  [">=", (c) => c >= 0],
  ["<", (c) => c < 0],
  ["<=", (c) => c <= 0],
]);

function isNumeric(value: unknown): value is number | bigint {
  return typeof value === "number" || typeof value === "bigint";
}

function isComparable(recv: unknown): boolean {
  if (typeof recv === "string" || recv instanceof Uint8Array) return true;
  if (typeof recv !== "object" || recv === null) return false;
  if (
    recv instanceof Date ||
    recv instanceof Number ||
    recv instanceof rbCTime ||
    temporalTag(recv) !== null
  ) {
    return true;
  }
  const { compareTo, cmp } = recv as { compareTo?: unknown; cmp?: unknown };
  return typeof compareTo === "function" || typeof cmp === "function";
}

function _operatorBound(recv: unknown, mid: string): boolean {
  if (mid === "==" || mid === "!=") return true;
  if (mid === "+") return isNumeric(recv) || typeof recv === "string" || Array.isArray(recv);
  return RELOPS.has(mid) && (isNumeric(recv) || isComparable(recv));
}

/**
 * A method table's undef entries (a plain-object module, a class prototype or
 * an includer's prototype), one per name: `rb_undef` adds a
 * `VM_METHOD_TYPE_UNDEF` entry for `id` alone (`vendor/ruby/v3.3.11/vm_method.c:1900-1923`),
 * so an unrelated member holding `undefined` is not one.
 *
 * @noRailsEquivalent PERMANENT
 */
export const UNDEF_METHOD_NAMES = new WeakMap<object, Set<string>>();

function sendInternal(argc: number, argv: [unknown, ...unknown[]], recv: unknown): unknown {
  const vid = argv[0];
  const name = typeof vid === "symbol" ? `:${vid.description}` : rbCheckStringType(vid);
  if (name === null) throw new TypeError(`${rbInspect(vid)} is not a symbol nor a string`);
  argc--;
  const mid = isSymbol(name) ? symbolToS(name) : name;
  const predicate = mid.endsWith("?") ? camelized(`is_${mid.slice(0, -1)}`) : mid;
  if (argc === 1) {
    const other = argv[1];
    if (mid === "==") return rbEqual(recv, other);
    if (mid === "!=") {
      const result: unknown = rbEqual(recv, other);
      /** @inventedArm if — PERMANENT */
      if (result instanceof Promise) {
        throw new TypeError("== answered a promise for the receiver of !=: await its equals", {
          cause: new Thread(() => result),
        });
      }
      return !result;
    }
    if (mid === "+" && (isNumeric(recv) || typeof recv === "string" || Array.isArray(recv))) {
      return rbPlus(recv, other);
    }
    const relop = RELOPS.get(mid);
    if (relop !== undefined && isNumeric(recv) && isNumeric(other)) {
      return relop(recv < other ? -1 : recv > other ? 1 : recv == other ? 0 : NaN);
    }
    if (relop !== undefined && (isNumeric(recv) || isComparable(recv))) {
      const real = (x: unknown) =>
        isNumeric(x) || rbFloatTypeP(x) || (x instanceof rbCNumeric && "isNan" in x);
      const nan = (x: unknown) =>
        rbFloatTypeP(x)
          ? Number.isNaN(x.valueOf())
          : (x as { isNan?(): boolean } | null)?.isNan?.() === true;
      if (real(recv) && (real(other) || other instanceof Rational) && (nan(recv) || nan(other))) {
        return false;
      }
      return relop(rbCmpint(cmp(recv, other), recv, other));
    }
  }
  const entry =
    rbMethodEntry(recv, mid) ??
    ((predicate === "isOdd" || predicate === "isEven") && isNumeric(recv)
      ? CORE_METHOD_TABLES.get(rbCNumeric)!(recv, predicate)
      : predicate !== mid && Object.hasOwn(OBJECT_METHOD_TABLE, predicate)
        ? (OBJECT_METHOD_TABLE[predicate] as AnyFunction)
        : mid === "toS"
          ? (OBJECT_METHOD_TABLE.to_s as AnyFunction)
          : mid === "new" && rbObjClass(recv) === rbCClass
            ? (klass: unknown, ...args: unknown[]) => new (klass as AnyClass)(...args)
            : null);
  if (entry) return entry(recv, ...argv.slice(1));

  const obj = Object(recv) as Record<string, unknown>;
  if (typeof obj.methodMissing === "function") {
    return (obj.methodMissing as AnyFunction).call(recv, mid, ...argv.slice(1));
  }
  if (mid === "isInclude" && recv == null) {
    throw new NoMethodError("undefined method 'include?' for nil", "include?");
  }
  const d =
    recv == null
      ? "nil"
      : recv === true
        ? "true"
        : recv === false
          ? "false"
          : `an instance of ${rbObjClassname(recv)}`;
  throw new NoMethodError(`undefined method '${mid}' for ${d}`, mid, argv.slice(1), false, {
    receiver: recv,
  });
}

type AnyFunction = (...args: unknown[]) => unknown;
type AnyClass = new (...args: unknown[]) => unknown;

/** @perf 500ns — PERMANENT */
function _aryMethod(recv: unknown, mid: string): AnyFunction | undefined {
  return Array.isArray(recv) &&
    Object.hasOwn(ARRAY_METHOD_TABLE, mid) &&
    Object.getPrototypeOf(recv) === Array.prototype &&
    !Object.hasOwn(recv, mid)
    ? (ARRAY_METHOD_TABLE[mid] as AnyFunction)
    : undefined;
}

/** @perf 100ns — PERMANENT */
function _writerFor(recv: object, mid: string): AnyFunction | null {
  let entry = _writerEntries.get(mid);
  if (entry === undefined) {
    const n = mid.length;
    const attr = mid.slice(0, -1);
    entry =
      n < 2 || mid.charCodeAt(n - 1) !== 61 || !/\w/.test(mid[n - 2])
        ? null
        : { mid, attr, writer: writerSpelling(attr), proto: null, serial: -1, write: null };
    _writerEntries.set(mid, entry);
  }
  if (entry === null) return null;
  const proto = Object.getPrototypeOf(recv) as object | null;
  if (proto === null) return null;
  if (entry.proto !== proto || entry.serial !== methodCacheSerial) {
    entry.proto = proto;
    entry.serial = methodCacheSerial;
    entry.write = null;
    _cacheThrough(proto);
    if (!(proto instanceof Date || proto === Date.prototype || temporalTag(proto) !== null)) {
      for (let o: object | null = proto; o; o = Object.getPrototypeOf(o) as object | null) {
        const desc = Object.getOwnPropertyDescriptor(o, entry.mid);
        if (typeof desc?.value === "function") entry.write = desc.value as AnyFunction;
        if (desc) break;
        const setter = Object.getOwnPropertyDescriptor(o, entry.attr)?.set;
        if (setter && !isAbsentHalf(setter)) {
          entry.write = setter as AnyFunction;
          break;
        }
        const set =
          entry.writer === undefined ? undefined : Object.getOwnPropertyDescriptor(o, entry.writer);
        if (typeof set?.value === "function") {
          entry.write = set.value as AnyFunction;
          break;
        }
      }
    }
  }
  if (
    entry.write === null ||
    Object.hasOwn(recv, entry.mid) ||
    Object.hasOwn(recv, entry.attr) ||
    (entry.writer !== undefined && Object.hasOwn(recv, entry.writer))
  ) {
    return null;
  }
  return entry.write;
}

/** @perf 200ns — PERMANENT */
function _readerFor(recv: object, mid: string): AnyFunction | null {
  const proto = Object.getPrototypeOf(recv) as object | null;
  if (proto === null) return null;
  const entries = _methodEntries.get(proto);
  if (entries === undefined || entries.serial !== methodCacheSerial) return null;
  const reader = entries.readers.get(mid);
  return reader === undefined || Object.hasOwn(recv, mid) ? null : reader;
}

/** @perf 240ns — PERMANENT */
function _methodFor(recv: object, mid: string): AnyFunction | null {
  const proto = Object.getPrototypeOf(recv) as object | null;
  if (proto === null) return null;
  let entries = _methodEntries.get(proto);
  if (entries === undefined || entries.serial !== methodCacheSerial) {
    entries = { serial: methodCacheSerial, methods: new Map(), readers: new Map() };
    _methodEntries.set(proto, entries);
    _cacheThrough(proto);
  }
  let method = entries.methods.get(mid);
  if (method === null) return null;
  if (method === undefined) {
    method = _methodMiss(recv, mid, proto, entries);
    if (method === null) return null;
  }
  return (recv as Record<string, unknown>)[mid] === method && !Object.hasOwn(recv, mid)
    ? method
    : null;
}

/** @perf 30ns — PERMANENT */
function _methodMiss(
  recv: object,
  mid: string,
  proto: object,
  entries: { methods: Map<string, AnyFunction | null>; readers: Map<string, AnyFunction> },
): AnyFunction | null {
  let method: AnyFunction | undefined;
  if (
    mid === "==" ||
    mid === "!=" ||
    mid === "+" ||
    RELOPS.has(mid) ||
    mid.endsWith("=") ||
    recv instanceof Date ||
    recv instanceof Uint8Array ||
    recv instanceof rbCDate ||
    temporalTag(recv) !== null
  ) {
    return null;
  }
  for (let o: object | null = proto; o; o = Object.getPrototypeOf(o) as object | null) {
    if (CORE_PROTOTYPES.has(o) && (_coreMethodTable(rbObjClass(recv))?.(recv, mid) ?? null)) {
      entries.methods.set(mid, null);
      return null;
    }
    const desc = Object.getOwnPropertyDescriptor(o, mid);
    if (desc === undefined) continue;
    if (typeof desc.value !== "function") {
      const get = desc.get;
      if (get !== undefined && !isAbsentHalf(get) && !UNDEF_HALVES.has(get)) {
        entries.methods.set(mid, null);
        entries.readers.set(mid, get as AnyFunction);
      }
      return null;
    }
    method = desc.value as AnyFunction;
    break;
  }
  if (method === undefined) return null;
  entries.methods.set(mid, method);
  return method;
}

/** @perf 240ns — PERMANENT */
const _methodEntries = new WeakMap<
  object,
  { serial: number; methods: Map<string, AnyFunction | null>; readers: Map<string, AnyFunction> }
>();

/** @perf 100ns — PERMANENT */
const _writerEntries = new Map<
  string,
  {
    mid: string;
    attr: string;
    writer: string | undefined;
    proto: object | null;
    serial: number;
    write: AnyFunction | null;
  } | null
>();

/**
 * `rb_check_funcall` (`vendor/ruby/v3.3.11/vm_eval.c:687`): the call when the
 * receiver responds to `mid`, else `undefined`, MRI's `Qundef`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbCheckFuncall(recv: unknown, mid: string, ...args: unknown[]): unknown {
  if (!rbObjRespondTo(recv, mid)) return undefined;
  return sendInternal(args.length + 1, [mid, ...args], recv);
}

/**
 * `rb_obj_respond_to` (`vendor/ruby/v3.3.11/vm_method.c:2934`) — the SEND of
 * `respond_to?`, which `vm_respond_to` (`vm_method.c:2882`) routes through an
 * overridden `respond_to?` when the receiver's class defines one (as
 * `ActiveModel::AttributeMethods` does) — with no private-methods argument,
 * since a JS entry carries no visibility (`vm_method.c:2896-2905`) — and otherwise
 * falls back to {@link basicObjRespondTo} (`vm_method.c:2945`). Like
 * `method_entry_get` there, `respond_to?` is found by descriptor lookup, never
 * by a property read a `method_missing` Proxy's `get` trap would answer. An
 * overridden `respond_to?` is spelled `isRespondTo`, never `respondTo`, which
 * is a Rails method of its own (`MimeResponds#respond_to`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `rb_obj_respond_to`
 * (`vendor/ruby/v3.3.11/vm_method.c:2934`).
 */
export function rbObjRespondTo(obj: unknown, mid: string): boolean {
  const isRespondTo = _chainEntry(obj, "isRespondTo");
  if (typeof isRespondTo === "function") {
    const result = (isRespondTo as (mid: string) => unknown).call(obj, mid);
    /** @inventedArm if — PERMANENT */
    if (result instanceof Promise) {
      throw new TypeError(`respond_to? answered a promise for #${mid}: await isRespondTo`, {
        cause: new Thread(() => result),
      });
    }
    return result != null && result !== false;
  }
  return basicObjRespondTo(obj, mid);
}

/**
 * `rb_builtin_class_name` (`vendor/ruby/v3.3.11/error.c:1216`), which the conversion
 * errors name their operand by: `builtin_class_name` (`error.c:1189`) answers
 * the LOWERCASE `"nil"` / `"true"` / `"false"` for those three immediates —
 * `Float(nil)` is `can't convert nil into Float`, not `NilClass` — and
 * everything else falls through to {@link rbObjClassname}.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `rb_builtin_class_name` (`vendor/ruby/v3.3.11/error.c:1216`).
 */
export function rbBuiltinClassName(x: unknown): string {
  if (x === null || x === undefined) return "nil";
  if (x === true) return "true";
  if (x === false) return "false";
  return rbObjClassname(x);
}

/**
 * `rb_inspect` (`vendor/ruby/v3.3.11/object.c:704`) over the core classes a JS value
 * can be: `nil`, `true` / `false`, Integer and Float, Symbol, String (an
 * ASCII-8BIT one is a `Uint8Array`, its high bytes `\xHH`), Array and Hash.
 * Anything else falls through to the receiver's own `inspect`.
 *
 * The default arm is `to_s`, not Ruby's `#<Foo:0x… @a=1>` (`rb_obj_inspect`,
 * `vendor/ruby/v3.3.11/object.c:764`): reproducing that needs an object id JS does not
 * expose. Callers hand this plain data structures only, so the arm is unreached
 * today — a caller that does pass a class instance gets its `to_s`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `rb_inspect` (`vendor/ruby/v3.3.11/object.c:704`).
 */
export function rbInspect(value: unknown): string {
  return inspectValue(value, new Set());
}

/**
 * Node's `util.inspect` (`console.log`, an assertion diff, a spy matcher)
 * renders an object by walking its fields, where Ruby's `p`
 * (`rb_p`, `vendor/ruby/v3.3.11/io.c:9023`) prints `rb_inspect(obj)`. This
 * defines the `nodejs.util.inspect.custom` hook on `klass` as its own
 * `inspect`, so a class that ports `inspect` is printed by it.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbDefineInspectCustom(klass: { prototype: { inspect(): unknown } }): void {
  Object.defineProperty(klass.prototype, Symbol.for("nodejs.util.inspect.custom"), {
    value(this: { inspect(): unknown }) {
      return this.inspect();
    },
    writable: true,
    configurable: true,
  });
}

/**
 * `rb_obj_inspect` (`vendor/ruby/v3.3.11/object.c:783-795`), Ruby's `Kernel#inspect`:
 * `#<Class:0x… @ivar=value, …>`, or `rb_any_to_s` when there are no ivars.
 * A trails field `fooBar` / `_fooBar` is Ruby's `@foo_bar`. JS exposes no
 * object address, so each object is assigned a stable one on first inspection.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbObjInspect(obj: object): string {
  const ivars = Object.keys(obj);
  if (ivars.length === 0) return rbAnyToS(obj);
  const str = rbAnyToS(obj).slice(0, -1);
  if (objInspectRecursing.has(obj)) return `${str} ...>`;
  objInspectRecursing.add(obj);
  try {
    return `${str} ${ivars
      .map(
        (name) =>
          `@${name
            .replace(/^_/, "")
            .replace(/([a-z\d])([A-Z])/g, "$1_$2")
            .toLowerCase()}=${rbInspect((obj as Record<string, unknown>)[name])}`,
      )
      .join(", ")}>`;
  } finally {
    objInspectRecursing.delete(obj);
  }
}

/**
 * `rb_any_to_s` (`vendor/ruby/v3.3.11/object.c:693-701`), `Kernel#to_s`:
 * `#<Class:0x…>`. JS exposes no object address, so each object is assigned a
 * stable one on first use. A JS function is Ruby's `Proc`, whose `to_s`
 * (`proc_to_s`, `vendor/ruby/v3.3.11/proc.c:1595`) opens the same way.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbAnyToS(obj: object): string {
  const cname = typeof obj === "function" ? "Proc" : rbModToS(obj.constructor);
  return `#<${cname}:${objAddress(obj)}>`;
}

function objAddress(obj: object): string {
  let address = objAddresses.get(obj);
  if (address === undefined) {
    address = nextObjAddress += 8;
    objAddresses.set(obj, address);
  }
  return `0x${address.toString(16).padStart(16, "0")}`;
}

/**
 * `rb_obj_id` (`vendor/ruby/v3.3.11/gc.c:4975`), `Kernel#object_id`. A heap
 * object answers a stable integer handed out on first use, starting at
 * `OBJ_ID_INITIAL` and `OBJ_ID_INCREMENT` apart (`gc.c:3826-3827`, a 40-byte
 * `RVALUE` on 64-bit). A special constant answers its own `VALUE`
 * (`rb_find_object_id`, `gc.c:4883-4898`): `nil` is 4, `true` 20, `false` 0
 * (`vendor/ruby/v3.3.11/include/ruby/internal/special_consts.h:98-100`), a
 * Fixnum `n` is `2n + 1`, and a flonum is the rotated bits
 * `rb_float_new_inline` packs it into
 * (`vendor/ruby/v3.3.11/internal/numeric.h:243-262`).
 *
 * @boundary: a JS `number` is the seat for both `Integer` and `Float`, read
 *  off the value as {@link rbObjClassname} reads it, so `1.0`, `0.0` and `-0`
 *  answer the Fixnum id where MRI answers a flonum's. A JS string has no
 *  identity, so each send hands out a fresh id, as a fresh `String` would get;
 *  a Symbol's static id is not modelled. A Bignum and a Float outside the
 *  flonum range are heap objects in MRI and get a fresh id the same way. An id
 *  past `Number.MAX_SAFE_INTEGER` is a bigint.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbObjId(obj: object): number;
/** @noRailsEquivalent PERMANENT — Ruby core `rb_obj_id` (`vendor/ruby/v3.3.11/gc.c:4975`). */
export function rbObjId(obj: unknown): number | bigint;
/** @noRailsEquivalent PERMANENT — Ruby core `rb_obj_id` (`vendor/ruby/v3.3.11/gc.c:4975`). */
export function rbObjId(obj: unknown): number | bigint {
  if (typeof obj === "number" && !Number.isInteger(obj)) {
    flonumBits.setFloat64(0, obj);
    const v = flonumBits.getBigUint64(0);
    const bits = Number((v >> 60n) & 0x7n);
    if (v !== 0x3000000000000000n && ((bits - 3) & ~0x01) === 0) {
      const rotated = BigInt.asUintN(64, (v << 3n) | (v >> 61n));
      return fixId(BigInt.asIntN(64, (rotated & ~0x01n) | 0x02n));
    }
  } else if (typeof obj === "number" || typeof obj === "bigint") {
    const n = BigInt(obj);
    if (n >= FIXNUM_MIN && n <= FIXNUM_MAX) return fixId(2n * n + 1n);
  } else if (obj === null || obj === undefined) {
    return 4;
  } else if (obj === true) {
    return 20;
  } else if (obj === false) {
    return 0;
  } else if (typeof obj === "object" || typeof obj === "function") {
    let id = objIds.get(obj);
    if (id === undefined) {
      id = nextObjectId;
      nextObjectId += OBJ_ID_INCREMENT;
      objIds.set(obj, id);
    }
    return id;
  }
  const id = nextObjectId;
  nextObjectId += OBJ_ID_INCREMENT;
  return id;
}

function fixId(id: bigint): number | bigint {
  const n = Number(id);
  return Number.isSafeInteger(n) ? n : id;
}

const FIXNUM_MAX = (1n << 62n) - 1n;
const FIXNUM_MIN = -(1n << 62n);
const flonumBits = new DataView(new ArrayBuffer(8));
const OBJ_ID_INCREMENT = 20;
const OBJ_ID_INITIAL = OBJ_ID_INCREMENT * 2;
const objIds = new WeakMap<object, number>();
let nextObjectId = OBJ_ID_INITIAL;
const objInspectRecursing = new Set<object>();
const objAddresses = new WeakMap<object, number>();
let nextObjAddress = 0x7f0000000000;

/**
 * The dispatch under the `rb_exec_recursive` stack its collection arms are
 * wrapped in (`vendor/ruby/v3.3.11/hash.c:3487`, `vendor/ruby/v3.3.11/array.c:2918`).
 * `recursing` is that stack, which `rb_exec_recursive` keeps per-thread.
 */
function inspectValue(value: unknown, recursing: Set<object>): string {
  if (value == null) return "nil";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number" || value instanceof Number) return floToS(value);
  if (typeof value === "bigint") return String(value);
  if (typeof value === "symbol") return symInspect(`:${value.description}`);
  if (isSymbol(value)) return symInspect(value);
  if (typeof value === "string") return stringInspect(value);
  if (value instanceof Uint8Array) {
    const binaryInspect = (ascii: string) =>
      stringInspect(ascii)
        .slice(1, -1)
        .replace(/(?<!\\)((?:\\\\)*)\\u00([0-7][0-9A-F])/g, "$1\\x$2");
    let ascii = "";
    let result = "";
    for (const byte of value) {
      if (byte < 0x80) {
        ascii += String.fromCharCode(byte);
        continue;
      }
      result += binaryInspect(ascii) + `\\x${byte.toString(16).toUpperCase()}`;
      ascii = "";
    }
    return `"${result}${binaryInspect(ascii)}"`;
  }
  if (Array.isArray(value) || value instanceof Map) {
    const inspect = (value as { inspect?: unknown }).inspect;
    if (typeof inspect === "function") return String((inspect as () => unknown).call(value));
  }
  if (Array.isArray(value)) return inspectAry(value, recursing);
  if ((isPlainHash(value) || isModuleObject(value)) && classpaths.has(value)) {
    return rbModToS(value);
  }
  if (isPlainHash(value) || value instanceof Map) return inspectHash(value, recursing);
  if (value instanceof RegExp) return regDesc(value);
  if (value instanceof Set) return setInspect(value, recursing);
  const own = (value as { inspect?: unknown }).inspect;
  if (typeof own === "function") return String((own as () => unknown).call(value));
  if (value instanceof Error) return excInspect(value);
  if (
    typeof value === "function" &&
    Object.getOwnPropertyDescriptor(value, "prototype")?.writable === false
  ) {
    return rbModToS(value);
  }
  if (typeof value === "function") return rbAnyToS(value);
  if (value instanceof Date || temporalTag(value) !== null) {
    const str: unknown = rbObjAsString(value);
    if (typeof str === "string") return str;
  }
  if (typeof value === "object" && !(value instanceof Uint8Array)) return rbObjInspect(value);
  return String(value);
}

/** `Set#inspect` (`vendor/ruby/v3.3.11/lib/set.rb:811-823`). */
function setInspect(set: Set<unknown>, recursing: Set<object>): string {
  if (recursing.has(set)) return `#<${rbObjClassname(set)}: {...}>`;
  recursing.add(set);
  try {
    return `#<${rbObjClassname(set)}: {${inspectAry([...set], recursing).slice(1, -1)}}>`;
  } finally {
    recursing.delete(set);
  }
}

/** `exc_inspect` (`vendor/ruby/v3.3.11/error.c:1677-1703`), `Exception#inspect`. */
function excInspect(exc: Error): string {
  const klass = rbObjClassname(exc);
  const str = exc.message;
  if (str.length === 0) return klass;
  if (str.includes("\n")) return `#<${klass}:${stringInspect(str)}>`;
  return `#<${klass}: ${str}>`;
}

/**
 * `sym_inspect` (`vendor/ruby/v3.3.11/string.c:11692`). An ASCII-only name is
 * interned US-ASCII (`vendor/ruby/v3.3.11/symbol.c:787`), whose `inspect` escapes a
 * control character as `\xHH`, not `\u00HH`.
 */
function symInspect(sym: string): string {
  const name = sym.slice(1);
  if (strSymnameP(name)) return sym;
  return `:${ASCII_ONLY.test(name) ? inspectValue(new TextEncoder().encode(name), new Set()) : stringInspect(name)}`;
}

// eslint-disable-next-line no-control-regex
const ASCII_ONLY = /^[\x00-\x7f]*$/;

const SYM_OPERATOR = /^(?:\[\]=?|<=>|<<|<=|<|>>|>=|>|=~|===?|\*\*?|[+-]@?|[|^&/%~`]|!=|!~|!)$/;
const SYM_SPECIAL_GLOBAL = /^\$(?:[~*$?!@/\\;,.=:<>"&`'+0]|\d+|-[\p{L}\p{N}_])$/u;
const SYM_PREFIXED_IDENT = /^(?:@@?|\$)[\p{L}_\P{ASCII}][\p{L}\p{N}_\P{ASCII}]*$/u;
const SYM_IDENT = /^[\p{L}_\P{ASCII}][\p{L}\p{N}_\P{ASCII}]*[?!=]?$/u;
/** `sym_printable` (`vendor/ruby/v3.3.11/string.c:11614`). */
function symPrintable(name: string): boolean {
  for (const ch of name) if (!rbEncIsprint(ch.codePointAt(0)!)) return false;
  return true;
}

function strSymnameP(name: string): boolean {
  if (!symPrintable(name)) return false;
  return (
    SYM_OPERATOR.test(name) ||
    SYM_SPECIAL_GLOBAL.test(name) ||
    SYM_PREFIXED_IDENT.test(name) ||
    SYM_IDENT.test(name)
  );
}

/**
 * `rb_reg_desc` (`vendor/ruby/v3.3.11/re.c:456-481`): the source between
 * slashes, then `option_to_str` (`re.c:322-330`) in its `m`, `i`, `x` order.
 * Ruby's multiline option is JS's `dotAll` flag, and JS has no extended flag.
 */
function regDesc(re: RegExp): string {
  let opts = "";
  if (re.dotAll) opts += "m";
  if (re.ignoreCase) opts += "i";
  return `/${re.source}/${opts}`;
}

function symbolKeys(hash: object): symbol[] {
  return Object.getOwnPropertySymbols(hash).filter(
    (key) =>
      Object.prototype.propertyIsEnumerable.call(hash, key) &&
      Symbol.keyFor(key)?.startsWith("@blazetrails/") === false,
  );
}

/**
 * `inspect_hash` (`vendor/ruby/v3.3.11/hash.c:3459`) under the `rb_exec_recursive`
 * (`hash.c:3487`) its caller wraps it in: a hash already on the recursion
 * stack renders as `"{...}"` rather than recursing forever.
 *
 * It sits beside {@link rbInspect} rather than in `hash.ts` because the
 * recursion stack is threaded through it and {@link inspectAry} alike, and a
 * value graph alternates between the two.
 */
function inspectHash(
  hash: Record<string, unknown> | Map<unknown, unknown>,
  recursing: Set<object>,
): string {
  if (recursing.has(hash)) return "{...}";
  const pairs: [unknown, unknown][] =
    hash instanceof Map
      ? [...hash.entries()]
      : [...Object.keys(hash), ...symbolKeys(hash)].map((key) => [key, hash[key as string]]);
  if (pairs.length === 0) return "{}";
  recursing.add(hash);
  try {
    return `{${pairs
      .map(([key, value]) => `${inspectValue(key, recursing)}=>${inspectValue(value, recursing)}`)
      .join(", ")}}`;
  } finally {
    recursing.delete(hash);
  }
}

/**
 * `rb_hash_inspect` (`vendor/ruby/v3.3.11/hash.c:3483`), `Hash#inspect` itself:
 * a subclass's own `inspect` is not dispatched to for the receiver, only for
 * the values in it.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbHashInspect(hash: Map<unknown, unknown>): string {
  return inspectHash(hash, new Set());
}

/**
 * `rb_ary_inspect` (`vendor/ruby/v3.3.11/array.c:2918`), `Array#inspect`
 * itself, the Array twin of {@link rbHashInspect}.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbAryInspect(ary: unknown[]): string {
  return inspectAry(ary, new Set());
}

/**
 * `inspect_ary` (`vendor/ruby/v3.3.11/array.c:2888`) under the `rb_exec_recursive`
 * `rb_ary_inspect` (`array.c:2918`) wraps it in — the Array twin of
 * {@link inspectHash}, down to the `"[...]"` recursive slot.
 */
function inspectAry(ary: unknown[], recursing: Set<object>): string {
  if (recursing.has(ary)) return "[...]";
  recursing.add(ary);
  try {
    return `[${ary.map((element) => inspectValue(element, recursing)).join(", ")}]`;
  } finally {
    recursing.delete(ary);
  }
}

/**
 * `RB_TYPE_P(obj, T_HASH)` (`vendor/ruby/v3.3.11/include/ruby/internal/value_type.h:122`)
 * for the object-literal half of a trails Hash: an object whose prototype
 * chain reaches `Object.prototype` through no class.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function isPlainHash(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) return false;
  for (
    let proto: object | null = Object.getPrototypeOf(value);
    proto !== null;
    proto = Object.getPrototypeOf(proto)
  ) {
    if (proto === Object.prototype) return true;
    const klass: unknown = Object.getOwnPropertyDescriptor(proto, "constructor")?.value;
    if (typeof klass === "function" && klass.prototype === proto) return false;
  }
  return true;
}

/**
 * `RTEST` (`vendor/ruby/v3.3.11/include/ruby/internal/special_consts.h:138` `RB_TEST`):
 * false only for `nil` and `false`, where a JS truthiness test is also false
 * for `0`, `""` and `NaN`.
 *
 * @nativeForm `x != null && x !== false` kinds=string,number,array,object
 * @noRailsEquivalent PERMANENT
 */
export function rtest<T>(obj: T): obj is Exclude<T, null | undefined | false> {
  return obj !== null && obj !== undefined && obj !== false;
}

/**
 * Ruby's `obj.nil?` send: `NilClass#nil?` is `rb_true`
 * (`vendor/ruby/v3.3.11/object.c:4425`) and `Kernel#nil?` is `rb_false`
 * (`object.c:4371`), which a class may override
 * (`ActiveRecord::Relation::QueryAttribute#nil?`). JS has no method on `null`
 * or `undefined`, the two spellings of Ruby's `nil`, so the send is a
 * function; an override is spelled `isNil`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function isNil(obj: unknown): boolean {
  if (obj === null || obj === undefined) return true;
  if (typeof (obj as { isNil?: unknown }).isNil !== "function") return false;
  if (rbObjRespondTo(obj, "isNil")) return (obj as { isNil(): boolean }).isNil();
  return false;
}

/**
 * `rb_obj_as_string` (`vendor/ruby/v3.3.11/string.c:1653`) — the `to_s` of any value.
 * `Array#to_s` and `Hash#to_s` are aliases of `inspect`
 * (`vendor/ruby/v3.3.11/array.c:8616`, `vendor/ruby/v3.3.11/hash.c:7197`), so those two classes
 * render through {@link rbInspect}; every other value — a String above all,
 * which `rb_obj_as_string` returns unquoted — is its own `to_s`. A
 * `Uint8Array` is the binary String seat (see {@link rbEqual}), so it is
 * returned as it is (`string.c:1658`), and so is one a receiver's `to_s`
 * answers (`rb_obj_as_string_result`, `string.c:1666`). Otherwise
 * it is a send (`rb_funcall(obj, idTo_s, 0)`, `string.c:1661`): a ported class
 * defining `toS` answers it, and an answer that is not a String falls back to
 * {@link rbAnyToS}. A ported `String` subclass that is not a JS string
 * (`ActiveSupport::SafeBuffer`) is an instance of {@link rbCString}, which is
 * the `T_STRING` test on a `toS` answer, as it is for any class built on
 * `rbCString`; `to_str` is never called. MRI returns that String itself, and
 * the port returns its contents, since a Ruby String is a JS string primitive
 * (docs/porting/strings.md, "Ruby Strings are JS string primitives").
 *
 * @nativeForm `String(x) / `${x}`` member=toS kinds=string,number
 * @noRailsEquivalent PERMANENT — Ruby core `rb_obj_as_string`
 * (`vendor/ruby/v3.3.11/string.c:1653`); JS `String(x)` is not the same function, since
 * it gives the comma-joined form for a nested Array and `[object Object]` for a
 * Hash.
 */
export function rbObjAsString(value: Uint8Array | { toString(): Uint8Array }): Uint8Array;
/** @noRailsEquivalent PERMANENT — Ruby core `rb_obj_as_string` (`vendor/ruby/v3.3.11/string.c:1653`). */
export function rbObjAsString(value: unknown): string;
/** @noRailsEquivalent PERMANENT — Ruby core `rb_obj_as_string` (`vendor/ruby/v3.3.11/string.c:1653`). */
export function rbObjAsString(value: unknown): string | Uint8Array {
  if (value == null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "symbol") return value.description!;
  if (value instanceof Uint8Array) return value;
  if (Array.isArray(value)) return rbAryInspect(value);
  if (value instanceof Map) {
    return value.toString === Object.prototype.toString ? rbHashInspect(value) : value.toString();
  }
  if (isPlainHash(value) || value instanceof Set) return rbInspect(value);
  if (typeof value === "number" || value instanceof Number) return floToS(value);
  if (value instanceof RegExp) return rbRegToS(value);
  if (rbObjRespondTo(value, "toS")) {
    const str = (value as { toS(): unknown }).toS();
    if (str instanceof Uint8Array) return str;
    if (typeof str === "string") return str;
    return str instanceof rbCString ? String(str) : rbAnyToS(value);
  }
  if (
    typeof value === "function" &&
    Object.getOwnPropertyDescriptor(value, "prototype")?.writable === false
  ) {
    if (value.toString !== Function.prototype.toString) {
      const str: unknown = value.toString();
      if (typeof str === "string") return str;
    }
    return rbModToS(value);
  }
  if (typeof value === "object") {
    if (value.toString === Object.prototype.toString) return rbAnyToS(value);
    const str: unknown = value.toString();
    if (typeof str === "string" || str instanceof Uint8Array) return str;
    return rbAnyToS(value);
  }
  return String(value);
}

/**
 * `flo_to_s` (`vendor/ruby/v3.3.11/numeric.c:1059`), `Float#to_s`: always a decimal
 * point, and the exponent form outside `1e-4 ... 1e16`.
 *
 * JS has one `number` where Ruby has Integer and Float, and `1.0 === 1`, so the
 * seat cannot be recovered from the value. A whole-valued `number` is read as
 * an Integer and renders without a point: it is what nearly every caller hands
 * over (ids, counts, sizes), and a `bigint` is not what those seats hold in
 * trails. That holds for a primitive `-0` too, which JS integer arithmetic
 * answers where Ruby's answers `0`; the Float `-0.0` is the boxed `new Number(-0)`.
 * A seat that must stay a Float whatever its value arrives boxed — `new Number(1)`,
 * JS's own object wrapper — and takes the Float reading before that one.
 */
function floToS(flo: number | { valueOf(): number }): string {
  if (typeof flo === "number" && Number.isInteger(flo)) return String(flo);
  const value = flo.valueOf();
  if (!Number.isFinite(value)) {
    return Number.isNaN(value) ? "NaN" : value > 0 ? "Infinity" : "-Infinity";
  }
  const [mant, e] = Math.abs(value).toExponential().split("e");
  let buf = mant.replace(".", "");
  if (value === 0) buf = "0";
  const digs = buf.length;
  const decpt = value === 0 ? 1 : Number(e) + 1;
  const s = value < 0 || Object.is(value, -0) ? "-" : "";
  if (decpt > 0) {
    if (decpt < digs) return `${s}${buf.slice(0, decpt)}.${buf.slice(decpt)}`;
    if (decpt <= 15) return `${s}${buf}${"0".repeat(decpt - digs)}.0`;
  } else if (decpt > -4) {
    return `${s}0.${"0".repeat(-decpt)}${buf}`;
  }
  return `${s}${buf[0]}.${digs > 1 ? buf.slice(1) : "0"}e${decpt - 1 < 0 ? "-" : "+"}${String(Math.abs(decpt - 1)).padStart(2, "0")}`;
}

const ivarFields = new WeakMap<object, Map<string, string>>();
const plainObjectIvars = new WeakMap<object, Set<string>>();

/**
 * Read by `r_ivar` (`vendor/ruby/v3.3.11/marshal.c:1762`).
 *
 * @internal
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbIvarIsPlainObject(obj: object, iv: string): boolean {
  for (let proto = Object.getPrototypeOf(obj); proto; proto = Object.getPrototypeOf(proto)) {
    if (plainObjectIvars.get(proto)?.has(iv)) return true;
  }
  return false;
}

/**
 * The ivar-table entry `rb_ivar_set` (`vendor/ruby/v3.3.11/variable.c:1923`) writes
 * for `iv`, located on `klass`'s instances: the JS field holding it, where that
 * is not the field-name rule's spelling. An ivar behind a same-named reader
 * lives in the `_`-prefixed field. {@link rbObjIvarGet}, {@link rbObjIvarSet}
 * and {@link rbObjInstanceVariables} read the declaration, which subclasses
 * inherit. A {@link reopenable} module's declaration also reaches every live
 * includer, as its methods do ({@link rbModDefineMethod}).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core ivar table (`vendor/ruby/v3.3.11/variable.c:1923`).
 */
export function rbDeclareIvar(
  klass: { prototype: object },
  iv: string,
  field: string,
  { isPlainObject = false }: { isPlainObject?: boolean } = {},
): void {
  if (isPlainObject) {
    const declared = plainObjectIvars.get(klass.prototype) ?? new Set();
    plainObjectIvars.set(klass.prototype, declared.add(iv));
  }
  let table = ivarFields.get(klass.prototype);
  if (!table) ivarFields.set(klass.prototype, (table = new Map()));
  table.set(iv, field);
  for (const proto of _reopenableIncluders(klass)) {
    if (!ivarFields.get(proto)?.has(iv)) rbDeclareIvar({ prototype: proto }, iv, field);
  }
}

/**
 * The ivar-table half of `include_modules_at` (`vendor/ruby/v3.3.11/class.c:1253`):
 * an includer's instances carry the ivars `mod`'s `attr_*` declared, where a
 * declaration of the includer's own stands.
 *
 * @internal
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbIvarDeclarationsCopy(dest: object, mod: object, ancestors = false): void {
  for (
    let ancestor: object | null = mod;
    ancestor && ancestor !== Object.prototype;
    ancestor = ancestors ? (Object.getPrototypeOf(ancestor) as object | null) : null
  ) {
    const declared = ivarFields.get(ancestor);
    if (declared === undefined) continue;
    const owner: { prototype?: unknown } | undefined = (ancestor as { constructor?: object })
      .constructor;
    if (ancestors && owner?.prototype === ancestor) continue;
    let table = ivarFields.get(dest);
    if (!table) ivarFields.set(dest, (table = new Map()));
    for (const [iv, field] of declared) if (!table.has(iv)) table.set(iv, field);
  }
}

function ivarField(obj: object, id: string): string {
  for (let o: object | null = obj; o; o = Object.getPrototypeOf(o) as object | null) {
    const field = ivarFields.get(o)?.get(id);
    if (field !== undefined) return field;
  }
  let field = _defaultIvarFields.get(id);
  if (field === undefined) {
    field = id.slice(1).replace(/(?<=[A-Za-z\d])_([a-z])/g, (_, c: string) => c.toUpperCase());
    if (_defaultIvarFields.size >= 1024) _defaultIvarFields.clear();
    _defaultIvarFields.set(id, field);
  }
  return field;
}

/** @perf 633ns — PERMANENT */
const _defaultIvarFields = new Map<string, string>();
/** @perf 44ns — PERMANENT */
const _validIvarNames = new Set<string>();

function fieldIvar(obj: object, field: string): string {
  for (let o: object | null = obj; o; o = Object.getPrototypeOf(o) as object | null) {
    for (const [iv, f] of ivarFields.get(o) ?? []) if (f === field) return iv;
  }
  const iv = `@${field.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)}`;
  return ivarField(obj, iv) === field ? iv : `@${field}`;
}

function idForVar(obj: object, iv: string): string {
  if (isSymbol(iv)) iv = symbolToS(iv);
  if (_validIvarNames.has(iv)) return iv;
  if (!/^@[A-Za-z_\u0080-\u{10FFFF}][A-Za-z0-9_\u0080-\u{10FFFF}]*$/u.test(iv)) {
    throw new NameError(`\`${iv}' is not allowed as an instance variable name`, iv, {
      receiver: obj,
    });
  }
  if (_validIvarNames.size >= 1024) _validIvarNames.clear();
  _validIvarNames.add(iv);
  return iv;
}

/**
 * `Kernel#instance_variables` (`rb_obj_instance_variables`,
 * `vendor/ruby/v3.3.11/variable.c:2259`): the ivar names of `obj`'s own
 * enumerable fields, each spelled by its {@link rbDeclareIvar} declaration or
 * the field-name rule (`fooBar` is `@foo_bar`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `Kernel#instance_variables`
 * (`vendor/ruby/v3.3.11/variable.c:2259`).
 */
export function rbObjInstanceVariables(obj: object): string[] {
  return Object.keys(obj).map((field) => fieldIvar(obj, field));
}

/**
 * `Kernel#instance_variable_get` (`rb_obj_ivar_get`, `vendor/ruby/v3.3.11/object.c:2880`):
 * the value of ivar `iv`, or `nil` when `obj` has no own field for it
 * (`rb_ivar_get`, `vendor/ruby/v3.3.11/variable.c:1405`), never an inherited
 * method or accessor. A name that is not an ivar name (`rb_is_instance_name`,
 * where a non-ASCII character is an identifier character) raises `NameError`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `Kernel#instance_variable_get`
 * (`vendor/ruby/v3.3.11/object.c:2880`).
 */
export function rbObjIvarGet(obj: object, iv: string): unknown {
  const id = idForVar(obj, iv);
  const field = ivarField(obj, id);
  return Object.hasOwn(obj, field) ? (obj as Record<string, unknown>)[field] : null;
}

/**
 * `Kernel#instance_variable_defined?` (`rb_obj_ivar_defined`, `vendor/ruby/v3.3.11/object.c:2942`):
 * whether `obj` has an own field for ivar `iv`, a `nil`-valued one included.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `Kernel#instance_variable_defined?`
 * (`vendor/ruby/v3.3.11/object.c:2942`).
 */
export function rbObjIvarDefined(obj: object, iv: string): boolean {
  const id = idForVar(obj, iv);
  return Object.hasOwn(obj, ivarField(obj, id));
}

/**
 * `Kernel#instance_variable_set` (`rb_obj_ivar_set_m`, `vendor/ruby/v3.3.11/object.c:2914`):
 * sets ivar `iv` as an own field of `obj`, never through a setter, as
 * `rb_ivar_set` (`vendor/ruby/v3.3.11/variable.c:1923`) writes the ivar table
 * directly after `rb_check_frozen`. `iv` is a Symbol (`":@foo"`) or a String,
 * as `id_for_var`'s `rb_check_id` (`vendor/ruby/v3.3.11/object.c:2225`) takes either.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `Kernel#instance_variable_set`
 * (`vendor/ruby/v3.3.11/object.c:2914`).
 */
export function rbObjIvarSet(obj: object, iv: string, val: unknown): unknown {
  const id = idForVar(obj, iv);
  if (Object.isFrozen(obj)) {
    throw new FrozenError(`can't modify frozen ${rbObjClassname(obj)}: ${rbInspect(obj)}`, {
      receiver: obj,
    });
  }
  Object.defineProperty(obj, ivarField(obj, id), {
    value: val,
    writable: true,
    enumerable: true,
    configurable: true,
  });
  return val;
}

/**
 * A T_OBJECT of class `Object` (`struct RObject`,
 * `vendor/ruby/v3.3.11/include/ruby/internal/core/robject.h:83`). A plain JS
 * object reads as a Hash, so `rb_obj_alloc(rb_cObject)` is one of these where
 * a compat dumper builds it (`range_dumper`, `vendor/ruby/v3.3.11/range.c:2180`).
 *
 * @noRailsEquivalent PERMANENT
 */
export class RObject {}

/**
 * `rb_ivar_set` (`vendor/ruby/v3.3.11/variable.c:1923`). An `@` name is the
 * object's own field; any other ID is a hidden ivar (`id_excl`, `id_beg`,
 * `id_end`), which `instance_variables` never lists.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbIvarSet(obj: object, id: string, val: unknown): unknown {
  if (id[0] === "@") return rbObjIvarSet(obj, id, val);
  if (Object.isFrozen(obj)) {
    throw new FrozenError(`can't modify frozen ${rbObjClassname(obj)}: ${rbInspect(obj)}`, {
      receiver: obj,
    });
  }
  return hiddenIvarSet(obj, id, val);
}

/**
 * `rb_ivar_get` (`vendor/ruby/v3.3.11/variable.c:1405`), reading a hidden ivar
 * {@link rbIvarSet} wrote as well as an `@` one.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbIvarGet(obj: object, id: string): unknown {
  if (id[0] === "@") return rbObjIvarGet(obj, id);
  return hiddenIvarGet(obj, id);
}

/**
 * `rb_ivar_foreach` (`vendor/ruby/v3.3.11/variable.c:2182`): every ivar of
 * `obj`, the hidden ones included.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbIvarForeach(obj: object, func: (id: string, val: unknown) => void): void {
  for (const id of rbObjInstanceVariables(obj)) func(id, rbObjIvarGet(obj, id));
  hiddenIvars.get(obj)?.forEach((val, id) => func(id, val));
}

/**
 * `Kernel#remove_instance_variable` (`rb_obj_remove_instance_variable`,
 * `vendor/ruby/v3.3.11/variable.c:2314`): deletes `obj`'s own field for ivar
 * `iv` and answers its value, raising `NameError` when it is not defined.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `Kernel#remove_instance_variable`
 * (`vendor/ruby/v3.3.11/variable.c:2314`).
 */
export function rbObjRemoveInstanceVariable(obj: object, iv: string): unknown {
  const id = idForVar(obj, iv);
  if (Object.isFrozen(obj)) {
    throw new FrozenError(`can't modify frozen ${rbObjClassname(obj)}: ${rbInspect(obj)}`, {
      receiver: obj,
    });
  }
  const field = ivarField(obj, id);
  if (Object.hasOwn(obj, field)) {
    const val = (obj as Record<string, unknown>)[field];
    delete (obj as Record<string, unknown>)[field];
    return val;
  }
  throw new NameError(`instance variable ${iv} not defined`, iv, { receiver: obj });
}
