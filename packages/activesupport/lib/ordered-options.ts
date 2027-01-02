import type { PP } from "@blazetrails/ruby-compat/pp";
import { presence } from "./core-ext/object/blank.js";
import { isPlainObject } from "./hash-utils.js";
import { fetch, Hash } from "@blazetrails/ruby-compat/hash";
import { KeyError } from "@blazetrails/ruby-compat/key-error";
import { rbObjClassname, rbModName, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { rbHash } from "@blazetrails/ruby-compat/rb-hash";

export class OrderedOptions {
  static name = "ActiveSupport::OrderedOptions";

  private readonly data: Map<string, unknown>;

  protected defaultBlock?: (key: string) => unknown;

  constructor(defaultBlock?: (key: string) => unknown) {
    this.data = new Map();
    this.defaultBlock = defaultBlock;
  }

  protected _get(key: string): unknown {
    if (this.data.has(`:${key}`)) return this.data.get(`:${key}`);
    return this.defaultBlock?.(key);
  }

  set(key: string, value: unknown): this {
    this.data.set(`:${rbObjAsString(key)}`, value);
    return this;
  }

  get(key: string): unknown {
    return this._get(rbObjAsString(key));
  }

  /**
   * Mirrors `dig` (ordered_options.rb:45-47), whose `super` is `rb_hash_dig`
   * (`vendor/ruby/v3.3.11/hash.c:4627`): `rb_hash_aref` for the first key — which is
   * `get`, so the default block runs — and `rb_obj_dig`
   * (`vendor/ruby/v3.3.11/object.c:3906`) for the rest. That loop ends on `nil`,
   * indexes a Hash through `rb_hash_aref` and an Array through `rb_ary_at`
   * — whose index goes through `NUM2LONG` (`vendor/ruby/v3.3.11/array.c:1881-1883`),
   * so a String identifier is a TypeError there and not an index —
   * hands the remaining identifiers to an object that answers `dig`, and
   * otherwise raises `no_dig_method`'s TypeError (`object.c:3897-3900`). A
   * Ruby Hash is a plain object or a `Map` in trails, so both take the
   * `rb_hash_aref` arm.
   */
  dig(key: string, ...identifiers: (string | number | symbol)[]): unknown {
    let obj: unknown = this.get(rbObjAsString(key));
    for (let i = 0; i < identifiers.length; i++) {
      const identifier = identifiers[i];
      if (obj == null) return undefined;
      if (obj instanceof Map) {
        obj = obj.get(identifier);
        continue;
      }
      if (Array.isArray(obj)) {
        if (typeof identifier !== "number") {
          throw new TypeError(
            `no implicit conversion of ${rbObjClassname(identifier)} into Integer`,
          );
        }
        obj = obj[identifier < 0 ? obj.length + identifier : identifier];
        continue;
      }
      const proto: unknown = Object.getPrototypeOf(obj);
      if (proto === Object.prototype || proto === null) {
        obj = (obj as Record<string | number | symbol, unknown>)[identifier];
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

  /**
   * `Hash#fetch` (`vendor/ruby/v3.3.11/hash.c:2176`), which `OrderedOptions < Hash`
   * (`ordered_options.rb:32`) inherits: the stored value, else the block's or
   * the default's, else `KeyError`. The default block is not consulted. `[]=`
   * stores `key.to_sym` (`ordered_options.rb:37-43`), so `data` holds each key
   * in its Symbol form and a miss inspects as `:name`.
   */
  fetch(key: string, ...rest: [] | [unknown]): unknown {
    return fetch(this.data, `:${rbObjAsString(key)}`, ...rest);
  }

  respondToMissing(name: string, includePrivate: boolean): boolean {
    return true;
  }

  isExtractableOptions(): boolean {
    return true;
  }

  inspect(): string {
    return `#<${rbModName(this.constructor)} ${this.toString()}>`;
  }

  toString(): string {
    const pairs = [...this.data.entries()].map(([k, v]) => `${k.slice(1)}: ${JSON.stringify(v)}`);
    return `{${pairs.join(", ")}}`;
  }

  isKey(key: string | symbol): boolean {
    if (typeof key === "symbol") return this.data.has(`:${key.description}`);
    return key.startsWith(":") && this.data.has(key);
  }

  key(value: unknown): string | undefined {
    for (const [k, v] of this.data) if (v === value) return k.slice(1);
    return undefined;
  }

  update(otherHash: Record<string, unknown>): this {
    for (const [key, value] of Object.entries(otherHash)) this.set(key, value);
    return this;
  }

  delete(key: string): unknown {
    const value = this.data.get(`:${rbObjAsString(key)}`);
    this.data.delete(`:${rbObjAsString(key)}`);
    return value ?? null;
  }

  clear(): this {
    this.data.clear();
    return this;
  }

  keys(): string[] {
    return [...this.data.keys()].map((k) => k.slice(1));
  }

  values(): unknown[] {
    return [...this.data.values()];
  }

  entries(): [string, unknown][] {
    const out: [string, unknown][] = [];
    this.each((key, value) => out.push([key, value]));
    return out;
  }

  toH(): Record<string, unknown> {
    return Object.fromEntries([...this.data].map(([k, v]) => [k.slice(1), v]));
  }

  /** @noRailsEquivalent PERMANENT */
  toHash(): this {
    return this;
  }

  equals(other: unknown): boolean {
    return rbEqual(this.toH(), other);
  }

  /** @noRailsEquivalent PERMANENT */
  hash(): number {
    return rbHash(OrderedOptions.prototype.toH.call(this));
  }

  each(fn: (key: string, value: unknown) => void): this {
    for (const [k, v] of this.data) fn(k.slice(1), v);
    return this;
  }

  get size(): number {
    return this.data.size;
  }

  get count(): number {
    return this.entries().length;
  }

  dup(): this {
    const copy = new (this.constructor as new (parent?: unknown) => this)(
      (this as unknown as { parent?: unknown }).parent,
    );
    for (const [key, value] of this.data) copy.set(key.slice(1), value);
    if (copy.defaultBlock === undefined) copy.defaultBlock = this.defaultBlock;
    return copy;
  }
}

Object.setPrototypeOf(
  OrderedOptions.prototype,
  new Proxy(Object.create(Object.getPrototypeOf(OrderedOptions.prototype) as object) as object, {
    get(target, method: string | symbol, receiver: OrderedOptions) {
      if (typeof method === "symbol" || method in target || receiver === OrderedOptions.prototype) {
        return Reflect.get(target, method, receiver);
      }
      if (method.endsWith("!")) {
        const nameString = method.slice(0, -1);
        return () => {
          const value = presence(receiver.get(nameString));
          if (value == null) throw new KeyError(`:${nameString} is blank`);
          return value;
        };
      }
      return receiver.get(method);
    },
    set(target, method: string | symbol, value: unknown, receiver: OrderedOptions) {
      if (typeof method === "symbol" || method in target) {
        return Reflect.set(target, method, value, receiver);
      }
      receiver.set(method, value);
      return true;
    },
    has() {
      return true;
    },
  }),
);

export class InheritableOptions extends OrderedOptions {
  static override name = "ActiveSupport::InheritableOptions";

  private readonly parent: OrderedOptions | Record<string, unknown>;

  constructor(parent: OrderedOptions | Record<string, unknown> | null = null) {
    if (parent instanceof OrderedOptions) {
      super((k) => (parent as unknown as { _get(key: string): unknown })._get(k));
      this.parent = parent;
    } else if (parent != null) {
      super((k) => parent[k]);
      this.parent = parent;
    } else {
      super();
      this.parent = {};
    }
  }

  override toH(): Record<string, unknown> {
    return {
      ...(this.parent instanceof OrderedOptions ? this.parent.toH() : this.parent),
      ...super.toH(),
    };
  }

  override equals(other: unknown): boolean {
    return (
      (other instanceof OrderedOptions || other instanceof Hash || isPlainObject(other)) &&
      rbEqual(this.toH(), other instanceof OrderedOptions ? other.toH() : other)
    );
  }

  override inspect(): string {
    return `#<${rbModName(this.constructor)} ${this.toString()}>`;
  }

  override toString(): string {
    const pairs = Object.entries(this.toH()).map(([k, v]) => `${k}: ${JSON.stringify(v)}`);
    return `{${pairs.join(", ")}}`;
  }

  prettyPrint(pp: PP): void | Promise<void> {
    return pp.ppHash(this.toH());
  }

  protected ownKey(key: string | symbol): boolean {
    return super.isKey(key);
  }

  override isKey(key: string | symbol): boolean {
    return super.isKey(key) || this.parentIsKey(key);
  }

  isOverridden(key: string | symbol): boolean {
    return !!(
      this.parent &&
      this.parentIsKey(key) &&
      this.ownKey(typeof key === "symbol" || key.startsWith(":") ? key : `:${key}`)
    );
  }

  inheritableCopy(): InheritableOptions {
    return new (this.constructor as new (parent: OrderedOptions) => InheritableOptions)(this);
  }

  toA(): [string, unknown][] {
    return this.entries();
  }

  override each(fn: (key: string, value: unknown) => void): this {
    for (const [k, v] of Object.entries(this.toH())) fn(k, v);
    return this;
  }

  private parentIsKey(key: string | symbol): boolean {
    if (this.parent instanceof OrderedOptions) return this.parent.isKey(key);
    return typeof key === "symbol"
      ? Object.hasOwn(this.parent, key.description!)
      : key.startsWith(":") && Object.hasOwn(this.parent, key.slice(1));
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => InheritableOptions, null, "ActiveSupport::InheritableOptions"],
  [() => OrderedOptions, null, "ActiveSupport::OrderedOptions"],
]);
