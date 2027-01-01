/**
 * Ruby-style `include` for mixing module methods into a class.
 *
 * In Ruby, `include SomeModule` copies the module's instance methods
 * onto the including class's method lookup chain. This function does
 * the TypeScript equivalent: assigns each method from the module object
 * onto `klass.prototype`.
 *
 * Mirrors: Ruby's Module#include — vendor/ruby/v3.3.11/eval.c:1139 `rb_mod_include`,
 * backed by vendor/ruby/v3.3.11/class.c:1179 `rb_include_module`.
 *
 * Usage:
 *   // Define a module as a plain object of this-typed functions
 *   const QueryMethods = {
 *     whereBang(this: Relation, opts: any) { ... },
 *     orderBang(this: Relation, ...args: any[]) { ... },
 *   };
 *
 *   // Include it into a class
 *   include(Relation, QueryMethods);
 */

import {
  _prependedMethods,
  _recordReopenableIncluder,
  _seatBelowOwn,
  _reopenableIncluders,
  _isReopenablePrepender,
  _writeThroughIncluders,
  displacedSlotFor,
  _cachedThrough,
  _cacheThrough,
  methodCacheSerial,
  rbClearMethodCache,
  isWriteThroughCopy,
  _writeThroughOwner,
  reopenable,
  FILLED_HALVES,
  isAbsentHalf,
} from "./method-cache.js";
import {
  getAsyncContext,
  type AsyncContext,
  type AsyncContextAdapter,
} from "./async-context-adapter.js";
import { ArgumentError } from "./argument-error.js";
import { excBacktrace, excCaptureBacktrace, excSetBacktrace } from "./backtrace-location.js";
import { abort } from "./process-adapter.js";
import type { rbFRequireFile } from "./load.js";
import { excFuncallException, excSeatObjClone } from "./exception.js";
import { NameError } from "./name-error.js";
import { NoMethodError } from "./no-method-error.js";
import { autoloadDelete, constGet } from "./variable.js";
import { temporalTag } from "./temporal-tag.js";
import { classModule } from "./class-module.js";
import { isClassPathPending, isModuleObject, markModuleObject, rbClassPath } from "./classpath.js";
export { classModule };
import { Enumerable } from "./enumerable.js";
import { Comparable } from "./comparable.js";
import { rbEqual } from "./rb-equal.js";
import { Complex } from "./complex.js";
import { Hash } from "./hash.js";
import { TypeError } from "./type-error.js";
import { FrozenError } from "./frozen-error.js";
import { Rational } from "./rational.js";
import {
  FL_SINGLETON,
  T_ICLASS,
  TopLevel,
  classpaths,
  isPlainHash,
  rbSetClassPathString,
  rbCBasicObject,
  rbCClass,
  rbCModule,
  rbCDate,
  rbCNumeric,
  rbObjClass,
  CLASS_METHOD_TABLE,
  rbObjSingletonClass,
  rbInspect,
  rbCString,
  rbCTime,
  rbIvarDeclarationsCopy,
  rbModName,
  rbModUndefMethod,
  rbModToS,
  rbObjClassname,
  rbObjInspect,
  UNDEF_METHOD_NAMES,
  reopened,
  rbSeatSuper,
  superSlots,
  superSlotFor,
  _superSlot,
  type TopLevelConstants,
} from "./object.js";
import { hiddenIvarsCopy, initCopyHook } from "./ivar-table.js";
import { kernelRand, kernelSrand } from "./kernel-rand.js";
import "./exc-detailed-message.js";

type AnyClass = new (...args: never[]) => unknown;
type ModuleObject = object;
type AnyFunction = (...args: never) => unknown;
type ModuleHooks = {
  [included]?: (klass: unknown) => void;
  [extended]?: (klass: unknown) => void;
  [prepended]?: (klass: unknown) => void;
};

/**
 * Mirrors: Ruby's Module#const_set — vendor/ruby/v3.3.11/object.c:2545
 * `rb_mod_const_set`, which raises `NameError` for a name that is not a
 * constant name (`id_for_var`, object.c:2220-2240): an uppercase or titlecase
 * letter (`rb_sym_constant_char_p`, vendor/ruby/v3.3.11/symbol.c:218-250), then
 * identifier characters (`is_identchar`, symbol.c:54). It then calls `const_set`
 * (vendor/ruby/v3.3.11/variable.c:3607). Binding a module names it after the
 * owner (variable.c:3648-3668), as it does a class or a `defineModule` plain
 * module: permanently under a named
 * owner, and under an anonymous one with the owner's temporary path, until a
 * named owner re-paths it. `Module#name` and `Module#inspect` read that path.
 * `rb_namespace_p` (variable.c:83) admits a class or a module: a class here is a function
 * whose `prototype` is non-writable, which holds for `class` syntax and the
 * built-in constructors and for no arrow, bound or `function` function — the
 * test `rbInspect` applies before rendering a value through `rbModToS`.
 * Setting a name an autoload holds deletes the autoload, as
 * `const_tbl_update` does (vendor/ruby/v3.3.11/variable.c:3710-3724).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — a Ruby core method, not a Rails one.
 */
export function constSet<T>(
  mod:
    | (abstract new (...args: never) => unknown)
    | { readonly name: string }
    | ModuleObject
    | TopLevelConstants,
  id: string,
  value: T,
): T {
  if (!/^[\p{Lu}\p{Lt}](?:\w|\P{ASCII})*$/u.test(id)) {
    throw new NameError(`wrong constant name ${id}`, id);
  }
  Object.defineProperty(mod, id, { value, writable: true, enumerable: true, configurable: true });
  autoloadDelete(mod === TopLevel ? Object : mod, id);
  if (
    isPlainHash(value) ||
    (typeof value === "object" && value !== null && isModuleObject(value)) ||
    (typeof value === "function" &&
      Object.getOwnPropertyDescriptor(value, "prototype")?.writable === false)
  ) {
    const klass = mod as abstract new (...args: never) => unknown;
    const valPath = classpaths.get(value);
    if (mod === Object || mod === TopLevel) {
      if (valPath?.permanent !== true) classpaths.set(value, { path: id, permanent: true });
      if (typeof value === "function") _nameNestedClasses(value, valPath?.path);
      return value;
    }
    const parentalPathPermanent =
      isPlainHash(mod) && classpaths.has(mod)
        ? classpaths.get(mod)?.permanent === true
        : Boolean((mod as { readonly name?: string }).name);
    const parentalPath = parentalPathPermanent ? rbModName(klass) : rbModToS(klass);
    if (parentalPathPermanent && valPath?.permanent !== true) {
      classpaths.set(
        value,
        classpaths.has(mod)
          ? { path: `${parentalPath}::${id}`, permanent: true }
          : { path: `${parentalPath}::${id}`, permanent: true, under: mod, id },
      );
    } else if (!parentalPathPermanent && valPath === undefined) {
      classpaths.set(value, { path: `${parentalPath}::${id}`, permanent: false });
    }
    if (typeof value === "function") _nameNestedClasses(value, valPath?.path);
  }
  return value;
}

/**
 * A class body's `class Scope` under `PostPolicy` is `rb_const_set` on the
 * enclosing class (`vendor/ruby/v3.3.11/variable.c:3648-3668`). TypeScript
 * writes it as a static property, which calls nothing, so the classes `owner`
 * holds are named when `owner` itself is seated. A class counts as defined
 * there when JS named it after the property, or left it unnamed, as a
 * transpiler that lowers static fields does. The path is temporary, so a later
 * `const_set` of a class that was only aliased (`static Post = Post`) replaces
 * it. `was` is the path `owner` had before, which its nested classes were
 * named under.
 *
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _nameNestedClasses(owner: object, was: string | undefined): void {
  for (const [id, { value }] of Object.entries(Object.getOwnPropertyDescriptors(owner))) {
    if (
      typeof value !== "function" ||
      value === owner ||
      ![id, "", undefined].includes(Object.getOwnPropertyDescriptor(value, "name")?.value) ||
      !/^[\p{Lu}\p{Lt}]/u.test(id) ||
      Object.getOwnPropertyDescriptor(value, "prototype")?.writable !== false ||
      (globalThis as Record<string, unknown>)[id] === value
    ) {
      continue;
    }
    const named = classpaths.get(value);
    const path = named?.path;
    if (named !== undefined && (named.permanent || path !== `${was}::${id}`)) continue;
    if (named === undefined && (isClassPathPending(value) || rbClassPath(value) !== undefined)) {
      continue;
    }
    classpaths.set(value, {
      path: `${rbModName(owner)}::${id}`,
      permanent: false,
    });
    _nameNestedClasses(value, path);
  }
}

/**
 * Mirrors: Ruby's Module#const_defined? — vendor/ruby/v3.3.11/object.c:2596
 * `rb_mod_const_defined`, which raises `NameError` for a name that is not a
 * constant name and otherwise answers `rb_const_defined`: the constant on the
 * module or one of its ancestors, or on the module alone when `recur` is
 * false. A `::` path is walked a segment at a time, each
 * later segment read from the namespace before it alone, and the first also
 * from the top-level table `TopLevel`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function constDefined(
  mod: (abstract new (...args: never) => unknown) | { readonly name: string } | ModuleObject,
  name: string,
  recur: boolean = true,
): boolean {
  let c: unknown = mod;
  for (const [i, part] of name.split("::").entries()) {
    if (!/^[\p{Lu}\p{Lt}](?:\w|\P{ASCII})*$/u.test(part)) {
      throw new NameError(`wrong constant name ${name}`, name);
    }
    if (c === null || (typeof c !== "object" && typeof c !== "function")) return false;
    if (i === 0 && recur ? part in c : Object.hasOwn(c, part)) {
      c = (c as Record<string, unknown>)[part];
    } else if (i === 0 && (recur || mod === Object) && Object.hasOwn(TopLevel, part)) {
      c = (TopLevel as Record<string, unknown>)[part];
    } else {
      return false;
    }
  }
  return true;
}

function _defineModuleAt(outer: object, name: string, cpath: string): { readonly name: string } {
  if (!constDefined(outer, name, outer === Object)) {
    const mod = Object.defineProperty(defineModule({}), "name", {
      get(this: object): string | null {
        return rbModName(this);
      },
    });
    return constSet(outer === Object ? TopLevel : outer, name, mod) as { readonly name: string };
  }
  const table = outer as Record<string, object>;
  const mod = Object.hasOwn(outer, name) ? table[name] : (TopLevel as Record<string, object>)[name];
  const isModule =
    typeof mod === "function"
      ? Object.hasOwn(mod, classModule)
      : typeof mod === "object" && mod !== null && isModuleObject(mod);
  if (!isModule) {
    throw new TypeError(`${cpath} is not a module (${rbObjClassname(mod)})`);
  }
  return mod as { readonly name: string };
}

/**
 * Mirrors: `rb_define_module` (`vendor/ruby/v3.3.11/class.c:1087`), which a
 * top-level `module Foo` runs: the module `name` already names, or a new one.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbDefineModule(name: string): { readonly name: string } {
  return _defineModuleAt(Object, name, name);
}

/**
 * Mirrors: `rb_define_module_under` (`vendor/ruby/v3.3.11/class.c:1111`), which
 * a `module Foo` nested in another module's body runs.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbDefineModuleUnder(outer: object, name: string): { readonly name: string } {
  const path = rbModName(outer);
  return _defineModuleAt(outer, name, `${path}::${name}`);
}

/**
 * Mirrors: Ruby's Module#const_source_location —
 * vendor/ruby/v3.3.11/object.c:2756 `rb_mod_const_source_location`. JS records
 * no file and line for a binding, so a defined constant answers the empty
 * array `rb_const_location_from` (vendor/ruby/v3.3.11/variable.c:3242) answers
 * for one without a Ruby location, and an undefined one answers `null`
 * (docs/porting/runtime-facts.md, "Runtime facts Node does not expose").
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function constSourceLocation(
  mod: Parameters<typeof constDefined>[0],
  name: string,
  recur: boolean = true,
): [string, number] | [] | null {
  return constDefined(mod, name, recur) ? [] : null;
}

export { isWriteThroughCopy, methodCacheSerial, rbCModule, rbClearMethodCache, reopenable };

/**
 * Symbol key for Ruby's Module#included callback, which `rb_mod_include` fires
 * on the module once `append_features` has spliced it into the ancestry
 * (vendor/ruby/v3.3.11/eval.c:1160). Using a symbol avoids collisions with real method
 * names.
 *
 * @noRailsEquivalent PERMANENT — Ruby names the hook with an ordinary method
 * definition on the module; TypeScript has no such lifecycle hook, so the key
 * carries the name instead.
 */
export const included = Symbol.for("@blazetrails/ruby-compat:included");

/** @noRailsEquivalent PERMANENT */
export const appended = Symbol.for("@blazetrails/ruby-compat:appended");

/**
 * Symbol key for Ruby's Module#extended callback, which `rb_obj_extend` fires
 * on the module after `extend_object` has copied its methods onto the object
 * (vendor/ruby/v3.3.11/eval.c:1795).
 *
 * @noRailsEquivalent PERMANENT — the TypeScript spelling of a Ruby lifecycle
 * hook, which the language has no equivalent of.
 */
export const extended = Symbol.for("@blazetrails/ruby-compat:extended");

/**
 * Symbol key for Ruby's Class#inherited callback, which `rb_class_inherited`
 * calls on the superclass with the new subclass
 * (vendor/ruby/v3.3.11/class.c:963). JS runs nothing when a class is defined,
 * so the call is made where trails first learns of the subclass:
 * `DescendantsTracker.registerSubclass` adding a new edge (docs/porting/class-model.md
 * § "`inherited` is deferred to own-property memo guards").
 *
 * @noRailsEquivalent PERMANENT
 */
export const inherited = Symbol.for("@blazetrails/ruby-compat:inherited");

/**
 * Symbol key for Ruby's Module#prepended callback, which `rb_mod_prepend`
 * fires on the module once `prepend_features` has spliced it into the
 * ancestry, on every call (vendor/ruby/v3.3.11/eval.c:1215).
 *
 * @noRailsEquivalent PERMANENT — the TypeScript spelling of a Ruby lifecycle
 * hook, which the language has no equivalent of.
 */
export const prepended = Symbol.for("@blazetrails/ruby-compat:prepended");

const includedKeys = Symbol.for("@blazetrails/ruby-compat:includedKeys");

const extendedKeys = Symbol.for("@blazetrails/ruby-compat:extendedKeys");

const includedModulesKey = Symbol.for("@blazetrails/ruby-compat:includedModules");
const prependedModulesKey = Symbol.for("@blazetrails/ruby-compat:prependedModules");
const moduleIncludesKey = Symbol.for("@blazetrails/ruby-compat:moduleIncludes");
const includedForSubclassesKey = Symbol.for("@blazetrails/ruby-compat:includedForSubclasses");
const extendedOwnersKey = Symbol("@blazetrails/ruby-compat:extendedOwners");

/** @perf 1.8x — PERMANENT */
function _extendedOwnersOf(obj: object): Map<string, object> {
  if (!Object.hasOwn(obj, extendedOwnersKey)) {
    Object.defineProperty(obj, extendedOwnersKey, {
      value: new Map(),
      writable: true,
      configurable: true,
    });
  }
  return (obj as Record<symbol, Map<string, object>>)[extendedOwnersKey];
}

const delegateClass = Symbol.for("@blazetrails/ruby-compat:delegateClass");

const STATIC_CLASS_KEYS = new Set(["prototype", "length", "name"]);

function trackedKeys(proto: object, registry: symbol = includedKeys): Set<string | symbol> {
  let set = (proto as Record<symbol, unknown>)[registry] as Set<string | symbol> | undefined;
  if (!Object.hasOwn(proto, registry)) {
    set = new Set<string | symbol>();
    Object.defineProperty(proto, registry, {
      value: set,
      writable: true,
      configurable: true,
      enumerable: false,
    });
  }
  return set!;
}

function trackIncludedModule(
  proto: object,
  mod: unknown,
  registry: symbol = includedModulesKey,
): void {
  let set = (proto as Record<symbol, unknown>)[registry] as Set<unknown> | undefined;
  if (!Object.hasOwn(proto, registry)) {
    set = new Set<unknown>();
    Object.defineProperty(proto, registry, {
      value: set,
      writable: true,
      configurable: true,
      enumerable: false,
    });
  }
  if (!set!.has(mod) && !_isLeafReceiver(proto)) rbClearMethodCache();
  set!.add(mod);
}

/**
 * Whether `obj` is an instance no cached entry was looked up through
 * ({@link _cachedThrough}), whose `extend` leaves every entry standing, as
 * `clear_method_cache_by_id_in_class` (`vendor/ruby/v3.3.11/vm_method.c:181`)
 * clears the singleton class alone where it has no subclasses.
 *
 * @perf 2.7x — PERMANENT
 */
function _isLeafReceiver(obj: object): boolean {
  if (typeof obj === "function" || Object.hasOwn(obj, "constructor") || _cachedThrough.has(obj)) {
    return false;
  }
  const proto = Object.getPrototypeOf(obj) as object | null;
  return (
    proto !== null &&
    proto !== Object.prototype &&
    Object.hasOwn(proto, "constructor") &&
    !isModuleObject(obj)
  );
}

function isModuleMethodTablePresent(klass: { prototype: object }, mod: unknown): boolean {
  for (
    let proto: object | null = klass.prototype;
    proto;
    proto = Object.getPrototypeOf(proto) as object | null
  ) {
    if (
      Object.hasOwn(proto, includedModulesKey) &&
      ((proto as Record<symbol, unknown>)[includedModulesKey] as Set<unknown>).has(mod)
    ) {
      return true;
    }
    if (Object.hasOwn(proto, delegateClass)) break;
  }
  return false;
}

/**
 * Ruby's `Module#<` — is `mod` in `klass`'s ancestry?
 *
 * `ActiveRecord::AttributeMethods::Dirty`'s `included do` block asks exactly
 * this (`activerecord/lib/active_record/attribute_methods/dirty.rb:44-47`,
 * `if self < ::ActiveRecord::Timestamp`), and there is no other way to ask it
 * here: JavaScript keeps no ancestry record of a mixin, since `include()`
 * copies a module's members onto the prototype rather than splicing a link for
 * it. The registry `include()` keeps is that record.
 *
 * Mirrors: Ruby's Module#include? — vendor/ruby/v3.3.11/class.c:1538
 * `rb_mod_include_p`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby spells this `<`, an operator TypeScript
 * cannot define; the predicate carries the same question at a callable name.
 */
export function isModuleIncluded(
  klass: { prototype: object } | ModuleObject,
  mod: ModuleObject | AnyClass | undefined,
): boolean {
  if (mod === undefined) return false;
  if (isPlainHash(klass) && !Object.hasOwn(klass, "prototype")) {
    return klass !== mod && rbModAncestors(klass).includes(mod);
  }
  return isModuleMethodTablePresent(klass as { prototype: object }, mod);
}

/**
 * Ruby's `Module#included_modules`: every module in `mod`'s ancestry, most
 * recently mixed in first. A class's singleton ancestry is its constructor's
 * static chain, so `includedModules({ prototype: klass })` answers
 * `klass.singleton_class.included_modules`.
 *
 * Mirrors: Ruby's Module#included_modules — vendor/ruby/v3.3.11/class.c:1508
 * `rb_mod_included_modules`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — a Ruby core method, not a Rails one.
 */
export function includedModules(mod: { prototype: object }): unknown[] {
  const result: unknown[] = [];
  for (
    let proto: object | null = mod.prototype;
    proto;
    proto = Object.getPrototypeOf(proto) as object | null
  ) {
    if (!Object.hasOwn(proto, includedModulesKey)) continue;
    const mods = [...((proto as Record<symbol, unknown>)[includedModulesKey] as Set<unknown>)];
    for (const m of mods.reverse()) if (!result.includes(m)) result.push(m);
  }
  return result;
}

/**
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function includeForSubclasses(klass: { prototype: object }, mod: object): void {
  const visit = (m: object): void => {
    trackIncludedModule(klass.prototype, m, includedForSubclassesKey);
    if (!Object.hasOwn(m, moduleIncludesKey)) return;
    for (const n of [...(m as Record<symbol, Set<object>>)[moduleIncludesKey]].reverse()) visit(n);
  };
  visit(mod);
}

/**
 * Ruby's `Module#ancestors`: the class, the modules mixed into it most
 * recently first, and then the same for each superclass up to `Object`.
 * `rb_mod_ancestors` reads the iclass of an included module off the
 * superclass chain; the registry `include()` keeps on each prototype is that
 * record here.
 *
 * `Object.prototype` is the seat of `Object`, whose own ancestry
 * (`Kernel`, `BasicObject`) no JS prototype carries.
 *
 * Mirrors: Ruby's Module#ancestors — vendor/ruby/v3.3.11/class.c:1570
 * `rb_mod_ancestors`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — a Ruby core method, not a Rails one.
 */
export function rbModAncestors(mod: { prototype: object } | ModuleObject): object[] {
  if (isPlainHash(mod) && !Object.hasOwn(mod, "prototype")) {
    const ary: object[] = [mod];
    const mods = Object.hasOwn(mod, moduleIncludesKey)
      ? [...(mod as Record<symbol, Set<object>>)[moduleIncludesKey]]
      : [];
    for (const m of mods.reverse()) {
      const chain = isPlainHash(m) ? rbModAncestors(m) : [m];
      for (const a of chain) if (!ary.includes(a)) ary.push(a);
    }
    return ary;
  }
  const ary: object[] = [];
  for (
    let p: object | null = (mod as { prototype: object }).prototype;
    p;
    p = Object.getPrototypeOf(p) as object | null
  ) {
    if (
      p !== (mod as { prototype: object }).prototype &&
      Object.hasOwn(p, includedForSubclassesKey)
    ) {
      for (const m of (p as Record<symbol, Set<object>>)[includedForSubclassesKey]) {
        if (!ary.includes(m)) ary.push(m);
      }
    }
    if (Object.hasOwn(p, prependedModulesKey)) {
      const mods = [...((p as Record<symbol, unknown>)[prependedModulesKey] as Set<object>)];
      for (const m of mods.reverse()) if (!ary.includes(m)) ary.push(m);
    }
    if (Object.hasOwn(p, "constructor")) {
      const klass = (p as { constructor: object }).constructor;
      if (!ary.includes(reopened(klass))) ary.push(klass);
    }
    if (Object.hasOwn(p, includedModulesKey)) {
      const mods = [...((p as Record<symbol, unknown>)[includedModulesKey] as Set<object>)];
      for (const m of mods.reverse()) if (!ary.includes(m)) ary.push(m);
    }
    if (p === Uint8Array.prototype) {
      for (const m of rbModAncestors(rbCString)) if (!ary.includes(m)) ary.push(m);
      return ary;
    }
    if (p === Object.prototype) ary.push(Kernel, rbCBasicObject);
  }
  return ary;
}

/**
 * `rb_obj_is_kind_of` (`vendor/ruby/v3.3.11/object.c:889`), `Object#kind_of?`
 * and `Module#===`: whether `c` is in the ancestry of `obj`'s class. A plain
 * object is a module once seated or built by `defineModule`, as `include()`
 * takes one, and JS's own `Set` is
 * the seat of the `Set` that reopens it (`class Set extends JsSet`). Every
 * string is a String, a code-only Symbol's `":name"` included, so a caller in
 * that position asks `isSymbol`. Where
 * `obj` is not in `c`'s ancestry, a class's own `Symbol.hasInstance` hook
 * answers, the JS mechanism docs/porting/dispatch.md § "Ruby protocol methods with a
 * different JS mechanism" names for a receiver's `is_a?` override
 * (`ActiveSupport::Duration#is_a?(Numeric)`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbObjIsKindOf(obj: unknown, c: unknown): boolean {
  const cl = rbObjClass(obj) as { prototype: object };

  if (cl === c) return true;
  if (
    typeof c === "function" &&
    typeof c.prototype === "object" &&
    c.prototype !== null &&
    _ordinaryHasInstance.call(c, cl.prototype) &&
    Object.hasOwn(c.prototype as object, "constructor") &&
    (c.prototype as { constructor: unknown }).constructor === c
  ) {
    return true;
  }
  if (
    (typeof c === "function" || (typeof c === "object" && c !== null)) &&
    singletonSearchAncestor(obj, c)
  ) {
    return true;
  }

  if (typeof c === "function" || (typeof c === "object" && c !== null)) {
    if (classSearchAncestor(cl, c)) return true;
    if (_hasInstanceCalling.has(c) || !Object.hasOwn(c, Symbol.hasInstance)) return false;
    _hasInstanceCalling.add(c);
    try {
      return (c as { [Symbol.hasInstance](v: unknown): boolean })[Symbol.hasInstance](obj);
    } finally {
      _hasInstanceCalling.delete(c);
    }
  } else {
    throw new TypeError("class or module required");
  }
}

const _hasInstanceCalling = new Set<unknown>();

/** @perf 110ns — PERMANENT */
const _ordinaryHasInstance = Function.prototype[Symbol.hasInstance];

/**
 * `class_search_ancestor` (`vendor/ruby/v3.3.11/object.c:935`) over the
 * singleton class `CLASS_OF(obj)` starts at: the modules `obj` was `extend`ed
 * with, and for a class those of its superclasses too.
 */
function singletonSearchAncestor(obj: unknown, c: object): boolean {
  if (typeof obj !== "function" && (typeof obj !== "object" || obj === null)) return false;
  for (
    let p: object | null = obj;
    p;
    p = typeof p === "function" ? (Object.getPrototypeOf(p) as object | null) : null
  ) {
    if (!Object.hasOwn(p, extendedKeys) || !Object.hasOwn(p, includedModulesKey)) continue;
    const mods = (p as Record<symbol, unknown>)[includedModulesKey] as Set<object>;
    if (mods.has(c)) return true;
    if (typeof c !== "object") continue;
    for (const m of mods) {
      if (typeof m === "object" && Object.prototype.isPrototypeOf.call(c, m)) return true;
    }
  }
  return false;
}

/**
 * `rb_class_inherited_p` (`vendor/ruby/v3.3.11/object.c:1778`), `Module#<=`:
 * true when `mod` is `arg` or has it in its ancestry, false when `arg` has
 * `mod` in its own, and nil when the two are unrelated. The class-to-class
 * arm reads `RCLASS_SUPERCLASS_DEPTH`, a cache no JS class carries, so both
 * arms search the ancestry.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbClassInheritedP(mod: unknown, arg: unknown): boolean | null {
  if (mod === arg) return true;

  if (typeof arg !== "function" && (typeof arg !== "object" || arg === null)) {
    throw new TypeError("compared with non class/module");
  }
  if (classSearchAncestor(mod as { prototype: object }, arg)) {
    return true;
  }
  if (classSearchAncestor(arg as { prototype: object }, mod as object)) {
    return false;
  }
  return null;
}

CLASS_METHOD_TABLE["<"] = (mod: unknown, arg: unknown): boolean | null =>
  mod === arg ? false : rbClassInheritedP(mod, arg);

/**
 * `rb_mod_ge` (`vendor/ruby/v3.3.11/object.c:1862`), `Module#>=`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbModGe(mod: unknown, arg: unknown): boolean | null {
  if (typeof arg !== "function" && (typeof arg !== "object" || arg === null)) {
    throw new TypeError("compared with non class/module");
  }

  return rbClassInheritedP(arg, mod);
}

/**
 * `rb_mod_gt` (`vendor/ruby/v3.3.11/object.c:1885`), `Module#>`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbModGt(mod: unknown, arg: unknown): boolean | null {
  if (mod === arg) return false;
  return rbModGe(mod, arg);
}

/** `class_search_ancestor` (`vendor/ruby/v3.3.11/object.c:935`). */
function classSearchAncestor(cl: { prototype: object }, c: object): boolean {
  if (Object.hasOwn(cl, moduleIncludesKey)) {
    for (const n of (cl as Record<symbol, Set<{ prototype: object }>>)[moduleIncludesKey]) {
      if (n === c || classSearchAncestor(n, c)) return true;
    }
  }
  const reopenedC = reopened(c);
  for (let p: object | null = cl.prototype; p; p = Object.getPrototypeOf(p) as object | null) {
    if (Object.hasOwn(p, "constructor")) {
      const klass = (p as { constructor: object }).constructor;
      if (klass === c || klass === reopenedC) return true;
    }
    if (Object.hasOwn(p, includedModulesKey)) {
      if (((p as Record<symbol, unknown>)[includedModulesKey] as Set<object>).has(c)) return true;
    }
    if (
      p !== cl.prototype &&
      Object.hasOwn(p, includedForSubclassesKey) &&
      (p as Record<symbol, Set<object>>)[includedForSubclassesKey].has(c)
    ) {
      return true;
    }
    if (p === Uint8Array.prototype) return c === rbCString || classSearchAncestor(rbCString, c);
    if (p === String.prototype && (c === rbCString || classSearchAncestor(rbCString, c))) {
      return true;
    }
    if (
      p === globalThis.Set.prototype &&
      constDefined(Object, "Set") &&
      c === constGet(Object, "Set")
    )
      return true;
    if (p === Object.prototype && (c === Kernel || c === rbCBasicObject)) return true;
  }
  return false;
}

/**
 * `rb_mod_instance_method` (`vendor/ruby/v3.3.11/proc.c:2190`), `Module#instance_method`,
 * answering the `owner` (`method_owner`, `vendor/ruby/v3.3.11/proc.c:1988`): the
 * {@link rbModAncestors} entry that defines `mid`. That is the `Module` an
 * iclass link stands for, the module `include()` copied the entry from, most
 * recently included first, or the class the prototype belongs to.
 *
 * An `Object.prototype` member raises `NameError`: no Ruby class defines it,
 * the line {@link rbModMethodDefined} draws for `Module#method_defined?`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbModInstanceMethod(mod: { prototype: object }, mid: string): UnboundMethod {
  const method = mnewUnbound(mod.prototype, mid);
  if (method !== null) return method;
  throw new NameError(
    `undefined method '${mid}' for class '${rbModToS(mod as unknown as new () => unknown)}'`,
    mid,
  );
}

/**
 * Ruby's `UnboundMethod`, as far as trails reads one: `owner`
 * (`method_owner`, `vendor/ruby/v3.3.11/proc.c:1988`), `super_method`
 * (`method_super_method`, `:3391`) and `bind_call` (`umethod_bind_call`, `:2713`).
 *
 * @noRailsEquivalent PERMANENT
 */
export interface UnboundMethod {
  owner: object;
  superMethod(): UnboundMethod | null;
  bindCall(recv: object, ...args: unknown[]): unknown;
}

function mnewUnbound(start: object | null, mid: string): UnboundMethod | null {
  const entry = methodEntry(start, mid);
  if (entry === null) return null;
  return {
    owner: entryOwner(entry, mid),
    superMethod: () => mnewUnbound(Object.getPrototypeOf(entry) as object | null, mid),
    bindCall: (recv, ...args) => {
      if (!Object.hasOwn(entry, mid)) {
        return Object.getOwnPropertyDescriptor(entry, mid.slice(0, -1))!.set!.call(recv, args[0]);
      }
      const desc = Object.getOwnPropertyDescriptor(entry, mid)!;
      if (typeof desc.value === "function") {
        return (desc.value as (...a: unknown[]) => unknown).apply(recv, args);
      }
      return desc.get ? desc.get.call(recv) : desc.value;
    },
  };
}

function methodEntry(start: object | null, mid: string): object | null {
  for (
    let link: object | null = start;
    link && link !== Object.prototype;
    link = Object.getPrototypeOf(link) as object | null
  ) {
    const own = Object.getOwnPropertyDescriptor(link, mid);
    if (own && ("value" in own || (own.get && !isAbsentHalf(own.get)))) return link;
    if (mid.endsWith("=") && Object.hasOwn(link, mid.slice(0, -1))) {
      if (isAbsentHalf(_writerHalf(link, mid)?.set)) continue;
      return _writerHalf(link, mid) === undefined ? null : link;
    }
  }
  return null;
}

/** @noRailsEquivalent PERMANENT */
function _writerHalf(link: object, mid: string): PropertyDescriptor | undefined {
  if (!mid.endsWith("=")) return undefined;
  const set = Object.getOwnPropertyDescriptor(link, mid.slice(0, -1))?.set;
  return set === undefined ? undefined : { set };
}

/**
 * `method_owner` (`vendor/ruby/v3.3.11/proc.c:1988`) for the entry `mid` names from
 * `start`, or nil when there is none. An entry `extend()` copied onto an
 * object is owned by the module it came from, and a class's own static by the
 * class, which stands for its singleton class.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function methodOwner(start: object, mid: string): object | null {
  const entry = methodEntry(start, mid);
  return entry === null ? null : entryOwner(entry, mid);
}

function entryOwner(link: object, mid: string): object {
  const table = link as Record<symbol, unknown>;
  if (Object.hasOwn(link, T_ICLASS)) return table[T_ICLASS] as object;
  const desc = Object.getOwnPropertyDescriptor(link, mid) ?? _writerHalf(link, mid);
  const writer = desc === undefined ? undefined : _writeThroughOwner(desc);
  if (writer !== undefined) return writer;
  const key = Object.hasOwn(link, mid) ? mid : mid.slice(0, -1);
  const filled = FILLED_HALVES.get(link)
    ?.get(key)
    ?.has(key === mid ? "get" : "set");
  if (
    Object.hasOwn(link, includedKeys) &&
    (filled || (table[includedKeys] as Set<string>).has(key))
  ) {
    const mods = [...(table[includedModulesKey] as Set<object>)].reverse();
    const owner = mods.find((m) => {
      if (typeof m === "function") return methodEntry(m.prototype as object, mid) === m.prototype;
      return methodEntry(m, mid) !== null;
    });
    if (owner !== undefined) return owner;
  }
  if (Object.hasOwn(link, extendedKeys) && (table[extendedKeys] as Set<string>).has(mid)) {
    const defined = (
      Object.hasOwn(link, extendedOwnersKey)
        ? (link as Record<symbol, Map<string, object>>)[extendedOwnersKey]
        : undefined
    )?.get(mid);
    if (defined !== undefined) return defined;
    for (const m of [...(table[includedModulesKey] as Set<object>)].reverse()) {
      const owner = methodEntry(m, mid);
      if (owner !== null) return owner;
    }
  }
  if (typeof link === "function" && link !== Function.prototype) return link;
  return link.constructor;
}

/**
 * Symbol key for the per-section visibility record `defineModule` stamps onto
 * the flat module object it returns. Symbol-keyed so it never collides with a
 * real method name, and so `Object.keys()` consumers see the module unchanged.
 *
 * The sections it records are the ones Ruby reads back through
 * `Module#private_instance_methods` — vendor/ruby/v3.3.11/class.c:1927
 * `rb_class_private_instance_methods`.
 *
 * @noRailsEquivalent PERMANENT — Ruby carries visibility on the method entry
 * itself; a TS object literal has nowhere to put it but a side table.
 */
export const moduleVisibility = Symbol.for("@blazetrails/ruby-compat:moduleVisibility");

export interface ModuleVisibility {
  public: string[];
  protected: string[];
  private: string[];
}

/**
 * Compose a module from its visibility sections, the way a Ruby module body
 * separates them with statement-position `private` / `protected` keywords.
 *
 * Returns the flat composition in section order — public, then protected, then
 * private — so `include()` and `Included<typeof ...>` consumers see exactly the
 * object a hand-written spread produced. The section membership is additionally
 * stamped under `moduleVisibility` for `publicInstanceMethods` to read.
 *
 * The sections must be pairwise disjoint. A name in two sections is silently
 * won by the last spread, which aliases like `buildHavingClause: buildWhereClause`
 * (query_methods.rb:1654) make plausible, so it is asserted rather than trusted.
 *
 * Mirrors: Ruby's Module.new body — vendor/ruby/v3.3.11/object.c:1950
 * `rb_mod_initialize`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby declares member visibility with
 * statement-position `private` / `protected` inside the module body; a TS
 * object literal has no statement position, so the sections must be named
 * values and composed explicitly.
 */
export function defineModule<
  Pub extends ModuleObject,
  Prot extends ModuleObject = Record<never, never>,
  Priv extends ModuleObject = Record<never, never>,
>(publicSection: Pub, protectedSection?: Prot, privateSection?: Priv): Pub & Prot & Priv {
  const sections: ModuleVisibility = {
    public: Object.keys(publicSection),
    protected: protectedSection ? Object.keys(protectedSection) : [],
    private: privateSection ? Object.keys(privateSection) : [],
  };
  assertSectionsDisjoint(sections);
  const mod = _moduleObject(
    Object.assign(
      _ownDescriptors(publicSection),
      _ownDescriptors(protectedSection ?? {}),
      _ownDescriptors(privateSection ?? {}),
    ),
  ) as Pub & Prot & Priv;
  Object.defineProperty(mod, moduleVisibility, { value: sections });
  return mod;
}

/** @perf 9% — PERMANENT */
function _ownDescriptors(obj: object): PropertyDescriptorMap {
  const descriptors = Object.create(null) as PropertyDescriptorMap;
  for (const key of Reflect.ownKeys(obj)) {
    descriptors[key] = Object.getOwnPropertyDescriptor(obj, key)!;
  }
  return descriptors;
}

/** @perf 9% — PERMANENT */
function _moduleObject(descriptors: PropertyDescriptorMap): object {
  const mod = Object.defineProperties(Object.create(null) as object, descriptors);
  return Object.setPrototypeOf(mod, Object.prototype) as object;
}

function assertSectionsDisjoint(sections: ModuleVisibility): void {
  const seen = new Map<string, keyof ModuleVisibility>();
  for (const kind of ["public", "protected", "private"] as const) {
    for (const name of sections[kind]) {
      const first = seen.get(name);
      if (first) {
        throw new ArgumentError(
          `defineModule: ${name} appears in both the ${first} and ${kind} sections`,
        );
      }
      seen.set(name, kind);
    }
  }
}

/**
 * Mirrors: Ruby's Module#public_instance_methods — vendor/ruby/v3.3.11/class.c:1942
 * `rb_class_public_instance_methods` — the module's public instance methods,
 * own-only when `includeSuper` is false.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — a Ruby core method, not a Rails one.
 *
 * Known limitation: TypeScript's `private` / `protected` are erased at runtime,
 * so the class form cannot see them and reports every prototype member. Only a
 * `#`-private field and a `defineModule` section are visible here; enforcement
 * of the rest is a compare-time gate rather than this runtime walk. A name an
 * included module declares protected or private is left out, and stays out
 * where the class or a subclass overrides it, since whether the override is
 * itself `private` is erased (docs/porting/visibility.md).
 */
export function publicInstanceMethods(mod: ModuleObject | AnyClass, includeSuper = true): string[] {
  if (typeof mod === "function") {
    const hidden = _nonPublicModuleMethods(mod as AnyClass);
    const names = new Set<string>();
    let proto: object | null = (mod as AnyClass).prototype as object;
    while (proto && proto !== Object.prototype) {
      for (const name of Object.getOwnPropertyNames(proto)) {
        if (name !== "constructor" && !hidden.has(name)) names.add(name);
      }
      if (!includeSuper) break;
      proto = Object.getPrototypeOf(proto) as object | null;
    }
    return [...names];
  }
  const sections = (mod as Record<symbol, unknown>)[moduleVisibility] as
    ModuleVisibility | undefined;
  const names = sections
    ? [...sections.public]
    : Object.keys(mod).filter((name) => !/^[A-Z]/.test(name));
  if (!includeSuper) return names;
  for (const m of rbModAncestors(mod).slice(1)) {
    for (const name of publicInstanceMethods(m, false)) {
      if (!names.includes(name)) names.push(name);
    }
  }
  return names;
}

/** @noRailsEquivalent PERMANENT */
function _nonPublicModuleMethods(klass: AnyClass): Set<string> {
  const hidden = new Set<string>();
  const seen = new Set<string>();
  for (const mod of includedModules(klass)) {
    const isClassModule = typeof mod === "function";
    const sections = isClassModule
      ? undefined
      : ((mod as Record<symbol, unknown>)[moduleVisibility] as ModuleVisibility | undefined);
    for (const name of [...(sections?.protected ?? []), ...(sections?.private ?? [])]) {
      if (!seen.has(name)) hidden.add(name);
    }
    const names = isClassModule
      ? Object.getOwnPropertyNames((mod as AnyClass).prototype)
      : Object.keys(mod as object);
    for (const name of names) seen.add(name);
  }
  return hidden;
}

type CallableMethods<M extends object> = {
  [
    K in keyof M as K extends string ? (M[K] extends AnyFunction ? K : never) : never
  ]: unknown extends ThisParameterType<M[K]>
    ? M[K]
    : M[K] extends (this: never, ...args: infer A) => infer R
      ? (...args: A) => R
      : never;
};

export type Included<M extends object> = CallableMethods<M>;

function isClassReceiver(klass: object): klass is AnyClass {
  return typeof klass === "function" && !Object.hasOwn(klass, classModule);
}

function featureHook(mod: unknown, name: string): ((base: unknown) => void) | undefined {
  if (mod === null || (typeof mod !== "object" && typeof mod !== "function")) return undefined;
  const descriptor = Object.getOwnPropertyDescriptor(mod, name);
  if (descriptor && !descriptor.enumerable && typeof descriptor.value === "function") {
    return (descriptor.value as (base: unknown) => void).bind(mod);
  }
  if (typeof mod !== "object") return undefined;
  for (
    let klass = Object.getPrototypeOf(mod) as object | null;
    klass && klass !== Object.prototype;
    klass = Object.getPrototypeOf(klass) as object | null
  ) {
    const method = Object.getOwnPropertyDescriptor(klass, name);
    if (
      method &&
      typeof method.value === "function" &&
      typeof Object.getOwnPropertyDescriptor(klass, "constructor")?.value === "function"
    ) {
      return (method.value as (base: unknown) => void).bind(mod);
    }
  }
  return undefined;
}

/**
 * Mirrors: Ruby's Module#include — vendor/ruby/v3.3.11/eval.c:1139 `rb_mod_include`,
 * backed by vendor/ruby/v3.3.11/class.c:1179 `rb_include_module`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — a Ruby core-language primitive, which Rails
 * uses but does not define.
 */
export function include(klass: AnyClass | object, mod: ModuleObject | AnyClass): void {
  if (!isClassReceiver(klass)) markModuleObject(klass);
  markModuleObject(mod);
  const appendFeatures = featureHook(mod, "appendFeatures");
  if (appendFeatures) {
    appendFeatures(klass);
    if (typeof (mod as ModuleHooks)[included] === "function") {
      (mod as ModuleHooks)[included]!(klass);
    } else {
      featureHook(mod, "included")?.(klass);
    }
    return;
  }
  if (!isClassReceiver(klass)) {
    rbModAppendFeatures(klass, mod);
    if (typeof (mod as ModuleHooks)[included] === "function") {
      (mod as ModuleHooks)[included]!(klass);
    }
    return;
  }
  if (isModuleMethodTablePresent(klass, mod)) {
    if (typeof (mod as ModuleHooks)[included] === "function") {
      (mod as ModuleHooks)[included]!(klass);
    }
    return;
  }
  rbModAppendFeatures(klass, mod);
  if (typeof (mod as ModuleHooks)[included] === "function") {
    (mod as ModuleHooks)[included]!(klass);
  } else {
    featureHook(mod, "included")?.(klass);
  }
}

/**
 * The subclass walk of `rb_include_module` (vendor/ruby/v3.3.11/class.c:1189-1215):
 * `other`, just included into the reopenable module `mod`, reaches every
 * includer of `mod` whose ancestry does not already hold it, with no
 * `included` hook, as `include_modules_at` runs alone there. `mod`'s own
 * methods still outrank `other`'s.
 *
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _includeIntoIncluders(mod: object, other: object): void {
  const table = typeof mod === "function" ? (mod as AnyClass).prototype : mod;
  for (const proto of _reopenableIncluders(mod)) {
    const klass = (Object.hasOwn(proto, "constructor") ? proto.constructor : undefined) as
      AnyClass | undefined;
    if (klass?.prototype !== proto || isModuleMethodTablePresent(klass, other)) continue;
    const copied = Object.entries(_ownDescriptors(table)).filter(([name, desc]) => {
      const own = Object.getOwnPropertyDescriptor(proto, name);
      return (
        name !== "constructor" &&
        own !== undefined &&
        (typeof desc.value === "function" || desc.get !== undefined || desc.set !== undefined) &&
        own.value === desc.value &&
        own.get === desc.get &&
        own.set === desc.set
      );
    });
    if (_isReopenablePrepender(mod, proto)) {
      for (const [name, desc] of copied) {
        if (typeof desc.value !== "function") continue;
        const below = Reflect.get(proto, superSlotFor(desc.value, name).slot) as unknown;
        if (typeof below === "function") {
          Object.defineProperty(proto, name, { value: below, writable: true, configurable: true });
        } else {
          delete (proto as Record<string, unknown>)[name];
        }
      }
      rbModPrependFeatures(klass, other);
    } else {
      rbModAppendFeaturesBelow(klass, mod, other);
      continue;
    }
    /** @perf 9% — PERMANENT */
    const seats: PropertyDescriptorMap = Object.create(null) as PropertyDescriptorMap;
    for (const [name, desc] of copied) {
      rbSeatSuper(proto, name, desc.value, seats);
      rbSeatSuper(proto, name, desc.get, seats, "get");
      rbSeatSuper(proto, name, desc.set, seats, "set");
      Object.defineProperty(proto, name, { ...desc, enumerable: false });
    }
    Object.defineProperties(proto, seats);
  }
}

/**
 * `include_modules_at` (vendor/ruby/v3.3.11/class.c:1253) for an includer of
 * `mod` that already holds it: `other` goes right below `mod`, so the methods
 * of `mod`, of each module `klass` included after it, and of `klass` itself
 * outrank `other`'s, which outrank those of the modules included before `mod`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbModAppendFeaturesBelow(
  klass: AnyClass,
  mod: ModuleObject | AnyClass,
  other: ModuleObject | AnyClass,
): void {
  const proto = klass.prototype as object;
  const tableOf = (m: object): object => (typeof m === "function" ? (m as AnyClass).prototype : m);
  const ancestry = (proto as Record<symbol, unknown>)[includedModulesKey] as Set<object>;
  const order = [...ancestry];
  const below = order.slice(0, order.indexOf(mod)).map(tableOf);
  const superclasses: object[] = [];
  for (let link: object | null = proto; (link = Object.getPrototypeOf(link) as object | null);)
    superclasses.push(link);
  const halves = ["value", "get", "set"] as const;
  type Half = (typeof halves)[number];
  const isIn = (tables: object[], name: string, half: Half, fn: unknown): boolean =>
    tables.some((table) => Object.getOwnPropertyDescriptor(table, name)?.[half] === fn);
  const seatOf = (table: object, fn: AnyFunction): symbol | undefined =>
    [superSlots.get(fn)?.slot, displacedSlotFor(fn)].find(
      (slot) => slot !== undefined && Object.hasOwn(table, slot),
    );
  const chainOf = (table: PropertyDescriptorMap, name: string, half: Half): AnyFunction[] => {
    const links: AnyFunction[] = [];
    let next = table[name]?.[half] as unknown;
    while (
      typeof next === "function" &&
      !links.includes(next as AnyFunction) &&
      !isIn(superclasses, name, half, next)
    ) {
      links.push(next as AnyFunction);
      const seat = seatOf(table, next as AnyFunction);
      next = seat && table[seat]?.value;
    }
    return links;
  };
  const previous = Object.getOwnPropertyDescriptors(proto) as PropertyDescriptorMap;

  rbModAppendFeatures(klass, other);

  const current = Object.getOwnPropertyDescriptors(proto) as PropertyDescriptorMap;
  for (const [name, desc] of Object.entries(previous)) {
    const appended = { ...current[name] };
    if ("value" in desc !== "value" in appended) {
      const isNearer = halves.some(
        (half) => desc[half] != null && !isIn([...below, ...superclasses], name, half, desc[half]),
      );
      if (isNearer) Object.defineProperty(proto, name, desc);
      continue;
    }
    for (const half of halves) {
      const chain = chainOf(previous, name, half);
      const links = chainOf(current, name, half).filter((link) => !chain.includes(link));
      if (links.length === 0 || chain.length === 0) continue;
      const at = chain.findIndex((link) => isIn(below, name, half, link));
      chain.splice(at === -1 ? chain.length : at, 0, ...links);
      const above = superclasses
        .map((table) => Object.getOwnPropertyDescriptor(table, name))
        .find((found) => found && (half === "value" || found[half] !== undefined))?.[half];
      for (const [i, link] of chain.entries()) {
        const next = (chain[i + 1] ?? above) as unknown;
        let slot = seatOf(current, link);
        if (typeof next === "function") {
          if (slot === undefined) {
            const entry = superSlotFor(link, name);
            entry.seats = (entry.seats ?? 0) + 1;
            slot = entry.slot;
          }
          Object.defineProperty(proto, slot, { value: next, configurable: true });
        } else if (slot !== undefined) {
          delete (proto as Record<symbol, unknown>)[slot];
        }
      }
      Object.assign(appended, { [half]: chain[0] });
    }
    Object.defineProperty(proto, name, appended);
  }

  const added = [...ancestry].filter((m) => !order.includes(m));
  ancestry.clear();
  for (const m of order) {
    if (m === mod) for (const nested of added) ancestry.add(nested);
    ancestry.add(m);
  }
  rbClearMethodCache();
}

/**
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbModReopenedIncluders(mod: object, other: object): AnyClass[] {
  return [..._reopenableIncluders(mod)].flatMap((proto) => {
    const klass = (Object.hasOwn(proto, "constructor") ? proto.constructor : undefined) as
      AnyClass | undefined;
    return klass?.prototype === proto && !isModuleMethodTablePresent(klass, other) ? [klass] : [];
  });
}

/**
 * Mirrors: Ruby's Module#append_features — vendor/ruby/v3.3.11/eval.c:1110
 * `rb_mod_append_features`, the step `include` runs before `included`, which a
 * module overriding `append_features` (`ActiveSupport::Concern`) calls as
 * `super`. A plain-object module's instance methods are its enumerable own
 * members; the modules it included are appended first, as `include_modules_at`
 * (vendor/ruby/v3.3.11/class.c:1253) walks the included module's ancestry and
 * skips one `klass` already has, so the module's own methods outrank them.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — a Ruby core method, not a Rails one.
 */
export function rbModAppendFeatures(klass: AnyClass | object, mod: ModuleObject | AnyClass): void {
  rbClearMethodCache();
  if (!isClassReceiver(klass)) {
    trackIncludedModule(klass, mod, moduleIncludesKey);
    return _includeIntoIncluders(klass, mod);
  }
  if (Object.hasOwn(mod, moduleIncludesKey)) {
    for (const nested of (mod as Record<symbol, Set<object>>)[moduleIncludesKey]) {
      if (!isModuleMethodTablePresent(klass, nested)) rbModAppendFeatures(klass, nested);
    }
  }
  trackIncludedModule(klass.prototype, mod);
  _recordReopenableIncluder(mod, klass.prototype);
  if (typeof mod === "function") rbIvarDeclarationsCopy(klass.prototype, mod.prototype as object);
  else rbIvarDeclarationsCopy(klass.prototype, mod, true);
  /** @perf 9% — PERMANENT */
  const descriptors: PropertyDescriptorMap = Object.create(null) as PropertyDescriptorMap;
  const installed = trackedKeys(klass.prototype);
  const skipped: (string | symbol)[] = [];
  const optOut = Object.hasOwn(klass, shadowsIncluded)
    ? (klass as unknown as Record<symbol, readonly (string | symbol)[]>)[shadowsIncluded]
    : [];
  const seatDisplaced = (key: string, modDesc: PropertyDescriptor, fill: boolean): void => {
    if (optOut.includes(key)) return;
    const proto = klass.prototype;
    const own = Object.getOwnPropertyDescriptor(proto, key)!;
    const above = Object.getPrototypeOf(proto) as object;
    const superclass = Object.getPrototypeOf(klass) as { prototype?: object } | null;
    const repeated = typeof superclass?.prototype === "object" && isModuleIncluded(superclass, mod);
    const seatBelow = (method: AnyFunction, below: unknown, half: "value" | "get" | "set") => {
      if (repeated) return;
      if (typeof below !== "function" || below === method) {
        return rbSeatSuper(above, key, method, descriptors, half);
      }
      const entry = superSlotFor(method, key);
      if (Object.hasOwn(descriptors, entry.slot)) return;
      descriptors[entry.slot] = { value: below, configurable: true };
      entry.seats = (entry.seats ?? 0) + 1;
    };
    for (const half of ["value", "get", "set"] as const) {
      const method = modDesc[half] as unknown;
      const shadowing = own[half] as unknown;
      if (typeof method !== "function") continue;
      const absent = isAbsentHalf(shadowing);
      const filled = absent || FILLED_HALVES.get(proto)?.get(key)?.has(half) === true;
      if (typeof shadowing !== "function" || filled) {
        if (!fill || half === "value" || (own.get ?? own.set) === undefined) continue;
        descriptors[key] = { ...own, ...descriptors[key], [half]: method };
        seatBelow(method as AnyFunction, absent ? undefined : shadowing, half);
        let keys = FILLED_HALVES.get(proto);
        if (!keys) FILLED_HALVES.set(proto, (keys = new Map()));
        let halves = keys.get(key);
        if (!halves) keys.set(key, (halves = new Set()));
        halves.add(half);
        continue;
      }
      if (repeated) continue;
      const entry = superSlotFor(shadowing as AnyFunction, key);
      let below = Object.hasOwn(proto, entry.slot)
        ? (Reflect.get(proto, entry.slot) as unknown)
        : undefined;
      if (below === undefined) entry.seats = (entry.seats ?? 0) + 1;
      descriptors[entry.slot] = { value: method, configurable: true };
      if (typeof below !== "function" || below === method) {
        below = undefined;
        for (let link: object | null = above; link; link = Object.getPrototypeOf(link)) {
          const desc = Object.getOwnPropertyDescriptor(link, key);
          if (desc && (half === "value" || desc[half] !== undefined)) {
            below = desc[half];
            break;
          }
        }
      }
      if (typeof below !== "function" || below === method) continue;
      const slot = displacedSlotFor(method as AnyFunction, key)!;
      descriptors[slot] = { value: below, configurable: true };
    }
  };

  const isClassModule = typeof mod === "function" && (mod as AnyClass).prototype;
  if (isClassModule) {
    const proto = (mod as AnyClass).prototype;
    for (const key of [
      ...Object.getOwnPropertyNames(proto),
      Symbol.iterator,
      Symbol.asyncIterator,
    ] as const) {
      if (key === "constructor") continue;
      const modDesc = Object.getOwnPropertyDescriptor(proto, key);
      if (!modDesc) continue;
      const existing = Object.getOwnPropertyDescriptor(klass.prototype, key);
      const existingIsMixin = installed.has(key);
      if (typeof key === "symbol") {
        if (!existing || existingIsMixin) {
          descriptors[key] = modDesc;
          installed.add(key);
        } else {
          skipped.push(key);
        }
        continue;
      }
      if (!existing || existingIsMixin) {
        rbSeatSuper(klass.prototype, key, modDesc.value, descriptors);
        rbSeatSuper(klass.prototype, key, modDesc.get, descriptors, "get");
        rbSeatSuper(klass.prototype, key, modDesc.set, descriptors, "set");
      }
      if (!existing) {
        descriptors[key] = modDesc;
        installed.add(key);
        continue;
      }
      const isAccessorPair =
        ("get" in modDesc || "set" in modDesc) && ("get" in existing || "set" in existing);
      if (isAccessorPair && existingIsMixin) {
        descriptors[key] = {
          get: modDesc.get ?? existing.get,
          set: modDesc.set ?? existing.set,
          configurable: true,
          enumerable: modDesc.enumerable ?? existing.enumerable ?? false,
        };
        installed.add(key);
      } else if (isAccessorPair) {
        seatDisplaced(key, modDesc, true);
        if ((existing.get && modDesc.get) || (existing.set && modDesc.set)) skipped.push(key);
      } else if (existingIsMixin) {
        descriptors[key] = modDesc;
      } else {
        skipped.push(key);
        seatDisplaced(key, modDesc, false);
      }
    }
  } else {
    for (let ancestor: object | null = mod; ancestor && ancestor !== Object.prototype;) {
      const modDescs = _ownDescriptors(ancestor) as Record<string | symbol, PropertyDescriptor>;
      const namespace = (ancestor as { [Symbol.toStringTag]?: string })[Symbol.toStringTag];
      for (const key of [...Object.keys(modDescs), Symbol.iterator, Symbol.asyncIterator]) {
        let modDesc = modDescs[key];
        if (modDesc !== undefined && namespace === "Module" && !("value" in modDesc)) {
          modDesc = { value: Reflect.get(ancestor, key), enumerable: modDesc.enumerable };
        }
        if (modDesc === undefined || (typeof key === "string" && !modDesc.enumerable)) continue;
        if (key === "constructor" || (typeof key === "string" && /^[A-Z]/.test(key))) continue;
        if (
          "value" in modDesc &&
          typeof modDesc.value !== "function" &&
          !(
            modDesc.value === undefined &&
            typeof key === "string" &&
            UNDEF_METHOD_NAMES.get(ancestor)?.has(key)
          )
        ) {
          continue;
        }
        if (Object.hasOwn(descriptors, key)) continue;
        const origin =
          typeof key === "string" && typeof modDesc.value === "function"
            ? prependOrigin(klass.prototype, key)
            : undefined;
        if (origin) {
          const entry = superSlotFor(modDesc.value, String(key));
          const below = Reflect.get(klass.prototype, origin.slot) as unknown;
          if (
            below !== undefined &&
            !installed.has(key) &&
            below !== Reflect.get(Object.getPrototypeOf(klass.prototype) as object, key)
          ) {
            continue;
          }
          if (below !== undefined) {
            descriptors[entry.slot] = { value: below, configurable: true };
            entry.seats = (entry.seats ?? 0) + 1;
          }
          descriptors[origin.slot] = { value: modDesc.value, configurable: true };
          installed.add(key);
          continue;
        }
        if (Object.hasOwn(klass.prototype, key) && !installed.has(key)) {
          skipped.push(key);
          if (typeof key === "string") seatDisplaced(key, modDesc, true);
          continue;
        }
        installed.add(key);
        descriptors[key] = { ...modDesc, configurable: true, enumerable: false };
        if (typeof key === "string") {
          if ("value" in modDesc && modDesc.value === undefined) {
            let undefs = UNDEF_METHOD_NAMES.get(klass.prototype);
            if (!undefs) UNDEF_METHOD_NAMES.set(klass.prototype, (undefs = new Set()));
            undefs.add(key);
          }
          rbSeatSuper(klass.prototype, key, modDesc.value, descriptors);
          rbSeatSuper(klass.prototype, key, modDesc.get, descriptors, "get");
          rbSeatSuper(klass.prototype, key, modDesc.set, descriptors, "set");
        }
      }
      ancestor = Object.getPrototypeOf(ancestor) as object | null;
    }
  }
  Object.defineProperties(klass.prototype, descriptors);
  for (const key of skipped) {
    if (optOut.includes(key)) continue;
    let names = displaced.get(klass.prototype);
    if (!names) displaced.set(klass.prototype, (names = new Map()));
    const mods = names.get(key);
    if (!mods) names.set(key, [mod]);
    else if (!mods.includes(mod)) mods.push(mod);
  }
  (mod as { [appended]?: (klass: AnyClass) => void })[appended]?.(klass);
}

/** @noRailsEquivalent PERMANENT */
export const shadowsIncluded = Symbol.for("@blazetrails/ruby-compat:shadowsIncluded");

const displaced = new WeakMap<object, Map<string | symbol, object[]>>();

/**
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function displacedIncludedMembers(klass: AnyClass): Map<string | symbol, object[]> {
  return new Map([...(displaced.get(klass.prototype) ?? [])].map(([k, v]) => [k, [...v]]));
}

/**
 * The super slot of the lowest method prepended over `key` on `proto`, where
 * Ruby's `include` inserts a module (`include_modules_at`,
 * vendor/ruby/v3.3.11/class.c:1253, starts at the class's origin, below its
 * prepended modules). Undefined when no module is prepended over it.
 */
function prependOrigin(proto: object, key: string): { slot: symbol } | undefined {
  const methods = _prependedMethods.get(proto);
  let method = Object.getOwnPropertyDescriptor(proto, key)?.value as unknown;
  if (!methods?.has(method)) return undefined;
  for (;;) {
    const entry = superSlotFor(method as AnyFunction, key);
    const below = Reflect.get(proto, entry.slot) as unknown;
    if (!methods.has(below)) return entry;
    method = below;
  }
}

/**
 * Mirrors: Ruby's `super` — vendor/ruby/v3.3.11/vm_eval.c:366 `rb_call_super`.
 * A plain-object module's method reaches the next method of its name in the
 * includer's ancestry: the one `include()` found on the includer's prototype
 * when it copied `method` there, seated under `method`'s own slot. With none
 * seated, the search ends in `Kernel`, where every Ruby ancestry ends, and then
 * in the receiver's own `methodMissing` (`vm_eval.c:352`, `MISSING_SUPER`).
 *
 * A method the class defines itself is not overwritten by the copy, and JS
 * `super` cannot reach a module, so `include()` seats the module's method
 * under the class's own method: its `super` is `rbCallSuper(this, own, ...)`,
 * and the most recent include wins, as it is the nearest ancestor. That
 * module method's own `super` is seated on the class under a second slot and
 * read while the method runs from there, so an ancestor's copy of the same
 * module still resumes from beneath the ancestor, and both copies run, as
 * MRI's `[Sub, M, Super, M]` does.
 *
 * A function copied or prepended at two places in one ancestry (a module
 * included into a class and then into its superclass below a prepend, both
 * copies kept by `include_modules_at`, vendor/ruby/v3.3.11/class.c:1253) has
 * one slot for both, so the lower copy's seat shadows the upper one's; the
 * upper copy's seat is read off the link it was found at. MRI runs the upper
 * copy a second time (`["mod", "prepended", "mod", "base"]` for the subclass
 * in ruby 3.3.11); trails skips it, since one slot cannot answer from two
 * ancestry positions. That skip is for a copied method only: a displaced
 * one whose receiver holds a second seat for it runs in an async-context
 * frame naming its position, and is not skipped. That two-seat case needs a
 * real async context (Node `AsyncLocalStorage` or TC39 `AsyncContext`): on
 * the fallback adapter two overlapping calls through it raise. A displaced seat is a
 * snapshot taken at `include`, as a copied one is: a copy of the same module
 * that an ancestor with no method of that name takes later is not reached
 * from it.
 *
 * @inventedArm skip — PERMANENT
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbCallSuper(receiver: object, method: AnyFunction, ...args: unknown[]): unknown {
  let slot = (method as { [_superSlot]?: symbol })[_superSlot];
  let entry;
  if (slot === undefined) slot = (entry = superSlots.get(method))?.slot;
  const ownDisplacedSlot = displacedSlotFor(method);
  let holder: object | null | undefined;
  let seatSlot = slot;
  if (ownDisplacedSlot !== undefined && _isTwoSeated(receiver, method, ownDisplacedSlot)) {
    if (displacedFramesAdapter !== getAsyncContext()) {
      displacedFramesAdapter = getAsyncContext();
      displacedFramesContext = displacedFramesAdapter.create<DisplacedFrame>();
    }
    for (let frame = displacedFramesContext!.getStore(); frame; frame = frame.parent) {
      if (frame.receiver === receiver && frame.method === method) {
        holder = frame.holder;
        break;
      }
    }
  }
  if (
    ownDisplacedSlot !== undefined &&
    (holder != null ||
      (holder === undefined &&
        (slot === undefined || (receiver as Record<symbol, unknown>)[slot] === undefined)))
  ) {
    seatSlot = ownDisplacedSlot;
  }
  let next =
    seatSlot === undefined
      ? undefined
      : holder != null
        ? (Reflect.get(holder, seatSlot) as unknown)
        : (receiver as Record<symbol, unknown>)[seatSlot];
  for (
    let nextEntry;
    seatSlot === slot &&
    slot !== undefined &&
    typeof next === "function" &&
    _superSlot in (next as object);
  ) {
    nextEntry = superSlots.get(next as AnyFunction);
    if (nextEntry === undefined || (nextEntry.seats ?? 0) < 2) break;
    const seat = _slotHolder(receiver, slot);
    const own = _slotHolder(receiver, nextEntry.slot);
    if (!seat || !own || own === seat || !Object.prototype.isPrototypeOf.call(seat, own)) break;
    slot = nextEntry.slot;
    entry = nextEntry;
    next = Reflect.get(seat, slot, receiver) as unknown;
  }
  if (next === undefined) next = _superDefinedLater(receiver, method);
  if (next === undefined) {
    const name = (entry ?? superSlots.get(method))?.key ?? method.name.replace(/^[gs]et /, "");
    if (Object.hasOwn(Kernel, name)) next = Reflect.get(Kernel, name);
    else if (method.name === `[${inherited.description}]`) return null;
    else {
      const { methodMissing } = receiver as Partial<KernelModule>;
      if (typeof methodMissing === "function" && methodMissing !== Kernel.methodMissing)
        return methodMissing.call(receiver, /^set /.test(method.name) ? `${name}=` : name, ...args);
    }
  }
  if (typeof next !== "function") {
    throw new NoMethodError(
      `super: no superclass method '${method.name}' for an instance of ${receiver.constructor.name}`,
      method.name,
    );
  }
  const displacedSlot = displacedSlotFor(next as AnyFunction);
  if (displacedSlot === undefined)
    return (next as (...a: unknown[]) => unknown).apply(receiver, args);
  if (!_isTwoSeated(receiver, next as AnyFunction, displacedSlot))
    return (next as (...a: unknown[]) => unknown).apply(receiver, args);
  if (holder == null && seatSlot !== undefined) {
    holder = receiver;
    while (holder && !Object.hasOwn(holder, seatSlot))
      holder = Object.getPrototypeOf(holder) as object | null;
  }
  if (displacedFramesAdapter !== getAsyncContext()) {
    displacedFramesAdapter = getAsyncContext();
    displacedFramesContext = displacedFramesAdapter.create<DisplacedFrame>();
  }
  const frames = displacedFramesContext!;
  return frames.run(
    {
      receiver,
      method: next as AnyFunction,
      holder: holder != null && Object.hasOwn(holder, displacedSlot) ? holder : null,
      parent: frames.getStore(),
    },
    () => (next as (...a: unknown[]) => unknown).apply(receiver, args),
  );
}

/**
 * The method above `method` in `receiver`'s ancestry that was defined after
 * `method` was seated, so no slot names it: `super` looks its target up when
 * it runs (`vm_search_super_method`,
 * `vendor/ruby/v3.3.11/vm_insnhelper.c:4680`).
 *
 * @internal
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function _superDefinedLater(receiver: object, method: AnyFunction): AnyFunction | undefined {
  const own = (table: object, mid: string): unknown =>
    Object.getOwnPropertyDescriptor(table, mid)?.value;
  let mid: string | undefined;
  for (
    let table: object | null = receiver;
    table;
    table = Object.getPrototypeOf(table) as object | null
  ) {
    if (mid === undefined) {
      const holder = table;
      mid = Object.getOwnPropertyNames(holder).find((name) => own(holder, name) === method);
      continue;
    }
    const above = own(table, mid);
    if (typeof above === "function" && above !== method) return above as AnyFunction;
  }
  return undefined;
}

/**
 * @noRailsEquivalent PERMANENT
 * @perf 7% — PERMANENT
 */
function _isTwoSeated(receiver: object, method: AnyFunction, displacedSlot: symbol): boolean {
  const copied = superSlots.get(method);
  const own =
    Object.hasOwn(receiver, displacedSlot) ||
    (copied !== undefined && Object.hasOwn(receiver, copied.slot));
  const proto = Object.getPrototypeOf(receiver) as object | null;
  if (!own && proto !== null) {
    let memo = _twoSeatMemo.get(proto);
    if (memo === undefined || memo.serial !== methodCacheSerial) {
      _twoSeatMemo.set(proto, (memo = { serial: methodCacheSerial, answers: new Map() }));
      _cacheThrough(proto);
    }
    let answer = memo.answers.get(method);
    if (answer === undefined)
      memo.answers.set(method, (answer = _countTwoSeats(receiver, copied, displacedSlot)));
    return answer;
  }
  return _countTwoSeats(receiver, copied, displacedSlot);
}

/** @perf 1.5x — PERMANENT */
function _slotHolder(receiver: object, slot: symbol): object | null {
  const proto = Object.hasOwn(receiver, slot)
    ? null
    : (Object.getPrototypeOf(receiver) as object | null);
  if (proto === null) {
    let link: object | null = receiver;
    while (link && !Object.hasOwn(link, slot)) link = Object.getPrototypeOf(link) as object | null;
    return link;
  }
  let memo = _slotHolderMemo.get(proto);
  if (memo === undefined || memo.serial !== methodCacheSerial) {
    _slotHolderMemo.set(proto, (memo = { serial: methodCacheSerial, holders: new Map() }));
    _cacheThrough(proto);
  }
  let holder = memo.holders.get(slot);
  if (holder === undefined) {
    let link: object | null = proto;
    while (link && !Object.hasOwn(link, slot)) link = Object.getPrototypeOf(link) as object | null;
    memo.holders.set(slot, (holder = link));
  }
  return holder;
}

/** @perf 1.5x — PERMANENT */
const _slotHolderMemo = new WeakMap<
  object,
  { serial: number; holders: Map<symbol, object | null> }
>();

/** @noRailsEquivalent PERMANENT */
function _countTwoSeats(
  receiver: object,
  copied: { slot: symbol } | undefined,
  displacedSlot: symbol,
): boolean {
  if (copied !== undefined && copied.slot in receiver) return true;
  for (let link: object | null = receiver, seats = 0; link;) {
    if (Object.hasOwn(link, displacedSlot) && ++seats > 1) return true;
    link = Object.getPrototypeOf(link) as object | null;
  }
  return false;
}

/** @perf 7% — PERMANENT */
const _twoSeatMemo = new WeakMap<object, { serial: number; answers: Map<AnyFunction, boolean> }>();

interface DisplacedFrame {
  receiver: object;
  method: AnyFunction;
  holder: object | null;
  parent: DisplacedFrame | undefined;
}

/**
 * The link each running displaced module method was reached from, per async
 * context: the frame MRI's `super` reads its position from
 * (`vm_search_super_method`, `vendor/ruby/v3.3.11/vm_insnhelper.c:4680`). A
 * `null` holder is a copy reached through its own seat.
 */
let displacedFramesContext: AsyncContext<DisplacedFrame> | null = null;
let displacedFramesAdapter: AsyncContextAdapter | null = null;

export type Extended<M extends object> = CallableMethods<M>;

type ExtendedAll<M> = (M extends object ? (host: Extended<M>) => void : never) extends (
  host: infer I,
) => void
  ? I
  : never;

/**
 * Mirrors: Ruby's Object#clone — vendor/ruby/v3.3.11/object.c:536 `rb_obj_clone`, via
 * `rb_obj_clone_setup` (:457-527): a new object of the same class carrying a
 * copy of the receiver's singleton class and instance variables (`init_copy`),
 * then `initialize_clone(orig)` dispatched on the copy, which is frozen after
 * that hook runs when the receiver is. The singleton class is copied, not
 * shared, so the clone's `extend()` registries are its own. A JS primitive is
 * MRI's `special_object_p` (:380-393) and is returned as is (:539), as are a
 * boxed Float and a Temporal value; an array is allocated as one (`rb_obj_alloc`), so its
 * elements, which Ruby copies in `Array#initialize_copy` (`array.c:8613`,
 * `rb_ary_replace`), land on a real array, and so are a JS `Date`, `Map`, `Set`,
 * `RegExp` and typed array. A typed array is copied through the constructor
 * its `Symbol.toStringTag` names, since a Node `Buffer`'s `slice` answers a
 * view onto the same memory and its own constructor is the deprecated
 * `Buffer()`. A class with an allocator ({@link rbDefineAllocFunc}) is
 * allocated through it. The copy hook is found as a method entry.
 *
 * Ruby's `Object#initialize_clone` / `#initialize_dup` default to
 * `initialize_copy` (`rb_obj_init_clone` / `rb_obj_init_dup_clone`, object.c:4382-4383), so a
 * receiver that defines only `initializeCopy` gets it here. This and
 * {@link rbObjDup} are the one spelling of Ruby `obj.clone` / `obj.dup`; a
 * class ports `initialize_clone` / `initialize_dup` / `initialize_copy` at
 * their Rails names and never open-codes the copy.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — a Ruby core-language primitive, which Rails
 * uses but does not define.
 */
export function rbObjClone<T>(obj: T): T {
  if (obj === null || (typeof obj !== "object" && typeof obj !== "function")) return obj;
  if (_isImmediate(obj)) return obj;
  const frozen = Object.isFrozen(obj);
  if (!frozen && !isClassConstructor(obj)) {
    const clone = _plainDataClone(obj);
    if (clone !== null) {
      hiddenIvarsCopy(clone, obj);
      initCopyHook(clone, "initializeClone", obj);
      return clone as T;
    }
  }
  const descriptors = copiedDescriptors(obj, frozen);
  for (const registry of [extendedKeys, includedModulesKey]) {
    const table = descriptors[registry];
    if (table) descriptors[registry] = { ...table, value: new Set(table.value as Set<unknown>) };
  }
  const alloc = rbObjAlloc(obj, Object.getPrototypeOf(obj));
  if (isClassConstructor(obj)) copyMethodTable(obj, alloc, descriptors);
  const clone = Object.defineProperties(alloc, descriptors);
  hiddenIvarsCopy(clone, obj);
  if (Object.hasOwn(obj, extendedOwnersKey)) {
    Object.defineProperty(clone, extendedOwnersKey, {
      value: new Map((obj as Record<symbol, Map<string, object>>)[extendedOwnersKey]),
      writable: true,
      configurable: true,
    });
  }
  initCopyHook(clone, "initializeClone", obj);
  if (frozen) Object.freeze(clone);
  return clone as T;
}

excSeatObjClone(rbObjClone);

/**
 * Mirrors: Ruby's Object#dup — vendor/ruby/v3.3.11/object.c:591 `rb_obj_dup`, via
 * `rb_obj_dup_setup` (:543-549): a new object of `rb_obj_class(obj)` — the
 * singleton class and the modules it was `extend`ed with are not carried —
 * holding a copy of the instance variables, then `initialize_dup(orig)`
 * dispatched on the copy. The frozen state is not carried either. A primitive
 * and an array are handled as in {@link rbObjClone}.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — a Ruby core-language primitive, which Rails
 * uses but does not define.
 * @perf 3.1x — PERMANENT
 */
export function rbObjDup<T>(obj: T): T {
  if (obj === null || (typeof obj !== "object" && typeof obj !== "function")) return obj;
  if (_isImmediate(obj)) return obj;
  if (!isClassConstructor(obj)) {
    const proto = Object.getPrototypeOf(obj) as object | null;
    if (
      (proto === null || !Object.hasOwn(proto, FL_SINGLETON)) &&
      !Object.hasOwn(obj, includedModulesKey)
    ) {
      const dup = _plainDataClone(obj);
      if (dup !== null) {
        hiddenIvarsCopy(dup, obj);
        initCopyHook(dup, "initializeDup", obj);
        return dup as T;
      }
    }
  }
  const descriptors = copiedDescriptors(obj, true);
  const singletonKeys = Object.hasOwn(obj, extendedKeys)
    ? ((obj as Record<symbol, unknown>)[extendedKeys] as Set<string>)
    : undefined;
  if (!isClassConstructor(obj)) {
    for (const key of [
      extendedKeys,
      extendedOwnersKey,
      includedModulesKey,
      ...(singletonKeys ?? []),
    ]) {
      delete descriptors[key];
    }
  }
  let proto = Object.getPrototypeOf(obj) as object | null;
  if (proto !== null && Object.hasOwn(proto, FL_SINGLETON)) {
    proto = Object.getPrototypeOf(proto) as object | null;
  }
  const alloc = rbObjAlloc(obj, proto);
  if (isClassConstructor(obj)) copyMethodTable(obj, alloc, descriptors);
  const dup = Object.defineProperties(alloc, descriptors);
  hiddenIvarsCopy(dup, obj);
  initCopyHook(dup, "initializeDup", obj);
  return dup as T;
}

/**
 * `rb_make_exception` and the backtrace half of `setup_exception`
 * (`vendor/ruby/v3.3.11/eval.c:833`, `:553`), which `raise exc` runs before it
 * jumps, for the one-argument form given an exception object: the exception to
 * throw is what `exc`'s own `exception` method answers. `raise exc, mesg` throws
 * a clone holding `mesg` (`exc_exception`, `vendor/ruby/v3.3.11/error.c:1442`). One with no backtrace
 * has it set, unless it is frozen. A frozen one that has a backtrace is dup'd,
 * and the dup keeps it. Native `throw` does none of these. The String and class
 * forms are `throw new RuntimeError(message)` and `throw new Klass()`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbMakeException(exc: Error, message: string | null = null): Error {
  let mesg = excFuncallException(exc, message);
  if (!(mesg instanceof Error)) throw new TypeError("exception object expected");
  const bt = excBacktrace(mesg);
  if (bt !== null) {
    if (Object.isFrozen(mesg)) {
      mesg = rbObjDup(mesg);
      excSetBacktrace(mesg as Error, bt);
    }
  } else if (!Object.isFrozen(mesg)) {
    excCaptureBacktrace(mesg, rbMakeException);
  }
  return mesg as Error;
}

type AllocFunc = { allocator(klass: unknown): object }["allocator"];
const allocFuncs = new WeakMap<object, AllocFunc>();
/** @perf 7% — PERMANENT */
const _immediatePrototypes = new WeakMap<object, boolean>();

/** @perf 7% — PERMANENT */
function _isImmediate(obj: object): boolean {
  const klass = Object.getPrototypeOf(obj) as object | null;
  if (klass === null || Object.hasOwn(obj, Symbol.toStringTag)) {
    return temporalTag(obj) !== null || obj instanceof Number;
  }
  let immediate = _immediatePrototypes.get(klass);
  if (immediate === undefined) {
    immediate = temporalTag(obj) !== null || obj instanceof Number;
    _immediatePrototypes.set(klass, immediate);
  }
  return immediate;
}

/** @perf 2x — PERMANENT */
let _ordinaryPrototypes = new WeakMap<object, boolean>();

/**
 * `rb_define_alloc_func` (`vendor/ruby/v3.3.11/vm_method.c:1270`): the allocator
 * for `klass` and its subclasses (`rb_get_alloc_func`, `:1286`), declared when
 * instances hold state `Object.create` cannot make (`#private` fields, a Proxy).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbDefineAllocFunc<K extends abstract new (...args: never) => object>(
  klass: K,
  func: (klass: K) => InstanceType<K>,
): void {
  allocFuncs.set(klass, func);
  _ordinaryPrototypes = new WeakMap();
}

/**
 * `rb_get_alloc_func` (`vendor/ruby/v3.3.11/vm_method.c:1286`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbGetAllocFunc(klass: unknown): AllocFunc | undefined {
  for (; typeof klass === "function"; klass = Object.getPrototypeOf(klass)) {
    const allocator = allocFuncs.get(klass);
    if (allocator) return allocator;
  }
}

const BUILTIN_ALLOCATED: readonly (abstract new (...args: never) => object)[] = [
  Array,
  Map,
  Set,
  Date,
  RegExp,
];

/**
 * `rb_class_alloc_m` (`vendor/ruby/v3.3.11/object.c:2066`), `Class#allocate`:
 * the class's allocator (`rb_get_alloc_func`), never `initialize`.
 * `rb_class_allocate_instance` (`vendor/ruby/v3.3.11/gc.c:3120`), the allocator
 * of `Object`, is `Object.create`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbClassAllocM<K extends abstract new (...args: never) => object>(
  klass: K,
): InstanceType<K> {
  if (
    Object.hasOwn(klass, FL_SINGLETON) ||
    Object.hasOwn(klass.prototype as object, FL_SINGLETON)
  ) {
    throw new TypeError("can't create instance of singleton class");
  }
  const allocator = rbGetAllocFunc(klass);
  const builtin = BUILTIN_ALLOCATED.find(
    (base) => klass.prototype instanceof base || klass === base,
  );
  const obj = allocator
    ? allocator(klass)
    : builtin
      ? Reflect.construct(builtin as unknown as new () => object, [], klass)
      : Object.create(klass.prototype as object);
  if (Object.getPrototypeOf(obj) !== klass.prototype) {
    throw new TypeError("wrong instance allocation");
  }
  return obj as InstanceType<K>;
}

/**
 * `rb_class_new_instance` (`vendor/ruby/v3.3.11/object.c:2158`), `Class#new`:
 * allocate, then `initialize` with `args`. A JS constructor is both halves, so
 * a class is built with `new`, reached past a `protected` constructor; that is
 * how a `static async new` builds `this`, and why its result is typed as the
 * receiver's instance. `empty_hash_alloc` (`vendor/ruby/v3.3.11/hash.c:1488`)
 * is a `Hash`, and a String is a primitive (docs/porting/strings.md, "Ruby Strings are JS
 * string primitives"), so `empty_str_alloc`
 * (`vendor/ruby/v3.3.11/string.c:858`) is `""`. `Class.new` is an anonymous
 * class (`rb_class_initialize`, `vendor/ruby/v3.3.11/object.c:2007`), and
 * `Regexp.new` takes one to three arguments (`rb_reg_initialize_m`,
 * `vendor/ruby/v3.3.11/re.c:3957`).
 *
 * A port's `klass.new(...)` that a test stubs (`stub_any_instance`,
 * `rails/v8.1.4.1/activesupport/lib/active_support/testing/method_call_assertions.rb:64-66`)
 * is written through this function, since a JS `new` expression dispatches to
 * no method. A `new` assigned onto the class at run time is that stub, and is
 * called in place of the constructor; a class body's own `static new` is
 * non-enumerable and is not, so a class never declares `new` as a static field.
 *
 * @inventedArm if — PERMANENT
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbClassNewInstance<T>(klass: { prototype: T }, ...args: unknown[]): T {
  const stubbed = Object.getOwnPropertyDescriptor(klass, "new");
  if (stubbed?.enumerable && typeof stubbed.value === "function") {
    return stubbed.value.apply(klass, args) as T;
  }
  if ((klass as unknown) === Hash) return new Hash() as T;
  if (klass === rbCString) return "" as T;
  if (klass === rbCClass) return class {} as T;
  if ((klass as unknown) === RegExp && args.length === 0) {
    throw new ArgumentError("wrong number of arguments (given 0, expected 1..3)");
  }
  return new (klass as unknown as new (...args: unknown[]) => T)(...args);
}

function classAlloc(orig: AnyClass, superclass: object | null): object {
  const clone = function (...args: never[]): object {
    if (new.target === undefined) {
      throw new TypeError("Class constructor cannot be invoked without 'new'");
    }
    return Reflect.construct(orig, args, new.target);
  };
  return Object.setPrototypeOf(clone, superclass);
}

function copyMethodTable(
  orig: AnyClass,
  clone: object,
  descriptors: Record<string | symbol, PropertyDescriptor>,
): void {
  const mTbl = _ownDescriptors(orig.prototype) as Record<string | symbol, PropertyDescriptor>;
  Object.defineProperty(mTbl, "constructor", {
    value: { ...Object.getOwnPropertyDescriptor(orig.prototype, "constructor"), value: clone },
    enumerable: true,
  });
  for (const registry of [includedModulesKey, prependedModulesKey]) {
    const table = mTbl[registry];
    if (table) mTbl[registry] = { ...table, value: new Set(table.value as Set<unknown>) };
  }
  descriptors["prototype"] = {
    value: Object.create(Object.getPrototypeOf(orig.prototype) as object | null, mTbl),
    writable: false,
    enumerable: false,
    configurable: false,
  };
  descriptors["name"] = { ...descriptors["name"], value: "" };
}

function isClassConstructor(obj: object): obj is AnyClass {
  return (
    typeof obj === "function" &&
    Object.getOwnPropertyDescriptor(obj, "prototype")?.writable === false
  );
}

function rbObjAlloc(obj: object, proto: object | null): object {
  if (isClassConstructor(obj)) return classAlloc(obj, proto);
  const klass = (proto as { constructor?: unknown } | null)?.constructor;
  const allocator = rbGetAllocFunc(klass);
  if (allocator) return Object.setPrototypeOf(allocator(klass), proto);
  if (Array.isArray(obj)) return Object.setPrototypeOf([], proto);
  if (obj instanceof Date) return Object.setPrototypeOf(new Date(obj.getTime()), proto);
  if (obj instanceof Map) return Object.setPrototypeOf(new Map(obj), proto);
  if (obj instanceof Set) return Object.setPrototypeOf(new Set(obj), proto);
  if (obj instanceof RegExp) return Object.setPrototypeOf(new RegExp(obj), proto);
  if (ArrayBuffer.isView(obj) && !(obj instanceof DataView)) {
    const typedArray = (
      globalThis as unknown as Record<string, new (src: ArrayLike<number>) => object>
    )[(obj as Uint8Array)[Symbol.toStringTag]];
    return Object.setPrototypeOf(new typedArray(obj as Uint8Array), proto);
  }
  return Object.create(proto);
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const _lookupSetter = (Object.prototype as { __lookupSetter__(key: PropertyKey): unknown })
  .__lookupSetter__;

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const _lookupGetter = (Object.prototype as { __lookupGetter__(key: PropertyKey): unknown })
  .__lookupGetter__;

/** @perf 8x — PERMANENT */
function _plainArrayClone(obj: unknown[]): unknown[] | null {
  if (Object.getPrototypeOf(obj) !== Array.prototype) return null;
  if (!Object.isExtensible(obj) && !Object.isFrozen(obj)) return null;
  const n = obj.length;
  const keys = Reflect.ownKeys(obj);
  if (keys.length !== n + 1 || keys[n] !== "length") return null;
  if (n > 0 && keys[n - 1] !== String(n - 1)) return null;
  if (Object.keys(obj).length !== n) return null;
  for (let i = 0; i < n; i++) {
    if (_lookupGetter.call(obj, i) !== undefined) return null;
    if (obj[i] === undefined && _lookupSetter.call(obj, i) !== undefined) return null;
  }
  return obj.slice();
}

/** @perf 2.8x — PERMANENT */
function _plainDataClone(obj: object): object | null {
  if (Array.isArray(obj)) return _plainArrayClone(obj);
  const keys = Object.getOwnPropertyNames(obj);
  const n = keys.length;
  if (Object.getOwnPropertySymbols(obj).length !== 0) return null;
  if (Object.keys(obj).length !== n) return null;
  for (let i = 0; i < n; i++) {
    if (_lookupGetter.call(obj, keys[i]) !== undefined) return null;
  }
  const proto = Object.getPrototypeOf(obj) as { constructor?: unknown } | null;
  let ordinary = proto === null ? true : _ordinaryPrototypes.get(proto);
  if (ordinary === undefined) {
    ordinary = rbGetAllocFunc(proto!.constructor) === undefined;
    for (let o: object | null = proto; ordinary && o !== null; o = Object.getPrototypeOf(o)) {
      ordinary = o !== Date.prototype && o !== Map.prototype && o !== Set.prototype;
    }
    _ordinaryPrototypes.set(proto!, ordinary);
  }
  if (ordinary && !ArrayBuffer.isView(obj)) {
    const copy = { __proto__: proto, ...obj } as Record<string, unknown>;
    for (let i = 0; i < n; i++) {
      if (copy[keys[i]] === undefined && _lookupSetter.call(obj, keys[i]) !== undefined) {
        return null;
      }
    }
    return copy;
  }
  for (let i = 0; i < keys.length; i++) {
    if (_lookupSetter.call(obj, keys[i]) !== undefined) return null;
  }
  const alloc = rbObjAlloc(obj, proto) as Record<string, unknown>;
  const source = obj as Record<string, unknown>;
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (proto !== null && key in proto && _lookupSetter.call(proto, key) !== undefined) {
      Object.defineProperty(alloc, key, {
        value: source[key],
        writable: true,
        enumerable: true,
        configurable: true,
      });
    } else {
      try {
        alloc[key] = source[key];
      } catch {
        Object.defineProperty(alloc, key, {
          value: source[key],
          writable: true,
          enumerable: true,
          configurable: true,
        });
      }
    }
  }
  return alloc;
}

function copiedDescriptors(
  obj: object,
  unfreeze: boolean,
): Record<string | symbol, PropertyDescriptor> {
  const descriptors = Object.getOwnPropertyDescriptors(obj) as Record<
    string | symbol,
    PropertyDescriptor
  >;
  if (unfreeze) {
    for (const key of Reflect.ownKeys(descriptors)) {
      const descriptor = descriptors[key as string];
      descriptor.configurable = !(
        (key === "length" && Array.isArray(obj)) ||
        (key === "lastIndex" && obj instanceof RegExp)
      );
      if (!descriptor.get && !descriptor.set) descriptor.writable = true;
    }
  }
  return descriptors;
}

/**
 * Ruby-style `prepend` for mixing module methods into a class *above* it.
 *
 * Ruby's `prepend` inserts the module ahead of the class in the ancestry, so a
 * method the module defines wins over the same method in the class body — the
 * one behavioural difference from `include`, which loses to it. Here that is a
 * plain assignment onto the class prototype.
 *
 * The method it replaces is seated under the module method's super slot, so
 * the module reaches it with {@link rbCallSuper}, as Ruby's `super` does.
 *
 * A module whose method table is already in the ancestry is skipped
 * whole, the way `include_modules_at` skips one
 * (vendor/ruby/v3.3.11/class.c:1281,1291,1296).
 *
 * Mirrors: Ruby's Module#prepend — vendor/ruby/v3.3.11/eval.c:1196 `rb_mod_prepend`,
 * backed by vendor/ruby/v3.3.11/class.c:1430 `rb_prepend_module`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — a Ruby core-language primitive, which Rails
 * uses but does not define.
 */
export function prepend(
  target: AnyClass | (abstract new (...args: never) => object) | { prototype: object },
  mod: ModuleObject | AnyClass,
): void {
  const klass = target as AnyClass;
  if (!isClassReceiver(klass)) markModuleObject(klass);
  markModuleObject(mod);
  const prependFeatures = featureHook(mod, "prependFeatures");
  if (prependFeatures) {
    prependFeatures(klass);
    if (typeof (mod as ModuleHooks)[prepended] === "function") {
      (mod as ModuleHooks)[prepended]!(klass);
    } else {
      featureHook(mod, "prepended")?.(klass);
    }
    return;
  }
  if (!isModuleMethodTablePresent(klass, mod)) rbModPrependFeatures(klass, mod);
  if (typeof (mod as ModuleHooks)[prepended] === "function") {
    (mod as ModuleHooks)[prepended]!(klass);
  } else {
    featureHook(mod, "prepended")?.(klass);
  }
}

/**
 * Mirrors: Ruby's Module#prepend_features — vendor/ruby/v3.3.11/eval.c:1175
 * `rb_mod_prepend_features`, the step `prepend` runs before `prepended`, which
 * `ActiveSupport::Concern#prepend_features` calls as `super`. A plain-object
 * module's non-enumerable members are its singleton methods, which `extend`
 * installs, so only its enumerable members are prepended.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — a Ruby core method, not a Rails one.
 */
export function rbModPrependFeatures(klass: AnyClass, mod: ModuleObject | AnyClass): void {
  rbClearMethodCache();
  if (Object.hasOwn(mod, moduleIncludesKey)) {
    for (const nested of (mod as Record<symbol, Set<object>>)[moduleIncludesKey]) {
      if (!isModuleMethodTablePresent(klass, nested)) rbModPrependFeatures(klass, nested);
    }
  }
  trackIncludedModule(klass.prototype, mod);
  trackIncludedModule(klass.prototype, mod, prependedModulesKey);
  _recordReopenableIncluder(mod, klass.prototype, true);
  const source = typeof mod === "function" ? (mod as AnyClass).prototype : mod;
  rbIvarDeclarationsCopy(klass.prototype, source);
  const before = isClassReceiver(klass)
    ? undefined
    : _ownDescriptors((klass as AnyClass).prototype);
  /** @perf 9% — PERMANENT */
  const seated: PropertyDescriptorMap = Object.create(null) as PropertyDescriptorMap;
  for (const key of Object.getOwnPropertyNames(source)) {
    if (key === "constructor") continue;
    const descriptor = Object.getOwnPropertyDescriptor(source, key);
    if (descriptor && (typeof mod === "function" || descriptor.enumerable)) {
      rbSeatSuper(klass.prototype, key, descriptor.value, seated);
      rbSeatSuper(klass.prototype, key, descriptor.get, seated, "get");
      rbSeatSuper(klass.prototype, key, descriptor.set, seated, "set");
      if (!("value" in descriptor)) {
        let link: object | null = klass.prototype;
        let below: PropertyDescriptor | undefined;
        while (link !== null && below === undefined) {
          below = Object.getOwnPropertyDescriptor(link, key);
          link = Object.getPrototypeOf(link) as object | null;
        }
        descriptor.get ??= below?.get;
        descriptor.set ??= below?.set;
      }
      Object.defineProperty(klass.prototype, key, descriptor);
      if (typeof descriptor.value === "function") {
        let methods = _prependedMethods.get(klass.prototype);
        if (!methods) _prependedMethods.set(klass.prototype, (methods = new Set()));
        methods.add(descriptor.value);
      }
    }
  }
  Object.defineProperties(klass.prototype, seated);
  if (before) _prependIntoIncluders(klass, before);
}

/**
 * The subclass walk of `rb_prepend_module`
 * (vendor/ruby/v3.3.11/class.c:1443-1470): each member the reopenable `mod`
 * answers differently after a prepend is written through to `mod`'s
 * includers by {@link _writeThroughIncluders}, and its `super` on each
 * includer reaches the member it displaced in `mod`.
 *
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _prependIntoIncluders(mod: AnyClass, before: PropertyDescriptorMap): void {
  const halves = ["value", "get", "set"] as const;
  for (const [name, desc] of Object.entries(_ownDescriptors(mod.prototype))) {
    const previous = before[name];
    if (
      name === "constructor" ||
      !halves.some((half) => typeof desc[half] === "function" && desc[half] !== previous?.[half])
    ) {
      continue;
    }
    _writeThroughIncluders(mod, name, desc, previous);
    for (const proto of _reopenableIncluders(mod)) {
      const written = Object.getOwnPropertyDescriptor(proto, name);
      if (
        written !== undefined &&
        !_isReopenablePrepender(mod, proto) &&
        halves.every((half) => written[half] === desc[half])
      ) {
        trackedKeys(proto).add(name);
      }
      /** @perf 9% — PERMANENT */
      const seats: PropertyDescriptorMap = Object.create(null) as PropertyDescriptorMap;
      for (const half of halves) {
        const fn = desc[half] as unknown;
        const below = previous?.[half] as unknown;
        if (typeof fn !== "function" || typeof below !== "function" || fn === below) continue;
        const entry = superSlotFor(fn as (...args: never[]) => unknown, name);
        if (!Object.hasOwn(proto, entry.slot)) entry.seats = (entry.seats ?? 0) + 1;
        seats[entry.slot] = { value: below, configurable: true };
      }
      Object.defineProperties(proto, seats);
    }
  }
}

/**
 * Ruby-style `extend` for mixing module methods onto a class as static methods.
 *
 * In Ruby, `extend SomeModule` copies the module's methods onto the
 * object itself (not its prototype). When used on a class, this makes
 * the methods available as class-level (static) methods.
 *
 * Precedence follows Ruby's singleton ancestry, the way `include()`'s does on
 * the instance side: `include SomeModule` puts `SomeModule::ClassMethods`
 * BELOW the class body (concern.rb:135-138), so a class-body `static` wins over
 * the module's member of that name, while a later `extend()` wins over an
 * earlier one. Accessor halves are resolved independently, since Ruby reads a
 * getter (`key`) and a setter (`key=`) as two methods where TypeScript shares
 * one property name between them. The `name` a class is born with, declared
 * or an expression, is not a method its body defines: it stands for
 * `Module#name`, which a module method on the singleton class is found before,
 * so a module's `name` replaces it. A born `name` is the non-writable one; a
 * `static name` field or accessor the class body declares is not, and wins.
 *
 * Mirrors: Ruby's Object#extend — vendor/ruby/v3.3.11/eval.c:1778 `rb_obj_extend`,
 * which returns the receiver (:1800). `rb_extend_object` (:1713-1716) is
 * `rb_include_module` on the receiver's singleton class, so the module's
 * ancestors come with it: a plain-object module's prototype chain is walked,
 * nearest first, as `include()` walks it.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — a Ruby core-language primitive, which Rails
 * uses but does not define.
 *
 * Usage:
 *   extend(Base, ConnectionHandlingMethods);
 *   // Now Base.connectedTo(...) works
 */
export function extend<
  T extends AnyClass | object,
  M extends ModuleObject | AnyClass = ModuleObject | AnyClass,
>(klass: T, ...argv: M[]): T & ExtendedAll<M> {
  let argc = argv.length;
  if (argc < 1) {
    throw new ArgumentError(`wrong number of arguments (given ${argc}, expected 1+)`);
  }
  if (Object.isFrozen(klass)) {
    const desc = typeof klass === "function" ? "Class" : "object";
    throw new FrozenError(`can't modify frozen ${desc}: ${rbInspect(klass)}`, { receiver: klass });
  }
  if (!_isLeafReceiver(klass)) rbClearMethodCache();
  while (argc--) {
    extendObject(klass, argv[argc]);
  }
  return klass as T & ExtendedAll<M>;
}

function extendObject(klass: AnyClass | object, mod: ModuleObject | AnyClass): void {
  markModuleObject(mod);
  const extendedHook = featureHook(mod, "extended");
  if (extendedHook) {
    extendedHook(klass);
    return;
  }
  if (Object.hasOwn(mod, moduleIncludesKey)) {
    for (const nested of (mod as Record<symbol, Set<object>>)[moduleIncludesKey]) {
      if (singletonSearchAncestor(klass, nested)) continue;
      if (typeof nested !== "function") {
        extendObject(klass, nested);
        continue;
      }
      /** @perf 9% — PERMANENT */
      const methods: PropertyDescriptorMap = Object.create(null) as PropertyDescriptorMap;
      for (
        let link: object | null = (nested as AnyClass).prototype;
        link && link !== Object.prototype;
        link = Object.getPrototypeOf(link) as object | null
      ) {
        for (const [key, descriptor] of Object.entries(_ownDescriptors(link))) {
          if (key !== "constructor" && !Object.hasOwn(methods, key)) methods[key] = descriptor;
        }
      }
      for (const descriptor of Object.values(methods)) descriptor.enumerable = true;
      const table = _moduleObject(methods);
      extendObject(klass, table);
      (klass as Record<symbol, Set<object>>)[includedModulesKey].delete(table);
      trackIncludedModule(klass, nested);
      rbIvarDeclarationsCopy(klass, (nested as AnyClass).prototype as object);
      if (typeof klass !== "function") {
        const singleton = rbObjSingletonClass(klass).prototype as Record<symbol, Set<object>>;
        singleton[includedModulesKey].delete(table);
        trackIncludedModule(singleton, nested);
      }
    }
  }
  const isClassModule = typeof mod === "function" && (mod as AnyClass).prototype;
  if (isClassModule && Object.hasOwn(mod, classModule)) {
    rbIvarDeclarationsCopy(klass, (mod as AnyClass).prototype as object);
  } else {
    rbIvarDeclarationsCopy(klass, mod, !isClassModule);
  }
  const owners = new Map<string, object>();
  if (isClassModule && Object.hasOwn(mod, classModule)) {
    const proto = (mod as AnyClass).prototype as object;
    for (const key of Object.getOwnPropertyNames(proto)) {
      if (key !== "constructor") owners.set(key, proto);
    }
  } else if (isClassModule) {
    for (const key of Object.getOwnPropertyNames(mod)) {
      if (!STATIC_CLASS_KEYS.has(key)) owners.set(key, mod);
    }
  } else {
    for (
      let ancestor: object | null = mod;
      ancestor && ancestor !== Object.prototype;
      ancestor = Object.getPrototypeOf(ancestor) as object | null
    ) {
      for (const key of Object.keys(ancestor)) {
        if (!owners.has(key)) owners.set(key, ancestor);
      }
    }
  }
  if (Object.hasOwn(mod, inherited) && !Object.hasOwn(klass, inherited)) {
    Object.defineProperty(klass, inherited, {
      value: (mod as Record<symbol, unknown>)[inherited],
      writable: true,
      configurable: true,
      enumerable: false,
    });
  }
  const installed = trackedKeys(klass, extendedKeys);
  let defined: Map<string, object> | undefined;

  for (const [key, owner] of owners) {
    const modDesc = Object.getOwnPropertyDescriptor(owner, key);
    if (!modDesc) continue;
    const initial = key.charCodeAt(0);
    if (initial >= 65 && initial <= 90) continue;
    if (!modDesc.get && !modDesc.set && typeof modDesc.value !== "function") continue;
    const own = Object.getOwnPropertyDescriptor(klass, key);
    const existing = key === "name" && own?.writable === false ? undefined : own;
    const writer = `${key}=`;
    const getterIsMixin = installed.has(key);
    const setterIsMixin = existing !== undefined && installed.has(writer);
    const modIsAccessor = modDesc.get != null || modDesc.set != null;
    const descriptor: PropertyDescriptor = modIsAccessor
      ? { get: modDesc.get, set: modDesc.set, configurable: true, enumerable: false }
      : { value: modDesc.value, writable: true, configurable: true, enumerable: false };
    if (!existing || getterIsMixin) {
      /** @perf 9% — PERMANENT */
      const seated: PropertyDescriptorMap = Object.create(null) as PropertyDescriptorMap;
      rbSeatSuper(klass, key, modDesc.value, seated);
      rbSeatSuper(klass, key, modDesc.get, seated, "get");
      rbSeatSuper(klass, key, modDesc.set, seated, "set");
      if (Object.getOwnPropertySymbols(seated).length > 0) Object.defineProperties(klass, seated);
    }
    if (!existing) {
      Object.defineProperty(klass, key, descriptor);
      (defined ??= _extendedOwnersOf(klass)).set(key, owner);
      if (!modIsAccessor || modDesc.get != null) installed.add(key);
      if (modDesc.set != null) installed.add(writer);
      continue;
    }
    if (
      !getterIsMixin &&
      typeof existing.value === "function" &&
      typeof modDesc.value === "function" &&
      existing.value !== modDesc.value &&
      Object.hasOwn(mod, reopenable)
    ) {
      const below: PropertyDescriptorMap = Object.create(null) as PropertyDescriptorMap;
      _seatBelowOwn(klass, key, "value", existing.value, mod, modDesc.value, undefined, below);
      Object.defineProperties(klass, below);
      continue;
    }
    const existingIsAccessor = existing.get != null || existing.set != null;
    if (modIsAccessor && existingIsAccessor) {
      const takeGetter = modDesc.get != null && (existing.get == null || getterIsMixin);
      const takeSetter = modDesc.set != null && (existing.set == null || setterIsMixin);
      Object.defineProperty(klass, key, {
        get: takeGetter ? modDesc.get : existing.get,
        set: takeSetter ? modDesc.set : existing.set,
        configurable: true,
        enumerable: false,
      });
      if (takeGetter) {
        installed.add(key);
        (defined ??= _extendedOwnersOf(klass)).set(key, owner);
      }
      if (takeSetter) installed.add(writer);
    } else if (getterIsMixin && (!existingIsAccessor || existing.set == null || setterIsMixin)) {
      Object.defineProperty(klass, key, descriptor);
      (defined ??= _extendedOwnersOf(klass)).set(key, owner);
      if (modDesc.set != null) installed.add(writer);
    }
  }

  trackIncludedModule(klass, mod);
  if (typeof klass !== "function") {
    const proto = Object.getPrototypeOf(klass) as object | null;
    if (proto !== null && Object.hasOwn(proto, FL_SINGLETON)) trackIncludedModule(proto, mod);
  }
  if (typeof (mod as ModuleHooks)[extended] === "function") {
    (mod as ModuleHooks)[extended]!(klass);
  }
}

/** @noRailsEquivalent PERMANENT */
export interface KernelModule {
  dup(this: object): object;
  initializeCopy(this: object, orig: unknown): object;
  initializeDup(this: object, orig: unknown): object;
  initializeClone(this: object, orig: unknown): object;
  freeze(this: object): object;
  inspect(this: object): string;
  respondToMissing(this: object, mid: string, priv?: boolean): boolean;
  methodMissing(this: object, mid: string, ...args: unknown[]): never;
  abort: typeof abort;
  rand: typeof kernelRand;
  srand: typeof kernelSrand;
  require: typeof rbFRequireFile;
  prettyPrint(this: object, q: unknown): void;
}

/**
 * Ruby's `Kernel`, the module `Object` includes and so the last stop of every
 * method search. It holds the instance methods a module's `super` reaches when
 * nothing beneath it in the receiver's ancestry defines one: `initialize_dup`
 * and `initialize_clone` (vendor/ruby/v3.3.11/object.c:654
 * `rb_obj_init_dup_clone` and :671 `rb_obj_init_clone`, which send
 * `initialize_copy`, whose default is :634 `rb_obj_init_copy`; `initialize_clone`'s `freeze:` keyword is not ported) and `freeze` (vendor/ruby/v3.3.11/object.c:1284
 * `rb_obj_freeze`), defined at vendor/ruby/v3.3.11/object.c:4382,4385. A gem that reopens
 * `Object` defines its method here, as ActiveSupport does for `as_json`.
 * `abort` is the module function `Kernel.abort` (`rb_f_abort`,
 * vendor/ruby/v3.3.11/process.c:4536), and `rand` the module function `Kernel.rand`
 * (`rb_f_rand`, vendor/ruby/v3.3.11/random.c:1684, defined at :1840), each seated here,
 * and `require`
 * `Kernel#require` (`rb_f_require`, vendor/ruby/v3.3.11/load.c:1022), seated by `load.ts`. A gem that decorates `require`
 * (Zeitwerk's `core_ext/kernel.rb`) reassigns that seat.
 *
 * @noRailsEquivalent PERMANENT
 */
export const Kernel = {
  /** @noRailsEquivalent PERMANENT */
  dup(this: object): object {
    return rbObjDup(this);
  },
  /** @noRailsEquivalent PERMANENT */
  initializeCopy(this: object, orig: unknown): object {
    if (this === orig) return this;
    if (Object.isFrozen(this)) {
      throw new FrozenError(`can't modify frozen ${this.constructor.name}: ${rbInspect(this)}`, {
        receiver: this,
      });
    }
    if (typeof this !== typeof orig || this.constructor !== (orig as object | null)?.constructor) {
      throw new TypeError("initialize_copy should take same class object");
    }
    return this;
  },
  /** @noRailsEquivalent PERMANENT */
  initializeDup(this: object, orig: unknown): object {
    const initializeCopy = (this as { initializeCopy?: unknown }).initializeCopy;
    if (typeof initializeCopy === "function") initializeCopy.call(this, orig);
    return this;
  },
  /** @noRailsEquivalent PERMANENT */
  initializeClone(this: object, orig: unknown): object {
    const initializeCopy = (this as { initializeCopy?: unknown }).initializeCopy;
    if (typeof initializeCopy === "function") initializeCopy.call(this, orig);
    return this;
  },
  /** @noRailsEquivalent PERMANENT */
  freeze(this: object): object {
    return Object.freeze(this);
  },
  /** `rb_obj_inspect` (vendor/ruby/v3.3.11/object.c:783). @noRailsEquivalent PERMANENT */
  inspect(this: object): string {
    return rbObjInspect(this);
  },
  /** `obj_respond_to_missing` (vendor/ruby/v3.3.11/vm_method.c:3009). @noRailsEquivalent PERMANENT */
  respondToMissing(this: object, _mid: string, _priv?: boolean): boolean {
    return false;
  },
  /** `rb_method_missing` (vendor/ruby/v3.3.11/vm_eval.c:945). @noRailsEquivalent PERMANENT */
  methodMissing(this: object, mid: string, ...args: unknown[]): never {
    throw new NoMethodError(
      `undefined method '${mid}' for an instance of ${rbObjClassname(this)}`,
      mid,
      args,
      false,
      { receiver: this },
    );
  },
} as KernelModule;

classpaths.set(Kernel, { path: "Kernel", permanent: true });
Kernel.abort = abort;
Kernel.rand = kernelRand;
Kernel.srand = kernelSrand;

// `rb_mComparable` (`vendor/ruby/v3.3.11/compar.c:315`).
const rbMComparable = Comparable;
classpaths.set(rbMComparable, { path: "Comparable", permanent: true });

rbDefineAllocFunc(Rational, (klass) => new klass(0, 1));
rbDefineAllocFunc(Hash, (klass) => new klass());
rbSetClassPathString(Rational.compatible, Rational, "compatible");
include(rbCNumeric, rbMComparable);
rbModUndefMethod(
  Complex,
  "greaterThan",
  "greaterThanOrEqual",
  "lessThan",
  "lessThanOrEqual",
  "isBetween",
  "clamp",
);
include(rbCString, rbMComparable);
Object.defineProperty(rbCString.prototype, "equals", {
  value(this: object, other: unknown): boolean {
    return rbEqual(String(this), other);
  },
  writable: true,
  configurable: true,
});
include(rbCTime, rbMComparable);
include(rbCDate, rbMComparable);
include(Hash, Enumerable);
Object.defineProperty(Hash.prototype, Symbol.for("@blazetrails/ruby-compat:HASH_CLASS_BODY"), {
  value: new Set(Object.getOwnPropertyNames(Hash.prototype)),
});
