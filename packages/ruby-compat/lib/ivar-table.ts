import { methodCacheSerial } from "./method-cache.js";

/**
 * The hidden ivars of an object (`rb_ivar_set` on an ID with no `@`,
 * `vendor/ruby/v3.3.11/variable.c:1923`), which `instance_variables` never lists
 * and `Marshal` dumps. It imports only `method-cache.ts`, which imports nothing, so `Exception`'s constructor can seat
 * `mesg` / `bt` (`exc_init`, `vendor/ruby/v3.3.11/error.c:1402-1408`) without
 * importing `object.ts`, whose classes extend `Exception`.
 *
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export const hiddenIvars = new WeakMap<object, Map<string, unknown>>();

/**
 * `rb_ivar_set` (`vendor/ruby/v3.3.11/variable.c:1923`) for a hidden ivar, with no
 * frozen check.
 *
 * @internal
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function hiddenIvarSet(obj: object, id: string, val: unknown): unknown {
  let ivars = hiddenIvars.get(obj);
  if (ivars === undefined) hiddenIvars.set(obj, (ivars = new Map()));
  ivars.set(id, val);
  return val;
}

/**
 * `rb_attr_get` (`vendor/ruby/v3.3.11/variable.c:1413`) of a hidden ivar: `nil`
 * when unset.
 *
 * @internal
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function hiddenIvarGet(obj: object, id: string): unknown {
  const ivars = hiddenIvars.get(obj);
  return ivars !== undefined && ivars.has(id) ? ivars.get(id) : null;
}

/**
 * The hidden half of `rb_obj_copy_ivar` (`vendor/ruby/v3.3.11/object.c:295`), which
 * `init_copy` runs for `clone` and `dup`: `dest` takes a copy of `obj`'s table.
 *
 * @internal
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function hiddenIvarsCopy(dest: object, obj: object): void {
  const ivars = hiddenIvars.get(obj);
  if (ivars !== undefined) hiddenIvars.set(dest, new Map(ivars));
}

/**
 * The `initialize_clone` / `initialize_dup` call `rb_obj_clone` and `rb_obj_dup`
 * end with (`vendor/ruby/v3.3.11/object.c:478`, `:591`), whose default sends
 * `initialize_copy`.
 *
 * @internal
 * @perf 5x — PERMANENT
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function initCopyHook(
  copy: object,
  hook: "initializeClone" | "initializeDup",
  orig: unknown,
): void {
  const proto = Object.getPrototypeOf(copy) as object | null;
  const memoized =
    proto !== null && !Object.hasOwn(copy, hook) && !Object.hasOwn(copy, "initializeCopy");
  let memo = memoized ? _initCopyMemo.get(proto) : undefined;
  if (memo !== undefined && memo.serial === methodCacheSerial) {
    const hit = memo[hook];
    if (hit !== undefined) {
      if (hit !== null) hit.call(copy, orig);
      return;
    }
  } else if (memoized) {
    _initCopyMemo.set(proto, (memo = { serial: methodCacheSerial }));
  }
  let resolved = null as ((this: object, orig: unknown) => unknown) | null;
  for (const mid of [hook, "initializeCopy"]) {
    if (!(mid in copy)) continue;
    for (let o: object | null = copy; o; o = Object.getPrototypeOf(o) as object | null) {
      if (!Object.hasOwn(o, mid)) continue;
      const me = Object.getOwnPropertyDescriptor(o, mid)!;
      if (typeof me.value === "function") resolved = me.value as typeof resolved;
      break;
    }
    if (resolved !== null) break;
  }
  if (memo !== undefined) memo[hook] = resolved;
  if (resolved !== null) resolved.call(copy, orig);
}

/** @perf 22% — PERMANENT */
const _initCopyMemo = new WeakMap<
  object,
  {
    serial: number;
    initializeClone?: ((this: object, orig: unknown) => unknown) | null;
    initializeDup?: ((this: object, orig: unknown) => unknown) | null;
  }
>();
