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
  _reopenableIncluders,
  _isReopenablePrepender,
  displacedSlotFor,
  methodCacheSerial,
  rbClearMethodCache,
  isWriteThroughCopy,
  _writeThroughOwner,
  reopenable,
} from "./method-cache.js";
import {
  getAsyncContext,
  type AsyncContext,
  type AsyncContextAdapter,
} from "./async-context-adapter.js";
import { ArgumentError } from "./argument-error.js";
import { abort } from "./process-adapter.js";
import type { rbFRequireFile } from "./load.js";
import { NameError } from "./name-error.js";
import { NoMethodError } from "./no-method-error.js";
import { autoloadDelete, constGet } from "./variable.js";
import { temporalTag } from "./temporal-tag.js";
import { classModule } from "./class-module.js";
import { rbClassPath, isModuleObject, markModuleObject } from "./classpath.js";
export { classModule };
import { Enumerable } from "./enumerable.js";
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
  rbAnyToS,
  rbCBasicObject,
  rbCClass,
  rbCDate,
  rbCNumeric,
  rbObjClass,
  CLASS_METHOD_TABLE,
  rbObjSingletonClass,
  rbInspect,
  rbCString,
  rbCSymbol,
  rbCTime,
  rbModAttrReader,
  rbModAttrWriter,
  rbIvarDeclarationsCopy,
  isAbsentHalf,
  defineAccessorHalf,
  rbModName,
  rbModToS,
  UNDEF_METHOD_TABLES,
  UNDEF_METHOD_NAMES,
  reopened,
  rbSeatSuper,
  superSlots,
  superSlotFor,
  _superSlot,
  type TopLevelConstants,
} from "./object.js";
import { isSymbol } from "./symbol.js";
import { hiddenIvarsCopy } from "./ivar-table.js";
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
    | Module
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
    value instanceof Module ||
    isPlainHash(value) ||
    (typeof value === "object" && value !== null && isModuleObject(value)) ||
    (typeof value === "function" &&
      Object.getOwnPropertyDescriptor(value, "prototype")?.writable === false)
  ) {
    const klass = mod as abstract new (...args: never) => unknown;
    const valPath = classpaths.get(value);
    if (mod === Object || mod === TopLevel) {
      if (valPath?.permanent !== true) classpaths.set(value, { path: id, permanent: true });
      return value;
    }
    const parentalPathPermanent =
      mod instanceof Module || (isPlainHash(mod) && classpaths.has(mod))
        ? classpaths.get(mod)?.permanent === true
        : Boolean((mod as { readonly name?: string }).name);
    const parentalPath = parentalPathPermanent
      ? mod instanceof Module
        ? mod.name
        : rbModName(klass)
      : mod instanceof Module
        ? mod.inspect()
        : rbModToS(klass);
    if (parentalPathPermanent && valPath?.permanent !== true) {
      classpaths.set(
        value,
        mod instanceof Module || classpaths.has(mod)
          ? { path: `${parentalPath}::${id}`, permanent: true }
          : { path: `${parentalPath}::${id}`, permanent: true, under: mod, id },
      );
    } else if (!parentalPathPermanent && valPath === undefined) {
      classpaths.set(value, { path: `${parentalPath}::${id}`, permanent: false });
    }
  }
  return value;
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
  mod:
    | Module
    | (abstract new (...args: never) => unknown)
    | { readonly name: string }
    | ModuleObject,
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

/**
 * Ruby's `Module.new` — an anonymous module built at runtime and populated
 * after the fact (`mod.module_eval { define_method … }`), then mixed into a
 * class with `include`.
 *
 * Unlike a plain-object module, whose methods `include()` copies onto the
 * class prototype once, a `Module` instance is *live*: `include()` splices a
 * carrier object into the prototype chain directly below the including class's
 * prototype, and every method the module defines afterwards is found by
 * instances from then on. That is Ruby's actual include semantics — including
 * that a method defined in the class body outranks the module's.
 *
 * The carrier is a separate object from the module because a JS object cannot
 * be both: everything reachable from a link in an instance's prototype chain is
 * an instance method, whereas Ruby's module object carries its own methods
 * (`Module#inspect`, `#name`) outside the ancestry it contributes. So the
 * module's methods are reached through the Ruby-named Module API below, which
 * operates on the carrier.
 *
 * Mirrors: Ruby's Module.new — vendor/ruby/v3.3.11/object.c:1950 `rb_mod_initialize`.
 *
 * @noRailsEquivalent PERMANENT — a Ruby core class, not a Rails one.
 */
export class Module<I extends object = Record<never, never>> {
  /**
   * Mirrors: Ruby's Module.new — vendor/ruby/v3.3.11/object.c:1950
   * `rb_mod_initialize`, which hands a given block the new module
   * (`rb_mod_module_exec(1, &module, module)`, object.c:1959).
   *
   * @noRailsEquivalent PERMANENT — a Ruby core method, not a Rails one.
   */
  constructor(block?: (mod: Module) => void) {
    if (block !== undefined) block(this);
  }

  /**
   * Mirrors: Ruby's Module#to_s — vendor/ruby/v3.3.11/object.c:1710
   * `rb_mod_to_s`, the method `Module#inspect` is an alias of
   * (vendor/ruby/v3.3.11/object.c:4438-4439).
   *
   * @noRailsEquivalent PERMANENT — a Ruby core method, not a Rails one.
   */
  toS(): string {
    return this.name ?? rbAnyToS(this);
  }

  /**
   * Mirrors: Ruby's Module#inspect — vendor/ruby/v3.3.11/object.c:1710
   * `rb_mod_to_s`, which renders `rb_class_name`: the classpath, or the
   * `#<Klass:0x…>` path `make_temporary_path` (vendor/ruby/v3.3.11/variable.c:320)
   * gives an anonymous one.
   *
   * @noRailsEquivalent PERMANENT — a Ruby core method, not a Rails one.
   */
  inspect(): string {
    return modToS.call(this);
  }

  /**
   * Mirrors: Ruby's Module#name — vendor/ruby/v3.3.11/variable.c:122
   * `rb_mod_name`: the classpath `const_set` gave the module, or `nil` while
   * it is anonymous.
   *
   * @noRailsEquivalent PERMANENT — a Ruby core method, not a Rails one.
   */
  get name(): string | null {
    return rbClassPath(this) ?? null;
  }

  /**
   * Mirrors: Ruby's Module#module_eval — vendor/ruby/v3.3.11/vm_eval.c:2128
   * `rb_mod_module_eval` — yields the module's method table, with the module
   * as `this` (the block's `self`), so a block can call `this.include(...)`.
   *
   * @noRailsEquivalent PERMANENT — a Ruby core method, not a Rails one.
   */
  moduleEval<T>(block: (this: Module, mod: Partial<I> & Record<string, unknown>) => T): T {
    const carrier = carrierOf(this) as Partial<I> & Record<string, unknown>;
    const before: Record<PropertyKey, PropertyDescriptor | undefined> =
      Object.getOwnPropertyDescriptors(carrier);
    const result = block.call(this, carrier);
    for (const [key, entry] of Object.entries(Object.getOwnPropertyDescriptors(carrier))) {
      if (entry.configurable && !("value" in entry) && (!entry.get || !entry.set)) {
        defineAccessorHalf(carrier, key, {});
      }
    }
    const installed = trackedKeys(carrier);
    for (const key of installed) {
      const after = Object.getOwnPropertyDescriptor(carrier, key);
      if (after?.value !== before[key]?.value || after?.get !== before[key]?.get) {
        installed.delete(key);
      }
    }
    relinkIncluders(this);
    return result;
  }

  /**
   * Mirrors: Ruby's Module#include into a module — vendor/ruby/v3.3.11/class.c:1179
   * `rb_include_module`, which splices `mod` BELOW this module, so a method
   * this module defines itself outranks the included one. A module already
   * included is skipped (`include_modules_at`, class.c:1281,1291,1296). A
   * module defining `appendFeatures` gets that call instead, then `included`,
   * as `rb_mod_include` sends both (vendor/ruby/v3.3.11/eval.c:1159-1160).
   * `ensure_includable` (class.c:1168-1176) rejects a Ruby `Class`; a TS class
   * passed here is a class module, the spelling {@link include} already takes
   * for a Ruby module that carries accessors, so its prototype methods are
   * the module's method table.
   *
   * A plain-object module's getter and setter are methods too (`def title` /
   * `def title=`), so the pair is carried as an accessor, uncalled. An ES
   * module namespace (`import * as Helper`) is the exception: its exports are
   * functions a bundler may serve through getters, so each is read and
   * installed as the method it names.
   *
   * @noRailsEquivalent PERMANENT — a Ruby core method, not a Rails one.
   */
  include(mod: ModuleObject): this {
    rbClearMethodCache();
    const appendFeatures = featureHook(mod, "appendFeatures");
    if (appendFeatures) {
      appendFeatures(this);
      if (typeof (mod as ModuleHooks)[included] === "function") {
        (mod as ModuleHooks)[included]!(this);
      } else {
        featureHook(mod, "included")?.(this);
      }
      return this;
    }
    if (mod instanceof Module) {
      Module.prototype.appendFeatures.call(mod, this);
      if (typeof (mod as ModuleHooks)[included] === "function") {
        (mod as ModuleHooks)[included]!(this);
      } else {
        featureHook(mod, "included")?.(this);
      }
      return this;
    }
    appendPlainFeatures(this, mod);
    if (typeof (mod as ModuleHooks)[included] === "function") {
      (mod as ModuleHooks)[included]!(this);
    }
    return this;
  }

  /**
   * Mirrors: Ruby's Module#include? — vendor/ruby/v3.3.11/class.c:1538
   * `rb_mod_include_p`, which walks the module's ancestry, so a module
   * included by an included module answers true.
   *
   * @noRailsEquivalent PERMANENT — a Ruby core method, not a Rails one.
   */
  isInclude(mod2: object): boolean {
    if (isModuleMethodTablePresent({ prototype: carrierOf(this) }, mod2)) return true;
    return (nestedModules.get(this) ?? []).some((nested) =>
      nested instanceof Module ? nested.isInclude(mod2) : rbModAncestors(nested).includes(mod2),
    );
  }

  /**
   * Mirrors: Ruby's Module#define_method — vendor/ruby/v3.3.11/proc.c:2325
   * `rb_mod_define_method`.
   *
   * @noRailsEquivalent PERMANENT — a Ruby core method, not a Rails one.
   */
  defineMethod(name: string, body: (...args: never[]) => unknown): void {
    trackedKeys(carrierOf(this)).delete(name);
    Object.defineProperty(carrierOf(this), name, {
      value: body,
      writable: true,
      configurable: true,
    });
    relinkIncluders(this);
  }

  /**
   * Mirrors: Ruby's Module#instance_method — the named method, detached from
   * this module. Ruby returns an `UnboundMethod`, which `define_method` binds
   * into another module; the TS carrier of that is the property descriptor,
   * which `Object.defineProperty` re-installs and which — unlike a bare
   * function — also carries an accessor pair.
   *
   * vendor/ruby/v3.3.11/proc.c:2190 `rb_mod_instance_method`.
   *
   * @noRailsEquivalent PERMANENT — a Ruby core method, not a Rails one.
   */
  instanceMethod(name: string): PropertyDescriptor | undefined {
    for (const ancestor of this.ancestors()) {
      if (ancestor instanceof Module) {
        const entry = Object.getOwnPropertyDescriptor(carrierOf(ancestor), name);
        if (entry !== undefined) return entry;
        continue;
      }
      if (name === "constructor" || /^[A-Z]/.test(name)) continue;
      const members = (
        typeof ancestor === "function" ? (ancestor as AnyClass).prototype : ancestor
      ) as Record<string, unknown>;
      const descriptor = Object.getOwnPropertyDescriptor(members, name);
      if (descriptor === undefined || (typeof ancestor !== "function" && !descriptor.enumerable)) {
        continue;
      }
      const namespace = (members as { [Symbol.toStringTag]?: string })[Symbol.toStringTag];
      if (!("value" in descriptor) && namespace !== "Module") {
        return { get: descriptor.get, set: descriptor.set, configurable: true };
      }
      if (typeof members[name] === "function") {
        return { value: members[name], writable: true, configurable: true };
      }
    }
    return undefined;
  }

  /**
   * Mirrors: Ruby's Module#ancestors — vendor/ruby/v3.3.11/class.c:1570
   * `rb_mod_ancestors`: the module, then the modules it includes, most
   * recently included first, each followed by its own.
   *
   * @noRailsEquivalent PERMANENT — a Ruby core method, not a Rails one.
   */
  ancestors(): object[] {
    const ary: object[] = [this];
    const carrier = carrierOf(this) as Record<symbol, unknown>;
    const mods = Object.hasOwn(carrier, includedModulesKey)
      ? [...(carrier[includedModulesKey] as Set<object>)]
      : [];
    for (const mod of mods.reverse()) {
      for (const m of mod instanceof Module
        ? mod.ancestors()
        : isPlainHash(mod)
          ? rbModAncestors(mod)
          : [mod]) {
        if (!ary.includes(m)) ary.push(m);
      }
    }
    return ary;
  }

  /**
   * Mirrors: Ruby's Module#instance_methods — vendor/ruby/v3.3.11/class.c:1889
   * `rb_class_instance_methods`, whose `include_super` defaults to true: the
   * methods of the module's ancestors follow its own, and a name a nearer
   * module undefines stays hidden.
   *
   * @noRailsEquivalent PERMANENT — a Ruby core method, not a Rails one.
   */
  instanceMethods(includeSuper: boolean = true): string[] {
    const seen = new Set<string>();
    const ary: string[] = [];
    for (const mod of includeSuper ? this.ancestors() : [this]) {
      if (!(mod instanceof Module)) continue;
      const carrier = carrierOf(mod);
      for (const name of Object.getOwnPropertyNames(carrier)) {
        if (seen.has(name)) continue;
        seen.add(name);
        if (!isUndefEntry(carrier, name)) ary.push(name);
      }
    }
    return ary;
  }

  /**
   * Mirrors: Ruby's Module#remove_method — vendor/ruby/v3.3.11/vm_method.c:1728
   * `rb_mod_remove_method`.
   *
   * @noRailsEquivalent PERMANENT
   */
  removeMethod(...names: string[]): this {
    const carrier = carrierOf(this);
    try {
      for (const name of names) {
        if (!Object.hasOwn(carrier, name)) {
          throw new NameError(`method '${name}' not defined in #<Module>`, name);
        }
        delete carrier[name];
      }
    } finally {
      relinkIncluders(this);
    }
    return this;
  }

  /**
   * Mirrors: Ruby's Module#undef_method — vendor/ruby/v3.3.11/vm_method.c:1973
   * `rb_mod_undef_method`.
   *
   * @noRailsEquivalent PERMANENT — a Ruby core method, not a Rails one.
   */
  undefMethod(...names: string[]): this {
    const carrier = carrierOf(this);
    try {
      for (const name of names) {
        const entry = this.instanceMethod(name);
        if (entry === undefined || ("value" in entry && entry.value === undefined)) {
          throw new NameError(`undefined method '${name}' for module '#<Module>'`, name);
        }
        trackedKeys(carrier).delete(name);
        Object.defineProperty(carrier, name, {
          value: undefined,
          writable: true,
          configurable: true,
        });
      }
    } finally {
      relinkIncluders(this);
    }
    return this;
  }

  /**
   * Mirrors: Ruby's Module#alias_method — vendor/ruby/v3.3.11/vm_method.c:2366
   * `rb_mod_alias_method`.
   *
   * @noRailsEquivalent PERMANENT
   */
  aliasMethod(newName: string, oldName: string): string {
    const descriptor = this.instanceMethod(oldName);
    if (!descriptor) {
      throw new NameError(`undefined method '${oldName}' for module '#<Module>'`, oldName);
    }
    trackedKeys(carrierOf(this)).delete(newName);
    Object.defineProperty(carrierOf(this), newName, descriptor);
    relinkIncluders(this);
    return newName;
  }

  /**
   * Mirrors: Ruby's Module#append_features — vendor/ruby/v3.3.11/eval.c:1110
   * `rb_mod_append_features`, the splice `include` runs before `included`.
   * A `Module` this module included is spliced beneath it, as
   * `include_modules_at` (vendor/ruby/v3.3.11/class.c:1253) walks the included
   * module's own ancestry, skipping one already in `base`'s. A `Module` base is
   * a module including this one: every class already including `base` gets it
   * too, as `rb_include_module` walks `base`'s subclasses
   * (vendor/ruby/v3.3.11/class.c:1189-1215).
   *
   * @noRailsEquivalent PERMANENT — a Ruby core method, not a Rails one.
   */
  appendFeatures(base: AnyClass | Module): void {
    rbClearMethodCache();
    if (base instanceof Module) {
      const carrier = carrierOf(base);
      if (isModuleMethodTablePresent({ prototype: carrier }, this)) return;
      trackIncludedModule(carrier, this);
      let nested = nestedModules.get(base);
      if (!nested) nestedModules.set(base, (nested = []));
      nested.push(this);
      for (const link of includerCarriers.get(base) ?? []) {
        if (!isModuleMethodTablePresent({ prototype: link }, this)) {
          Module.prototype.appendFeatures.call(this, { prototype: link } as AnyClass);
        }
      }
      return;
    }
    for (const mod of nestedModules.get(this) ?? []) {
      if (isModuleMethodTablePresent(base, mod)) continue;
      if (mod instanceof Module) Module.prototype.appendFeatures.call(mod, base);
      else splicePlainModule(prependOrigins.get(base.prototype as object) ?? base.prototype, mod);
    }
    trackIncludedModule(base.prototype, this);
    const proto = prependOrigins.get(base.prototype as object) ?? (base.prototype as object);
    const link = Object.create(Object.getPrototypeOf(proto)) as object;
    Object.defineProperties(link, Object.getOwnPropertyDescriptors(carrierOf(this)));
    let links = includerCarriers.get(this);
    if (!links) includerCarriers.set(this, (links = []));
    links.push(link);
    UNDEF_METHOD_TABLES.add(link);
    Object.defineProperty(link, T_ICLASS, { value: this });
    Object.setPrototypeOf(proto, link);
    rbClearMethodCache();
  }

  /**
   * Mirrors: Ruby's Module#prepend_features — vendor/ruby/v3.3.11/eval.c:1175
   * `rb_mod_prepend_features`, the splice `prepend` runs before `prepended`.
   * `rb_prepend_module` (vendor/ruby/v3.3.11/class.c:1430) moves the class's
   * method table to an origin iclass (`ensure_origin`, class.c:1379) and
   * splices the module between the class and that origin, so `superMethod`
   * resumes at the class's own method. Here the origin holds the class's
   * methods of the names the module defines; a later `include` is spliced
   * beneath it, as `rb_include_module` splices at `RCLASS_ORIGIN`
   * (class.c:1186). The origin is an iclass owned by the class, so
   * `rbClassSuperclass` skips it and `methodOwner` answers the class for a
   * method it holds.
   *
   * Two things MRI does have no JS counterpart. A method assigned to the
   * class after the prepend lands on the class, above the module, where
   * Ruby's `def` lands in the origin; and a moved method that calls
   * `super.name()` resumes from the class, its home object, and so re-enters
   * the module. A class whose own property of one of the module's names
   * cannot be moved raises `TypeError`.
   *
   * @noRailsEquivalent PERMANENT — a Ruby core method, not a Rails one.
   */
  prependFeatures(base: AnyClass): void {
    rbClearMethodCache();
    trackIncludedModule(base.prototype, this);
    const proto = base.prototype as object;
    const source = carrierOf(this);
    let origin = prependOrigins.get(proto);
    if (!origin) {
      origin = iclassBeneath(proto, Object.getPrototypeOf(proto) as object | null);
      Object.defineProperty(origin, T_ICLASS, {
        value: typeof proto === "function" ? proto : proto.constructor,
      });
      prependOrigins.set(proto, origin);
      Object.setPrototypeOf(proto, origin);
    }
    const keys = new Set(Object.getOwnPropertyNames(source));
    for (const mod of nestedModules.get(this) ?? []) {
      if (!(mod instanceof Module)) {
        for (const key of typeof mod === "function"
          ? Object.getOwnPropertyNames((mod as AnyClass).prototype)
          : Object.keys(mod)) {
          if (this.instanceMethod(key) !== undefined) keys.add(key);
        }
      }
    }
    for (const key of keys) {
      const descriptor = Object.getOwnPropertyDescriptor(proto, key);
      if (descriptor === undefined) continue;
      if (!descriptor.configurable) {
        throw new TypeError(`prepend: cannot move ${key}, a non-configurable own property`);
      }
      Object.defineProperty(origin, key, descriptor);
      delete (proto as Record<string, unknown>)[key];
    }
    const link = iclassBeneath(proto, Object.getPrototypeOf(proto) as object | null);
    Object.defineProperties(link, Object.getOwnPropertyDescriptors(source));
    let links = includerCarriers.get(this);
    if (!links) includerCarriers.set(this, (links = []));
    links.push(link);
    UNDEF_METHOD_TABLES.add(link);
    Object.defineProperty(link, T_ICLASS, { value: this });
    Object.setPrototypeOf(proto, link);
    for (const mod of nestedModules.get(this) ?? []) {
      if (!(mod instanceof Module)) splicePlainModule(link, mod);
    }
    rbClearMethodCache();
  }

  /**
   * Mirrors: Ruby's Module#extend_object — vendor/ruby/v3.3.11/eval.c:1746
   * `rb_mod_extend_object`, which `rb_extend_object` (:1713) runs as
   * `rb_include_module(rb_singleton_class(obj), module)`: the module's link is
   * spliced between `obj` and its class, so a later `extend` sits above it and
   * `superMethod` resumes the lookup at the next link. A module already in
   * `obj`'s ancestry is skipped, as `include_modules_at` skips one
   * (vendor/ruby/v3.3.11/class.c:1281,1291,1296). A frozen object's singleton
   * class is frozen, so `rb_class_modify_check` (vendor/ruby/v3.3.11/eval.c:429)
   * raises `FrozenError` first.
   *
   * One link is made per extended object, so singleton links are held through
   * `WeakRef`s that `relinkIncluders` still walks, keeping a later
   * `defineMethod` visible on an already-extended object as Ruby's shared
   * method table does, without retaining the object.
   *
   * A class's constructor reaches its superclass through the same prototype
   * link (`super()` reads `Object.getPrototypeOf(klass)`), so the link spliced
   * above a class is itself a subclass of the class's parent.
   *
   * @noRailsEquivalent PERMANENT — a Ruby core method, not a Rails one.
   */
  extendObject(obj: object): void {
    if (Object.isFrozen(obj)) {
      const desc =
        obj instanceof Module
          ? `Module: ${obj.inspect()}`
          : typeof obj === "function"
            ? `Class: ${rbModToS(obj as AnyClass)}`
            : `object: ${rbInspect(obj)}`;
      throw new FrozenError(`can't modify frozen ${desc}`, { receiver: obj });
    }
    for (let proto = Object.getPrototypeOf(obj) as object | null; proto; ) {
      if (isLinkOf(this, proto)) return;
      proto = Object.getPrototypeOf(proto) as object | null;
    }
    for (const mod of nestedModules.get(this) ?? []) {
      if (mod instanceof Module) Module.prototype.extendObject.call(mod, obj);
    }
    const holder: object = typeof obj === "function" ? obj : rbObjSingletonClass(obj).prototype;
    trackIncludedModule(holder, this);
    const parent = Object.getPrototypeOf(holder) as object | null;
    const link: object =
      typeof obj === "function" && typeof parent === "function" && parent !== Function.prototype
        ? class extends (parent as new (...args: never[]) => object) {}
        : (Object.create(parent) as object);
    Object.defineProperties(link, Object.getOwnPropertyDescriptors(carrierOf(this)));
    let links = singletonCarriers.get(this);
    if (!links) singletonCarriers.set(this, (links = { members: new WeakSet(), refs: new Set() }));
    const ref = new WeakRef(link);
    links.members.add(link);
    UNDEF_METHOD_TABLES.add(link);
    links.refs.add(ref);
    singletonReaper.register(link, { mod: this, ref });
    Object.defineProperty(link, T_ICLASS, { value: this });
    Object.setPrototypeOf(holder, link);
    for (const mod of nestedModules.get(this) ?? []) {
      if (!(mod instanceof Module)) splicePlainModule(link, mod);
    }
    rbClearMethodCache();
  }

  /**
   * Mirrors: Ruby's `super` from one of this module's methods —
   * vendor/ruby/v3.3.11/vm_insnhelper.c:4648 `vm_search_super_method`, the lookup
   * `Method#super_method` exposes (vendor/ruby/v3.3.11/proc.c:3391): resume the method
   * search at `RCLASS_SUPER` of the iclass this module contributed to
   * `receiver`'s ancestry. Answers the next method bound to `receiver`, or
   * `undefined` where Ruby's `super_method` answers nil.
   *
   * A JS function's `super` is fixed to its home object, which for a carrier
   * method is the module's own table, not the includer's link, so the link is
   * found on the receiver's prototype chain instead.
   *
   * Every ancestry ends in `Object`, which includes `Kernel`, so a `super` that
   * no link beneath the caller answers reaches `Kernel`'s method. No JS object
   * stands at that root, so the search ends in the `Kernel` module's table.
   *
   * A reader and writer generated as one accessor pair are two Ruby methods,
   * `name` and `name=`, so `name` answers the next getter and `name=` the next
   * setter, each looked up independently the way Ruby looks each method up.
   *
   * @noRailsEquivalent PERMANENT — a Ruby core method, not a Rails one.
   */
  superMethod(receiver: object, name: string): ((...args: unknown[]) => unknown) | undefined {
    for (let proto = Object.getPrototypeOf(receiver) as object | null; proto; ) {
      if (isLinkOf(this, proto)) {
        const writer = name.endsWith("=");
        const key = writer ? name.slice(0, -1) : name;
        const nested = nestedModules.get(this) ?? [];
        let start = Object.getPrototypeOf(proto) as object | null;
        while (
          start &&
          !Object.hasOwn(carrierOf(this), key) &&
          nested.includes((start as Record<symbol, ModuleObject>)[T_ICLASS])
        ) {
          start = Object.getPrototypeOf(start) as object | null;
        }
        for (let next = start; next; ) {
          const descriptor = Object.getOwnPropertyDescriptor(next, key);
          next = Object.getPrototypeOf(next) as object | null;
          if (descriptor === undefined) continue;
          if (!("value" in descriptor)) {
            const half = writer ? descriptor.set : descriptor.get;
            if (half === undefined || isAbsentHalf(half)) continue;
            return half.bind(receiver) as (...args: unknown[]) => unknown;
          }
          return !writer && typeof descriptor.value === "function"
            ? (descriptor.value as (...args: unknown[]) => unknown).bind(receiver)
            : undefined;
        }
        const root = writer || !Object.hasOwn(Kernel, key) ? undefined : Reflect.get(Kernel, key);
        return typeof root === "function"
          ? (root as (...args: unknown[]) => unknown).bind(receiver)
          : undefined;
      }
      proto = Object.getPrototypeOf(proto) as object | null;
    }
    return undefined;
  }

  /**
   * Mirrors: Ruby's Module#attr_reader — vendor/ruby/v3.3.11/object.c:2279
   * `rb_mod_attr_reader`.
   *
   * @noRailsEquivalent PERMANENT — a Ruby core method, not a Rails one.
   */
  attrReader(...argv: string[]): void {
    this.moduleEval((mod) => rbModAttrReader({ prototype: mod }, ...argv));
  }

  /**
   * Mirrors: Ruby's Module#attr_writer — vendor/ruby/v3.3.11/object.c:2335
   * `rb_mod_attr_writer`.
   *
   * @noRailsEquivalent PERMANENT — a Ruby core method, not a Rails one.
   */
  attrWriter(...argv: string[]): void {
    this.moduleEval((mod) => rbModAttrWriter({ prototype: mod }, ...argv));
  }

  /**
   * Mirrors: Ruby's Module#method_defined? — vendor/ruby/v3.3.11/vm_method.c:2055
   * `rb_mod_method_defined`.
   *
   * @noRailsEquivalent PERMANENT — a Ruby core method, not a Rails one.
   */
  isMethodDefined(name: string): boolean {
    const carrier = carrierOf(this);
    return (
      Object.hasOwn(carrier, name) &&
      !isUndefEntry(carrier, name) &&
      !isAbsentHalf(Object.getOwnPropertyDescriptor(carrier, name)!.get)
    );
  }

  /**
   * Mirrors: Ruby's Module#dup — vendor/ruby/v3.3.11/object.c:591 `rb_obj_dup`,
   * whose `initialize_copy` is vendor/ruby/v3.3.11/class.c:524 `rb_mod_init_copy`:
   * the copy gets its own method table and a clone of the singleton class
   * (`rb_singleton_class_clone`, :545-548), and shares the modules it includes.
   * Nothing that already includes the original includes the copy.
   *
   * @noRailsEquivalent PERMANENT — a Ruby core method, not a Rails one.
   */
  dup(): this {
    const copy = rbObjClone(this);
    const table = Object.getOwnPropertyDescriptors(carrierOf(this)) as Record<
      string | symbol,
      PropertyDescriptor
    >;
    for (const registry of [includedKeys, includedModulesKey]) {
      const set = table[registry];
      if (set) table[registry] = { ...set, value: new Set(set.value as Set<unknown>) };
    }
    carriers.set(copy, Object.create(null, table) as Record<string, unknown>);
    const nested = nestedModules.get(this);
    if (nested) nestedModules.set(copy, [...nested]);
    return copy;
  }
}

function appendPlainFeatures(base: Module, mod: ModuleObject): void {
  if (!isModuleMethodTablePresent({ prototype: carrierOf(base) }, mod))
    recordPlainModule(base, mod);
}

function recordPlainModule(base: Module, mod: ModuleObject): void {
  const carrier = carrierOf(base);
  const links = (includerCarriers.get(base) ?? []).filter(
    (link) =>
      !isModuleMethodTablePresent({ prototype: Object.getPrototypeOf(link) as object }, mod),
  );
  trackIncludedModule(carrier, mod);
  let nested = nestedModules.get(base);
  if (!nested) nestedModules.set(base, (nested = []));
  nested.push(mod);
  for (const link of links) splicePlainModule(link, mod);
}

function splicePlainModule(proto: object, mod: ModuleObject): void {
  function iclass() {}
  iclass.prototype = iclassBeneath(proto, Object.getPrototypeOf(proto) as object | null);
  Object.defineProperty(iclass.prototype, T_ICLASS, { value: mod });
  rbModAppendFeatures(iclass, mod);
  Object.setPrototypeOf(proto, iclass.prototype);
}

const modToS = Module.prototype.toS;

const carriers = new WeakMap<Module, Record<string, unknown>>();

const nestedModules = new WeakMap<Module, (Module | ModuleObject)[]>();

function carrierOf(mod: Module): Record<string, unknown> {
  let carrier = carriers.get(mod);
  if (!carrier) {
    carrier = Object.create(null) as Record<string, unknown>;
    carriers.set(mod, carrier);
  }
  return carrier;
}

function isUndefEntry(carrier: Record<string, unknown>, name: string): boolean {
  const descriptor = Object.getOwnPropertyDescriptor(carrier, name);
  return descriptor !== undefined && "value" in descriptor && descriptor.value === undefined;
}

const includerCarriers = new WeakMap<Module, object[]>();

const singletonCarriers = new WeakMap<
  Module,
  { members: WeakSet<object>; refs: Set<WeakRef<object>> }
>();

const singletonReaper = new FinalizationRegistry<{ mod: Module; ref: WeakRef<object> }>(
  ({ mod, ref }) => singletonCarriers.get(mod)?.refs.delete(ref),
);

const prependOrigins = new WeakMap<object, object>();

function iclassBeneath(obj: object, parent: object | null): object {
  return typeof obj === "function" && typeof parent === "function" && parent !== Function.prototype
    ? class extends (parent as new (...args: never[]) => object) {}
    : (Object.create(parent) as object);
}

function isLinkOf(mod: Module, proto: object): boolean {
  return (
    (includerCarriers.get(mod)?.includes(proto) ?? false) ||
    (singletonCarriers.get(mod)?.members.has(proto) ?? false)
  );
}

function linksOf(mod: Module): object[] {
  const singletons: object[] = [];
  for (const ref of singletonCarriers.get(mod)?.refs ?? []) {
    const link = ref.deref();
    if (link) singletons.push(link);
  }
  return [...(includerCarriers.get(mod) ?? []), ...singletons];
}

function relinkIncluders(mod: Module): void {
  rbClearMethodCache();
  const table = carrierOf(mod);
  for (const link of linksOf(mod)) {
    for (const name of Object.getOwnPropertyNames(link)) {
      if (!Object.hasOwn(table, name) && Object.getOwnPropertyDescriptor(link, name)!.configurable)
        delete (link as Record<string, unknown>)[name];
    }
    Object.defineProperties(link, Object.getOwnPropertyDescriptors(table));
  }
}

export { isWriteThroughCopy, methodCacheSerial, rbClearMethodCache, reopenable };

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
 * `DescendantsTracker.registerSubclass` adding a new edge (CLAUDE.md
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
  if (!set!.has(mod)) rbClearMethodCache();
  set!.add(mod);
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
  mod: ModuleObject | AnyClass | Module,
): boolean {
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
      const chain = m instanceof Module ? m.ancestors() : isPlainHash(m) ? rbModAncestors(m) : [m];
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
 * the seat of the `Set` that reopens it (`class Set extends JsSet`). A Symbol
 * is a colon-spelled string, whose class `rbObjClass` answers as `String`, so
 * `Symbol === obj` and `String === obj` are answered by the spelling.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbObjIsKindOf(obj: unknown, c: unknown): boolean {
  if (c === rbCSymbol) return isSymbol(obj);
  if (c === rbCString && isSymbol(obj)) return false;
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
    return classSearchAncestor(cl, c);
  } else {
    throw new TypeError("class or module required");
  }
}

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
  for (let p: object | null = cl.prototype; p; p = Object.getPrototypeOf(p) as object | null) {
    if (Object.hasOwn(p, "constructor")) {
      const klass = (p as { constructor: object }).constructor;
      if (klass === c || klass === reopened(c)) return true;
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
    if (Object.hasOwn(link, mid)) return link;
    if (mid.endsWith("=") && Object.hasOwn(link, mid.slice(0, -1))) {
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
  if (Object.hasOwn(link, includedKeys) && (table[includedKeys] as Set<string>).has(key)) {
    const mods = [...(table[includedModulesKey] as Set<object>)].reverse();
    const owner = mods.find((m) => {
      if (m instanceof Module) return false;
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
      const owner = m instanceof Module ? null : methodEntry(m, mid);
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
  const mod = Object.defineProperties(
    {},
    {
      ...Object.getOwnPropertyDescriptors(publicSection),
      ...Object.getOwnPropertyDescriptors(protectedSection ?? {}),
      ...Object.getOwnPropertyDescriptors(privateSection ?? {}),
    },
  ) as Pub & Prot & Priv;
  Object.defineProperty(mod, moduleVisibility, { value: sections });
  return mod;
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
 * of the rest is a compare-time gate rather than this runtime walk.
 *
 * `includeSuper` is inert on a `Module`, whose method table is one flat table
 * of its own methods.
 */
export function publicInstanceMethods(
  mod: ModuleObject | AnyClass | Module,
  includeSuper = true,
): string[] {
  if (mod instanceof Module) return Object.getOwnPropertyNames(carrierOf(mod));
  if (typeof mod === "function") {
    const names = new Set<string>();
    let proto: object | null = (mod as AnyClass).prototype as object;
    while (proto && proto !== Object.prototype) {
      for (const name of Object.getOwnPropertyNames(proto)) {
        if (name !== "constructor") names.add(name);
      }
      if (!includeSuper) break;
      proto = Object.getPrototypeOf(proto) as object | null;
    }
    return [...names];
  }
  const sections = (mod as Record<symbol, unknown>)[moduleVisibility] as
    | ModuleVisibility
    | undefined;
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

type CallableMethods<M extends object> = {
  [K in keyof M as K extends string
    ? M[K] extends AnyFunction
      ? K
      : never
    : never]: unknown extends ThisParameterType<M[K]>
    ? M[K]
    : M[K] extends (this: never, ...args: infer A) => infer R
      ? (...args: A) => R
      : never;
};

export type Included<M extends object> = CallableMethods<M extends Module<infer I> ? I : M>;

function isClassReceiver(klass: object): klass is AnyClass {
  return typeof klass === "function" && !Object.hasOwn(klass, classModule);
}

function featureHook(mod: unknown, name: string): ((base: unknown) => void) | undefined {
  if (!(mod instanceof Module)) {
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
  const hook = (mod as unknown as Record<string, unknown>)[name];
  if (hook === (Module.prototype as unknown as Record<string, unknown>)[name]) return undefined;
  return typeof hook === "function" ? (hook as (base: unknown) => void).bind(mod) : undefined;
}

/**
 * Mirrors: Ruby's Module#include — vendor/ruby/v3.3.11/eval.c:1139 `rb_mod_include`,
 * backed by vendor/ruby/v3.3.11/class.c:1179 `rb_include_module`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — a Ruby core-language primitive, which Rails
 * uses but does not define.
 */
export function include(klass: AnyClass | object, mod: ModuleObject | AnyClass | Module): void {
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
    if (!(klass instanceof Module)) rbModAppendFeatures(klass, mod);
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
  } else if (!(mod instanceof Module)) {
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
      | AnyClass
      | undefined;
    if (klass?.prototype !== proto || isModuleMethodTablePresent(klass, other)) continue;
    const copied = Object.entries(Object.getOwnPropertyDescriptors(table)).filter(
      ([name, desc]) => {
        const own = Object.getOwnPropertyDescriptor(proto, name);
        return (
          name !== "constructor" &&
          own !== undefined &&
          (typeof desc.value === "function" || desc.get !== undefined || desc.set !== undefined) &&
          own.value === desc.value &&
          own.get === desc.get &&
          own.set === desc.set
        );
      },
    );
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
      rbModAppendFeatures(klass, other);
    }
    const seats: PropertyDescriptorMap = {};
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
export function rbModAppendFeatures(
  klass: AnyClass | object,
  mod: ModuleObject | AnyClass | Module,
): void {
  rbClearMethodCache();
  if (!isClassReceiver(klass) && !(klass instanceof Module)) {
    trackIncludedModule(klass, mod, moduleIncludesKey);
    return _includeIntoIncluders(klass, mod);
  }
  if (mod instanceof Module) return Module.prototype.appendFeatures.call(mod, klass);
  if (klass instanceof Module) return appendPlainFeatures(klass, mod);
  if (Object.hasOwn(mod, moduleIncludesKey)) {
    for (const nested of (mod as Record<symbol, Set<object>>)[moduleIncludesKey]) {
      if (!isModuleMethodTablePresent(klass, nested)) rbModAppendFeatures(klass, nested);
    }
  }
  trackIncludedModule(klass.prototype, mod);
  _recordReopenableIncluder(mod, klass.prototype);
  if (typeof mod === "function") rbIvarDeclarationsCopy(klass.prototype, mod.prototype as object);
  else rbIvarDeclarationsCopy(klass.prototype, mod, true);
  const descriptors: PropertyDescriptorMap = {};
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
      const filled = filledHalves.get(proto)?.get(key)?.has(half) === true;
      if (typeof shadowing !== "function" || filled) {
        if (!fill || half === "value" || (own.get ?? own.set) === undefined) continue;
        descriptors[key] = { ...own, ...descriptors[key], [half]: method };
        seatBelow(method as AnyFunction, shadowing, half);
        let keys = filledHalves.get(proto);
        if (!keys) filledHalves.set(proto, (keys = new Map()));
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
    for (let ancestor: object | null = mod; ancestor && ancestor !== Object.prototype; ) {
      const modDescs = Object.getOwnPropertyDescriptors(ancestor) as Record<
        string | symbol,
        PropertyDescriptor
      >;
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
}

const filledHalves = new WeakMap<object, Map<string, Set<string>>>();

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
 * seated, the search ends in `Kernel`, where every Ruby ancestry ends.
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
    let seat: object | null = receiver;
    while (seat && !Object.hasOwn(seat, slot)) seat = Object.getPrototypeOf(seat) as object | null;
    let own: object | null = receiver;
    while (own && !Object.hasOwn(own, nextEntry.slot))
      own = Object.getPrototypeOf(own) as object | null;
    if (!seat || !own || own === seat || !Object.prototype.isPrototypeOf.call(seat, own)) break;
    slot = nextEntry.slot;
    entry = nextEntry;
    next = Reflect.get(seat, slot, receiver) as unknown;
  }
  if (next === undefined) {
    const name = (entry ?? superSlots.get(method))?.key ?? method.name;
    if (Object.hasOwn(Kernel, name)) next = Reflect.get(Kernel, name);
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
    }
    let answer = memo.answers.get(method);
    if (answer === undefined)
      memo.answers.set(method, (answer = _countTwoSeats(receiver, copied, displacedSlot)));
    return answer;
  }
  return _countTwoSeats(receiver, copied, displacedSlot);
}

/** @noRailsEquivalent PERMANENT */
function _countTwoSeats(
  receiver: object,
  copied: { slot: symbol } | undefined,
  displacedSlot: symbol,
): boolean {
  if (copied !== undefined && copied.slot in receiver) return true;
  for (let link: object | null = receiver, seats = 0; link; ) {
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
 * MRI's `special_object_p` (:380-393) and is returned as is (:539), as is a
 * Temporal value; an array is allocated as one (`rb_obj_alloc`), so its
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
  if (temporalTag(obj) !== null) return obj;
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
  if (temporalTag(obj) !== null) return obj;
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

const allocFuncs = new WeakMap<object, (klass: never) => object>();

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
}

/**
 * `rb_get_alloc_func` (`vendor/ruby/v3.3.11/vm_method.c:1286`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbGetAllocFunc(klass: unknown): ((klass: never) => object) | undefined {
  for (; typeof klass === "function"; klass = Object.getPrototypeOf(klass)) {
    const allocator = allocFuncs.get(klass);
    if (allocator) return allocator;
  }
}

/**
 * `rb_class_new_instance` (`vendor/ruby/v3.3.11/object.c:2158`), `Class#new`:
 * allocate, then `initialize` with `args`. A JS constructor is both halves, so
 * a class is built with `new`, reached past a `protected` constructor; that is
 * how a `static async new` builds `this`, and why its result is typed as the
 * receiver's instance. `empty_hash_alloc` (`vendor/ruby/v3.3.11/hash.c:1488`)
 * is a `Hash`, and a String is a primitive (CLAUDE.md, "Ruby Strings are JS
 * string primitives"), so `empty_str_alloc`
 * (`vendor/ruby/v3.3.11/string.c:858`) is `""`. `Class.new` is an anonymous
 * class (`rb_class_initialize`, `vendor/ruby/v3.3.11/object.c:2007`), and
 * `Regexp.new` takes one to three arguments (`rb_reg_initialize_m`,
 * `vendor/ruby/v3.3.11/re.c:3957`).
 *
 * A port's `klass.new(...)` that a test stubs (`stub_any_instance`,
 * `rails/v8.0.5.2/activesupport/lib/active_support/testing/method_call_assertions.rb:63-65`)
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
  const mTbl = Object.getOwnPropertyDescriptors(orig.prototype) as Record<
    string | symbol,
    PropertyDescriptor
  >;
  Object.defineProperty(mTbl, "constructor", {
    value: { ...Object.getOwnPropertyDescriptor(orig.prototype, "constructor"), value: clone },
    enumerable: true,
  });
  const table = mTbl[includedModulesKey];
  if (table) mTbl[includedModulesKey] = { ...table, value: new Set(table.value as Set<unknown>) };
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
  if (allocator) return Object.setPrototypeOf(allocator(klass as never), proto);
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
const _lookupSetter = (Object.prototype as { __lookupSetter__(key: string): unknown })
  .__lookupSetter__;

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const _lookupGetter = (Object.prototype as { __lookupGetter__(key: string): unknown })
  .__lookupGetter__;

/** @perf 2.7x — PERMANENT */
function _plainDataClone(obj: object): object | null {
  const keys = Object.getOwnPropertyNames(obj);
  if (Object.getOwnPropertySymbols(obj).length !== 0) return null;
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (!Object.prototype.propertyIsEnumerable.call(obj, key)) return null;
    if (_lookupGetter.call(obj, key) !== undefined || _lookupSetter.call(obj, key) !== undefined) {
      return null;
    }
  }
  const proto = Object.getPrototypeOf(obj) as object | null;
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

/** @perf 1.3x — PERMANENT */
function initCopyHook(
  copy: object,
  hook: "initializeClone" | "initializeDup",
  orig: unknown,
): void {
  for (const mid of [hook, "initializeCopy"]) {
    for (let o: object | null = copy; o; o = Object.getPrototypeOf(o) as object | null) {
      if (!Object.hasOwn(o, mid)) continue;
      const me = Object.getOwnPropertyDescriptor(o, mid)!;
      if (typeof me.value !== "function") break;
      (me.value as (orig: unknown) => unknown).call(copy, orig);
      return;
    }
  }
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
  mod: ModuleObject | AnyClass | Module,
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
  } else if (!(mod instanceof Module)) {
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
export function rbModPrependFeatures(klass: AnyClass, mod: ModuleObject | AnyClass | Module): void {
  rbClearMethodCache();
  if (mod instanceof Module) return Module.prototype.prependFeatures.call(mod, klass);
  if (Object.hasOwn(mod, moduleIncludesKey)) {
    for (const nested of (mod as Record<symbol, Set<object>>)[moduleIncludesKey]) {
      if (!isModuleMethodTablePresent(klass, nested)) rbModPrependFeatures(klass, nested);
    }
  }
  trackIncludedModule(klass.prototype, mod);
  _recordReopenableIncluder(mod, klass.prototype, true);
  const source = typeof mod === "function" ? (mod as AnyClass).prototype : mod;
  rbIvarDeclarationsCopy(klass.prototype, source);
  const seated: PropertyDescriptorMap = {};
  const replaced: [string, PropertyDescriptor | undefined, PropertyDescriptor][] = [];
  for (const key of Object.getOwnPropertyNames(source)) {
    if (key === "constructor") continue;
    const descriptor = Object.getOwnPropertyDescriptor(source, key);
    if (descriptor && (typeof mod === "function" || descriptor.enumerable)) {
      replaced.push([key, Object.getOwnPropertyDescriptor(klass.prototype, key), descriptor]);
      rbSeatSuper(klass.prototype, key, descriptor.value, seated);
      Object.defineProperty(klass.prototype, key, descriptor);
      if (typeof descriptor.value === "function") {
        let methods = _prependedMethods.get(klass.prototype);
        if (!methods) _prependedMethods.set(klass.prototype, (methods = new Set()));
        methods.add(descriptor.value);
      }
    }
  }
  Object.defineProperties(klass.prototype, seated);
  _prependIntoIncluders(klass, replaced);
}

/**
 * The subclass walk of `rb_prepend_module` (vendor/ruby/v3.3.11/class.c:1429-1477):
 * a module just prepended to the reopenable `klass` reaches every includer
 * whose own member is still `klass`'s previous copy, and that copy is what its
 * `super` reaches.
 *
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _prependIntoIncluders(
  klass: AnyClass,
  replaced: [string, PropertyDescriptor | undefined, PropertyDescriptor][],
): void {
  for (const proto of _reopenableIncluders(klass)) {
    if (proto === klass.prototype) continue;
    const seats: PropertyDescriptorMap = {};
    const defined: PropertyDescriptorMap = {};
    for (const [key, previous, descriptor] of replaced) {
      const own = Object.getOwnPropertyDescriptor(proto, key);
      if (own !== undefined) {
        if (previous === undefined) continue;
        if (own.value !== previous.value || own.get !== previous.get || own.set !== previous.set) {
          continue;
        }
      }
      rbSeatSuper(proto, key, descriptor.value, seats);
      defined[key] = { ...descriptor, enumerable: false };
    }
    Object.defineProperties(proto, seats);
    Object.defineProperties(proto, defined);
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
  M extends ModuleObject | AnyClass | Module = ModuleObject | AnyClass | Module,
>(klass: T, ...argv: M[]): T & ExtendedAll<M> {
  let argc = argv.length;
  if (argc < 1) {
    throw new ArgumentError(`wrong number of arguments (given ${argc}, expected 1+)`);
  }
  rbClearMethodCache();
  while (argc--) {
    extendObject(klass, argv[argc]);
  }
  return klass as T & ExtendedAll<M>;
}

function extendObject(klass: AnyClass | object, mod: ModuleObject | AnyClass | Module): void {
  markModuleObject(mod);
  const extendedHook = featureHook(mod, "extended");
  if (extendedHook) {
    extendedHook(klass);
    return;
  }
  if (mod instanceof Module) {
    mod.extendObject(klass);
    return;
  }
  if (Object.hasOwn(mod, moduleIncludesKey)) {
    for (const nested of (mod as Record<symbol, Set<object>>)[moduleIncludesKey]) {
      if (singletonSearchAncestor(klass, nested)) continue;
      if (typeof nested !== "function") {
        extendObject(klass, nested);
        continue;
      }
      const methods: PropertyDescriptorMap = {};
      for (
        let link: object | null = (nested as AnyClass).prototype;
        link && link !== Object.prototype;
        link = Object.getPrototypeOf(link) as object | null
      ) {
        for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(link))) {
          if (key !== "constructor" && !Object.hasOwn(methods, key)) methods[key] = descriptor;
        }
      }
      for (const descriptor of Object.values(methods)) descriptor.enumerable = true;
      const table = Object.defineProperties({}, methods);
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
      const seated: PropertyDescriptorMap = {};
      rbSeatSuper(klass, key, modDesc.value, seated);
      if (Object.getOwnPropertySymbols(seated).length > 0) Object.defineProperties(klass, seated);
    }
    if (!existing) {
      Object.defineProperty(klass, key, descriptor);
      (defined ??= _extendedOwnersOf(klass)).set(key, owner);
      if (!modIsAccessor || modDesc.get != null) installed.add(key);
      if (modDesc.set != null) installed.add(writer);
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
} as KernelModule;

classpaths.set(Kernel, { path: "Kernel", permanent: true });
Kernel.abort = abort;
Kernel.rand = kernelRand;
Kernel.srand = kernelSrand;

// `rb_mComparable` (`vendor/ruby/v3.3.11/compar.c:315`).
const rbMComparable = {};
classpaths.set(rbMComparable, { path: "Comparable", permanent: true });

/**
 * `rb_cModule` (`vendor/ruby/v3.3.11/object.c:4202`), `Class`'s superclass.
 * @noRailsEquivalent PERMANENT
 */
export const rbCModule = Module;

/**
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function isModuleCarrier(obj: unknown): obj is Module {
  return Object.prototype.isPrototypeOf.call(Module.prototype, obj as object);
}
Object.setPrototypeOf(rbCClass, Module);
Object.setPrototypeOf(rbCClass.prototype, Module.prototype);

rbDefineAllocFunc(Rational, (klass) => new klass(0, 1));
rbDefineAllocFunc(Hash, (klass) => new klass());
rbSetClassPathString(Rational.compatible, Rational, "compatible");
include(rbCNumeric, rbMComparable);
include(rbCString, rbMComparable);
include(rbCTime, rbMComparable);
include(rbCDate, rbMComparable);
include(Hash, Enumerable);
Object.defineProperty(Hash.prototype, Symbol.for("@blazetrails/ruby-compat:HASH_CLASS_BODY"), {
  value: new Set(Object.getOwnPropertyNames(Hash.prototype)),
});
