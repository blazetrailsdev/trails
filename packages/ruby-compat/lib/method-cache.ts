/**
 * Mirrors: MRI's `rb_clear_method_cache` — vendor/ruby/v3.3.11/vm_method.c:295,
 * which every method-table or ancestry change calls so a call cache keyed on
 * the old table misses. trails keeps one serial for every class: a cache reads
 * {@link methodCacheSerial} and is stale once it differs.
 *
 * @noRailsEquivalent PERMANENT
 * @perf 100ns — PERMANENT
 */
export let methodCacheSerial = 0;

/**
 * `rb_clear_method_cache` (`vendor/ruby/v3.3.11/vm_method.c:295`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbClearMethodCache(): void {
  methodCacheSerial++;
}

/**
 * Every object a cached entry was looked up through: `RCLASS_SUBCLASSES`, which
 * `clear_method_cache_by_id_in_class` (`vendor/ruby/v3.3.11/vm_method.c:181`)
 * reads to tell a class others inherit from.
 *
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export const _cachedThrough = new WeakSet<object>();

/**
 * Records in {@link _cachedThrough} the chain a new entry keyed on `proto` is
 * looked up through (`vendor/ruby/v3.3.11/vm_method.c:181`).
 *
 * @internal
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function _cacheThrough(proto: object): void {
  for (
    let o: object | null = proto;
    o && !_cachedThrough.has(o);
    o = Object.getPrototypeOf(o) as object | null
  ) {
    _cachedThrough.add(o);
  }
}

/**
 * Each method's `super` slot, which {@link rbSeatSuper} writes and
 * `rbCallSuper` reads (MRI `vm_search_super_method`,
 * `vendor/ruby/v3.3.11/vm_insnhelper.c:4680`).
 *
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export const superSlots = new WeakMap<
  (...args: never[]) => unknown,
  { slot: symbol; key: string; seats?: number }
>();

/**
 * A module method's second slot, seated on a class whose own method displaced
 * it at `include` (MRI `include_modules_at`,
 * `vendor/ruby/v3.3.11/class.c:1253`, inserts the module above the class).
 * It is apart from the method's {@link superSlots} slot so that this seat
 * does not shadow the one an ancestor's copy of the same module reads.
 *
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export const _displacedSlot = Symbol("displacedSlot");

const displacedSlots = new WeakMap<(...args: never[]) => unknown, symbol>();

/**
 * `method`'s {@link _displacedSlot}, made when `key` is given and it has
 * none; a function that cannot carry the property keeps it in a table, as
 * {@link superSlotFor} does (MRI `vm_search_super_method`,
 * `vendor/ruby/v3.3.11/vm_insnhelper.c:4680`).
 *
 * @internal
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function displacedSlotFor(
  method: (...args: never[]) => unknown,
  key?: string,
): symbol | undefined {
  let slot = (method as { [_displacedSlot]?: symbol })[_displacedSlot];
  if (slot !== undefined) return slot;
  const extensible = Object.isExtensible(method);
  if (!extensible) slot = displacedSlots.get(method);
  if (slot !== undefined || key === undefined) return slot;
  slot = Symbol(`displaced:${key}`);
  if (extensible) Object.defineProperty(method, _displacedSlot, { value: slot });
  else displacedSlots.set(method, slot);
  return slot;
}

/**
 * A method's own copy of its {@link superSlots} slot (MRI
 * `vm_search_super_method`, `vendor/ruby/v3.3.11/vm_insnhelper.c:4680`).
 *
 * @internal
 * @noRailsEquivalent PERMANENT
 * @perf 10ns — PERMANENT
 */
export const _superSlot = Symbol("superSlot");

/**
 * `method`'s entry in {@link superSlots}, made on first use under the `key`
 * it is being installed as, the `original_id` MRI's `vm_search_super_method`
 * (`vendor/ruby/v3.3.11/vm_insnhelper.c:4680`) searches by.
 *
 * @internal
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function superSlotFor(
  method: (...args: never[]) => unknown,
  key: string,
): { slot: symbol; key: string; seats?: number } {
  let entry = superSlots.get(method);
  if (entry === undefined) {
    superSlots.set(method, (entry = { slot: Symbol(`super:${key}`), key }));
    if (Object.isExtensible(method))
      Object.defineProperty(method, _superSlot, { value: entry.slot });
  }
  return entry;
}

/**
 * Seats on `target`, in `descriptors`, the `key` method `method` is about to
 * shadow, for {@link rbCallSuper}. A function keeps the key it was first
 * installed under, as MRI's `super` searches by the method's `original_id`
 * (`vendor/ruby/v3.3.11/vm_insnhelper.c:4680`, `vm_search_super_method`).
 * An accessor's `get` and `set` are seated one `half` at a time, as Ruby's
 * `name` and `name=` are two methods.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbSeatSuper(
  target: object,
  key: string,
  method: unknown,
  descriptors: PropertyDescriptorMap,
  half: "value" | "get" | "set" = "value",
): void {
  if (typeof method !== "function") return;
  let shadowed: unknown;
  for (
    let link: object | null = target;
    link;
    link = Object.getPrototypeOf(link) as object | null
  ) {
    const desc = Object.getOwnPropertyDescriptor(link, key);
    if (desc && (half === "value" || desc[half] !== undefined)) {
      shadowed = desc[half];
      break;
    }
  }
  if (typeof shadowed !== "function" || shadowed === method) return;
  const entry = superSlotFor(method as (...args: never[]) => unknown, key);
  if (Object.hasOwn(descriptors, entry.slot)) return;
  descriptors[entry.slot] = { value: shadowed, configurable: true };
  entry.seats = (entry.seats ?? 0) + 1;
}

const EXTENDED_KEYS = Symbol.for("@blazetrails/ruby-compat:extendedKeys");
const INCLUDED_KEYS = Symbol.for("@blazetrails/ruby-compat:includedKeys");

const DISPLACED_INCLUDED = Symbol.for("@blazetrails/ruby-compat:displacedIncluded");

/**
 * Symbol key marking a module reopenable: code is ported to define into it
 * after it has been included, where no load order can put the definition
 * first (docs/porting/modules.md, "A Ruby module is a JS object or a JS class"). A
 * plain-object module carries it as a non-enumerable own member, a class
 * module as a `static readonly` one. Its includers share its method table, as
 * vendor/ruby/v3.3.11/class.c:1179 `rb_include_module` makes every module's.
 *
 * @noRailsEquivalent PERMANENT
 */
export const reopenable = Symbol.for("@blazetrails/ruby-compat:reopenable");

const reopenableIncluders = new WeakMap<object, Set<WeakRef<object>>>();
const writeThroughCopies = new WeakMap<object, object>();
const includeOrder = new WeakMap<object, Map<object, number>>();
let includeSerial = 0;

/**
 * Whether every method half of `own` is a copy a {@link reopenable} module
 * wrote through to an includer, so it is the module's method and not the
 * includer's own (`rb_include_module`, `vendor/ruby/v3.3.11/class.c:1179`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function isWriteThroughCopy(own: PropertyDescriptor): boolean {
  const halves = [own.value, own.get, own.set].filter((fn) => typeof fn === "function");
  return halves.length > 0 && halves.every((fn) => writeThroughCopies.has(fn as object));
}

/**
 * The {@link reopenable} module that wrote `own` through to an includer, its
 * `owner` (`method_owner`, `vendor/ruby/v3.3.11/proc.c:1988`), or `undefined`
 * for an includer's own method.
 *
 * @internal
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function _writeThroughOwner(own: PropertyDescriptor): object | undefined {
  if (!isWriteThroughCopy(own)) return undefined;
  return writeThroughCopies.get((own.value ?? own.get ?? own.set) as object);
}
const prependers = new WeakMap<object, WeakSet<object>>();

/**
 * Each prototype's prepended method copies, read by `include()` to place a
 * later include at the prepender's origin, below them, as
 * vendor/ruby/v3.3.11/class.c:1430 `rb_prepend_module` places the origin.
 *
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export const _prependedMethods = new WeakMap<object, Set<unknown>>();

/**
 * Records `proto` as an includer of the reopenable `mod`, the subclass list
 * `rb_include_module` walks (vendor/ruby/v3.3.11/class.c:1189-1215).
 *
 * @internal
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function _recordReopenableIncluder(mod: object, proto: object, isPrepend = false): void {
  if (!Object.hasOwn(mod, reopenable)) return;
  if (isPrepend) {
    let protos = prependers.get(mod);
    if (!protos) prependers.set(mod, (protos = new WeakSet()));
    protos.add(proto);
  }
  let order = includeOrder.get(proto);
  if (!order) includeOrder.set(proto, (order = new Map()));
  order.set(mod, ++includeSerial);
  let includers = reopenableIncluders.get(mod);
  if (!includers) reopenableIncluders.set(mod, (includers = new Set()));
  includers.add(new WeakRef(proto));
}

/**
 * Whether `proto` prepended the reopenable `mod`, so the subclass walk at
 * vendor/ruby/v3.3.11/class.c:1189 inserts above its origin.
 *
 * @internal
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function _isReopenablePrepender(mod: object, proto: object): boolean {
  return prependers.get(mod)?.has(proto) === true;
}

/**
 * The live prototypes that included the reopenable `mod`, pruning the
 * collected ones: the subclass list vendor/ruby/v3.3.11/class.c:1189 walks.
 *
 * @internal
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function _reopenableIncluders(mod: object): object[] {
  const live: object[] = [];
  const includers = reopenableIncluders.get(mod);
  if (!includers) return live;
  for (const ref of includers) {
    const proto = ref.deref();
    if (proto === undefined) includers.delete(ref);
    else live.push(proto);
  }
  return live;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT — Ruby core method table `RCLASS_M_TBL` (`vendor/ruby/v3.3.11/vm_method.c:1224`): a JS class body also holds members that table lacks (`Hash#toJSON`), so `Hash.prototype`'s own descriptors cannot stand for it.
 */
export const DEFINED_METHODS = new WeakMap<object, Set<string>>();

/**
 * `Module#define_method` on a class or module receiver (`rb_mod_define_method`,
 * `vendor/ruby/v3.3.11/proc.c:2325`): binds `body` as `mod`'s instance method
 * `mid`. `body` is the block, or the method `define_method(symbol, method)`
 * takes, whose JS carrier is a property descriptor (see
 * `Module#instanceMethod`), so a zero-argument reader can be defined as the
 * accessor it ports to. A JS class has no metaclass apart from its own
 * statics (docs/porting/class-model.md, "`singleton_class` is a per-object subclass"), so a
 * class's `singleton_class.define_method` passes `{ prototype: klass }`.
 *
 * It replaces `mod`'s own `mid`, and its `super` reaches the next `mid` in
 * the ancestry ({@link rbCallSuper}). A plain-object module takes `mid` as an
 * enumerable own member, its instance method. On a {@link reopenable} module
 * `mid` is also written to every live includer, as Ruby's includers share
 * the module's method table (`rb_include_module`,
 * `vendor/ruby/v3.3.11/class.c:1179`), unless the includer has its own `mid`
 * other than the module's previous copy: a class's own method outranks the
 * module's (a method another reopenable module wrote through counts as
 * the class's own only when that module was included later, and so sits
 * nearer in the ancestry), which is seated as that method's `super` ({@link rbCallSuper}), and an own
 * `name` setter is the includer's own `name=`. On a class that prepended `mod`, `mid` outranks the class's own,
 * whose method its `super` reaches, as a prepended module sits before the
 * class in the ancestry (`rb_prepend_module`, `vendor/ruby/v3.3.11/class.c:1430`).
 * A module a class includes sits above the class in that ancestry, so where
 * `include()` copied the module's `mid` onto the class's prototype, that copy
 * is what `super` reaches, and `mid` becomes the class's own.
 *
 * An includer's own accessor keeps its own half and takes the module's other
 * half, as Ruby keeps `title` and `title=` as separate method entries
 * (`rb_add_method`, vendor/ruby/v3.3.11/vm_method.c:1224). A non-configurable
 * own property cannot be redefined, and is kept whole.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbModDefineMethod(
  mod: object,
  mid: string,
  body: ((...args: never[]) => unknown) | PropertyDescriptor,
): string {
  const isPlainModule = !Object.hasOwn(mod, "prototype");
  const table = isPlainModule ? mod : (mod as { prototype: object }).prototype;
  const previous = Object.getOwnPropertyDescriptor(table, mid);
  const descriptor: PropertyDescriptor =
    typeof body === "function"
      ? { value: body, writable: true, configurable: true }
      : { configurable: true, ...body };
  const method = typeof body === "function" ? body : body.value;
  /** @perf 9% — PERMANENT */
  const descriptors: PropertyDescriptorMap = Object.create(null) as PropertyDescriptorMap;
  descriptors[mid] = isPlainModule ? { ...descriptor, enumerable: true } : descriptor;
  if (!isPlainModule) {
    _ownHalves(
      table,
      mid,
      "value" in descriptor
        ? ["get", "set"]
        : (["get", "set"] as const).filter((half) => descriptor[half] !== undefined),
    );
    const displaced = Object.hasOwn(table, DISPLACED_INCLUDED)
      ? (table as Record<symbol, object>)[DISPLACED_INCLUDED]
      : undefined;
    let above = displaced !== undefined && Object.hasOwn(displaced, mid) ? displaced : null;
    const extended = Object.hasOwn(table, EXTENDED_KEYS)
      ? (table as Record<symbol, Set<string>>)[EXTENDED_KEYS]
      : undefined;
    if (extended?.has(mid) && previous !== undefined) {
      above = Object.defineProperty({}, mid, previous);
      extended.delete(mid);
      extended.delete(`${mid}=`);
    }
    for (const half of ["value", "get", "set"] as const) {
      const replaced = previous?.[half] as unknown;
      const fn = descriptor[half] as unknown;
      if (typeof replaced !== "function" || typeof fn !== "function" || replaced === fn) continue;
      if (writeThroughCopies.has(replaced)) continue;
      const { slot } = superSlotFor(replaced as (...args: never[]) => unknown, mid);
      const seated = Object.getOwnPropertyDescriptor(table, slot)?.value as unknown;
      if (typeof seated !== "function" || !writeThroughCopies.has(seated)) continue;
      const entry = superSlotFor(fn as (...args: never[]) => unknown, mid);
      descriptors[entry.slot] = { value: seated, configurable: true };
      entry.seats = (entry.seats ?? 0) + 1;
    }
    const next = above ?? (Object.getPrototypeOf(table) as object);
    rbSeatSuper(next, mid, method, descriptors);
    rbSeatSuper(next, mid, descriptor.get, descriptors, "get");
    rbSeatSuper(next, mid, descriptor.set, descriptors, "set");
  }
  Object.defineProperties(table, descriptors);
  if (!isPlainModule) {
    (DEFINED_METHODS.get(table) ?? DEFINED_METHODS.set(table, new Set()).get(table)!).add(mid);
  }
  _writeThroughIncluders(mod, mid, descriptor, previous);
  rbClearMethodCache();
  return mid;
}

/**
 * Seats on `proto`, in `descriptors`, the module method `method` below
 * `proto`'s own `mid`, in the ancestry order Ruby's `super` walks
 * (`vm_search_super_method`, `vendor/ruby/v3.3.11/vm_insnhelper.c:4680`): the
 * later a reopenable module was included, the nearer it is, and the method
 * above `proto` comes last. Each method below the own one reads its own `super`
 * from its {@link superSlotFor} slot where `proto` holds one, as a method that
 * was itself the own one keeps it, else from its {@link displacedSlotFor} slot.
 *
 * @internal
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function _seatBelowOwn(
  proto: object,
  mid: string,
  half: "value" | "get" | "set",
  own: (...args: never[]) => unknown,
  mod: object,
  method: (...args: never[]) => unknown,
  previous: unknown,
  descriptors: PropertyDescriptorMap,
): void {
  const entry = superSlotFor(own, mid);
  const seated = (slot: symbol): unknown => Object.getOwnPropertyDescriptor(proto, slot)?.value;
  const slotBelow = (link: (...args: never[]) => unknown): symbol => {
    const slot = superSlots.get(link)?.slot;
    return slot !== undefined && seated(slot) !== undefined ? slot : displacedSlotFor(link, mid)!;
  };
  let above: unknown;
  for (
    let link = Object.getPrototypeOf(proto) as object | null;
    link && above === undefined;
    link = Object.getPrototypeOf(link) as object | null
  ) {
    const found = Object.getOwnPropertyDescriptor(link, mid)?.[half] as unknown;
    if (!isAbsentHalf(found)) above = found;
  }

  const order = includeOrder.get(proto);
  const position = (fn: object): number => order?.get(writeThroughCopies.get(fn)!) ?? 0;
  const links: ((...args: never[]) => unknown)[] = [];
  let next = seated(entry.slot);
  while (typeof next === "function" && next !== above && writeThroughCopies.has(next)) {
    if (links.includes(next as (...args: never[]) => unknown)) break;
    links.push(next as (...args: never[]) => unknown);
    next = seated(slotBelow(next as (...args: never[]) => unknown));
  }
  if (next !== undefined && next !== above && next !== previous && links.length === 0) return;

  if (seated(entry.slot) === undefined) entry.seats = (entry.seats ?? 0) + 1;
  writeThroughCopies.set(method, mod);
  const chain = links.filter((link) => link !== previous && link !== method);
  const at = chain.findIndex((link) => position(link) < position(method));
  chain.splice(at === -1 ? chain.length : at, 0, method);
  let slot = entry.slot;
  for (const link of chain) {
    descriptors[slot] = { value: link, configurable: true };
    slot = slotBelow(link);
  }
  if (typeof above === "function") descriptors[slot] = { value: above, configurable: true };
}

/**
 * Writes `mod`'s member `mid`, just defined as `descriptor` over `previous`,
 * through to every live includer of the reopenable `mod`, as Ruby's includers
 * share the module's method table (`rb_include_module`,
 * `vendor/ruby/v3.3.11/class.c:1179`). The rules are
 * {@link rbModDefineMethod}'s.
 *
 * @internal
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function _writeThroughIncluders(
  mod: object,
  mid: string,
  descriptor: PropertyDescriptor,
  previous: PropertyDescriptor | undefined,
): void {
  const isPlainModule = !Object.hasOwn(mod, "prototype");
  const table = isPlainModule ? mod : (mod as { prototype: object }).prototype;
  const includedNearer = (proto: object, copy: PropertyDescriptor): boolean => {
    const owner = writeThroughCopies.get((copy.value ?? copy.get ?? copy.set) as object);
    const order = includeOrder.get(proto);
    return owner !== undefined && (order?.get(owner) ?? 0) > (order?.get(mod) ?? 0);
  };
  for (const proto of _reopenableIncluders(mod)) {
    const own = Object.getOwnPropertyDescriptor(proto, mid);
    if (_isReopenablePrepender(mod, proto)) {
      const carried = (half: "get" | "set"): unknown => {
        const ownHalf = own?.[half] as unknown;
        if (typeof ownHalf !== "function" || ownHalf !== previous?.[half]) return ownHalf;
        const below = Reflect.get(
          proto,
          superSlotFor(ownHalf as (...args: never[]) => unknown, mid).slot,
        ) as unknown;
        return typeof below === "function" ? below : undefined;
      };
      const isAccessor = descriptor.get !== undefined || descriptor.set !== undefined;
      /** @perf 9% — PERMANENT */
      const seats: PropertyDescriptorMap = Object.create(null) as PropertyDescriptorMap;
      seats[mid] = isAccessor
        ? {
            get: (descriptor.get ?? carried("get")) as (() => unknown) | undefined,
            set: (descriptor.set ?? carried("set")) as ((v: unknown) => void) | undefined,
            configurable: true,
            enumerable: false,
          }
        : { ...descriptor, enumerable: false };
      for (const half of ["value", "get", "set"] as const) {
        const fn = descriptor[half] as unknown;
        if (typeof fn !== "function") continue;
        const ownHalf = own?.[half] as unknown;
        const wasCopy = typeof ownHalf === "function" && ownHalf === previous?.[half];
        const below = wasCopy
          ? Reflect.get(proto, superSlotFor(ownHalf as (...args: never[]) => unknown, mid).slot)
          : ownHalf;
        if (typeof below === "function" && below !== fn) {
          const entry = superSlotFor(fn as (...args: never[]) => unknown, mid);
          seats[entry.slot] = { value: below, configurable: true };
          entry.seats = (entry.seats ?? 0) + 1;
        } else {
          rbSeatSuper(Object.getPrototypeOf(proto) as object, mid, fn, seats, half);
        }
        let methods = _prependedMethods.get(proto);
        if (!methods) _prependedMethods.set(proto, (methods = new Set()));
        methods.add(fn);
      }
      Object.defineProperties(proto, seats);
      continue;
    }
    if (mid.endsWith("=")) {
      const reader = mid.slice(0, -1);
      const ownSet = Object.getOwnPropertyDescriptor(proto, reader)?.set;
      if (
        typeof ownSet === "function" &&
        ownSet !== Object.getOwnPropertyDescriptor(table, reader)?.set &&
        (!writeThroughCopies.has(ownSet) || includedNearer(proto, { set: ownSet }))
      ) {
        continue;
      }
    }
    const present = (half: "value" | "get" | "set"): boolean =>
      typeof own?.[half] === "function" && !isAbsentHalf(own[half]);
    const keeps = (half: "value" | "get" | "set"): boolean => {
      const ownHalf = own?.[half] as unknown;
      return (
        present(half) &&
        ownHalf !== previous?.[half] &&
        (!writeThroughCopies.has(ownHalf as object) || includedNearer(proto, { [half]: ownHalf }))
      );
    };
    const fillsAbsentHalf =
      own?.configurable === true &&
      !("value" in own) &&
      !("value" in descriptor) &&
      (["get", "set"] as const).some(
        (half) => !present(half) && typeof descriptor[half] === "function",
      );
    if (
      own &&
      !fillsAbsentHalf &&
      ("value" in own ||
      "value" in descriptor ||
      (["get", "set"] as const).some(
        (half) => present(half) && !writeThroughCopies.has(own[half] as object),
      )
        ? !isWriteThroughCopy(own) || includedNearer(proto, own)
        : (["get", "set"] as const).every((half) =>
            present(half) ? keeps(half) : typeof descriptor[half] !== "function",
          )) &&
      (previous === undefined ||
        own.value !== previous.value ||
        own.get !== previous.get ||
        own.set !== previous.set)
    ) {
      /** @perf 9% — PERMANENT */
      const below: PropertyDescriptorMap = Object.create(null) as PropertyDescriptorMap;
      for (const half of ["value", "get", "set"] as const) {
        const ownHalf = own[half] as unknown;
        const fn = descriptor[half] as unknown;
        if (typeof ownHalf !== "function" || typeof fn !== "function" || ownHalf === fn) continue;
        _seatBelowOwn(
          proto,
          mid,
          half,
          ownHalf as (...args: never[]) => unknown,
          mod,
          fn as (...args: never[]) => unknown,
          previous?.[half],
          below,
        );
      }
      Object.defineProperties(proto, below);
      continue;
    }
    /** @perf 9% — PERMANENT */
    const seats: PropertyDescriptorMap = Object.create(null) as PropertyDescriptorMap;
    seats[mid] = { ...descriptor, enumerable: fillsAbsentHalf && own.enumerable === true };
    const kept = new Set<"get" | "set">();
    for (const half of "value" in descriptor ? [] : (["get", "set"] as const)) {
      if (!keeps(half)) continue;
      const ownHalf = own![half] as (...args: never[]) => unknown;
      (seats[mid] as Record<string, unknown>)[half] = ownHalf;
      kept.add(half);
      const fn = descriptor[half] as unknown;
      if (typeof fn !== "function" || fn === ownHalf) continue;
      const entry = superSlotFor(ownHalf, mid);
      const seated = Object.getOwnPropertyDescriptor(proto, entry.slot)?.value as unknown;
      if (seated !== undefined && seated !== previous?.[half]) continue;
      if (seated === undefined) entry.seats = (entry.seats ?? 0) + 1;
      seats[entry.slot] = { value: fn, configurable: true };
    }
    for (const fn of [descriptor.value, descriptor.get, descriptor.set]) {
      if (typeof fn === "function") writeThroughCopies.set(fn as object, mod);
    }
    if (mid.endsWith("=") && typeof descriptor.value === "function") {
      const reader = Object.getOwnPropertyDescriptor(proto, mid.slice(0, -1));
      if (reader?.set !== undefined && writeThroughCopies.has(reader.set)) {
        seats[mid.slice(0, -1)] = { ...reader, set: descriptor.value as (v: unknown) => void };
      }
    }
    const above = Object.getPrototypeOf(proto) as object;
    for (const half of ["value", "get", "set"] as const) {
      if (half !== "value" && kept.has(half)) continue;
      const fn = descriptor[half] as unknown;
      const displaced = own?.[half] as unknown;
      if (
        typeof fn === "function" &&
        typeof displaced === "function" &&
        displaced !== fn &&
        displaced !== previous?.[half] &&
        writeThroughCopies.has(displaced)
      ) {
        const entry = superSlotFor(fn as (...args: never[]) => unknown, mid);
        if (!Object.hasOwn(seats, entry.slot)) {
          seats[entry.slot] = { value: displaced, configurable: true };
          entry.seats = (entry.seats ?? 0) + 1;
        }
      } else {
        const replaced =
          typeof displaced === "function" && displaced === previous?.[half]
            ? (Object.getOwnPropertyDescriptor(
                proto,
                superSlotFor(displaced as (...args: never[]) => unknown, mid).slot,
              )?.value as unknown)
            : undefined;
        if (
          typeof fn === "function" &&
          fn !== displaced &&
          typeof replaced === "function" &&
          writeThroughCopies.has(replaced)
        ) {
          const entry = superSlotFor(fn as (...args: never[]) => unknown, mid);
          seats[entry.slot] = { value: replaced, configurable: true };
          entry.seats = (entry.seats ?? 0) + 1;
        } else {
          rbSeatSuper(above, mid, fn, seats, half);
        }
      }
    }
    Object.defineProperties(proto, seats);
  }
}

/**
 * The halves {@link isAbsentHalf} answers for: a method entry absent from a
 * table (`rb_add_method`, vendor/ruby/v3.3.11/vm_method.c:1224).
 *
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export const ABSENT_HALVES = new WeakSet<object>();

/**
 * The accessor halves a class took from a module under a name whose other half
 * is its own. `x` and `x=` are two method entries (`rb_add_method`,
 * `vendor/ruby/v3.3.11/vm_method.c:1224`), so a module included later replaces
 * such a half and leaves the class's own.
 *
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export const FILLED_HALVES = new WeakMap<object, Map<string, Set<string>>>();

/**
 * Marks `halves` of `mid` as `table`'s own entries (`rb_add_method`,
 * `vendor/ruby/v3.3.11/vm_method.c:1224`), before they are defined. Where `mid`
 * was a module's, the other half stays the module's ({@link FILLED_HALVES}), and
 * the module's accessor is kept for `rbModRemoveMethod` to restore.
 *
 * @nativeForm none
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export function _ownHalves(table: object, mid: string, halves: readonly ("get" | "set")[]): void {
  const included = Object.hasOwn(table, INCLUDED_KEYS)
    ? (table as Record<symbol, Set<string | symbol>>)[INCLUDED_KEYS]
    : undefined;
  if (included?.delete(mid)) {
    if (!Object.hasOwn(table, DISPLACED_INCLUDED)) {
      Object.defineProperty(table, DISPLACED_INCLUDED, { value: Object.create(null) as object });
    }
    Object.defineProperty(
      (table as Record<symbol, object>)[DISPLACED_INCLUDED],
      mid,
      Object.getOwnPropertyDescriptor(table, mid)!,
    );
    let keys = FILLED_HALVES.get(table);
    if (!keys) FILLED_HALVES.set(table, (keys = new Map()));
    keys.set(mid, new Set(["get", "set"]));
  }
  const filled = FILLED_HALVES.get(table)?.get(mid);
  for (const half of halves) filled?.delete(half);
}

/**
 * Whether `half` is the getter or setter `defineAccessorHalf` seats for
 * a method the table does not define. Ruby keeps `x` and `x=` as two method
 * entries (`rb_add_method`, `vendor/ruby/v3.3.11/vm_method.c:1224`), so a table
 * with only one of them leaves the other to the next table in the ancestry;
 * every method lookup reads such a half as no entry and keeps walking.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function isAbsentHalf(half: unknown): boolean {
  return typeof half === "function" && ABSENT_HALVES.has(half);
}
