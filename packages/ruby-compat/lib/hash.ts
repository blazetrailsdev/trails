import { classpaths, TopLevel } from "./classpath.js";
import { ArgumentError } from "./argument-error.js";
import { aryDelete, arySlice, rbCheckArrayType } from "./array.js";
import { take } from "./enumerable.js";
import { checkArity, num2long } from "./string/support.js";
import { Enumerator } from "./enumerator.js";
import { FrozenError } from "./frozen-error.js";
import { KeyError } from "./key-error.js";
import { rbNum2Int } from "./kernel-integer.js";
import { warn } from "./kernel-warn.js";
import { NoMethodError } from "./no-method-error.js";
import {
  isPlainHash,
  rbBuiltinClassName,
  rbCString,
  rbInspect,
  rbObjClass,
  rbObjClassname,
  rbObjRespondTo,
} from "./object.js";
import { rbEql, rbEqual, rbHashEqual } from "./rb-equal.js";
import { rbHash } from "./rb-hash.js";
import { RuntimeError } from "./runtime-error.js";
import { Thread } from "./thread.js";
import { TypeError } from "./type-error.js";

const BLOCK = Symbol.for("@blazetrails/ruby-compat:block");
const UNDEF = Symbol("Qundef");

/** @noRailsEquivalent PERMANENT — Ruby's `&block`, read back by `rb_block_given_p` (`vendor/ruby/v3.3.11/eval.c:866`); TypeScript has no such syntax, and a stored default may itself be callable, so the block carries a mark instead. */
export type Block<T> = ((key: string) => T) & { readonly [BLOCK]: true };

/**
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby's `&` block-pass, whose `rb_block_given_p` (`vendor/ruby/v3.3.11/eval.c:866`) TypeScript has no equivalent of.
 */
export function block<T, K = string>(
  fn: (key: K) => T,
): ((key: K) => T) & { readonly [BLOCK]: true };
/** @noRailsEquivalent PERMANENT — Ruby's `&` block-pass, whose `rb_block_given_p` (`vendor/ruby/v3.3.11/eval.c:866`) TypeScript has no equivalent of. */
export function block<T>(fn: (key: string, oldValue: T, newValue: T) => T): ConflictBlock<T>;
/** @noRailsEquivalent PERMANENT — Ruby's `&` block-pass, whose `rb_block_given_p` (`vendor/ruby/v3.3.11/eval.c:866`) TypeScript has no equivalent of; a block yielded something other than a key. */
export function block<F extends (...args: never[]) => unknown>(
  fn: F,
): F & { readonly [BLOCK]: true };
/** @noRailsEquivalent PERMANENT — Ruby's `&` block-pass, whose `rb_block_given_p` (`vendor/ruby/v3.3.11/eval.c:866`) TypeScript has no equivalent of; one mark serves every yield signature. */
export function block(fn: (...args: never[]) => unknown): unknown {
  let blk: ((this: unknown, ...args: never[]) => unknown) & { [BLOCK]?: true };
  switch (fn.length) {
    case 0:
      blk = function (this: unknown, ...args: never[]): unknown {
        return fn.apply(this, args);
      };
      break;
    case 1:
      blk = function (this: unknown, _a: never): unknown {
        // eslint-disable-next-line prefer-rest-params
        return Reflect.apply(fn, this, arguments) as unknown;
      };
      break;
    case 2:
      blk = function (this: unknown, _a: never, _b: never): unknown {
        // eslint-disable-next-line prefer-rest-params
        return Reflect.apply(fn, this, arguments) as unknown;
      };
      break;
    default:
      blk = function (this: unknown, ...args: never[]): unknown {
        return fn.apply(this, args);
      };
      Object.defineProperty(blk, "length", { value: fn.length });
  }
  blk[BLOCK] = true;
  return blk;
}

/**
 * `rb_block_given_p` (`vendor/ruby/v3.3.11/eval.c:866`): whether a trailing
 * argument is a {@link block}-marked `&block` rather than a positional callable.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbBlockGivenP(value: unknown): value is Block<unknown> {
  return typeof value === "function" && (value as Partial<Block<unknown>>)[BLOCK] === true;
}

function ownMethod(hash: object, mid: string): ((...args: unknown[]) => unknown) | undefined {
  const proto: unknown = Object.getPrototypeOf(hash);
  if (proto === Object.prototype || proto === null) return undefined;
  if (hash instanceof Map) return undefined;
  const own = (hash as Record<string, unknown>)[mid];
  return typeof own === "function" ? (own as (...args: unknown[]) => unknown) : undefined;
}

/**
 * Ruby `Hash#fetch` (`vendor/ruby/v3.3.11/hash.c:2176` `rb_hash_fetch_m`), all three
 * arms: with one argument the stored value or a `KeyError`, with a second the
 * stored value or that default, and with a {@link block} the stored value or
 * what the block returns for the missing key.
 * @nativeForm `Object.hasOwn(h, "k") ? h.k : default` maxArgs=3 kinds=object
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#fetch` (`vendor/ruby/v3.3.11/hash.c:2176`).
 */
export function fetch<T>(
  hash: Record<string, unknown> | { fetch(key: string, ...rest: never): unknown },
  key: string,
): T;
/**
 * The block arm: on a miss `rb_hash_fetch_m` yields the key and returns what
 * the block returns, which is what `Rack::Request::Env#fetch_header`
 * (`vendor/rack/v3.2.8/lib/rack/request.rb:111-113`) installs a default through.
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#fetch` (`vendor/ruby/v3.3.11/hash.c:2176`).
 */
export function fetch<T>(
  hash: Record<string, unknown> | { fetch(key: string, ...rest: never): unknown },
  key: string,
  block: Block<T>,
): T;
/**
 * The two-argument arm: the STORED value whenever the key exists — including a
 * stored `nil` or `false` — and otherwise `defaultValue`, which is what `??`
 * gets wrong.
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#fetch` (`vendor/ruby/v3.3.11/hash.c:2176`).
 */
export function fetch<T>(
  hash: Record<string, unknown> | { fetch(key: string, ...rest: never): unknown },
  key: string,
  defaultValue: T,
): T;
/**
 * The arguments forwarded as received, which is how a delegated `fetch`
 * (`delegate :fetch, to: :attributes`) reaches `Hash#fetch`.
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#fetch` (`vendor/ruby/v3.3.11/hash.c:2176`).
 */
export function fetch<T>(
  hash: Record<string, unknown> | { fetch(key: string, ...rest: never): unknown },
  key: string,
  ...rest: [] | [T | Block<T>]
): T;
/**
 * The Map arm: a Hash keyed by objects, looked up the same way.
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#fetch` (`vendor/ruby/v3.3.11/hash.c:2176`).
 */
export function fetch<K, V, T>(hash: Map<K, V>, key: K, defaultValue: T): V | T;
/**
 * The Map arm with the arguments forwarded as received, which is how a
 * subclass's `fetch(key, *args)` reaches `super(key, *args)`.
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#fetch` (`vendor/ruby/v3.3.11/hash.c:2176`).
 */
export function fetch<K, V>(hash: Map<K, V>, key: K, ...rest: unknown[]): unknown;
/**
 * Either arm, for a receiver typed as either.
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#fetch` (`vendor/ruby/v3.3.11/hash.c:2176`).
 */
export function fetch<V>(
  hash: Record<string, V> | Map<string, V> | { fetch(key: string, ...rest: never): unknown },
  key: string,
  ...rest: [] | [V | Block<V>]
): V;
/**
 * `rb_hash_fetch_m` dispatches on `argc` and `rb_block_given_p`, so the arms
 * share one body, counting its arguments with `arguments.length`: an absent
 * second argument is the raising arm, and an explicitly-passed `undefined` is a
 * default, exactly as Ruby's `nil` is. The default and a block take fixed
 * parameters, and `more` holds only the surplus that raises `ArgumentError`.
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#fetch` (`vendor/ruby/v3.3.11/hash.c:2176`).
 * @perf 1.6x — PERMANENT
 */
export function fetch(
  receiver:
    | Record<string, unknown>
    | Map<unknown, unknown>
    | { fetch(key: string, ...rest: never): unknown },
  key: unknown,
  arg?: unknown,
  last?: unknown,
  ...more: unknown[]
): unknown {
  const given = arguments.length;
  if (receiver == null || (typeof receiver !== "object" && typeof receiver !== "function")) {
    throw new NoMethodError(
      receiver == null
        ? "undefined method 'fetch' for nil"
        : typeof receiver === "boolean"
          ? `undefined method 'fetch' for ${receiver}`
          : `undefined method 'fetch' for an instance of ${rbObjClassname(receiver)}`,
    );
  }
  if (Array.isArray(receiver) && typeof key !== "number") {
    throw new TypeError(
      `no implicit conversion of ${key == null ? "nil" : rbObjClassname(key)} into Integer`,
    );
  }
  const plain = Object.getPrototypeOf(receiver) === Object.prototype;
  if (plain && given <= 3) {
    const value = (receiver as Record<string, unknown>)[key as string];
    if (value !== undefined && Object.hasOwn(receiver, key as string)) return value;
  }
  if (!plain) {
    const own = receiver instanceof Hash ? receiver.fetch : ownMethod(receiver, "fetch");
    if (own) {
      if (given === 2) return own.call(receiver, key);
      if (given === 3) return own.call(receiver, key, arg);
      if (given === 4) return own.call(receiver, key, arg, last);
      return own.call(receiver, key, arg, last, ...more);
    }
  }
  const tail: unknown =
    given === 2 ? undefined : given === 3 ? arg : given === 4 ? last : more[more.length - 1];
  const blockGiven = rbBlockGivenP(tail);
  const argc = given - 1 - (blockGiven ? 1 : 0);
  if (argc > 2) {
    throw new ArgumentError(`wrong number of arguments (given ${argc}, expected 1..2)`);
  }
  if (blockGiven && argc === 2) {
    warn("block supersedes default value argument", { uplevel: 1 });
  }
  const hash = receiver as Record<string, unknown> | Map<unknown, unknown>;
  const isMap = !plain && hash instanceof Map;
  if (!(isMap ? hash.has(key) : hasKey(hash, key as string))) {
    if (blockGiven) {
      return (tail as (key: unknown) => unknown)(key);
    } else if (argc === 1) {
      throw new KeyError(`key not found: ${strEllipsize(rbInspect(key), 65)}`, {
        receiver: hash,
        key,
      });
    } else {
      return arg;
    }
  }
  return isMap ? hash.get(key) : (hash as Record<string, unknown>)[key as string];
}

/**
 * Ruby `Hash#key?` / `#has_key?` (`vendor/ruby/v3.3.11/hash.c:3671`
 * `rb_hash_has_key`) — membership, which for a stored `nil` or `false` is the
 * question `hash[key] !== undefined` cannot answer. A receiver that is not a
 * Hash and defines `isKey` answers through it, as Ruby sends `key?` to the
 * receiver: `values.key?(name)`
 * (`activemodel/lib/active_model/attribute_set/builder.rb:33`) is
 * `ActiveRecord::Result::IndexedRow#key?` when `values` is one. `fetch`,
 * `keys` and `eachKey` dispatch the same way. An `undefined`-valued property of
 * a plain object is an absent key: Ruby's stored `nil` is `null`, and a caller
 * forwarding an absent keyword writes `{ name: undefined }`. That holds for a
 * bare object only, with `Object.prototype` or no prototype: a class instance
 * and a `Map` answer for the entry they store. `keys`, `eachKey` and the
 * iterating readers still enumerate the property.
 * @nativeForm `"k" in h / Object.hasOwn(h, k)` member=isKey maxArgs=2 enforced
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#key?` (`vendor/ruby/v3.3.11/hash.c:3671`).
 */
export function hasKey(hash: object, key: PropertyKey): boolean {
  /* `vendor/ruby/v3.3.11/hash.c:3671` `rb_hash_has_key` reads the hash table through
     `hash_stlike_lookup`, never an ancestor: a Ruby Hash has no prototype
     chain, so `"toString" in {}` is an answer Ruby never gives. */
  const proto: unknown = Object.getPrototypeOf(hash);
  if (proto === Object.prototype || proto === null) {
    return Object.hasOwn(hash, key) && (hash as Record<PropertyKey, unknown>)[key] !== undefined;
  }
  const own = ownMethod(hash, "isKey");
  if (own) return own.call(hash, key) as boolean;
  if (hash instanceof Map) return hash.has(key);
  return Object.hasOwn(hash, key);
}

/**
 * Ruby `Hash#keys` (`vendor/ruby/v3.3.11/hash.c:3584` `rb_hash_keys`): a new Array
 * of the keys, in insertion order.
 * @nativeForm `Object.keys(h)` enforced
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#keys` (`vendor/ruby/v3.3.11/hash.c:3584`).
 */
export function keys<K = string>(
  hash:
    | Record<string, unknown>
    | { readonly size: number; keys(): IterableIterator<K> }
    | { readonly keys: K[] | (() => K[]) },
): K[] {
  if (hash instanceof Map) return [...hash.keys()] as K[];
  const own = ownMethod(hash, "keys");
  if (own) return own.call(hash) as K[];
  const proto: unknown = Object.getPrototypeOf(hash);
  if (proto !== Object.prototype && proto !== null) {
    const reader = (hash as { keys?: unknown }).keys;
    if (Array.isArray(reader)) return reader as K[];
  }
  return Object.keys(hash) as K[];
}

/**
 * Ruby `Hash#include?` (`vendor/ruby/v3.3.11/hash.c:7255`), which MRI defines onto the
 * same `rb_hash_has_key` body as `key?` and `has_key?`.
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#include?` (`vendor/ruby/v3.3.11/hash.c:7255`).
 */
export const isInclude = hasKey;

const ELLIPSIS = "...";

/**
 * `rb_str_ellipsize` (`vendor/ruby/v3.3.11/string.c:11027`), the ASCII-compatible arm
 * `rb_hash_fetch_m` reaches with `len` 65: a longer description keeps its first
 * `len - 3` characters and ends in the ellipsis, so the whole is `len` wide.
 */
function strEllipsize(str: string, len: number): string {
  if (len >= str.length) return str;
  if (len <= ELLIPSIS.length) return ELLIPSIS;
  return str.slice(0, len - ELLIPSIS.length) + ELLIPSIS;
}

/**
 * A Ruby block yielded a key and a value. `delete_if_i`
 * (`vendor/ruby/v3.3.11/hash.c:2531`) tests its result with `RTEST` — false only for
 * `nil` and `false` — so `deleteIf` spells that test out rather than coercing
 * with `Boolean()`.
 */
type PairBlock<T> = (key: string, value: T) => unknown;

/**
 * The conflict block `rb_hash_update` and `rb_hash_merge` take
 * (`vendor/ruby/v3.3.11/hash.c:4012-4022` `rb_hash_update_block_i`), yielded the key,
 * the RECEIVER's value and the argument's, in that order.
 */
export type ConflictBlock<T> = ((key: string, oldValue: T, newValue: T) => T) & {
  readonly [BLOCK]: true;
};

/**
 * Ruby `Hash#merge` (`vendor/ruby/v3.3.11/hash.c:4144` `rb_hash_merge`), which is
 * `rb_hash_update` over `rb_hash_dup(self)` — a NEW hash, the receiver
 * untouched, and it inherits `rb_hash_update`'s conflict-block arm through
 * that call.
 * @nativeForm `{ ...h, ...other }` maxArgs=2 argumentsDispatch enforced
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#merge` (`vendor/ruby/v3.3.11/hash.c:4144`).
 */
export function merge<T, U>(
  hash: Record<string, T>,
  ...others: Hash<unknown, U>[]
): Record<string, T | U>;
export function merge<H extends object, const O extends object>(
  hash: H,
  other: O,
): Omit<H, keyof O> & O;
export function merge<T>(
  hash: Record<string, T>,
  ...others: (Record<string, T> | ToHash | ConflictBlock<T>)[]
): Record<string, T>;
/** @noRailsEquivalent PERMANENT — Ruby core `Hash#merge` (`vendor/ruby/v3.3.11/hash.c:4144`). */
export function merge<T>(
  hash: Record<string, T>,
  ...others: (Record<string, T> | ToHash | ConflictBlock<T>)[]
): Record<string, T> {
  return update(dup(hash), ...others);
}

type ToHash = { toHash(): object };

/**
 * MRI's `rb_to_hash_type` (`vendor/ruby/v3.3.11/hash.c:1904`, `to_hash` at `:1909`), the implicit
 * conversion `rb_hash_update_call` (`vendor/ruby/v3.3.11/hash.c:3960`) applies to
 * each argument: a Hash is itself, anything else is asked for `to_hash`, and
 * one that does not answer it raises `TypeError` (`rb_convert_type_with_id`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbToHashType<T>(
  hash: Record<string, T> | Map<string, T> | ToHash,
): Record<string, T> | Map<string, T> {
  if (hash instanceof Map || isPlainHash(hash)) return hash as Record<string, T> | Map<string, T>;
  const own = hash == null ? undefined : ownMethod(hash, "toHash");
  if (!own) throw new TypeError(`no implicit conversion of ${rbBuiltinClassName(hash)} into Hash`);
  return own.call(hash) as Record<string, T> | Map<string, T>;
}

/**
 * Ruby `Hash#update` (`vendor/ruby/v3.3.11/hash.c:4028` `rb_hash_update`) — MUTATES
 * the receiver and returns it, which is the whole difference from `merge`.
 * Each argument is applied in turn, so a later one wins — unless a trailing
 * conflict block is given, which `rb_hash_update_block_i`
 * (`vendor/ruby/v3.3.11/hash.c:4012-4022`) yields for a key already in the receiver,
 * storing what it returns. Each argument goes through `rb_to_hash_type`, so a
 * `Hash` (a `Map`) is applied as readily as a plain object.
 * @nativeForm `Object.assign(h, other)` maxArgs=2 argumentsDispatch enforced
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#update` (`vendor/ruby/v3.3.11/hash.c:4028`).
 */
export function update<T>(
  hash: Record<string, T>,
  ...others: (Record<string, T> | Map<string, T> | ToHash | ConflictBlock<T>)[]
): Record<string, T>;
/**
 * The Map arm: a `Hash` receiver is written through its own `[]=`, as
 * `rb_hash_update_i` does through `rb_hash_aset` (`vendor/ruby/v3.3.11/hash.c:3945`).
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#update` (`vendor/ruby/v3.3.11/hash.c:4028`).
 */
export function update<T, H extends Map<string, T>>(
  hash: H,
  ...others: (Record<string, T> | Map<string, T> | ToHash | ConflictBlock<T>)[]
): H;
/**
 * Ruby core `Hash#update` (`vendor/ruby/v3.3.11/hash.c:4028`).
 *
 * @noRailsEquivalent PERMANENT
 */
export function update<K, V, H extends Map<K, V>>(hash: H, ...others: unknown[]): H;
/**
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#update` (`vendor/ruby/v3.3.11/hash.c:4028`).
 * @perf 2.5x — PERMANENT
 */
export function update<T>(
  hash: Record<string, T> | Map<string, T>,
  ...others: unknown[]
): Record<string, T> | Map<string, T> {
  const block = rbBlockGivenP(others[others.length - 1])
    ? (others.pop() as ConflictBlock<T>)
    : undefined;
  if (hash instanceof Hash && hash.isFrozen()) {
    throw new FrozenError(`can't modify frozen ${hash.constructor.name}: ${rbInspect(hash)}`, {
      receiver: hash,
    });
  }
  if (Object.isFrozen(hash)) {
    throw new FrozenError(`can't modify frozen Hash: ${rbInspect(hash)}`, { receiver: hash });
  }
  const object = !(hash instanceof Map) && ownMethod(hash, "set") === undefined;
  const plain = block === undefined && object;
  for (const arg of others as (Record<string, T> | Map<string, T> | ToHash)[]) {
    const other = rbToHashType(arg);
    for (const [k, value] of other instanceof Map ? other : Object.entries(other)) {
      const key = object && typeof k === "symbol" ? (Symbol.keyFor(k) ?? k) : k;
      if (plain && key !== "__proto__") {
        hash[key] = value;
      } else if (hash instanceof Map) {
        hash.set(
          key,
          block !== undefined && hash.has(key) ? block(key, hash.get(key)!, value) : value,
        );
      } else {
        hashAset(
          hash,
          key,
          block !== undefined && hasKey(hash, key) ? block(key, hash[key], value) : value,
        );
      }
    }
  }
  return hash;
}

/**
 * Ruby `Hash#merge!` (`vendor/ruby/v3.3.11/hash.c:7247`), which MRI defines onto the
 * same `rb_hash_update` body as `update`, conflict-block arm included.
 * @nativeForm `Object.assign(h, other)` member=update maxArgs=2 argumentsDispatch enforced
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#merge!` (`vendor/ruby/v3.3.11/hash.c:4028`).
 */
export const mergeBang = update;

/**
 * Ruby `Hash#replace` (`vendor/ruby/v3.3.11/hash.c:2967` `rb_hash_replace`) — empties
 * the receiver, copies `hash2`'s entries into it, and returns the receiver.
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#replace` (`vendor/ruby/v3.3.11/hash.c:2967`).
 */
export function hashReplace<H extends object>(hash: H, hash2: object): H {
  if (Object.isFrozen(hash)) {
    throw new FrozenError(`can't modify frozen Hash: ${rbInspect(hash)}`, { receiver: hash });
  }
  if (hash === hash2) return hash;
  if (hash instanceof Map) {
    hash.clear();
  } else {
    for (const key of Object.keys(hash)) delete (hash as Record<string, unknown>)[key];
  }
  if (hash2 instanceof Map || hash instanceof Map) {
    for (const [key, value] of hash2 instanceof Map ? hash2 : Object.entries(hash2)) {
      hashAset(
        hash,
        hash instanceof Map || typeof key !== "symbol" ? key : (Symbol.keyFor(key) ?? key),
        value,
      );
    }
  } else {
    Object.assign(hash, hash2);
  }
  return hash;
}

/**
 * Ruby `Hash#delete` (`vendor/ruby/v3.3.11/hash.c:2441` `rb_hash_delete_m`) — removes
 * the entry and returns its stored value, or `nil` when the key is absent,
 * where the block form yields the key instead.
 * @nativeForm `delete h[k]` member=delete maxArgs=2 void enforced
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#delete` (`vendor/ruby/v3.3.11/hash.c:2441`).
 */
export function hashDelete<T, U = null>(
  hash: Record<string, T>,
  key: string,
  block?: (key: string) => U,
): T | U | null;
/**
 * The Map arm: `rb_hash_delete_m` is the same removal whichever hash it is given.
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#delete` (`vendor/ruby/v3.3.11/hash.c:2441`).
 */
export function hashDelete<K, V, U = null>(
  hash: Map<K, V>,
  key: K,
  block?: (key: K) => U,
): V | U | null;
/**
 * Either hash, where the caller holds one it cannot tell apart statically.
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#delete` (`vendor/ruby/v3.3.11/hash.c:2441`).
 */
export function hashDelete(hash: object, key: unknown, block?: (key: never) => unknown): unknown;
/**
 * An Array receiver takes `Array#delete` (`vendor/ruby/v3.3.11/array.c:3973`), as Ruby's
 * `delete` dispatches on the receiver. A receiver that is not a Hash is sent its own
 * `delete`, with the block when one is given.
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#delete` (`vendor/ruby/v3.3.11/hash.c:2441`).
 */
export function hashDelete(hash: object, key: unknown, block?: (key: never) => unknown): unknown {
  if (Array.isArray(hash))
    return aryDelete<unknown, unknown>(hash, key, block as (item: unknown) => unknown) ?? null;
  const own = ownMethod(hash, "delete");
  if (own) return block ? own.call(hash, key, block) : own.call(hash, key);
  if (hash instanceof Map) {
    if (hash.has(key)) {
      const val = hash.get(key);
      hash.delete(key);
      return val;
    }
  } else {
    if (Object.isFrozen(hash)) {
      throw new FrozenError(`can't modify frozen Hash: ${rbInspect(hash)}`, { receiver: hash });
    }
    if (Object.hasOwn(hash, key as string)) {
      const val = (hash as Record<string, unknown>)[key as string];
      delete (hash as Record<string, unknown>)[key as string];
      return val;
    }
  }
  if (block) {
    return Reflect.apply(block, undefined, [key]) as unknown;
  } else {
    return null;
  }
}

/**
 * Ruby `Hash#shift` (`vendor/ruby/v3.3.11/hash.c:2492` `rb_hash_shift`): removes
 * the first entry and returns it as a `[key, value]` pair, `nil` for an empty
 * hash.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function shift<T>(hash: Record<string, T>): [string, T] | null;
/** @noRailsEquivalent PERMANENT — Ruby core `Hash#shift` (`vendor/ruby/v3.3.11/hash.c:2492`). */
export function shift<K, V>(hash: Map<K, V>): [K, V] | null;
/** @noRailsEquivalent PERMANENT — Ruby core `Hash#shift` (`vendor/ruby/v3.3.11/hash.c:2492`). */
export function shift(hash: object): [unknown, unknown] | null {
  if (hash instanceof Hash) return (hash.shift() as [unknown, unknown] | undefined) ?? null;
  if (Object.isFrozen(hash)) {
    throw new FrozenError(`can't modify frozen Hash: ${rbInspect(hash)}`, { receiver: hash });
  }
  if (hash instanceof Map) {
    for (const entry of hash) {
      hash.delete(entry[0]);
      return entry as [unknown, unknown];
    }
    return null;
  }
  for (const key of Object.keys(hash)) {
    const val = (hash as Record<string, unknown>)[key];
    delete (hash as Record<string, unknown>)[key];
    return [key, val];
  }
  return null;
}

/**
 * Ruby `Hash#clear` (`rb_hash_clear`, `vendor/ruby/v3.3.11/hash.c:2868`), which
 * raises `FrozenError` through `rb_hash_modify_check` on a frozen receiver.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function hashClear<H extends Map<unknown, unknown> | Record<PropertyKey, unknown>>(
  hash: H,
): H;
/**
 * `rb_hash_clear`, `vendor/ruby/v3.3.11/hash.c:2868`. A receiver that is not a
 * Hash is sent its own `clear`, and its result is returned.
 *
 * @noRailsEquivalent PERMANENT
 */
export function hashClear(hash: object): unknown;
/**
 * `rb_hash_clear`, `vendor/ruby/v3.3.11/hash.c:2868`.
 *
 * @noRailsEquivalent PERMANENT
 */
export function hashClear(hash: object): unknown {
  const own = ownMethod(hash, "clear");
  if (own) return own.call(hash);
  if (Object.isFrozen(hash)) {
    throw new FrozenError(`can't modify frozen Hash: ${rbInspect(hash)}`, { receiver: hash });
  }
  if (hash instanceof Map) hash.clear();
  else for (const key of Object.keys(hash)) delete (hash as Record<string, unknown>)[key];
  return hash;
}

/**
 * Ruby `Hash#[]` (`vendor/ruby/v3.3.11/hash.c:2121` `rb_hash_aref`) — the stored
 * value, or `nil` when the key is absent, whichever hash it is given. A
 * receiver that is not a Hash is sent its own `[]`, which it must spell `get`,
 * the conventions table's default spelling for the operator. A miss goes to
 * `rb_hash_default_value` (`vendor/ruby/v3.3.11/hash.c:2068`): a `Hash` answers
 * its `default`, and a plain object, which has no default seat, answers `nil`.
 * @nativeForm `h[k]` member=aref maxArgs=2 kinds=object
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#[]` (`vendor/ruby/v3.3.11/hash.c:2121`).
 * @perf 2x — PERMANENT
 */
export function hashAref(hash: object, key: unknown): unknown {
  const proto: unknown = Object.getPrototypeOf(hash);
  if (proto !== Object.prototype && proto !== null) {
    const own = ownMethod(hash, "get");
    if (own) return own.call(hash, key);
    if (hash instanceof Map) {
      if (hash.has(key)) return hash.get(key) ?? null;
      return hash instanceof Hash ? (hash.default(key) ?? null) : null;
    }
    if (hasKey(hash, key as string)) return (hash as Record<string, unknown>)[key as string];
    return null;
  }
  if (!Object.hasOwn(hash, key as PropertyKey)) return null;
  return (hash as Record<string, unknown>)[key as string] ?? null;
}

/**
 * `rb_obj_dig` (`vendor/ruby/v3.3.11/object.c:3906`): `nil` ends the walk, a
 * receiver defining its own `dig` is handed the rest, an Array is indexed
 * through `rb_ary_at` and a Hash through `rb_hash_aref`, and anything else is
 * `no_dig_method`'s TypeError (`:3897`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbObjDig(obj: unknown, ...argv: unknown[]): unknown {
  for (let i = 0; i < argv.length; i++) {
    if (obj == null) return null;
    if (isPlainHash(obj)) {
      obj = hashAref(obj, argv[i]);
      continue;
    }
    const dig = (obj as { dig?: unknown }).dig;
    if (typeof dig === "function") return dig.call(obj, ...argv.slice(i));
    if (Array.isArray(obj)) {
      obj = arySlice(obj, rbNum2Int(argv[i]));
    } else if (obj instanceof Map) {
      obj = hashAref(obj, argv[i]);
    } else {
      throw new TypeError(`${rbObjClassname(obj)} does not have #dig method`);
    }
  }
  return obj;
}

/**
 * `Array#dig` (`vendor/ruby/v3.3.11/array.c:7921` `rb_ary_dig`): `at(index)`,
 * then {@link rbObjDig} over the rest.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbAryDig(self: readonly unknown[], ...argv: unknown[]): unknown {
  if (argv.length === 0) {
    throw new ArgumentError("wrong number of arguments (given 0, expected 1+)");
  }
  return rbObjDig(arySlice(self, rbNum2Int(argv[0])), ...argv.slice(1));
}

/**
 * A receiver whose own `[]=` (`set`) is async answers a promise of the value.
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#[]=` (`vendor/ruby/v3.3.11/hash.c:2018`).
 */
export function hashAset<H extends { set(key: never, val: never): PromiseLike<unknown> }, T>(
  hash: 0 extends 1 & H ? never : 0 extends 1 & H["set"] ? never : H,
  key: unknown,
  val: T,
): Promise<T>;
/** @noRailsEquivalent PERMANENT — Ruby core `Hash#[]=` (`vendor/ruby/v3.3.11/hash.c:2018`). */
export function hashAset<T>(hash: object, key: unknown, val: T): T;
/**
 * Ruby `Hash#[]=` (`vendor/ruby/v3.3.11/hash.c:2018` `rb_hash_aset`) — stores the
 * pair and returns the value, as the assignment expression does. A receiver
 * that is not a Hash is sent its own `[]=`, spelled `set`.
 * @nativeForm `h[k] = v` member=aset maxArgs=3 kinds=object
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#[]=` (`vendor/ruby/v3.3.11/hash.c:2018`).
 */
export function hashAset<T>(hash: object, key: unknown, val: T): T | Promise<T> {
  const own = ownMethod(hash, "set");
  if (own) {
    const result: unknown = own.call(hash, key, val);
    return result instanceof Promise ? result.then(() => val) : val;
  }
  if (hash instanceof Map) {
    hash.set(key, val);
    return val;
  }
  if (Object.isFrozen(hash)) {
    throw new FrozenError(`can't modify frozen Hash: ${rbInspect(hash)}`, { receiver: hash });
  }
  if (key === "__proto__") {
    Object.defineProperty(hash, key, {
      value: val,
      writable: true,
      enumerable: true,
      configurable: true,
    });
  } else {
    (hash as Record<string, unknown>)[key as string] = val;
  }
  return val;
}

/**
 * Ruby `Hash#delete_if` (`vendor/ruby/v3.3.11/hash.c:2564` `rb_hash_delete_if`) —
 * MUTATES the receiver, dropping every pair the block answers truthily for,
 * and returns it.
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#delete_if` (`vendor/ruby/v3.3.11/hash.c:2564`).
 */
export function deleteIf<K, V>(hash: Hash<K, V>, block: (key: K, value: V) => unknown): Hash<K, V>;
/**
 * Ruby core `Hash#delete_if` (`vendor/ruby/v3.3.11/hash.c:2564`).
 *
 * @noRailsEquivalent PERMANENT
 */
export function deleteIf<T>(hash: Record<string, T>, block: PairBlock<T>): Record<string, T>;
/**
 * Ruby core `Hash#delete_if` (`vendor/ruby/v3.3.11/hash.c:2564`).
 *
 * @noRailsEquivalent PERMANENT
 */
export function deleteIf<T>(
  hash: Record<string, T> | Hash<string, T>,
  block: PairBlock<T>,
): Record<string, T> | Hash<string, T> {
  if (hash instanceof Hash) return hash.deleteIf(block);
  for (const key of Object.keys(hash)) {
    const rejected = block(key, hash[key]);
    if (rejected != null && rejected !== false) delete hash[key];
  }
  return hash;
}

/**
 * Ruby `Hash#keep_if` (`vendor/ruby/v3.3.11/hash.c:2844` `rb_hash_keep_if`) — the
 * inverse of `delete_if`: MUTATES the receiver, dropping every pair the block
 * answers falsily for (`keep_if_i`, `hash.c:2757`), and returns it.
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#keep_if` (`vendor/ruby/v3.3.11/hash.c:2844`).
 */
export function keepIf<T>(hash: Record<string, T>, block: PairBlock<T>): Record<string, T> {
  if (hash instanceof Hash) return hash.keepIf(block);
  for (const key of Object.keys(hash)) {
    const kept = block(key, hash[key]);
    if (kept == null || kept === false) delete hash[key];
  }
  return hash;
}

/**
 * Ruby `Hash#reject` (`vendor/ruby/v3.3.11/hash.c:2626` `rb_hash_reject`) — the
 * non-mutating twin: `delete_if` over a dup.
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#reject` (`vendor/ruby/v3.3.11/hash.c:2626`).
 */
export function reject<T>(hash: Record<string, T>, block: PairBlock<T>): Record<string, T> {
  if (hash instanceof Hash) {
    const result: object = hash.reject(block);
    return result as Record<string, T>;
  }
  return deleteIf(dup(hash), block);
}

/**
 * Ruby `Hash#each_pair` (`vendor/ruby/v3.3.11/hash.c:3149` `rb_hash_each_pair`), which
 * `Hash#each` is also defined onto (`hash.c:7219`): yields each key and value
 * and returns the receiver. A `Hash` (a `Map`) is walked as readily as a plain object.
 * A receiver that is not a Hash is sent its own `each`, as {@link hashAref}
 * sends one its own `[]`; a lone Array that `each` yields is splatted over the
 * two-parameter block (`vendor/ruby/v3.3.11/vm_insnhelper.c:4807`
 * `vm_callee_setup_block_arg_arg0_splat`).
 * @nativeForm `for (const [k, v] of Object.entries(h))` member=each maxArgs=2 void enforced
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#each_pair` (`vendor/ruby/v3.3.11/hash.c:3149`).
 */
export function eachPair<T>(hash: Record<string, T>, block: PairBlock<T>): Record<string, T>;
/**
 * The Map arm: `rb_hash_foreach` walks whichever hash it is given.
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#each_pair` (`vendor/ruby/v3.3.11/hash.c:3149`).
 */
export function eachPair<T>(hash: Map<string, T>, block: PairBlock<T>): Map<string, T>;
/**
 * Either arm, for a receiver typed as either.
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#each_pair` (`vendor/ruby/v3.3.11/hash.c:3149`).
 */
export function eachPair<T>(
  hash: Record<string, T> | Map<string, T>,
  block: PairBlock<T>,
): Record<string, T> | Map<string, T>;
/**
 * The arms share one body.
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#each_pair` (`vendor/ruby/v3.3.11/hash.c:3149`).
 */
export function eachPair<T>(
  hash: Record<string, T> | Map<string, T>,
  block: PairBlock<T>,
): Record<string, T> | Map<string, T> {
  const own = ownMethod(hash, "each");
  if (own) {
    own.call(hash, (...args: unknown[]) =>
      args.length === 1 && Array.isArray(args[0])
        ? block(args[0][0] as string, args[0][1] as T)
        : block(...(args as [string, T])),
    );
    return hash;
  }
  if (hash instanceof Map) {
    for (const [key, value] of hash) block(key, value);
    return hash;
  }
  for (const key of Object.keys(hash)) {
    block(key, hash[key]);
  }
  return hash;
}

/**
 * Ruby `Hash#each_value` (`vendor/ruby/v3.3.11/hash.c:3060` `rb_hash_each_value`):
 * yields each value alone and returns the receiver.
 * @nativeForm `for (const v of Object.values(h))` maxArgs=2 void enforced
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#each_value` (`vendor/ruby/v3.3.11/hash.c:3060`).
 */
export function eachValue<T, R = never>(
  hash: Record<string, T> | { eachValue(block: (value: T) => unknown): R },
  block: (value: T) => unknown,
): Record<string, T> | R;
/**
 * The blockless arm, `RETURN_SIZED_ENUMERATOR` (`hash.c:3061`): an Enumerator
 * over the receiver's values.
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#each_value` (`vendor/ruby/v3.3.11/hash.c:3060`).
 */
export function eachValue<T>(hash: Record<string, T>, block?: undefined): Enumerator<T>;
/**
 * The Map arm: `rb_hash_foreach` walks whichever hash it is given.
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#each_value` (`vendor/ruby/v3.3.11/hash.c:3060`).
 */
export function eachValue<K, T>(hash: Map<K, T>, block: (value: T) => unknown): Map<K, T>;
/**
 * The Map arm, blockless.
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#each_value` (`vendor/ruby/v3.3.11/hash.c:3060`).
 */
export function eachValue<K, T>(hash: Map<K, T>, block?: undefined): Enumerator<T>;
/**
 * Either arm, for a receiver typed as either.
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#each_value` (`vendor/ruby/v3.3.11/hash.c:3060`).
 */
export function eachValue<T, R = never>(
  hash: Record<string, T> | Map<unknown, T> | { eachValue(block: (value: T) => unknown): R },
  block: (value: T) => unknown,
): Record<string, T> | Map<unknown, T> | R;
/**
 * A forwarded `&block`, which may be either arm.
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#each_value` (`vendor/ruby/v3.3.11/hash.c:3060`).
 */
export function eachValue<T>(
  hash: Record<string, T>,
  block: ((value: T) => unknown) | undefined,
): Record<string, T> | Enumerator<T>;
/**
 * A forwarded `&block` on the Map arm.
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#each_value` (`vendor/ruby/v3.3.11/hash.c:3060`).
 */
export function eachValue<K, T>(
  hash: Map<K, T>,
  block: ((value: T) => unknown) | undefined,
): Map<K, T> | Enumerator<T>;
/**
 * The arms share one body.
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#each_value` (`vendor/ruby/v3.3.11/hash.c:3060`).
 */
export function eachValue<T>(
  receiver:
    Record<string, T> | Map<unknown, T> | { eachValue(block: (value: T) => unknown): unknown },
  block?: (value: T) => unknown,
): unknown {
  const own = ownMethod(receiver, "eachValue");
  if (own) return block ? own.call(receiver, block) : own.call(receiver);
  const hash = receiver as Record<string, T> | Map<unknown, T>;
  if (!block) {
    return new Enumerator<T>(
      { eachValue: (block: (value: T) => unknown) => eachValue(hash, block) },
      "eachValue",
      [],
    );
  }
  if (hash instanceof Map) {
    for (const value of hash.values()) block(value);
    return hash;
  }
  for (const key of Object.keys(hash)) {
    block(hash[key]);
  }
  return hash;
}

/**
 * Ruby `Hash#each_key` (`vendor/ruby/v3.3.11/hash.c:3098` `rb_hash_each_key`): yields
 * each key alone and returns the receiver.
 * A receiver that defines `eachKey` answers what its own method returns, which
 * need not be the receiver: `LazyAttributeHash#each_key` is `keys.each(&block)`
 * (`activemodel/lib/active_model/attribute_set/builder.rb:129-132`), the keys
 * Array `Array#each` returns.
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#each_key` (`vendor/ruby/v3.3.11/hash.c:3098`).
 */
export function eachKey<T, R = never>(
  hash: Record<string, T> | { eachKey(block: (key: string) => unknown): R },
  block: (key: string) => unknown,
): Record<string, T> | R;
/**
 * The blockless arm, `RETURN_SIZED_ENUMERATOR` (`hash.c:3100`): the keys an
 * Enumerable call chained onto the Enumerator iterates.
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#each_key` (`vendor/ruby/v3.3.11/hash.c:3098`).
 */
export function eachKey<T>(hash: Record<string, T> | { eachKey(): string[] }): string[];
/**
 * Either arm, for a receiver typed as either.
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#each_key` (`vendor/ruby/v3.3.11/hash.c:3098`).
 */
export function eachKey<T>(
  hash: Record<string, T> | Map<string, T> | { eachKey(block: (key: string) => unknown): unknown },
  block: (key: string) => unknown,
): unknown;
/**
 * Either arm, blockless.
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#each_key` (`vendor/ruby/v3.3.11/hash.c:3098`).
 */
export function eachKey<T>(
  hash: Record<string, T> | Map<string, T> | { eachKey(): string[] },
): string[];
/**
 * The arms share one body.
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#each_key` (`vendor/ruby/v3.3.11/hash.c:3098`).
 */
export function eachKey<T>(
  hash: Record<string, T> | { eachKey(block?: (key: string) => unknown): unknown },
  block?: (key: string) => unknown,
): unknown {
  const own = ownMethod(hash, "eachKey");
  if (own) return block ? own.call(hash, block) : own.call(hash);
  if (!block) return keys(hash);
  for (const key of keys(hash)) {
    block(key);
  }
  return hash;
}

/**
 * Ruby `Hash#transform_values!` (`vendor/ruby/v3.3.11/hash.c:3398`
 * `rb_hash_transform_values_bang`): each value replaced in place by the
 * block's result, answering the receiver.
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#transform_values!` (`vendor/ruby/v3.3.11/hash.c:3398`).
 */
export function transformValuesBang<H extends Record<string, unknown> | Map<unknown, unknown>>(
  hash: H,
  block: (value: unknown) => unknown,
): H {
  if (hash instanceof Map) {
    const set = hash instanceof Hash ? Hash.prototype.set : Map.prototype.set;
    for (const [key, value] of [...hash]) {
      set.call(hash, key, block(value));
    }
    return hash;
  }
  for (const key of Object.keys(hash)) {
    hash[key] = block(hash[key]);
  }
  return hash;
}

/**
 * The Map arm: `rb_hash_transform_values` answers a bare `Hash`
 * (`rb_hash_new`), whatever the receiver's class and without its default.
 * @nativeForm `Object.fromEntries(Object.entries(h).map(([k, v]) => [k, f(v)]))` maxArgs=2 enforced
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#transform_values` (`vendor/ruby/v3.3.11/hash.c:3366`).
 */
export function transformValues<K, T, U>(
  hash: Hash<K, T> | Map<K, T>,
  block: (value: T) => U,
): Hash<K, U>;
/**
 * Ruby `Hash#transform_values` (`vendor/ruby/v3.3.11/hash.c:3366`
 * `rb_hash_transform_values`) — a NEW hash with the same keys in the same
 * order and each value replaced by the block's result.
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#transform_values` (`vendor/ruby/v3.3.11/hash.c:3366`).
 */
export function transformValues<T, U>(
  hash: Record<string, T> | { transformValues(block: (value: T) => unknown): object },
  block: (value: T) => U,
): Record<string, U>;
/**
 * Either arm, for a receiver typed as either.
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#transform_values` (`vendor/ruby/v3.3.11/hash.c:3366`).
 */
export function transformValues<T, U>(
  hash:
    Record<string, T> | Map<string, T> | { transformValues(block: (value: T) => unknown): object },
  block: (value: T) => U,
): Record<string, U> | Hash<string, U>;
/** @noRailsEquivalent PERMANENT — Ruby core `Hash#transform_values` (`vendor/ruby/v3.3.11/hash.c:3366`). */
export function transformValues(
  hash: Record<string, unknown> | Map<unknown, unknown>,
  block: (value: unknown) => unknown,
): Record<string, unknown> | Hash<unknown, unknown> {
  const own = ownMethod(hash, "transformValues");
  if (own) return own.call(hash, block) as Record<string, unknown>;
  if (hash instanceof Map) {
    const override = (hash as { transformValues?: unknown }).transformValues;
    if (typeof override === "function") {
      return override.call(hash, block) as Hash<unknown, unknown>;
    }
    const result = new Hash<unknown, unknown>();
    for (const [key, value] of hash) {
      result.set(key, block(value));
    }
    return result;
  }
  /* `rb_hash_transform_values` (`vendor/ruby/v3.3.11/hash.c:3366`) builds the new hash
     with `rb_hash_new`, which has no ancestors: `__proto__` is an ordinary key
     there, where `result["__proto__"] = v` on a plain `{}` reaches
     Object.prototype's setter and stores nothing. */
  const result: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  for (const key of Object.keys(hash)) {
    result[key] = block(hash[key]);
  }
  return result;
}

/**
 * Ruby `Hash#slice` (`vendor/ruby/v3.3.11/hash.c:2651` `rb_hash_slice`) — a NEW hash
 * of just the given keys, in ARGUMENT order, keys that are absent ignored.
 * @nativeForm `Object.fromEntries(ks.map((k) => [k, h[k]]))` maxArgs=64 kinds=object
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#slice` (`vendor/ruby/v3.3.11/hash.c:2651`).
 */
export function slice<T>(hash: Record<string, T>, ...keys: (string | symbol)[]): Record<string, T>;
/**
 * The Map arm: `rb_hash_slice` answers a bare `Hash` (`rb_hash_new_with_size`)
 * whatever the receiver's class.
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#slice` (`vendor/ruby/v3.3.11/hash.c:2651`).
 */
export function slice<K, V>(hash: Map<K, V>, ...keys: K[]): Hash<K, V>;
/** @noRailsEquivalent PERMANENT — Ruby core `Hash#slice` (`vendor/ruby/v3.3.11/hash.c:2651`). */
export function slice(
  hash: Record<string, unknown> | Map<unknown, unknown>,
  ...keys: unknown[]
): Record<string, unknown> | Hash<unknown, unknown> {
  if (hash instanceof Hash) return hash.slice(...keys);
  if (hash instanceof Map) {
    const result = new Hash<unknown, unknown>();
    for (const key of keys) {
      if (hash.has(key)) result.set(key, hash.get(key));
    }
    return result;
  }
  const result: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  for (const key of keys as string[]) {
    if (hasKey(hash, key)) result[key] = hash[key];
  }
  return result;
}

/**
 * The Map arm: `hash_dup_with_compare_by_id` (`vendor/ruby/v3.3.11/hash.c:1563`)
 * answers a bare `Hash` whatever the receiver's class, keeping only its
 * `compare_by_identity` table type.
 * @nativeForm `const { k, ...rest } = h` maxArgs=64 kinds=object
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#except` (`vendor/ruby/v3.3.11/hash.c:2683`).
 */
export function except<K, V>(hash: Hash<K, V> | Map<K, V>, ...keys: K[]): Hash<K, V>;
/**
 * Ruby `Hash#except` (`vendor/ruby/v3.3.11/hash.c:2683` `rb_hash_except`) — a dup
 * with the given keys deleted, keys that are absent ignored.
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#except` (`vendor/ruby/v3.3.11/hash.c:2683`).
 */
export function except<T>(
  receiver: Record<string, T> | { except(...keys: string[]): Record<string, T> },
  ...keys: string[]
): Record<string, T>;
/**
 * Either arm, for a receiver typed as either.
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#except` (`vendor/ruby/v3.3.11/hash.c:2683`).
 */
export function except<T>(
  receiver:
    | Record<string, T>
    | Map<string, T>
    | { except(...keys: string[]): Record<string, T> | Hash<string, T> },
  ...keys: string[]
): Record<string, T> | Hash<string, T>;
/** @noRailsEquivalent PERMANENT — Ruby core `Hash#except` (`vendor/ruby/v3.3.11/hash.c:2683`). */
export function except(
  receiver:
    | Record<string, unknown>
    | Map<unknown, unknown>
    | { except(...keys: string[]): Record<string, unknown> | Hash<unknown, unknown> },
  ...keys: unknown[]
): Record<string, unknown> | Hash<unknown, unknown> {
  const own = ownMethod(receiver, "except");
  if (own) return own.call(receiver, ...keys) as Record<string, unknown>;
  const hash = receiver as Record<string, unknown> | Map<unknown, unknown>;
  if (!(hash instanceof Map)) return _plainExcept(hash, keys);
  const result = hashDupWithCompareById(hash);
  for (const key of keys) {
    hashDelete(result, key);
  }
  return result;
}

/**
 * Ruby `Hash#values_at` (`vendor/ruby/v3.3.11/hash.c:2713` `rb_hash_values_at`) — an
 * ARRAY of the values for the given keys, in argument order, `nil` for a key
 * the hash does not hold.
 * @nativeForm `ks.map((k) => h[k] ?? null)` maxArgs=99 enforced
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#values_at` (`vendor/ruby/v3.3.11/hash.c:2713`).
 */
export function valuesAt<T>(
  hash: Record<string, T> | Map<string, T>,
  ...keys: string[]
): (T | null)[];
/**
 * The Map arm: `rb_hash_aref` is the same lookup whichever hash it is given.
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#values_at` (`vendor/ruby/v3.3.11/hash.c:2713`).
 */
export function valuesAt<K, T>(hash: Map<K, T>, ...keys: K[]): (T | null)[];
/**
 * `rb_hash_values_at` pushes `rb_hash_aref(hash, argv[i])` for each key, so the
 * arms share one body over the rest parameter.
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#values_at` (`vendor/ruby/v3.3.11/hash.c:2713`).
 */
export function valuesAt(
  hash: Record<string, unknown> | Map<unknown, unknown>,
  ...keys: unknown[]
) {
  if (hash instanceof Map) return keys.map((key) => (hash.has(key) ? hash.get(key) : null));
  return keys.map((key) => (Object.hasOwn(hash, key as string) ? hash[key as string] : null));
}

/**
 * Ruby `Hash#size` (`vendor/ruby/v3.3.11/hash.c:3002` `rb_hash_size`), and
 * `Array#size` (`vendor/ruby/v3.3.11/array.c:2671` `rb_ary_length`): the number of
 * pairs, or of elements.
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#size` (`vendor/ruby/v3.3.11/hash.c:3002`).
 */
export function size(
  hash: Record<string, unknown> | Map<unknown, unknown> | readonly unknown[] | object,
): number {
  const own = ownMethod(hash, "size");
  if (own) return own.call(hash) as number;
  if (hash instanceof Map || hash instanceof Set) return hash.size;
  if (Array.isArray(hash)) return hash.length;
  return Object.keys(hash).length;
}

/**
 * Ruby `Hash#dup` (`vendor/ruby/v3.3.11/object.c:591` `rb_obj_dup`), which for a Hash
 * allocates through `rb_hash_dup` (`vendor/ruby/v3.3.11/hash.c:1584`): a NEW hash of
 * the receiver's class (`rb_obj_class(hash)`) with the same pairs in the same order, carrying the receiver's `default` /
 * `default_proc` over — `hash_dup` passes `RHASH_IFNONE(hash)` and the
 * `RHASH_PROC_DEFAULT` flag through to the allocation, which a plain object
 * spread has nowhere to put. The flag is what decides which of the two seats
 * the value lands in, so the port reads the receiver's seat rather than
 * testing the value's type. `hash_copy` (`vendor/ruby/v3.3.11/hash.c:1530`)
 * copies the table with its type, so an identity hash dups into one.
 * @nativeForm `{ ...h } / [...xs]` enforced
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#dup` (`vendor/ruby/v3.3.11/object.c:591`).
 */
export function dup<K, V>(hash: Hash<K, V>): Hash<K, V>;
/**
 * The plain-object arm: a Hash with no `default` seat is an object literal in
 * trails, and `rb_obj_dup` over it copies the pairs into a fresh
 * `rb_hash_dup` allocation, which has no ancestors — so `__proto__` stays an
 * ordinary key in the copy, as it does in `transformValues` and `except`.
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#dup` (`vendor/ruby/v3.3.11/object.c:591`).
 */
export function dup<T>(hash: Record<string, T>): Record<string, T>;
/**
 * Either arm, for a receiver typed as either.
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#dup` (`vendor/ruby/v3.3.11/object.c:591`).
 */
export function dup<T>(
  hash: Record<string, T> | Hash<string, T>,
): Record<string, T> | Hash<string, T>;
/**
 * @noRailsEquivalent PERMANENT — Ruby core `Hash#dup` (`vendor/ruby/v3.3.11/object.c:591`).
 */
export function dup(
  hash: Hash<unknown, unknown> | Record<string, unknown>,
): Hash<unknown, unknown> | Record<string, unknown> {
  if (!(hash instanceof Hash)) {
    return Object.assign(Object.create(null) as Record<string, unknown>, hash);
  }
  return hashDup(hash, hash.constructor as new () => Hash<unknown, unknown>);
}

const RHASH_PASS_AS_KEYWORDS = new WeakSet<object>();

function rbCheckTypeHash(x: unknown): void {
  const klass: unknown = rbObjClass(x);
  if (klass !== Hash && !(typeof klass === "function" && klass.prototype instanceof Hash)) {
    throw new TypeError(`wrong argument type ${rbBuiltinClassName(x)} (expected Hash)`);
  }
}

/**
 * Ruby `Hash.ruby2_keywords_hash?` (`vendor/ruby/v3.3.11/hash.c:1952`
 * `rb_hash_s_ruby2_keywords_hash_p`): whether this hash object is flagged to
 * be passed as keywords. The flag is MRI's `RHASH_PASS_AS_KEYWORDS`
 * (`vendor/ruby/v3.3.11/internal/hash.h:23`), a bit in the hash's own header
 * and no entry of the hash, so no key enumeration or serializer sees it.
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `Hash.ruby2_keywords_hash?` (`vendor/ruby/v3.3.11/hash.c:1952`).
 */
export function rbHashSRuby2KeywordsHashP(hash: object): boolean {
  rbCheckTypeHash(hash);
  return RHASH_PASS_AS_KEYWORDS.has(hash);
}

/**
 * Ruby `Hash.ruby2_keywords_hash` (`vendor/ruby/v3.3.11/hash.c:1974`
 * `rb_hash_s_ruby2_keywords_hash`): a duplicate of the hash carrying the
 * flag. The argument itself is left as it was. Both functions open with
 * `Check_Type(hash, T_HASH)` (`rb_check_type`,
 * `vendor/ruby/v3.3.11/error.c:1251`). MRI's `compare_by_identity` arm for an
 * empty hash (`hash.c:1978-1980`) restores a table type its `hash_copy` drops
 * for an empty table; `hashDup` here carries `compare_by_identity` whatever
 * the size, so the copy already has it.
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `Hash.ruby2_keywords_hash` (`vendor/ruby/v3.3.11/hash.c:1974`).
 */
export function rbHashSRuby2KeywordsHash<H extends object>(hash: H): H {
  rbCheckTypeHash(hash);
  const tmp = dup(hash as Hash<string, unknown> | Record<string, unknown>);
  RHASH_PASS_AS_KEYWORDS.add(tmp);
  return tmp as H;
}

/** @perf 2x — PERMANENT */
function _plainExcept(hash: Record<string, unknown>, keys: unknown[]): Record<string, unknown> {
  const result = Object.setPrototypeOf({}, null) as Record<string, unknown>;
  const excluded = keys.map((key) => (typeof key === "symbol" ? key : String(key)));
  for (const key of Object.keys(hash)) {
    if (!excluded.includes(key)) result[key] = hash[key];
  }
  for (const sym of Object.getOwnPropertySymbols(hash)) {
    if (Object.prototype.propertyIsEnumerable.call(hash, sym) && !excluded.includes(sym))
      (result as Record<symbol, unknown>)[sym] = (hash as Record<symbol, unknown>)[sym];
  }
  return result;
}

/**
 * `hash_dup_with_compare_by_id` (`vendor/ruby/v3.3.11/hash.c:1563`): an
 * `rb_cHash` allocation holding a `hash_copy` of the table with its type.
 */
function hashDupWithCompareById(hash: Map<unknown, unknown>): Hash<unknown, unknown> {
  const dup = new Hash<unknown, unknown>();
  if (hash instanceof Hash && hash.isCompareByIdentity()) dup.compareByIdentity();
  for (const [key, value] of hash) {
    dup.set(key, value);
  }
  return dup;
}

/**
 * `hash_dup` (`vendor/ruby/v3.3.11/hash.c:1576`): a `klass` allocation holding a
 * `hash_copy` of the table, which is not written through `klass`'s `[]=`.
 */
function hashDup<K, V>(hash: Hash<K, V>, klass: new () => Hash<K, V>): Hash<K, V> {
  const ret = new klass();
  const defaultProc = hash.defaultProc();
  if (defaultProc) ret.setDefaultProc(defaultProc);
  else ret.setDefault(hash.default());
  if (hash.isCompareByIdentity()) ret.compareByIdentity();
  for (const [key, value] of hash) {
    Hash.prototype.set.call(ret, key, value);
  }
  return ret;
}

/**
 * A `Hash#default_proc` (`vendor/ruby/v3.3.11/hash.c:2308` `rb_hash_set_default_proc`):
 * yielded the hash itself and the missing key.
 */
export type DefaultProc<K, V> = (hash: Hash<K, V>, key: K) => V;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type MapBoundaryReturn = any;

/**
 * `vendor/ruby/v3.3.11/ext/json/generator/generator.c:1217`
 *
 * @noRailsEquivalent PERMANENT
 */
export const generatorState: unique symbol = Symbol("JSON::State");

/**
 * A Ruby `Hash` carrying the `default` / `default_proc` seat a plain JS object
 * has nowhere to put: `Hash.new(obj)` stores a value returned for every miss,
 * `Hash.new { |hash, key| … }` stores a proc run on every miss — the one that
 * lets `hash[key]` populate the hash as it reads it. It subclasses `Map`
 * because Ruby's key equality is `eql?`, not string coercion. Which features
 * make a Ruby Hash a `Hash` rather than a plain object is in the README,
 * § "When a Ruby Hash is a `Hash` and when it is an object".
 *
 * @noRailsEquivalent PERMANENT — Ruby core `Hash` (`vendor/ruby/v3.3.11/hash.c:7182`).
 */
export class Hash<K, V> extends Map<K, V> {
  #default?: V;
  #defaultProc?: DefaultProc<K, V>;
  #frozen = false;
  #eqlKeys = new Map<number, K[]>();
  #stHash = new WeakMap<object, number>();
  #identhash = false;
  #stringObjectKeys = false;
  #iterLev = 0;

  /**
   * @noRailsEquivalent PERMANENT — Ruby core `Class#allocate` (`vendor/ruby/v3.3.11/object.c:2066`).
   */
  static allocate<T>(this: new () => T): T {
    return new this();
  }

  /**
   * `Hash.new` (`vendor/ruby/v3.3.11/hash.c:1782` `rb_hash_initialize`): a block is
   * the default_proc, an argument the default value, neither is `nil`. A block
   * is a single trailing function argument, the spelling `fetch` uses, and a
   * block beside a default is `rb_check_arity(argc, 0, 0)`'s ArgumentError.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Hash.new` (`vendor/ruby/v3.3.11/hash.c:1782`).
   */
  constructor(ifnone?: DefaultProc<K, V> | V, block?: DefaultProc<K, V>) {
    super();
    if (block !== undefined) {
      throw new ArgumentError("wrong number of arguments (given 1, expected 0)");
    } else if (typeof ifnone === "function") {
      this.setDefaultProc(ifnone as DefaultProc<K, V>);
    } else if (ifnone !== undefined) {
      this.setDefault(ifnone);
    }
  }

  /**
   * `Hash#[]` (`vendor/ruby/v3.3.11/hash.c:2121` `rb_hash_aref`) — a miss goes to
   * `rb_hash_default_value` (`hash.c:2068`), which runs the default_proc with
   * the missing key.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Hash#[]` (`vendor/ruby/v3.3.11/hash.c:2121`).
   */
  /**
   * `Object#freeze` (`vendor/ruby/v3.3.11/object.c:1284` `rb_obj_freeze`), which
   * `Hash#freeze` (`vendor/ruby/v3.3.11/hash.c:107`) is. `Object.freeze` cannot serve:
   * it seals a JS object's properties, and a `Map`'s entries are not
   * properties, so the seat is the `FL_FREEZE` flag `rb_hash_modify_check`
   * reads.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Object#freeze` (`vendor/ruby/v3.3.11/object.c:1284`).
   */
  freeze(): this {
    this.#frozen = true;
    return this;
  }

  /**
   * `Object#frozen?` (`vendor/ruby/v3.3.11/object.c:1301` `rb_obj_frozen_p`). Ruby's
   * `?` predicate suffix is `is` here, per the conventions.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Object#frozen?` (`vendor/ruby/v3.3.11/object.c:1301`).
   */
  isFrozen(): boolean {
    return this.#frozen;
  }

  /**
   * `rb_hash_modify_check` (`vendor/ruby/v3.3.11/hash.c:1602`), which every mutator
   * calls first: `rb_check_frozen` raises `FrozenError` naming the receiver's
   * class and `inspect`.
   */
  private modifyCheck(): void {
    if (this.#frozen) {
      throw new FrozenError(`can't modify frozen ${this.constructor.name}: ${rbInspect(this)}`, {
        receiver: this,
      });
    }
  }

  /**
   * `Hash#[]=` (`vendor/ruby/v3.3.11/hash.c:2018` `rb_hash_aset`), whose
   * `rb_hash_modify` goes through `rb_hash_modify_check` (`hash.c:1623`).
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Hash#[]=` (`vendor/ruby/v3.3.11/hash.c:2018`).
   */
  override set(key: K, value: V): this {
    this.modifyCheck();
    const h = !this.#identhash && isObjectKey(key) ? rbHash(key) : undefined;
    const stored = this.hashStlikeLookup(key, h);
    if (h !== undefined && isObjectKey(key) && stored === key && !super.has(key)) {
      if (key instanceof Uint8Array || key instanceof rbCString) this.#stringObjectKeys = true;
      this.#stHash.set(key, h);
      const bucket = this.#eqlKeys.get(h);
      if (bucket) bucket.push(key);
      else this.#eqlKeys.set(h, [key]);
    }
    return super.set(stored, value);
  }

  /**
   * @noRailsEquivalent PERMANENT — Ruby core `Hash#include?` (`vendor/ruby/v3.3.11/hash.c:7255`, `rb_hash_has_key` `:3671`).
   */
  isInclude(key: K): boolean {
    return this.has(key);
  }

  /**
   * `Hash#key?` (`vendor/ruby/v3.3.11/hash.c:3671` `rb_hash_has_key`), a lookup by
   * the key's `hash` / `eql?`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Hash#key?` (`vendor/ruby/v3.3.11/hash.c:3671`).
   */
  override has(key: K): boolean {
    return super.has(this.hashStlikeLookup(key));
  }

  /**
   * `Hash#has_value?` (`vendor/ruby/v3.3.11/hash.c:3697` `rb_hash_has_value`):
   * `rb_hash_search_value` (`:3680`) compares each stored value with `==`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Hash#has_value?` (`vendor/ruby/v3.3.11/hash.c:3697`).
   */
  hasValue(val: unknown): boolean {
    for (const value of super.values()) {
      const result: unknown = rbEqual(value, val);
      /** @inventedArm if — PERMANENT */
      if (result instanceof Promise) {
        throw new TypeError("== answered a promise for a Hash value: await its equals", {
          cause: new Thread(() => result),
        });
      }
      if (result) return true;
    }
    return false;
  }

  /**
   * `Hash#key` (`vendor/ruby/v3.3.11/hash.c:2354` `rb_hash_key`): the key of the
   * first entry whose value is `==` to `value` (`key_i`, `:2329`), else `nil`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Hash#key` (`vendor/ruby/v3.3.11/hash.c:2354`).
   */
  key(value: unknown): K | null {
    for (const [key, val] of super.entries()) {
      const result: unknown = rbEqual(val, value);
      /** @inventedArm if — PERMANENT */
      if (result instanceof Promise) {
        throw new TypeError("== answered a promise for a Hash value: await its equals", {
          cause: new Thread(() => result),
        });
      }
      if (result) return key;
    }
    return null;
  }

  /**
   * The stored key `eql?` to `key`, found by `hash_stlike_lookup`
   * (`vendor/ruby/v3.3.11/hash.c:2084`) through the `hash` / `eql?` pair
   * (`rb_any_hash`, `hash.c:241`; `rb_any_cmp`, `hash.c:126`). A JS
   * `Map` keys an object by identity, so two equal Arrays would otherwise be
   * two entries. A primitive's identity is already its `eql?`. An identity
   * hash's table type is `identhash` (`vendor/ruby/v3.3.11/hash.c:375`), whose
   * `rb_ident_cmp` is the `Map`'s own comparison. Ruby has one Integer for
   * every magnitude (`rb_int_equal`, `vendor/ruby/v3.3.11/numeric.c:4634`), so a
   * `bigint` that fits a `number` is looked up as that `number`. A binary
   * String, whose seat is a `Uint8Array`, is `eql?` to the 7-bit JS string it
   * spells and hashes as it does (`rb_str_eql`, `vendor/ruby/v3.3.11/string.c:3773`,
   * over `rb_str_comparable`, `string.c:3671`), so either finds the other, and
   * so does an instance of a String subclass, whose class neither function reads.
   */
  private hashStlikeLookup(key: K, h?: number): K {
    if (typeof key === "bigint" && Number.isSafeInteger(Number(key))) return Number(key) as K;
    if (this.#identhash) return key;
    if (typeof key === "string" ? !this.#stringObjectKeys || super.has(key) : !isObjectKey(key)) {
      return key;
    }
    const stored = this.#eqlKeys.get(h ?? rbHash(key))?.find((k) => rbEql(k, key));
    if (stored !== undefined) return stored;
    if (key instanceof Uint8Array && key.every((byte) => byte < 0x80)) {
      const str = new TextDecoder().decode(key) as K;
      if (super.has(str)) return str;
    } else if (key instanceof rbCString) {
      const str = String(key) as K;
      if (super.has(str)) return str;
    }
    return key;
  }

  /**
   * `Hash#clear` (`vendor/ruby/v3.3.11/hash.c:1988` `rb_hash_clear`), which also
   * begins with `rb_hash_modify_check`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Hash#clear` (`vendor/ruby/v3.3.11/hash.c:1988`).
   */
  override clear(): void {
    this.modifyCheck();
    this.#eqlKeys.clear();
    super.clear();
  }

  override get(key: K): V | undefined {
    const stored = this.hashStlikeLookup(key);
    if (super.has(stored)) return super.get(stored);
    return this.default(key);
  }

  /**
   * `Hash#default` (`vendor/ruby/v3.3.11/hash.c:2238` `rb_hash_default`), both arms:
   * with no argument the stored default value — `nil` when a default_proc is
   * what is stored — and with a key the proc's result for that key.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Hash#default` (`vendor/ruby/v3.3.11/hash.c:2238`).
   */
  default(...key: [] | [K]): V | undefined {
    if (this.#defaultProc) {
      if (key.length === 0) return undefined;
      return this.#defaultProc(this, key[0]);
    }
    return this.#default;
  }

  /**
   * The `JSON.stringify` protocol: a `Map`'s entries are not properties, so
   * without it a Hash stringifies as `{}` where `Hash#to_json`
   * (`vendor/ruby/v3.3.11/ext/json/generator/generator.c:430` `mHash_to_json`)
   * writes each pair under its key's `to_s`, a Symbol's being its name. An
   * object lists integer-like keys first, so `JSON.generate`, which passes its
   * `State`, gets the Hash itself and writes the pairs in insertion order.
   *
   * @noRailsEquivalent PERMANENT
   */
  toJSON(state: unknown): this | Record<string, V>;
  /** @noRailsEquivalent PERMANENT */
  toJSON(): Record<string, V>;
  /** @noRailsEquivalent PERMANENT */
  toJSON(state?: unknown): this | Record<string, V> {
    if ((state as { [generatorState]?: true } | null)?.[generatorState]) return this;
    const result = Object.create(null) as Record<string, V>;
    for (const [key, value] of this) {
      result[typeof key === "symbol" ? key.description! : String(key ?? "")] = value;
    }
    return result;
  }

  /**
   * `Hash#to_h` (`vendor/ruby/v3.3.11/hash.c:3555` `rb_hash_to_h`). With a block,
   * `rb_hash_to_h_block` (`hash.c:3528`): a new bare Hash of the pairs the block
   * returns, each checked by `rb_hash_set_pair` (`hash.c:3503`). With none, the receiver itself when it IS a Hash (`hash.c:3560`),
   * otherwise a `hash_dup` (`hash.c:3562`) into a bare Hash that carries the
   * same entries and the same `default` / `default_proc`. That bare Hash is a
   * plain object when it needs no `Hash` feature (README, § "When a Ruby Hash
   * is a `Hash` and when it is an object").
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Hash#to_h` (`vendor/ruby/v3.3.11/hash.c:3555`).
   */
  toH(): Hash<K, V> | Record<string, V>;
  toH<K2, V2>(block: (key: K, value: V) => [K2, V2]): Hash<K2, V2>;
  toH(
    block?: (key: K, value: V) => [unknown, unknown],
  ): Hash<unknown, unknown> | Record<string, unknown> {
    if (block !== undefined) {
      const h = new Hash<unknown, unknown>();
      for (const [key, value] of this) {
        const pair: unknown = block(key, value);
        if (!Array.isArray(pair)) {
          throw new TypeError(`wrong element type ${rbBuiltinClassName(pair)} (expected array)`);
        }
        if (pair.length !== 2) {
          throw new ArgumentError(
            `element has wrong array length (expected 2, was ${pair.length})`,
          );
        }
        h.set(pair[0], pair[1]);
      }
      return h;
    }
    if (this.constructor === Hash) return this;
    if (
      this.default() == null &&
      !this.defaultProc() &&
      !this.isCompareByIdentity() &&
      [...this.keys()].every((key) => typeof key === "string")
    ) {
      return Object.fromEntries(this) as Record<string, V>;
    }
    return hashDup(this, Hash<K, V>);
  }

  /**
   * `Hash#default=` (`vendor/ruby/v3.3.11/hash.c:2265` `rb_hash_set_default`), whose
   * `SET_DEFAULT` clears `RHASH_PROC_DEFAULT`. A TS `set` accessor cannot
   * share a name with the `default()` reader, so it takes the conventions'
   * `setX()` spelling.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Hash#default=` (`vendor/ruby/v3.3.11/hash.c:2265`).
   */
  setDefault(value: V | undefined): void {
    this.modifyCheck();
    this.#default = value;
    this.#defaultProc = undefined;
  }

  /**
   * `Hash#default_proc` (`vendor/ruby/v3.3.11/hash.c:2285` `rb_hash_default_proc`):
   * the proc only when one is what is stored.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Hash#default_proc` (`vendor/ruby/v3.3.11/hash.c:2285`).
   */
  defaultProc(): DefaultProc<K, V> | undefined {
    return this.#defaultProc;
  }

  /**
   * `Hash#default_proc=` (`vendor/ruby/v3.3.11/hash.c:2308`
   * `rb_hash_set_default_proc`): `nil` goes through `SET_DEFAULT`, clearing
   * the proc; anything that is not a Proc is a `TypeError`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Hash#default_proc=` (`vendor/ruby/v3.3.11/hash.c:2308`).
   */
  setDefaultProc(proc: DefaultProc<K, V> | undefined): void {
    this.modifyCheck();
    if (proc == null) {
      this.setDefault(undefined);
      return;
    }
    if (typeof proc !== "function") {
      throw new TypeError(
        `wrong default_proc type ${(proc as object).constructor.name} (expected Proc)`,
      );
    }
    this.#default = undefined;
    this.#defaultProc = proc;
  }

  /**
   * `Hash#delete` (`vendor/ruby/v3.3.11/hash.c:2441` `rb_hash_delete_m`): returns the
   * deleted value, the block's result for a key that was not there, `nil`
   * otherwise. `Map#delete` returns a boolean instead, and a TS override may
   * not narrow a `boolean` return, so the declared return is
   * `MapBoundaryReturn` — the dynamic return Ruby has here.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Hash#delete` (`vendor/ruby/v3.3.11/hash.c:2441`).
   */
  override delete(key: K, block?: (key: K) => V): MapBoundaryReturn {
    this.modifyCheck();
    const val = this.deleteEntry(key);

    if (val !== UNDEF) return val;
    if (block) return block(key);
    return undefined;
  }

  /**
   * `rb_hash_delete_entry` (`vendor/ruby/v3.3.11/hash.c:2383`): the stored
   * value, or `Qundef` for a key that was not there.
   */
  private deleteEntry(key: K): V | undefined | typeof UNDEF {
    const stored = this.hashStlikeLookup(key);
    if (!super.has(stored)) return UNDEF;
    const val = super.get(stored);
    this.stDeleteEntry(stored);
    return val;
  }

  /**
   * Removes a stored entry from its bin by the hash the entry was stored
   * under, as `st_table_entry.hash` holds it (`vendor/ruby/v3.3.11/st.c:134`),
   * so a key whose `hash` has changed since is still found.
   */
  private stDeleteEntry(stored: K): void {
    super.delete(stored);
    if (!this.#identhash && isObjectKey(stored)) {
      const h = this.#stHash.get(stored)!;
      const bucket = this.#eqlKeys.get(h)!;
      bucket.splice(bucket.indexOf(stored), 1);
      if (bucket.length === 0) this.#eqlKeys.delete(h);
    }
  }

  /**
   * `Hash#shift` (`vendor/ruby/v3.3.11/hash.c:2492` `rb_hash_shift`): removes
   * the first entry and returns it as a `[key, value]` pair, `nil` for an
   * empty hash, after `rb_hash_modify_check`. The entry is removed directly,
   * with no lookup of its key, as `st_shift` does (`hash.c:2515`). MRI takes
   * it through `rb_hash_foreach` only while the hash is being iterated,
   * because `st_shift` may not run then; a `Map` drops its first entry
   * either way.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Hash#shift` (`vendor/ruby/v3.3.11/hash.c:2492`).
   */
  shift(): [K, V] | undefined {
    this.modifyCheck();
    const first = super.entries().next();
    if (!first.done) {
      this.stDeleteEntry(first.value[0]);
      return first.value;
    }
    return undefined;
  }

  /**
   * `Hash#compare_by_identity` (`vendor/ruby/v3.3.11/hash.c:4427`
   * `rb_hash_compare_by_id`): keys are compared by identity from here on, and
   * the receiver is returned. The rehash into an `identhash` table keeps every
   * entry, since two stored keys were never `eql?`, so only the `eql?` index
   * goes. A JS string is a primitive with no identity apart from its value, so
   * two equal Strings stay one key where Ruby makes them two.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Hash#compare_by_identity` (`vendor/ruby/v3.3.11/hash.c:4427`).
   */
  compareByIdentity(): this {
    if (this.isCompareByIdentity()) return this;

    this.modifyCheck();
    if (this.hashIteratingP()) {
      throw new RuntimeError("compare_by_identity during iteration");
    }

    this.#identhash = true;
    this.#eqlKeys.clear();

    return this;
  }

  /**
   * `rb_hash_foreach` (`vendor/ruby/v3.3.11/hash.c:1438`), the walk every
   * yielding Hash method goes through: it raises the receiver's `iter_lev`
   * for the length of the walk and lowers it in an `ensure`. A `for…of` that
   * ends, breaks or throws closes the iterator and lowers the level. One left
   * part-way keeps it raised, as a suspended `hash.each` Enumerator does.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `rb_hash_foreach` (`vendor/ruby/v3.3.11/hash.c:1438`).
   */
  override *[Symbol.iterator](): Generator<[K, V], undefined, unknown> {
    if (this.size === 0) return;
    if (this.#frozen) {
      yield* super[Symbol.iterator]();
    } else {
      this.#iterLev++;
      try {
        yield* super[Symbol.iterator]();
      } finally {
        this.#iterLev--;
      }
    }
  }

  /**
   * `Map#entries`, the pair walk under another name, so it goes through
   * `rb_hash_foreach` (`vendor/ruby/v3.3.11/hash.c:1438`) as `Hash#each_pair`
   * does (`hash.c:3149`).
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Hash#each_pair` (`vendor/ruby/v3.3.11/hash.c:3149`).
   */
  override entries(): Generator<[K, V], undefined, unknown> {
    return this[Symbol.iterator]();
  }

  /**
   * `Map#forEach`, walked through `rb_hash_foreach`
   * (`vendor/ruby/v3.3.11/hash.c:1438`) as `Hash#each_pair` is (`hash.c:3149`).
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Hash#each_pair` (`vendor/ruby/v3.3.11/hash.c:3149`).
   */
  override forEach(
    callbackfn: (value: V, key: K, map: Map<K, V>) => void,
    thisArg?: unknown,
  ): void {
    for (const [key, value] of this) callbackfn.call(thisArg, value, key, this);
  }

  /**
   * `Hash#initialize_copy`, which MRI binds to `rb_hash_replace`
   * (`vendor/ruby/v3.3.11/hash.c:7190`): the hook `rbObjDup` / `rbObjClone`
   * dispatch, so a dup holds a copy of the receiver's table.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Hash#initialize_copy` (`vendor/ruby/v3.3.11/hash.c:7190`).
   */
  initializeCopy(hash: Hash<K, V>): this {
    return Hash.prototype.replace.call(this, hash) as this;
  }

  /**
   * `Hash#replace` (`vendor/ruby/v3.3.11/hash.c:2967` `rb_hash_replace`): the
   * receiver takes `hash2`'s `default` / `default_proc` (`COPY_DEFAULT`) and a
   * `hash_copy` of its table, which is not written through a subclass's `[]=`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Hash#replace` (`vendor/ruby/v3.3.11/hash.c:2967`).
   */
  replace(hash2: Iterable<[K, V]> | Record<string, unknown>): this {
    this.modifyCheck();
    if (this === hash2) return this;
    if (this.hashIteratingP()) {
      throw new RuntimeError("can't replace hash during iteration");
    }
    const pairs = (Symbol.iterator in hash2 ? [...hash2] : Object.entries(hash2)) as [K, V][];
    if (hash2 instanceof Hash) {
      this.#default = hash2.#default;
      this.#defaultProc = hash2.#defaultProc;
    }
    Hash.prototype.clear.call(this);
    for (const [key, value] of pairs) Hash.prototype.set.call(this, key, value);
    return this;
  }

  /**
   * `Hash#merge` (`vendor/ruby/v3.3.11/hash.c:4144` `rb_hash_merge`), the
   * method a `:merge` send finds; the body is {@link merge}'s. The conflict
   * block is the trailing argument, marked with {@link block}.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Hash#merge` (`vendor/ruby/v3.3.11/hash.c:4144`).
   */
  merge(...argv: (object | undefined)[]): Hash<K, V> {
    return update(dup(this), ...argv);
  }

  /** `hash_iterating_p` (`vendor/ruby/v3.3.11/hash.c:1339`). */
  private hashIteratingP(): boolean {
    return this.#iterLev > 0;
  }

  /**
   * `Hash#compare_by_identity?` (`vendor/ruby/v3.3.11/hash.c:4474`
   * `rb_hash_compare_by_id_p`).
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Hash#compare_by_identity?` (`vendor/ruby/v3.3.11/hash.c:4474`).
   */
  isCompareByIdentity(): boolean {
    return this.#identhash;
  }

  /**
   * `Hash#each` (`vendor/ruby/v3.3.11/hash.c:7219`), `rb_hash_each_pair`
   * (`hash.c:3149`): yields the key and the value to a block taking two
   * parameters (`each_pair_i_fast`) and one `[key, value]` pair otherwise
   * (`each_pair_i`), and returns the receiver.
   *
   * @noRailsEquivalent PERMANENT
   */
  each(block: ((pair: [K, V]) => void) | ((key: K, value: V) => void)): this {
    if (block.length > 1) {
      for (const [key, value] of super.entries()) (block as (key: K, value: V) => void)(key, value);
    } else {
      for (const pair of super.entries()) (block as (pair: [K, V]) => void)(pair);
    }
    return this;
  }

  /**
   * `Hash#keys` (`vendor/ruby/v3.3.11/hash.c:3584` `rb_hash_keys`): an Array of the
   * keys, where `Map#keys` is an iterator. A TS override may not narrow that
   * return, so it declares `MapBoundaryReturn`, the same Map boundary `delete`
   * meets.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Hash#keys` (`vendor/ruby/v3.3.11/hash.c:3584`).
   */
  override keys(): MapBoundaryReturn {
    return [...super.keys()];
  }

  /**
   * `Hash#values` (`vendor/ruby/v3.3.11/hash.c:3628` `rb_hash_values`): an Array of the
   * values, where `Map#values` is an iterator.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Hash#values` (`vendor/ruby/v3.3.11/hash.c:3628`).
   */
  override values(): MapBoundaryReturn {
    return [...super.values()];
  }

  /**
   * `Hash#length` (`vendor/ruby/v3.3.11/hash.c:3002` `rb_hash_size`).
   *
   * @noRailsEquivalent PERMANENT
   */
  length(): number {
    return this.size;
  }

  /**
   * `Hash#empty?` (`vendor/ruby/v3.3.11/hash.c:3023` `rb_hash_empty_p`).
   *
   * @noRailsEquivalent PERMANENT
   */
  isEmpty(): boolean {
    return this.size === 0;
  }

  /**
   * `Hash#delete_if` (`vendor/ruby/v3.3.11/hash.c:2564` `rb_hash_delete_if`):
   * drops every pair the block answers truthily for, and returns the receiver.
   *
   * @noRailsEquivalent PERMANENT
   */
  deleteIf(block: (key: K, value: V) => unknown): this {
    this.modifyCheck();
    for (const [key, value] of this) {
      const ret = block(key, value);
      if (ret != null && ret !== false) this.deleteEntry(key);
    }
    return this;
  }

  /**
   * `Hash#reject` (`vendor/ruby/v3.3.11/hash.c:2626` `rb_hash_reject`): a new
   * Hash of the pairs the block answers falsily for.
   *
   * @noRailsEquivalent PERMANENT
   */
  reject(block: (key: K, value: V) => unknown): Hash<K, V> {
    return (hashDupWithCompareById(this) as Hash<K, V>).deleteIf(block);
  }

  /**
   * `Hash#reject!` (`vendor/ruby/v3.3.11/hash.c:2594` `rb_hash_reject_bang`):
   * `delete_if`, answering `nil` when nothing was deleted.
   *
   * @noRailsEquivalent PERMANENT
   */
  rejectBang(block: (key: K, value: V) => unknown): this | null {
    this.modifyCheck();
    const n = this.size;
    if (!n) return null;
    this.deleteIf(block);
    if (n === this.size) return null;
    return this;
  }

  /**
   * `Hash#keep_if` (`vendor/ruby/v3.3.11/hash.c:2844` `rb_hash_keep_if`): drops
   * every pair the block answers falsily for (`keep_if_i`, `:2757`).
   *
   * @noRailsEquivalent PERMANENT
   */
  keepIf(block: (key: K, value: V) => unknown): this {
    this.modifyCheck();
    for (const [key, value] of this) {
      const ret = block(key, value);
      if (ret == null || ret === false) this.deleteEntry(key);
    }
    return this;
  }

  /**
   * `Hash#select` (`vendor/ruby/v3.3.11/hash.c:2782` `rb_hash_select`): a new
   * Hash of the pairs the block answers truthily for.
   *
   * @noRailsEquivalent PERMANENT
   */
  select(block: (key: K, value: V) => unknown): Hash<K, V> {
    return (hashDupWithCompareById(this) as Hash<K, V>).keepIf(block);
  }

  /**
   * `Hash#select!` (`vendor/ruby/v3.3.11/hash.c:2813` `rb_hash_select_bang`):
   * `keep_if`, answering `nil` when nothing was deleted.
   *
   * @noRailsEquivalent PERMANENT
   */
  selectBang(block: (key: K, value: V) => unknown): this | null {
    this.modifyCheck();
    const n = this.size;
    if (!n) return null;
    this.keepIf(block);
    if (n === this.size) return null;
    return this;
  }

  /**
   * `Hash#transform_values!` (`vendor/ruby/v3.3.11/hash.c:3398`
   * `rb_hash_transform_values_bang`).
   *
   * @noRailsEquivalent PERMANENT
   */
  transformValuesBang(block: (value: V) => V): this {
    this.modifyCheck();
    for (const [key, value] of [...super.entries()]) {
      super.set(key, block(value));
    }
    return this;
  }

  /**
   * `Hash#store` (`vendor/ruby/v3.3.11/hash.c:7177`), `rb_hash_aset`.
   *
   * @noRailsEquivalent PERMANENT
   */
  store(key: K, value: V): this {
    return Hash.prototype.set.call(this, key, value) as this;
  }

  /**
   * `Hash#fetch` (`vendor/ruby/v3.3.11/hash.c:2176` `rb_hash_fetch_m`).
   *
   * @noRailsEquivalent PERMANENT
   */
  fetch(key: K, ...rest: unknown[]): unknown {
    const blockGiven = rbBlockGivenP(rest.at(-1));
    const argc = 1 + rest.length - (blockGiven ? 1 : 0);
    if (argc > 2) {
      throw new ArgumentError(`wrong number of arguments (given ${argc}, expected 1..2)`);
    }
    if (blockGiven && argc === 2) {
      warn("block supersedes default value argument", { uplevel: 1 });
    }
    const stored = this.hashStlikeLookup(key);
    if (super.has(stored)) return super.get(stored);
    if (blockGiven) return (rest.at(-1) as (key: unknown) => unknown)(key);
    if (argc === 2) return rest[0];
    throw new KeyError(`key not found: ${strEllipsize(rbInspect(key), 65)}`, {
      receiver: this,
      key,
    });
  }

  /**
   * `Hash#key?` / `#has_key?` (`vendor/ruby/v3.3.11/hash.c:3671` `rb_hash_has_key`).
   *
   * @noRailsEquivalent PERMANENT
   */
  hasKey(key: K): boolean {
    return this.has(key);
  }

  /**
   * `Hash#key?` (`vendor/ruby/v3.3.11/hash.c:3671` `rb_hash_has_key`).
   *
   * @noRailsEquivalent PERMANENT
   */
  isKey(key: K): boolean {
    return this.has(key);
  }

  /**
   * `Hash#==` (`vendor/ruby/v3.3.11/hash.c:3808` `rb_hash_equal`).
   *
   * @noRailsEquivalent PERMANENT
   */
  equals(other: unknown): boolean {
    return rbHashEqual(this, other, false);
  }

  /**
   * `Hash#member?` (`vendor/ruby/v3.3.11/hash.c:7239`), `rb_hash_has_key`.
   *
   * @noRailsEquivalent PERMANENT
   */
  isMember(key: K): boolean {
    return this.has(key);
  }

  /**
   * `Hash#invert` (`vendor/ruby/v3.3.11/hash.c:3900` `rb_hash_invert`): a new bare
   * Hash mapping each value to its key.
   *
   * @noRailsEquivalent PERMANENT
   */
  invert(): Map<unknown, K> {
    const h = new Hash<V, K>();
    for (const [key, value] of super.entries()) h.set(value, key);
    return h;
  }

  /**
   * `Hash#to_proc` (`vendor/ruby/v3.3.11/hash.c:4752` `rb_hash_to_proc`): a lambda
   * answering `hash[key]`.
   *
   * @noRailsEquivalent PERMANENT
   */
  toProc(): (key: never) => V | undefined | null {
    return (key: K) => Hash.prototype.get.call(this, key) as V | undefined;
  }

  /**
   * `Hash#transform_values` (`vendor/ruby/v3.3.11/hash.c:3366`
   * `rb_hash_transform_values`): a new Hash with each value replaced by the
   * block's result.
   *
   * @noRailsEquivalent PERMANENT
   */
  transformValues(block: (value: NoInfer<V>) => NoInfer<V>): Hash<K, V> {
    const result = new Hash<K, V>();
    for (const [key, value] of super.entries()) result.set(key, block(value));
    return result;
  }

  /**
   * `Hash#update` (`vendor/ruby/v3.3.11/hash.c:4028` `rb_hash_update`); the body is
   * {@link update}'s.
   *
   * @noRailsEquivalent PERMANENT
   */
  update(...others: unknown[]): this {
    return update(this, ...others);
  }

  /**
   * `Hash#merge!` (`vendor/ruby/v3.3.11/hash.c:7247`), defined onto `rb_hash_update`.
   *
   * @noRailsEquivalent PERMANENT
   */
  mergeBang(...others: unknown[]): this {
    return this.update(...others);
  }

  /**
   * `Hash#values_at` (`vendor/ruby/v3.3.11/hash.c:2713` `rb_hash_values_at`): each
   * key's `rb_hash_aref`, the default included.
   *
   * @noRailsEquivalent PERMANENT
   */
  valuesAt(...keys: K[]): (V | undefined | null)[] {
    return keys.map((key) => (Hash.prototype.get.call(this, key) as V | undefined) ?? null);
  }

  /**
   * `Hash#slice` (`vendor/ruby/v3.3.11/hash.c:2651` `rb_hash_slice`).
   *
   * @noRailsEquivalent PERMANENT
   */
  slice(...keys: K[]): Hash<K, V> {
    const result = new Hash<K, V>();
    for (const key of keys) {
      if (Hash.prototype.has.call(this, key)) {
        result.set(key, Hash.prototype.get.call(this, key) as V);
      }
    }
    return result;
  }

  /**
   * `Hash#transform_keys` (`vendor/ruby/v3.3.11/hash.c:3227` `rb_hash_transform_keys`):
   * a new bare Hash keyed by `hash2`'s mapping, else the block's result, else
   * the key itself (`transform_keys_hash_i`, `:3166`), or by the block alone
   * (`transform_keys_i`, `:3182`). The blockless Enumerator arm is not ported.
   *
   * @noRailsEquivalent PERMANENT
   */
  transformKeys(
    hash2: object | ((key: NoInfer<K>) => NoInfer<K>) | undefined,
    block?: (key: NoInfer<K>) => NoInfer<K>,
  ): Hash<K, V> {
    if (typeof hash2 === "function") [hash2, block] = [undefined, hash2 as typeof block];
    const trans =
      hash2 === undefined
        ? undefined
        : (rbToHashType(hash2 as Record<string, unknown>) as Map<unknown, K> | Record<string, K>);
    const result = new Hash<K, V>();
    if (trans !== undefined) {
      for (const [key, value] of super.entries()) {
        let newKey: K;
        if (trans instanceof Map ? trans.has(key) : Object.hasOwn(trans, key as PropertyKey)) {
          newKey = trans instanceof Map ? trans.get(key)! : trans[key as string & K];
        } else if (block !== undefined) {
          newKey = block(key);
        } else {
          newKey = key;
        }
        result.set(newKey, value);
      }
    } else {
      for (const [key, value] of super.entries()) result.set(block!(key), value);
    }
    return result;
  }

  /**
   * `Hash#transform_keys!` (`vendor/ruby/v3.3.11/hash.c:3267`
   * `rb_hash_transform_keys_bang`).
   *
   * @noRailsEquivalent PERMANENT
   */
  transformKeysBang(
    hash2: object | ((key: NoInfer<K>) => NoInfer<K>) | undefined,
    block?: (key: NoInfer<K>) => NoInfer<K>,
  ): this {
    if (typeof hash2 === "function") [hash2, block] = [undefined, hash2 as typeof block];
    const trans =
      hash2 === undefined
        ? undefined
        : (rbToHashType(hash2 as Record<string, unknown>) as Map<unknown, K> | Record<string, K>);
    this.modifyCheck();
    const pairs = [...super.entries()];
    const newKeys = new Hash<K, null>();
    for (const [key, val] of pairs) {
      let newKey: K;
      if (trans === undefined) {
        newKey = block!(key);
      } else if (trans instanceof Map ? trans.has(key) : Object.hasOwn(trans, key as PropertyKey)) {
        newKey = trans instanceof Map ? trans.get(key)! : trans[key as string & K];
      } else if (block !== undefined) {
        newKey = block(key);
      } else {
        newKey = key;
      }
      if (!newKeys.has(key)) this.deleteEntry(key);
      Hash.prototype.set.call(this, newKey, val);
      newKeys.set(newKey, null);
    }
    return this;
  }

  /**
   * `Hash#except` (`vendor/ruby/v3.3.11/hash.c:2683` `rb_hash_except`); the body is
   * {@link except}'s.
   *
   * @noRailsEquivalent PERMANENT
   */
  except(...keys: K[]): Hash<K, V> {
    return except(this as Map<K, V>, ...keys);
  }

  /**
   * `Hash#to_a` (`vendor/ruby/v3.3.11/hash.c:3428` `rb_hash_to_a`).
   *
   * @noRailsEquivalent PERMANENT
   */
  toA(): [K, V][] {
    return [...this];
  }

  /**
   * `Enumerable#cycle` (`vendor/ruby/v3.3.11/enum.c:3726` `enum_cycle`, over
   * `cycle_i` `:3668`, sized by `enum_cycle_size` `:3678`). A trailing
   * function is the block.
   *
   * @noRailsEquivalent PERMANENT
   */
  cycle(...argv: unknown[]): Enumerator<[K, V]> | null {
    const block =
      typeof argv.at(-1) === "function" ? (argv.pop() as (pair: [K, V]) => unknown) : null;
    let nv: unknown;
    let n: number;

    checkArity(argv.length, 0, 1);

    if (block === null) {
      return new Enumerator<[K, V]>(this, "cycle", argv, (...args: unknown[]) => {
        let mul = 0;
        const n = args.length > 0 ? args[0] : null;
        if (n != null) mul = num2long(n);

        const size = this.size;
        if (size === 0) return size;

        if (n == null) return Infinity;
        if (mul <= 0) return 0;
        return size * mul;
      });
    }
    if (argv.length === 0 || (nv = argv[0]) == null) {
      n = -1;
    } else {
      n = num2long(nv);
      if (n <= 0) return null;
    }
    const ary: [K, V][] = [];
    for (const pair of this) {
      ary.push(pair);
      block(pair);
    }
    const len = ary.length;
    if (len === 0) return null;
    while (n < 0 || 0 < --n) {
      for (let i = 0; i < len; i++) {
        block(ary[i]);
      }
    }
    return null;
  }

  /**
   * `Enumerable#zip` (`vendor/ruby/v3.3.11/enum.c:3449` `enum_zip`, over
   * `zip_ary` `:3295` and `zip_i` `:3343`). A trailing function is the block.
   * A non-Array argument is read through `take` in place of `to_enum(:each)`'s
   * `next`, which is async here.
   *
   * @noRailsEquivalent PERMANENT
   */
  zip(...argv: unknown[]): [[K, V], ...unknown[]][] | null {
    const block =
      typeof argv.at(-1) === "function" ? (argv.pop() as (tmp: unknown[]) => unknown) : null;
    let result: [[K, V], ...unknown[]][] | null = null;
    const args = [...argv];
    let allary = true;

    for (let i = 0; i < args.length; i++) {
      const ary = rbCheckArrayType(args[i]);
      if (ary === null) {
        allary = false;
        break;
      }
      args[i] = ary;
    }
    if (!allary) {
      for (let i = 0; i < args.length; i++) {
        if (!rbObjRespondTo(args[i], "each")) {
          throw new TypeError(
            `wrong argument type ${rbObjClassname(args[i])} (must respond to :each)`,
          );
        }
        args[i] = take(args[i] as Iterable<unknown>, this.size);
      }
    }
    if (block === null) {
      result = [];
    }

    let n = 0;
    for (const pair of this) {
      const tmp: [[K, V], ...unknown[]] = [pair];
      for (const e of args as unknown[][]) tmp.push(e.length <= n ? null : e[n]);
      n++;
      if (result === null) {
        block!(tmp);
      } else {
        result.push(tmp);
      }
    }

    return result;
  }

  /**
   * `Hash#to_hash` (`vendor/ruby/v3.3.11/hash.c:3497` `rb_hash_to_hash`): the
   * receiver itself.
   *
   * @noRailsEquivalent PERMANENT
   */
  toHash(): object {
    return this;
  }

  /**
   * `Hash#assoc` (`vendor/ruby/v3.3.11/hash.c:4193` `rb_hash_assoc`): the stored
   * key and its value for `key`, else `nil`.
   *
   * @noRailsEquivalent PERMANENT
   */
  assoc(key: K): [K, V] | null {
    const stored = this.hashStlikeLookup(key);
    if (!super.has(stored)) return null;
    return [stored, super.get(stored)!];
  }

  /**
   * `Hash#dig` (`vendor/ruby/v3.3.11/hash.c:4627` `rb_hash_dig`): `self[key]`,
   * then `rb_obj_dig` (`vendor/ruby/v3.3.11/object.c:3906`) over the rest, which
   * answers `nil` through a `nil` and sends `dig` to anything else.
   *
   * @noRailsEquivalent PERMANENT
   */
  dig(key: K, ...rest: unknown[]): unknown {
    const obj: unknown = Hash.prototype.get.call(this, key);
    if (rest.length === 0) return obj;
    return rbObjDig(obj, ...rest);
  }

  /**
   * `Hash#fetch_values` (`vendor/ruby/v3.3.11/hash.c:2745`
   * `rb_hash_fetch_values`): `rb_hash_fetch` for each key.
   *
   * @noRailsEquivalent PERMANENT
   */
  fetchValues(...argv: K[]): V[] {
    return argv.map((key) => Hash.prototype.fetch.call(this, key) as V);
  }

  /**
   * `Hash#rassoc` (`vendor/ruby/v3.3.11/hash.c:4254` `rb_hash_rassoc`): the
   * first pair whose value `obj` is `==` to (`rassoc_i`, `:4229`), else `nil`.
   *
   * @noRailsEquivalent PERMANENT
   */
  rassoc(obj: unknown): [K, V] | null {
    for (const [key, value] of this) {
      const result: unknown = rbEqual(obj, value);
      /** @inventedArm if — PERMANENT */
      if (result instanceof Promise) {
        throw new TypeError("== answered a promise for a Hash value: await its equals", {
          cause: new Thread(() => result),
        });
      }
      if (result) return [key, value];
    }
    return null;
  }

  /**
   * `Hash#flatten` (`vendor/ruby/v3.3.11/hash.c:4308` `rb_hash_flatten`): the
   * pairs spliced into one Array, then `flatten!(level - 1)` over it, or a
   * recursive `flatten!` for a negative level.
   *
   * @noRailsEquivalent PERMANENT
   */
  flatten(...argv: [] | [number]): unknown[] {
    if (argv.length) {
      const level = argv[0];
      if (level === 0) return this.toA();
      const ary: unknown[] = [];
      for (const [key, value] of this) ary.push(key, value);
      const rest = level - 1;
      if (rest > 0) return ary.flat(rest);
      else if (rest < 0) return ary.flat(Infinity);
      return ary;
    }
    const ary: unknown[] = [];
    for (const [key, value] of this) ary.push(key, value);
    return ary;
  }

  /**
   * `Hash#compact` (`vendor/ruby/v3.3.11/hash.c:4360` `rb_hash_compact`): a dup
   * with every `nil` value dropped (`delete_if_nil`).
   *
   * @noRailsEquivalent PERMANENT
   */
  compact(): Hash<K, NonNullable<V>> {
    const result = hashDup(this, this.constructor as new () => Hash<K, V>);
    if (this.size) {
      result.deleteIf((_key, value) => value == null);
    }
    return result as Hash<K, NonNullable<V>>;
  }

  /**
   * `Hash#compact!` (`vendor/ruby/v3.3.11/hash.c:4385` `rb_hash_compact_bang`).
   *
   * @noRailsEquivalent PERMANENT
   */
  compactBang(): this | null {
    this.modifyCheck();
    const n = this.size;
    if (n) {
      this.deleteIf((_key, value) => value == null);
      if (n !== this.size) return this;
    }
    return null;
  }

  /**
   * `Hash#deconstruct_keys` (`vendor/ruby/v3.3.11/hash.c:4759`
   * `rb_hash_deconstruct_keys`): the receiver itself.
   *
   * @noRailsEquivalent PERMANENT
   */
  deconstructKeys(_keys: unknown): this {
    return this;
  }
}

function isObjectKey(key: unknown): key is object {
  return typeof key === "object" && key !== null;
}

classpaths.set(Hash, { path: "Hash", permanent: true });
TopLevel.Hash = Hash;
