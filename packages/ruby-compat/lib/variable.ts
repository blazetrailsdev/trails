import "./exception.js";
import "./encoding-error.js";
import "./eof-error.js";
import "./fiber-error.js";
import "./float-domain-error.js";
import "./io-error.js";
import "./local-jump-error.js";
import "./stop-iteration.js";
import "./thread-error.js";
import "./errno.js";
import "./frozen-error.js";
import "./index-error.js";
import "./key-error.js";
import "./load-error.js";
import "./no-method-error.js";
import "./not-implemented-error.js";
import "./range-error.js";
import "./runtime-error.js";
import "./signal-exception.js";
import "./standard-error.js";
import "./hash.js";
import "./range.js";
import "./rational.js";
import "./complex.js";
import "./encoding.js";
import "./big-decimal.js";
import "./struct.js";
import { ArgumentError } from "./argument-error.js";
import { rbFeatureProvided } from "./loaded-features.js";
import { warn } from "./kernel-warn.js";
import { verbose } from "./verbose.js";
import { Kernel, rbModAncestors } from "./include.js";
import { NameError } from "./name-error.js";
import { type ConstantTable, TopLevel, classpaths, rbModName, rbModToS } from "./object.js";
import { rbConstTableGet } from "./classpath.js";
import { stringValue } from "./string/support.js";
import { TypeError } from "./type-error.js";

const tbl = TopLevel as Record<string, unknown>;

const _globals = new Map<string, unknown>();

/**
 * `rb_gv_get` (`vendor/ruby/v3.3.11/variable.c:984`): a global variable's
 * value, `nil` while it has not been assigned.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbGvGet(name: string): unknown {
  return _globals.has(name) ? _globals.get(name) : null;
}

/**
 * `rb_gv_set` (`vendor/ruby/v3.3.11/variable.c:970`): assigns a global
 * variable and answers the value.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbGvSet<T>(name: string, val: T): T {
  _globals.set(name, val);
  return val;
}

/**
 * `rb_mod_remove_const` (`vendor/ruby/v3.3.11/variable.c:3302`),
 * `Module#remove_const`: removes the constant from `mod`'s own table and
 * answers its value. `rb_const_remove` (`vendor/ruby/v3.3.11/variable.c:3313`)
 * raises `NameError` through `undefined_constant` for a name `mod` does not
 * hold. A name only an autoload holds is `UNDEF_P(val)`: the autoload is
 * deleted and `nil` answered (`:3342-3345`). A constant assigned while its
 * autoload was pending has one entry in Ruby (`const_tbl_update`,
 * `vendor/ruby/v3.3.11/variable.c:3724`), so removing it removes the autoload
 * too. `rb_cObject`'s table is `TopLevel`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbModRemoveConst(mod: object, name: string): unknown {
  const modTbl = mod as Record<string, unknown>;
  if (mod === Object ? !Object.hasOwn(tbl, name) : !Object.hasOwn(mod, name)) {
    if (autoloadTbl.get(mod)?.has(name)) {
      autoloadDelete(mod, name);
      return null;
    }
    throw new NameError(`constant ${rbModName(mod)}::${name} not defined`, name);
  }
  const val = mod === Object ? tbl[name] : modTbl[name];
  if (mod === Object) delete tbl[name];
  else delete modTbl[name];
  autoloadDelete(mod, name);
  return val;
}

/**
 * Ruby's `Binding` (`vendor/ruby/v3.3.11/proc.c:4439`). JS cannot capture a
 * scope, so a binding carries its `self` only; a constant named in it
 * resolves through the `TopLevel` table once its cref misses, which a
 * precompiled template reads itself.
 *
 * @noRailsEquivalent PERMANENT
 */
export class Binding {
  /** @noRailsEquivalent PERMANENT */
  readonly receiver: object;

  /** @noRailsEquivalent PERMANENT */
  constructor(receiver: object) {
    this.receiver = receiver;
  }
}

/**
 * `Kernel#binding` (`vendor/ruby/v3.3.11/proc.c:376` `rb_f_binding`): the scope
 * a template is evaluated in, with `self` as its receiver.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbFBinding(self: object): Binding {
  return new Binding(self);
}

/**
 * Empties the `TopLevel` table `rb_const_set` (`vendor/ruby/v3.3.11/variable.c:3674`
 * `rb_const_set` on `rb_cObject`) fills, down to the core classes seated at
 * load, which no teardown removes from `rb_cObject`. A top-level module object
 * stays too: a gem seats its namespace at load, and its readers carry no guard.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function resetConstants(): void {
  for (const [name, value] of Object.entries(tbl)) {
    if (typeof value === "function" || name.includes("::")) delete tbl[name];
  }
  Object.assign(tbl, _coreConstants);
}

/**
 * `rb_path_to_class` (`vendor/ruby/v3.3.11/variable.c:432-474`), behind
 * `Psych::ClassLoader#path2class` (`vendor/ruby/v3.3.11/ext/psych/psych_to_ruby.c:22`).
 * `rb_const_search` (`vendor/ruby/v3.3.11/variable.c:3190`) reads a segment
 * from the `rb_cObject` table and then from the namespace before it, without
 * its ancestors. A JS global is not a
 * top-level Ruby constant, as for `constantize`, and only a constant-shaped
 * own property is a constant. `rb_namespace_p`
 * (`vendor/ruby/v3.3.11/variable.c:83`) admits a function or an object: a trails
 * module can be a plain object.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbPathToClass(pathname: string): unknown {
  let pbeg = 0;
  let p = 0;
  const pend = pathname.length;
  let c: unknown = Object;

  if (pend === 0 || pathname[0] === "#") {
    throw new ArgumentError(`can't retrieve anonymous class ${pathname}`);
  }
  while (p < pend) {
    while (p < pend && pathname[p] !== ":") p++;
    const id = pathname.slice(pbeg, p);
    if (p < pend && pathname[p] === ":") {
      if (pend - p < 2 || pathname[p + 1] !== ":") {
        throw new ArgumentError(`undefined class/module ${pathname.slice(0, p)}`);
      }
      p += 2;
      pbeg = p;
    }
    if (id === "") {
      throw new ArgumentError(`undefined class/module ${pathname.slice(0, p)}`);
    }
    const tbl0 = c === Object ? tbl : (c as Record<string, unknown>);
    c = /^[A-Z]/.test(id) && Object.hasOwn(tbl0, id) ? tbl0[id] : undefined;
    if (c === undefined) {
      const generated = rbConstTableGet(pathname);
      if (generated !== undefined) return generated;
      throw new ArgumentError(`undefined class/module ${pathname.slice(0, p)}`);
    }
    if (c === null || (typeof c !== "object" && typeof c !== "function")) {
      throw new TypeError(`${pathname} does not refer to class/module`);
    }
  }

  return c;
}

/**
 * The miss arm of `rb_const_get_0` (`vendor/ruby/v3.3.11/variable.c:3120`), which hands
 * an unresolved constant to `rb_const_missing` (`vendor/ruby/v3.3.11/variable.c:2346`)
 * and so to the module's `const_missing`. JS has no hook for an unresolved
 * property but a `Proxy` trap, so this splices one into `klass`'s lookup chain,
 * directly above `klass` itself: a constant-shaped name that nothing on the
 * chain answers is sent to `klass.constMissing(name)`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbConstMissing(klass: object): void {
  const superclass = Object.getPrototypeOf(klass) as object;
  Object.setPrototypeOf(
    klass,
    new Proxy(superclass, {
      get(target, id, receiver) {
        if (typeof id !== "string" || !/^[A-Z]/.test(id) || id in target) {
          return Reflect.get(target, id, receiver);
        }
        return (receiver as { constMissing(name: string): unknown }).constMissing(id);
      },
    }),
  );
}

/**
 * `rb_mod_const_missing` (`vendor/ruby/v3.3.11/variable.c:2391`), the default
 * `Module#const_missing`, which raises through `uninitialized_constant`
 * (`vendor/ruby/v3.3.11/variable.c:2335`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbModConstMissing(klass: { name?: string } | null, name: string): never {
  if (klass != null && klass !== globalThis && klass !== Object && klass !== TopLevel) {
    throw new NameError(`uninitialized constant ${rbModName(klass) ?? klass.name}::${name}`, name, {
      receiver: klass,
    });
  } else {
    throw new NameError(`uninitialized constant ${name}`, name, { receiver: Object });
  }
}

/**
 * `rb_const_get` (`vendor/ruby/v3.3.11/variable.c:3210`), the lookup behind
 * `Module#const_get(name)` (`vendor/ruby/v3.3.11/object.c:2423` `rb_mod_const_get`):
 * `rb_const_search` (`vendor/ruby/v3.3.11/variable.c:3190`) walks `klass` and
 * then its ancestors. The superclasses are the prototype chain `in` reads, the
 * included modules are the {@link rbModAncestors} entries no prototype link
 * carries, and `rb_cObject`, where the walk ends, is the table
 * `TopLevel` holds, skipped under `exclude` as `rb_const_get_from`
 * (`vendor/ruby/v3.3.11/variable.c:3204`) skips it. A miss goes to `rb_const_missing`
 * (`vendor/ruby/v3.3.11/variable.c:2346`), which sends `const_missing` to `klass`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbConstGet(klass: object, id: string, exclude = false, recurse = true): unknown {
  if (recurse ? id in klass : Object.hasOwn(klass, id)) {
    let tmp: object | null = klass;
    while (tmp !== null && !Object.hasOwn(tmp, id)) tmp = Object.getPrototypeOf(tmp) as object;
    if (tmp !== null) rbConstWarnIfDeprecated(tmp, id);
    const value = (klass as Record<string, unknown>)[id];
    if (value !== undefined) return value;
  }
  if (recurse && typeof klass === "function") {
    for (const tmp of rbModAncestors(klass)) {
      if (Object.hasOwn(tmp, id)) {
        rbConstWarnIfDeprecated(tmp, id);
        const value = (tmp as Record<string, unknown>)[id];
        if (value !== undefined) return value;
      }
    }
  }
  if (!exclude && Object.hasOwn(tbl, id) && tbl[id] !== undefined) return tbl[id];
  const { constMissing } = klass as { constMissing?: (name: string) => unknown };
  if (constMissing !== undefined) return constMissing.call(klass, id);
  return rbModConstMissing(klass, id);
}

const CONST_DEPRECATED = new WeakMap<object, Set<string>>();

/**
 * `rb_mod_deprecate_constant` (`vendor/ruby/v3.3.11/variable.c:3892-3896`),
 * `Module#deprecate_constant`, through `set_const_visibility`
 * (`variable.c:3786-3825`): each name must be a constant `mod` holds itself,
 * else `undefined_constant` (`variable.c:3235-3239`) raises `NameError`, and
 * is flagged `CONST_DEPRECATED` so a later read warns. Answers `mod`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbModDeprecateConstant<T extends object>(obj: T, ...argv: string[]): T {
  if (argv.length === 0) {
    if (verbose() === true) warn("deprecate_constant with no argument is just ignored");
    return obj;
  }
  for (const id of argv) {
    if (Object.hasOwn(obj, id)) {
      let flags = CONST_DEPRECATED.get(obj);
      if (flags === undefined) CONST_DEPRECATED.set(obj, (flags = new Set()));
      flags.add(id);
    } else {
      throw new NameError(`constant ${rbModName(obj)}::${id} not defined`, id);
    }
  }
  return obj;
}

/**
 * `rb_const_warn_if_deprecated` (`vendor/ruby/v3.3.11/variable.c:3104-3117`):
 * a `:deprecated`-category warning for a read of a constant
 * {@link rbModDeprecateConstant} flagged.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbConstWarnIfDeprecated(klass: object, id: string): void {
  if (CONST_DEPRECATED.get(klass)?.has(id)) {
    if (klass === Object) {
      warn(`constant ::${id} is deprecated`, { category: ":deprecated" });
    } else {
      warn(`constant ${rbModToS(klass)}::${id} is deprecated`, {
        category: ":deprecated",
      });
    }
  }
}

/**
 * `rb_mod_constants` (`vendor/ruby/v3.3.11/variable.c:3471`),
 * `Module#constants(inherit = true)`: the names of the constants `mod`, its
 * superclasses and the modules they include hold, as `rb_mod_const_of`
 * (`variable.c:3417-3427`) collects them along the ancestry, stopping short of
 * `Object`. With a falsy `inherit` it is `rb_local_constants`
 * (`variable.c:3382-3397`), `mod`'s own table alone. A constant is a property
 * {@link constSet} or a `static` field seated under a constant name.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbModConstants(mod: object, inherit: unknown = true): string[] {
  const tbl = new Set<string>();
  const ancestors =
    inherit !== null && inherit !== false && typeof mod === "function"
      ? rbModAncestors(mod)
      : [mod];
  for (const tmp of ancestors) {
    if (tmp === Object && mod !== Object) break;
    for (const id of Object.keys(tmp === Object ? TopLevel : tmp))
      if (/^[\p{Lu}\p{Lt}]/u.test(id)) tbl.add(id);
  }
  return [...tbl];
}

const CONST_NAME = /^[\p{Lu}\p{Lt}](?:\w|\P{ASCII})*$/u;

/** @perf 0.35% — PERMANENT */
const _constPaths = new Map<string, readonly string[]>();

/**
 * `rb_mod_const_get` (`vendor/ruby/v3.3.11/object.c:2423`), `Module#const_get`
 * of a name that may be a `::` path, walking the namespaces by segment. A
 * leading `::` starts at `Object`, and a name that is not a constant path
 * raises `NameError`. The first segment is {@link rbConstGet}; each later one
 * is `rb_const_get_from`, which skips the top level. With `recur` false every
 * segment is `rb_const_get_at`, which reads the namespace's own table alone,
 * `TopLevel` for `Object`. A value that is not a
 * namespace raises `TypeError`. A class only a generated table holds is read
 * where the walk reaches it.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function constGet<K extends keyof ConstantTable & string>(
  mod: typeof TopLevel,
  name: K,
): ConstantTable[K];
/** @noRailsEquivalent PERMANENT */
export function constGet<K extends keyof ConstantTable & string>(
  mod: object,
  name: `::${K}`,
): ConstantTable[K];
/** @noRailsEquivalent PERMANENT */
export function constGet(mod: object, name: string, recur?: boolean): unknown;
/** @noRailsEquivalent PERMANENT — `rb_mod_const_get` (`vendor/ruby/v3.3.11/object.c:2423`). */
export function constGet(mod: object, name: string, recur = true): unknown {
  if (typeof name !== "string") name = stringValue(name);
  const qualified = name.startsWith("::");
  const cpath = qualified ? name.slice(2) : name;
  let parts = _constPaths.get(cpath);
  let valid = parts !== undefined;
  if (parts === undefined) {
    parts = cpath.split("::");
    valid = parts.every((part) => CONST_NAME.test(part));
    if (valid && _constPaths.size < 4096) _constPaths.set(cpath, parts);
  }
  if (qualified) mod = Object;
  let path = "";
  let c: unknown = mod;
  for (const [i, part] of parts.entries()) {
    if (
      !valid &&
      (part === "" || part.includes(":") || (i === parts.length - 2 && parts[i + 1] === ""))
    ) {
      throw new NameError(`wrong constant name ${name}`, name);
    }
    if (c === null || (typeof c !== "object" && typeof c !== "function")) {
      throw new TypeError(`${name} does not refer to class/module`);
    }
    if (!valid && !CONST_NAME.test(part)) {
      throw new NameError(`wrong constant name ${part}`, part);
    }
    path = i === 0 ? part : `${path}::${part}`;
    const generated = mod === Object && !(part in c) ? rbConstTableGet(path) : undefined;
    if (generated !== undefined) {
      c = generated;
      continue;
    }
    c = recur ? rbConstGet(c, part, i > 0) : rbConstGet(c, part, c !== Object, false);
  }
  return c;
}

/**
 * The core classes `Init_Object` (`vendor/ruby/v3.3.11/object.c:4527`) and its
 * siblings define on `rb_cObject` with `rb_define_class`. Each defining module
 * seats its own constant, as MRI's `rb_define_class` does; the imports above
 * have run every one of them, so this is the table as it stands at boot.
 */
const _coreConstants: Record<string, unknown> = Object.fromEntries(
  Object.entries(tbl).filter(
    ([name, value]) =>
      (typeof value === "function" || (typeof value === "object" && value !== null)) &&
      classpaths.get(value)?.permanent === true &&
      classpaths.get(value)?.path === name,
  ),
);

const autoloadTbl = new WeakMap<object, Map<string, string>>();

/**
 * `Module#autoload`'s table entry (`rb_autoload_str`,
 * `vendor/ruby/v3.3.11/variable.c:2711`): `feature` is required the first
 * time `name` is looked up under `module`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbAutoloadStr(module: object, name: string, feature: string): void {
  let tbl = autoloadTbl.get(module);
  if (tbl === undefined) autoloadTbl.set(module, (tbl = new Map()));
  tbl.set(name, feature);
}

/**
 * `autoload_delete` (`vendor/ruby/v3.3.11/variable.c:2736`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function autoloadDelete(module: object, name: string): void {
  autoloadTbl.get(module)?.delete(name);
}

/**
 * `Module#autoload?` (`rb_autoload_p`, `vendor/ruby/v3.3.11/variable.c:3083`)
 * with `recur` false: the feature still pending for `name`, or `null`.
 * `check_autoload_required` (`vendor/ruby/v3.3.11/variable.c:2787`) answers
 * `null` for a feature already provided or being required. Its
 * `autoload_by_someone_else` arm, which keeps the feature while another
 * thread holds the autoload's mutex, has no port: the loading table is
 * process-wide, and zeitwerk's `autoloadGet` waits on an in-flight load
 * before it reads `autoload?`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbAutoloadP(mod: object, id: string): string | null {
  const feature = autoloadTbl.get(mod)?.get(id);
  if (feature === undefined) return null;
  if (rbFeatureProvided(feature)) return null;
  return feature;
}

/**
 * `rb_autoload_load` (`vendor/ruby/v3.3.11/variable.c:3045`), which
 * `autoload_try_load` ends in a `Kernel#require` of the feature. ESM has no
 * synchronous load, so this is an awaited step (packages/activerecord/CLAUDE.md § "An adapter file
 * is loaded by an awaited step").
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export async function rbAutoloadLoad(module: object, name: string): Promise<boolean> {
  const feature = rbAutoloadP(module, name);
  if (feature == null) return false;
  return Kernel.require(feature);
}
