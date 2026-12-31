import { deepSymbolizeKeysBang, isPlainObject, symbolizeKeysBang, toQuery } from "./hash-utils.js";
import { nestedUnderIndifferentAccess } from "./core-ext/hash/indifferent-access.js";
import { DeepMergeable } from "./deep-mergeable.js";
import { ActiveSupport } from "./namespaces.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { toEnum, type Enumerator } from "@blazetrails/ruby-compat/enumerator";
import {
  type Block,
  block as rbBlock,
  type DefaultProc,
  Hash,
  eachPair,
  transformValuesBang,
} from "@blazetrails/ruby-compat/hash";
import { include } from "@blazetrails/ruby-compat/include";
import { rbObjAsString, rbObjClassname, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { TypeError } from "@blazetrails/ruby-compat/type-error";

type AnyObject = Record<string, unknown>;

const NOT_GIVEN: AnyObject = {};
type BlockFn<V> = (key: string, oldValue: V, newValue: V) => V;

type DefaultBlock<V> = (key: string) => V;

type ToHash = { toHash(): AnyObject | Hash<unknown, unknown> };

export class HashWithIndifferentAccess<V = unknown> extends Hash<string, V> {
  constructor(constructor?: AnyObject | Hash<string, V> | DefaultProc<string, V> | NoInfer<V>) {
    super();
    if (constructor == null) {
    } else if (
      isPlainObject(constructor) ||
      constructor instanceof Hash ||
      rbObjRespondTo(constructor, "toHash")
    ) {
      this.update(constructor as AnyObject);

      const hash =
        isPlainObject(constructor) || constructor instanceof Hash
          ? constructor
          : (constructor as typeof constructor & ToHash).toHash();
      if (hash instanceof Hash) {
        if (hash.default() != null) this.setDefault(hash.default() as V);
        if (hash.defaultProc()) this.setDefaultProc(hash.defaultProc() as DefaultProc<string, V>);
      }
    } else if (typeof constructor === "function") {
      this.setDefaultProc(constructor);
    } else {
      this.setDefault(constructor);
    }
  }

  static get<V = unknown>(...args: unknown[]): HashWithIndifferentAccess<V> {
    let hash: AnyObject | Hash<unknown, unknown>;
    if (args.length === 1 && (isPlainObject(args[0]) || args[0] instanceof Hash)) {
      hash = args[0] as AnyObject | Hash<unknown, unknown>;
    } else if (args.length === 1 && Array.isArray(args[0])) {
      hash = new Hash<unknown, unknown>();
      for (const [i, pair] of (args[0] as unknown[][]).entries()) {
        if (!Array.isArray(pair)) {
          throw new ArgumentError(
            `wrong element type ${rbObjClassname(pair)} at ${i} (expected array)`,
          );
        }
        if (pair.length < 1 || pair.length > 2) {
          throw new ArgumentError(`invalid number of elements (${pair.length} for 1..2)`);
        }
        hash.set(pair[0], pair[1] ?? null);
      }
    } else {
      if (args.length % 2 !== 0) throw new ArgumentError("odd number of arguments for Hash");
      hash = new Hash<unknown, unknown>();
      for (let i = 0; i < args.length; i += 2) hash.set(args[i], args[i + 1]);
    }
    return new this<V>().mergeBang(hash as AnyObject);
  }

  isExtractableOptions(): boolean {
    return true;
  }

  override get(key: string | symbol): V | undefined {
    return super.get(this.convertKey(key));
  }

  override default(...key: [] | [string | symbol]): V | undefined {
    if (key.length === 0) {
      return super.default();
    } else {
      return super.default(this.convertKey(key[0]));
    }
  }

  override set(key: string | symbol, value: V): this {
    return this.regularWriter(
      this.convertKey(key),
      this.convertValue(value, { conversion: "assignment" }),
    );
  }

  store(
    key: string | symbol,
    value: V,
    { convertValue = true }: { convertValue?: boolean } = {},
  ): this {
    if (convertValue) value = this.convertValue(value, { conversion: "assignment" });
    return this.regularWriter(this.convertKey(key), value);
  }

  regularWriter(key: string, value: V): this {
    super.set(key, value);
    return this;
  }

  regularUpdate(otherHashes: HashWithIndifferentAccess<V>, block?: BlockFn<V>): this {
    for (const [k, v] of otherHashes.entries()) {
      super.set(k, block && super.has(k) ? block(k, super.get(k)!, v) : v);
    }
    return this;
  }

  override delete(
    key: string | symbol,
    block?: (key: string) => V,
  ): ReturnType<Hash<string, V>["delete"]> {
    return super.delete(this.convertKey(key), block);
  }

  isKey(key: string | symbol): boolean {
    return this.has(key);
  }

  override has(key: string | symbol): boolean {
    return super.has(this.convertKey(key));
  }

  override isInclude(key: string | symbol): boolean {
    return this.isKey(key);
  }

  hasKey(key: string | symbol): boolean {
    return this.isKey(key);
  }

  override isMember(key: string | symbol): boolean {
    return this.isKey(key);
  }

  fetch(key: string | symbol, ...extras: [] | [V | Block<V>]): V;
  fetch<T>(key: string | symbol, defaultValue: T): V | T;
  fetch(key: string | symbol, ...extras: [] | [V | Block<V>]): V {
    return super.fetch(this.convertKey(key), ...extras) as V;
  }

  valuesAt(...keys: (string | symbol)[]): (V | undefined)[] {
    return keys.map((key) => super.get(this.convertKey(key)));
  }

  fetchValues(...args: (string | symbol | DefaultBlock<V>)[]): V[] {
    const indices = [...args];
    const block =
      typeof indices[indices.length - 1] === "function"
        ? (indices.pop() as DefaultBlock<V>)
        : undefined;
    return (indices as string[]).map((key) =>
      block ? this.fetch(key, rbBlock(block)) : this.fetch(key),
    );
  }

  merge(
    ...hashes: (AnyObject | HashWithIndifferentAccess<V> | BlockFn<V>)[]
  ): HashWithIndifferentAccess<V> {
    return this.dup().update(...hashes);
  }

  update(...args: (AnyObject | HashWithIndifferentAccess<V> | BlockFn<V>)[]): this {
    const rest = [...args];
    const block =
      typeof rest[rest.length - 1] === "function" ? (rest.pop() as BlockFn<V>) : undefined;
    const otherHashes = rest as (AnyObject | HashWithIndifferentAccess<V>)[];
    if (otherHashes.length === 1) {
      this.updateWithSingleArgument(otherHashes[0], block);
    } else {
      for (const otherHash of otherHashes) {
        this.updateWithSingleArgument(otherHash, block);
      }
    }
    return this;
  }

  mergeBang(...args: (AnyObject | HashWithIndifferentAccess<V> | BlockFn<V>)[]): this {
    return this.update(...args);
  }

  /** @missingRailsArgs each_pair — PERMANENT */
  private updateWithSingleArgument(
    otherHash: AnyObject | HashWithIndifferentAccess<V>,
    block?: BlockFn<V>,
  ): void {
    if (otherHash instanceof HashWithIndifferentAccess) {
      this.regularUpdate(otherHash, block);
    } else {
      const hash =
        isPlainObject(otherHash) || (otherHash as unknown) instanceof Hash
          ? otherHash
          : (otherHash as unknown as ToHash).toHash();
      const eachPairBlock = (key: string, value: V) => {
        if (block && this.isKey(key)) {
          value = block(this.convertKey(key), this.get(key)!, value);
        }
        this.regularWriter(this.convertKey(key), this.convertValue(value));
      };
      if (hash instanceof Map) {
        for (const [key, value] of hash) eachPairBlock(key as string, value as V);
      } else {
        // eslint-disable-next-line blazetrails/ruby-compat-native-required -- hash may answer each itself, which eachPair dispatches on
        eachPair(hash as Record<string, V>, eachPairBlock);
      }
    }
  }

  dup(): HashWithIndifferentAccess<V> {
    return this.copyDefaults(new (this.constructor as typeof HashWithIndifferentAccess<V>)(this));
  }

  reverseMerge(otherHash: AnyObject | HashWithIndifferentAccess<V>): HashWithIndifferentAccess<V> {
    return this.cast(otherHash).merge(this);
  }

  withDefaults(otherHash: AnyObject | HashWithIndifferentAccess<V>): HashWithIndifferentAccess<V> {
    return this.reverseMerge(otherHash);
  }

  reverseMergeBang(otherHash: AnyObject | HashWithIndifferentAccess<V>): this {
    return this.replace(this.reverseMerge(this.cast(otherHash)));
  }

  withDefaultsBang(otherHash: AnyObject | HashWithIndifferentAccess<V>): this {
    return this.reverseMergeBang(otherHash);
  }

  override replace(otherHash: AnyObject | HashWithIndifferentAccess<V>): this {
    return super.replace(this.cast(otherHash));
  }

  deepMerge(
    other: AnyObject | HashWithIndifferentAccess<V>,
    block?: BlockFn<V>,
  ): HashWithIndifferentAccess<V> {
    return this.dup().deepMergeBang(other, block);
  }

  deepMergeBang(other: AnyObject | HashWithIndifferentAccess<V>, block?: BlockFn<V>): this {
    return this.mergeBang(other, (key: string, thisVal: V, otherVal: V) => {
      if (
        thisVal instanceof HashWithIndifferentAccess &&
        this.isDeepMerge.call(thisVal, otherVal)
      ) {
        return thisVal.deepMerge(otherVal as AnyObject, block) as V;
      } else if (block) {
        return block(key, thisVal, otherVal);
      } else {
        return otherVal;
      }
    });
  }

  isDeepMerge(other: unknown): boolean {
    return isPlainObject(other) || other instanceof Hash;
  }

  slice(...keys: (string | symbol)[]): HashWithIndifferentAccess<V> {
    keys = keys.map((key) => this.convertKey(key));
    return new HashWithIndifferentAccess<V>(super.slice(...(keys as string[])));
  }

  sliceBang(...keys: (string | symbol)[]): HashWithIndifferentAccess<V> {
    keys = keys.map((key) => this.convertKey(key));
    const omit = this.slice(...[...this.keys()].filter((key) => !keys.includes(key)));
    const hash = this.slice(...keys);
    hash.setDefault(this.default());
    if (this.defaultProc()) hash.setDefaultProc(this.defaultProc());
    this.replace(hash);
    return omit;
  }

  except(...keys: (string | symbol)[]): HashWithIndifferentAccess<V> {
    return this.dup().exceptBang(...keys);
  }

  exceptBang(...keys: (string | symbol)[]): HashWithIndifferentAccess<V> {
    keys.forEach((key) => this.delete(key));
    return this;
  }

  without(...keys: (string | symbol)[]): HashWithIndifferentAccess<V> {
    return this.except(...keys);
  }

  select(): Enumerator;
  select(...args: [(key: string, value: V) => boolean]): HashWithIndifferentAccess<V>;
  select(
    ...args: [] | [(key: string, value: V) => boolean]
  ): HashWithIndifferentAccess<V> | Enumerator {
    const block = args[args.length - 1];
    if (!block) return toEnum(this, "select");
    const hash = this.dup();
    hash.selectBang(block);
    return hash;
  }

  filter(): Enumerator;
  filter(...args: [(key: string, value: V) => boolean]): HashWithIndifferentAccess<V>;
  filter(
    ...args: [] | [(key: string, value: V) => boolean]
  ): HashWithIndifferentAccess<V> | Enumerator {
    return this.select(...(args as [(key: string, value: V) => boolean]));
  }

  selectBang(block: (key: string, value: V) => boolean): this | null {
    let changed = false;
    for (const [k, v] of [...this]) {
      if (!block(k, v)) {
        super.delete(k);
        changed = true;
      }
    }
    return changed ? this : null;
  }

  reject(): Enumerator;
  reject(...args: [(key: string, value: V) => boolean]): HashWithIndifferentAccess<V>;
  reject(
    ...args: [] | [(key: string, value: V) => boolean]
  ): HashWithIndifferentAccess<V> | Enumerator {
    const block = args[args.length - 1];
    if (!block) return toEnum(this, "reject");
    const hash = this.dup();
    hash.rejectBang(block);
    return hash;
  }

  rejectBang(block: (key: string, value: V) => boolean): this | null {
    return this.selectBang((k, v) => !block(k, v));
  }

  transformKeys(): Enumerator;
  transformKeys(block: (key: string) => string | symbol): HashWithIndifferentAccess<V>;
  transformKeys(
    hash: AnyObject | null,
    block?: (key: string) => string | symbol,
  ): HashWithIndifferentAccess<V>;
  transformKeys(
    hash?: AnyObject | null | ((key: string) => string | symbol),
    block?: (key: string) => string | symbol,
  ): HashWithIndifferentAccess<V> | Enumerator {
    if (arguments.length === 0) hash = NOT_GIVEN;
    if (typeof hash === "function") {
      block = hash;
      hash = NOT_GIVEN;
    }
    const klass = this.constructor as typeof HashWithIndifferentAccess<V>;
    if (NOT_GIVEN === hash) {
      if (block) {
        return new klass(super.transformKeys(block));
      } else {
        return toEnum(this, "transformKeys");
      }
    } else {
      return new klass(super.transformKeys(hash as AnyObject, block as (key: string) => string));
    }
  }

  transformKeysBang(): Enumerator;
  transformKeysBang(block: (key: string) => string | symbol): this;
  transformKeysBang(hash: AnyObject | null, block?: (key: string) => string | symbol): this;
  transformKeysBang(
    hash?: AnyObject | null | ((key: string) => string | symbol),
    block?: (key: string) => string | symbol,
  ): this | Enumerator {
    if (arguments.length === 0) hash = NOT_GIVEN;
    if (typeof hash === "function") {
      block = hash;
      hash = NOT_GIVEN;
    }
    if (NOT_GIVEN === hash) {
      if (block) {
        return this.replace(this.copyDefaults(this.transformKeys(block)));
      } else {
        return toEnum(this, "transformKeysBang");
      }
    } else {
      return this.replace(this.copyDefaults(this.transformKeys(hash as AnyObject | null, block)));
    }
  }

  transformValues<W = V>(block: (value: V) => W): HashWithIndifferentAccess<W> {
    return this.dup().transformValuesBang(block);
  }

  transformValuesBang(block: (value: V) => V): this;
  transformValuesBang<W>(block: (value: V) => W): HashWithIndifferentAccess<W>;
  transformValuesBang(block: (value: V) => unknown): unknown {
    for (const [k, v] of [...this]) super.set(k, block(v) as V);
    return this;
  }

  compact(): HashWithIndifferentAccess<NonNullable<V>> {
    const hash = this.dup();
    hash.compactBang();
    return hash as HashWithIndifferentAccess<NonNullable<V>>;
  }

  compactBang(): this | null {
    return this.rejectBang((_k, v) => v == null);
  }

  extractBang(...keys: (string | symbol)[]): HashWithIndifferentAccess<V> {
    const result = new (this.constructor as typeof HashWithIndifferentAccess<V>)();
    for (const key of keys) if (this.hasKey(key)) result.set(key, this.delete(key));
    return result;
  }

  deepTransformKeys(block: (key: string) => string | symbol): HashWithIndifferentAccess<V> {
    return this._deepTransformKeysInObject(this, block) as HashWithIndifferentAccess<V>;
  }

  deepTransformKeysBang(block: (key: string) => string | symbol): this {
    return this._deepTransformKeysInObjectBang(this, block) as this;
  }

  deepStringifyKeys(): HashWithIndifferentAccess<V> {
    return this.deepTransformKeys(rbObjAsString);
  }

  deepStringifyKeysBang(): this {
    return this.deepTransformKeysBang(rbObjAsString);
  }

  any(fn?: (pair: [string, V]) => boolean): boolean {
    if (!fn) return this.size > 0;
    for (const pair of this) {
      if (fn(pair)) return true;
    }
    return false;
  }

  all(fn?: (pair: [string, V]) => boolean): boolean {
    if (!fn) return true;
    for (const pair of this) {
      if (!fn(pair)) return false;
    }
    return true;
  }

  none(fn?: (pair: [string, V]) => boolean): boolean {
    if (!fn) return this.size === 0;
    return !this.any(fn);
  }

  count(fn?: (pair: [string, V]) => boolean): number {
    if (!fn) return this.size;
    let n = 0;
    for (const pair of this) {
      if (fn(pair)) n++;
    }
    return n;
  }

  find(fn: (pair: [string, V]) => boolean): [string, V] | undefined {
    for (const pair of this) {
      if (fn(pair)) return pair;
    }
    return undefined;
  }

  each(fn: (pair: [string, V]) => void): this {
    for (const pair of this) {
      fn(pair);
    }
    return this;
  }

  map<T>(fn: (pair: [string, V]) => T): T[] {
    const result: T[] = [];
    for (const pair of this) {
      result.push(fn(pair));
    }
    return result;
  }

  override assoc(key: string | symbol): [string, V] | null {
    return super.assoc(this.convertKey(key));
  }

  invert(): HashWithIndifferentAccess<string> {
    const result = new HashWithIndifferentAccess<string>();
    for (const [k, v] of this) {
      result.set(String(v), k);
    }
    return result;
  }

  /**
   * Mirrors `dig` (hash_with_indifferent_access.rb:208-211) — the first key is
   * converted, then `super` is `rb_hash_dig` (`vendor/ruby/v3.3.11/hash.c:4627`),
   * whose `rb_hash_aref` yields to the default_proc on a miss the way `[]`
   * does, and whose remaining keys go to `rb_obj_dig`
   * (`vendor/ruby/v3.3.11/object.c:3906`): `nil` ends the walk, an Array is indexed
   * through `rb_ary_at` — whose index goes through `NUM2LONG`
   * (`vendor/ruby/v3.3.11/array.c:1881-1883`), so a String identifier is a TypeError
   * there and not an index — an object that answers `dig` is handed the rest, and
   * anything else is `no_dig_method`'s TypeError (`object.c:3897-3900`).
   */
  dig(key: string | symbol, ...identifiers: (string | number | symbol)[]): unknown {
    if (arguments.length === 0) {
      throw new ArgumentError("wrong number of arguments (given 0, expected 1+)");
    }
    let obj: unknown = this.get(key);
    for (let i = 0; i < identifiers.length; i++) {
      const identifier = identifiers[i];
      if (obj == null) return undefined;
      if (Array.isArray(obj)) {
        if (typeof identifier !== "number") {
          throw new TypeError(
            `no implicit conversion of ${rbObjClassname(identifier)} into Integer`,
          );
        }
        obj = obj[identifier < 0 ? obj.length + identifier : identifier];
        continue;
      }
      const dig = (obj as { dig?: unknown }).dig;
      if (typeof dig === "function") {
        return (dig as (...args: (string | number | symbol)[]) => unknown).apply(
          obj,
          identifiers.slice(i),
        );
      }

      throw new TypeError(`${rbObjClassname(obj)} does not have #dig method`);
    }
    return obj;
  }

  toQuery(namespace: string | null = null): string {
    return toQuery(this, namespace ?? undefined);
  }

  toParam(namespace: string | null = null): string {
    return this.toQuery(namespace);
  }

  withIndifferentAccess(): HashWithIndifferentAccess<V> {
    return this.dup();
  }

  stringifyKeys(): HashWithIndifferentAccess<V> {
    return this.transformKeys(rbObjAsString);
  }

  stringifyKeysBang(): this {
    return this.transformKeysBang(rbObjAsString);
  }

  symbolizeKeys(): Hash<string, unknown> | AnyObject {
    return symbolizeKeysBang(this.toHash() as AnyObject);
  }

  toOptions(): Hash<string, unknown> | AnyObject {
    return this.symbolizeKeys();
  }

  deepSymbolizeKeys(): Hash<string, unknown> | AnyObject {
    return deepSymbolizeKeysBang(this.toHash() as AnyObject);
  }

  toOptionsBang(): this {
    return this;
  }

  nestedUnderIndifferentAccess(): this {
    return this;
  }

  /** @inventedArm if — PERMANENT */
  toHash(): Hash<string, unknown> | AnyObject {
    const copy = this.toH() as Hash<string, unknown> | AnyObject;
    transformValuesBang(copy, (v) => this.convertValueToHash(v as V));
    return copy instanceof Hash ? this.copyDefaults(copy) : copy;
  }

  toProc(): (key: string | symbol) => V | undefined {
    return (key: string | symbol) => this.get(key);
  }

  private _deepTransformKeysInObject(
    object: unknown,
    block: (key: string) => string | symbol,
  ): unknown {
    if (object instanceof Hash) {
      const result = new (this.constructor as typeof HashWithIndifferentAccess<unknown>)();
      for (const [key, value] of object) {
        result.set(block(key as string), this._deepTransformKeysInObject(value, block));
      }
      return result;
    } else if (Array.isArray(object)) {
      return object.map((e) => this._deepTransformKeysInObject(e, block));
    } else {
      return object;
    }
  }

  private _deepTransformKeysInObjectBang(
    object: unknown,
    block: (key: string) => string | symbol,
  ): unknown {
    if (object instanceof Hash) {
      for (const key of [...object.keys()]) {
        const value = object.get(key);
        object.delete(key);
        object.set(block(key as string), this._deepTransformKeysInObjectBang(value, block));
      }
      return object;
    } else if (Array.isArray(object)) {
      object.forEach((e, i) => (object[i] = this._deepTransformKeysInObjectBang(e, block)));
      return object;
    } else {
      return object;
    }
  }

  private cast(other: AnyObject | HashWithIndifferentAccess<V>): HashWithIndifferentAccess<V> {
    const klass = this.constructor as typeof HashWithIndifferentAccess<V>;
    return other instanceof klass ? other : new klass(other);
  }

  private convertKey(key: unknown): string {
    return typeof key === "symbol" ? key.description! : (key as string);
  }

  private convertValue(value: V, { conversion = null }: { conversion?: string | null } = {}): V {
    if (value instanceof Hash && rbObjRespondTo(value, "nestedUnderIndifferentAccess")) {
      return (
        value as unknown as { nestedUnderIndifferentAccess(): V }
      ).nestedUnderIndifferentAccess();
    } else if (value instanceof Hash) {
      return new HashWithIndifferentAccess(value) as V;
    } else if (isPlainObject(value)) {
      return nestedUnderIndifferentAccess(value) as V;
    } else if (Array.isArray(value)) {
      let array = value as unknown[];
      if (conversion !== "assignment" || Object.isFrozen(array)) {
        array = [...array];
      }
      for (let i = 0; i < array.length; i++) {
        array[i] = this.convertValue(array[i] as V, { conversion });
      }
      return array as V;
    } else {
      return value;
    }
  }

  private copyDefaults<T extends Hash<string, V> | Hash<string, unknown>>(target: T): T {
    const seat = target as Hash<string, V>;
    if (this.defaultProc()) {
      seat.setDefaultProc(this.defaultProc());
    } else {
      seat.setDefault(this.default());
    }
    return target;
  }

  private convertValueToHash(value: V): unknown {
    if (value instanceof HashWithIndifferentAccess) {
      return value.toHash();
    } else if (Array.isArray(value)) {
      return (value as unknown[]).map((e) => this.convertValueToHash(e as V));
    } else {
      return value;
    }
  }
}

include(HashWithIndifferentAccess, DeepMergeable);
ActiveSupport.HashWithIndifferentAccess = HashWithIndifferentAccess;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => HashWithIndifferentAccess, null, "ActiveSupport::HashWithIndifferentAccess"],
]);
