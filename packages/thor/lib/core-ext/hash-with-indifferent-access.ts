import { Hash, dup, eachPair, fetch, mergeBang, slice } from "@blazetrails/ruby-compat/hash";
import { rtest } from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";

type AnyHash<V> = Record<string, V> | Map<string, V>;

export type ThorOptions<T extends object> = HashWithIndifferentAccess<T[keyof T]> &
  Readonly<T> & {
    readonly [K in keyof T & string as `is${Capitalize<K>}`]: boolean;
  };

export class HashWithIndifferentAccess<V = unknown> extends Hash<string, V> {
  static {
    Object.setPrototypeOf(
      this.prototype,
      new Proxy(Object.create(Hash.prototype) as object, {
        get(target, method, receiver: HashWithIndifferentAccess) {
          if (typeof method === "symbol" || method in target) {
            return Reflect.get(target, method, receiver);
          }
          const predicate = /^is([A-Z])(\w*)$/.exec(method);
          return receiver.methodMissing(
            predicate ? `${predicate[1].toLowerCase()}${predicate[2]}?` : method,
          );
        },
        set(target, method, value, receiver: HashWithIndifferentAccess) {
          if (typeof method === "symbol" || method in target) {
            return Reflect.set(target, method, value, receiver);
          }
          receiver.set(method, value);
          return true;
        },
      }),
    );
  }

  constructor(hash: AnyHash<V> = {}) {
    super();
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- hash may be a Hash, which eachPair dispatches on
    eachPair(hash as Record<string, V>, (key, value) => {
      this.set(this.convertKey(key), value);
    });
  }

  override get(key: string): V | undefined {
    const value = super.get(this.convertKey(key));
    return (value === undefined ? null : value) as V | undefined;
  }

  override set(key: string, value: V): this {
    return super.set(this.convertKey(key), value);
  }

  override delete(key: string): ReturnType<Hash<string, V>["delete"]> {
    return super.delete(this.convertKey(key));
  }

  except(...keys: string[]): this {
    const hash = dup(this) as this;
    keys.forEach((key) => hash.delete(this.convertKey(key)));
    return hash;
  }

  fetch(key: string, ...args: unknown[]): unknown {
    return fetch(this, this.convertKey(key), ...args);
  }

  slice(...keys: string[]): Hash<string, V> {
    return slice(this, ...keys.map((key) => this.convertKey(key)));
  }

  hasKey(key: string): boolean {
    return super.has(this.convertKey(key));
  }

  valuesAt(...indices: string[]): (V | undefined)[] {
    return indices.map((key) => this.get(this.convertKey(key)));
  }

  merge(other: AnyHash<V>): this {
    return (dup(this) as this).mergeBang(other);
  }

  mergeBang(other: AnyHash<V>): this {
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- other may be a Hash, which eachPair dispatches on
    eachPair(other as Record<string, V>, (key, value) => {
      this.set(this.convertKey(key), value);
    });
    return this;
  }

  reverseMerge(other: AnyHash<V>): this {
    return new (this.constructor as new (hash: AnyHash<V>) => this)(other).merge(this);
  }

  reverseMergeBang(otherHash: AnyHash<V>): this {
    return this.replace(this.reverseMerge(otherHash));
  }

  override replace(otherHash: Map<string, V>): this {
    return super.replace(otherHash);
  }

  toHash(): Hash<string, V> {
    return mergeBang(new Hash<string, V>(this.default()), this);
  }

  /** @internal */
  protected convertKey(key: string): string {
    return isSymbol(key) ? symbolToS(key) : key;
  }

  /** @internal */
  protected methodMissing(method: string, ...args: unknown[]): unknown {
    const match = /^(\w+)\?$/.exec(method);
    if (match) {
      if (args.length === 0) {
        return rtest(this.get(match[1]));
      } else {
        return rbEqual(this.get(match[1]), args[0]);
      }
    } else {
      return this.get(method);
    }
  }
}

export const CoreExt = { HashWithIndifferentAccess };

import "../constants.generated.js";
