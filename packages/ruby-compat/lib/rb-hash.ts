import { hashEntries } from "./rb-equal.js";

/**
 * Ruby's `Object#hash` (`vendor/ruby/v3.3.11/object.c:4375`, `rb_define_method(rb_mKernel,
 * "hash", rb_obj_hash, 0)`), with the `Array#hash`
 * (`vendor/ruby/v3.3.11/array.c:5205` `rb_ary_hash`) and `String#hash`
 * (`vendor/ruby/v3.3.11/string.c:3629` `rb_str_hash`) arms the ports send — the value
 * every `eql?`-pairing `hash` body composes with. Ported node bodies spell
 * `[self.class, @left, @right].hash`, and JS has no `hash` on Object, Array,
 * String or Class at all, so one copy serves every ported `hash`.
 *
 * Like Ruby, it is consistent with `rbEqual`: two objects that are `==` hash
 * alike, and an object whose class defines no `hash` falls back to identity.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — `Object#hash` / `Array#hash` / `String#hash`
 *   are C primitives (`vendor/ruby/v3.3.11/object.c:4375`, `array.c:5205`,
 *   `string.c:3629`), not Ruby methods, so they have no counterpart file.
 */
export function rbHash(value: unknown): number {
  if (value === null || value === undefined) return 0x9e3779b9;
  switch (typeof value) {
    case "string":
      return stringHash(value);
    case "number":
    case "bigint":
      return stringHash(`\0${String(value)}`);
    case "boolean":
      return value ? 0x5bf03635 : 0x27d4eb2f;
    case "symbol":
      return stringHash(String(value));
    case "function":
      /* A class object — Ruby's `self.class.hash` (`vendor/ruby/v3.3.11/object.c:4375`). */
      return stringHash(`class:${value.name}`);
  }
  if (Array.isArray(value)) {
    let h = 0x811c9dc5;
    for (const element of value) {
      h ^= rbHash(element);
      h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
  }
  if (value instanceof Uint8Array) {
    let h = 0x811c9dc5;
    for (const byte of value) {
      h ^= byte;
      h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
  }
  /* `rb_dbl_hash` (`vendor/ruby/v3.3.11/numeric.c:1657`): a boxed Float, which
     `rbEql` tells from the Integer of the same value. */
  if (value instanceof Number) {
    const float = value.valueOf();
    return Number.isInteger(float) ? stringHash(`\0${float}.0`) : rbHash(float);
  }
  const object = value as { hash?: unknown };
  if (typeof object.hash === "function") {
    return (object as { hash(): number }).hash();
  }
  /* A Ruby Hash, whose `hash` (`vendor/ruby/v3.3.11/hash.c:3865` `rb_hash_hash`) folds
     every key and value; the sort keeps it insertion-order independent, as
     Ruby's is. It has two JS seats — a plain object and a `Map` — and `rbEqual`
     answers true across them, so both must hash alike or the `hash`/`eql?`
     contract breaks. */
  const pairs = hashEntries(value);
  if (pairs !== null) {
    let h = 0x811c9dc5;
    for (const pair of pairs.map(([key, val]) => rbHash(key) ^ rbHash(val)).sort((l, r) => l - r)) {
      h ^= pair;
      h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
  }
  /* A value object whose Ruby `==` is `equals` (Temporal, Duration) has to hash
     by that same value, or two `==` objects land in different buckets — Ruby's
     `hash`/`eql?` contract (`vendor/ruby/v3.3.11/object.c:4375`). */
  if (typeof (value as { equals?: unknown }).equals === "function") {
    return stringHash(`${value.constructor.name}(${String(value)})`);
  }
  /* boundary: a JS Date reaches a ported `hash` the same way it reaches
     `rbEqual`, and Ruby hashes it by value. */
  if (value instanceof Date) return stringHash(`Date(${value.toISOString()})`);
  if (value instanceof RegExp) return stringHash(`/${value.source}/${value.flags}`);
  return rbObjHash(value);
}

function stringHash(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

const identityHashes = new WeakMap<object, number>();
let nextIdentityHash = 1;

/**
 * `Kernel#hash`'s identity arm (`vendor/ruby/v3.3.11/hash.c:344` `rb_obj_hash`, over
 * `objid_hash`): a per-object Integer that `super` from a `hash` override
 * reaches.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbObjHash(object: object): number {
  let h = identityHashes.get(object);
  if (h === undefined) {
    h = Math.imul(nextIdentityHash++, 0x01000193) >>> 0;
    identityHashes.set(object, h);
  }
  return h;
}
