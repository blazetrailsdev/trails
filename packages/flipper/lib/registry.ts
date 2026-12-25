import { Enumerable } from "@blazetrails/ruby-compat/enumerable";
import { eachPair, hashAref, hashAset, hashClear } from "@blazetrails/ruby-compat/hash";
import { include } from "@blazetrails/ruby-compat/include";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";

export class Error extends StandardError {}
export class DuplicateKey extends Error {}

export class KeyNotFound extends Error {
  readonly key: unknown;

  constructor(key: unknown) {
    super(`Key ${rbInspect(key)} not found`);
    this.key = key;
  }
}

export class Registry<V = unknown> {
  static readonly Error: typeof Error = Error;
  static readonly DuplicateKey: typeof DuplicateKey = DuplicateKey;
  static readonly KeyNotFound: typeof KeyNotFound = KeyNotFound;

  /** @internal */
  private _source: Record<string, V>;

  /** @missingRailsCall new — PERMANENT */
  constructor(source: Record<string, V> = {}) {
    this._source = source;
  }

  keys(): string[] {
    return Object.keys(this._source);
  }

  values(): V[] {
    return Object.values(this._source);
  }

  add(key: string, value: V): V {
    const registered = hashAref(this._source, key);
    if (registered != null && registered !== false) {
      throw new DuplicateKey(`${key} is already registered`);
    } else {
      return hashAset(this._source, key, value);
    }
  }

  get(key: string): V | null {
    return hashAref(this._source, key) as V | null;
  }

  isKey(key: string): boolean {
    return Object.hasOwn(this._source, key);
  }

  each(block: (key: string, value: V) => unknown): Record<string, V> {
    return eachPair({ ...this._source }, block);
  }

  clear(): Record<string, V> {
    return hashClear(this._source);
  }
}

export interface Registry<V> {
  map<R>(block: (key: string, value: V) => R): R[];
}
include(Registry, Enumerable);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Registry, null, "Flipper::Registry"],
  [() => DuplicateKey, null, "Flipper::Registry::DuplicateKey"],
  [() => Error, null, "Flipper::Registry::Error"],
  [() => KeyNotFound, null, "Flipper::Registry::KeyNotFound"],
]);
