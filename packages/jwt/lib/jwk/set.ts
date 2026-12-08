import { JWK as JWTJWKSeat } from "../namespaces.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import {
  aryDelete,
  rbFArray,
  rejectBang,
  selectBang,
  sort,
  uniqBang,
} from "@blazetrails/ruby-compat/array";
import { Enumerable, toA } from "@blazetrails/ruby-compat/enumerable";
import { type Enumerator, toEnum } from "@blazetrails/ruby-compat/enumerator";
import { include, rbObjDup } from "@blazetrails/ruby-compat/include";
import { isPlainHash, rbModName, rbObjClass } from "@blazetrails/ruby-compat/object";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { UnsupportedKeyType } from "../error.js";
import { JWK } from "../jwk.js";
import { KeyBase } from "./key-base.js";

/* eslint-disable @typescript-eslint/no-unsafe-declaration-merging */
export class Set {
  keys: KeyBase[];

  constructor(jwks: unknown = null, options: object = {}) {
    if (jwks == null) {
      this.keys = [];
    } else if (jwks instanceof Set) {
      this.keys = [...jwks.keys];
    } else if (jwks instanceof KeyBase) {
      this.keys = [jwks];
    } else if (isPlainHash(jwks)) {
      this.keys = this.buildSupportedKeys(Object.hasOwn(jwks, "keys") ? jwks.keys : null, options);
    } else if (Array.isArray(jwks)) {
      this.keys = this.buildSupportedKeys(jwks, options);
    } else {
      throw new ArgumentError("Can only create new JWKS from Hash, Array and JWK");
    }
  }

  initializeCopy(_other: Set): void {
    this.keys = [...this.keys];
  }

  export(options: { includePrivate?: boolean } = {}): { keys: Record<string, unknown>[] } {
    return { keys: this.keys.map((k) => k.export(options)) };
  }

  each(block?: (key: KeyBase) => void): KeyBase[] | Enumerator<KeyBase> {
    if (block === undefined) return toEnum<KeyBase>(this.keys);

    this.keys.forEach((k) => block(k));
    return this.keys;
  }

  size(): number {
    return this.keys.length;
  }

  delete<U = null>(key: KeyBase, block?: (key: KeyBase) => U): KeyBase | U | null {
    return aryDelete(this.keys, key, block ?? (() => null));
  }

  dig(idx: number, ...rest: unknown[]): unknown {
    const obj: unknown = this.keys.at(idx) ?? null;
    if (rest.length === 0 || obj == null) return obj;
    const dig = (obj as { dig?: unknown }).dig;
    if (typeof dig !== "function") {
      throw new TypeError(`${rbModName(rbObjClass(obj))} does not have #dig method`);
    }
    return dig.call(obj, ...rest);
  }

  selectBang(block?: (key: KeyBase) => unknown): this | null | Enumerator<KeyBase> {
    if (block === undefined) return toEnum<KeyBase>(this.keys, "selectBang");

    return selectBang(this.keys, block) ? this : null;
  }

  rejectBang(block?: (key: KeyBase) => unknown): this | null | Enumerator<KeyBase> {
    if (block === undefined) return toEnum<KeyBase>(this.keys, "rejectBang");

    return rejectBang(this.keys, block) ? this : null;
  }

  uniqBang(block?: (key: KeyBase) => unknown): this | null {
    return uniqBang(this.keys, block) ? this : null;
  }

  merge(enum_: Iterable<unknown> | Set): this {
    this.keys = [...this.keys, ...new Set(toA(enum_ as Iterable<unknown>)).keys];
    return this;
  }

  union(enum_: Iterable<unknown> | Set): Set {
    return rbObjDup(this).merge(enum_);
  }

  add(key: unknown): this {
    this.keys.push(JWK.new(key));
    return this;
  }

  equals(other: unknown): boolean {
    return other instanceof Set && rbEqual(sort(this.keys), sort(other.keys));
  }

  eql(other: unknown): boolean {
    return this.equals(other);
  }

  filterBang(block?: (key: KeyBase) => unknown): this | null | Enumerator<KeyBase> {
    return this.selectBang(block);
  }

  length(): number {
    return this.size();
  }

  plus(enum_: Iterable<unknown> | Set): Set {
    return this.union(enum_);
  }

  append(key: unknown): this {
    return this.add(key);
  }

  /** @internal */
  private buildSupportedKeys(keys: unknown, options: object): KeyBase[] {
    const arr: KeyBase[] = [];
    for (const key of rbFArray(keys)) {
      try {
        arr.push(JWK.new(key, null, options));
      } catch (e) {
        if (!(e instanceof UnsupportedKeyType)) throw e;
      }
    }
    return arr;
  }
}

export interface Set {
  find(block: (key: KeyBase) => unknown): KeyBase | null;
  isAny(): boolean;
  toA(): KeyBase[];
}
/* eslint-enable @typescript-eslint/no-unsafe-declaration-merging */

include(Set, Enumerable);

JWTJWKSeat.Set = Set;
