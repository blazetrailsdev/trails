import { Attribute } from "../attribute.js";
import type { Block, Hash } from "@blazetrails/ruby-compat/hash";
import { each } from "@blazetrails/ruby-compat/array";
import {
  hashAref,
  hashAset,
  block as rbBlock,
  dup,
  eachKey,
  eachValue,
  except,
  fetch,
  hasKey,
  keys as hashKeys,
  transformValues,
} from "@blazetrails/ruby-compat/hash";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { rbDeclareIvar } from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { ValueType } from "../type/value.js";
import { AttributeSet } from "../attribute-set.js";

type RbHash<T> = Record<string, T> | Hash<string, T>;

export class Builder {
  readonly types: RbHash<ValueType>;
  readonly defaultAttributes: RbHash<Attribute>;

  constructor(types: RbHash<ValueType>, defaultAttributes: RbHash<Attribute> = {}) {
    this.types = types;
    this.defaultAttributes = defaultAttributes;
  }

  buildFromDatabase(
    values: Record<string, unknown> = {},
    additionalTypes: Record<string, ValueType> = {},
  ): AttributeSet {
    return new LazyAttributeSet(values, this.types, additionalTypes, this.defaultAttributes);
  }
}

export class LazyAttributeSet extends AttributeSet {
  declare protected _attributes: RbHash<Attribute>;
  private values: RbHash<unknown>;
  private types: RbHash<ValueType>;
  private additionalTypes: RbHash<ValueType>;
  private defaultAttributes: RbHash<Attribute>;
  private castedValues: RbHash<unknown>;
  private materialized: boolean;

  constructor(
    values: RbHash<unknown>,
    types: RbHash<ValueType>,
    additionalTypes: RbHash<ValueType>,
    defaultAttributes: RbHash<Attribute>,
    attributes: RbHash<Attribute> = {},
  ) {
    super(attributes);
    this.values = values;
    this.types = types;
    this.additionalTypes = additionalTypes;
    this.defaultAttributes = defaultAttributes;
    this.castedValues = {};
    this.materialized = false;
  }

  override isKey(name: string): boolean {
    return (
      (hasKey(this.values, name) || hasKey(this.types, name) || hasKey(this._attributes, name)) &&
      this.getAttribute(name).isInitialized()
    );
  }

  override keys(): string[] {
    const keys = new Set([
      ...hashKeys(this.values),
      ...hashKeys(this.types),
      ...hashKeys(this._attributes),
    ]);
    return [...keys].filter((name) => this.getAttribute(name).isInitialized());
  }

  /**
   * @inventedArm if — PERMANENT
   * @inventedArm hasKey — PERMANENT
   * @perf 26% — PERMANENT
   */
  override fetchValue(name: string, block?: (name: string) => unknown): unknown {
    const attr = hashAref(this._attributes, name) as Attribute | null;
    if (attr) {
      return attr.value(block);
    }

    const casted = this.castedValues as Record<string, unknown>;
    const hit = casted[name];
    if (hit !== undefined && Object.hasOwn(casted, name)) {
      return hit;
    }

    let valuePresent: boolean = true;
    let value: unknown = null;
    const values = this.values as Record<string, unknown>;
    if (Object.getPrototypeOf(values) === Object.prototype) {
      value = values[name];
      if (value === undefined || !Object.hasOwn(values, name)) {
        value = null;
        valuePresent = false;
      }
    } else if (hasKey(this.values, name)) {
      value = fetch<unknown>(this.values, name);
    } else {
      valuePresent = false;
    }

    if (valuePresent) {
      const additional = this.additionalTypes as Record<string, ValueType>;
      const types = this.types as Record<string, ValueType>;
      let type: ValueType | undefined;
      if (Object.getPrototypeOf(additional) === Object.prototype) {
        type = Object.hasOwn(additional, name) ? additional[name] : undefined;
        if (
          type === undefined &&
          !Object.hasOwn(additional, name) &&
          Object.getPrototypeOf(types) === Object.prototype &&
          Object.hasOwn(types, name)
        ) {
          type = types[name];
        }
      }
      type ??= fetch<ValueType>(
        this.additionalTypes,
        name,
        hashAref(this.types, name) as ValueType,
      );
      const deserialized = type.deserialize(value);
      if (name !== "__proto__") return (casted[name] = deserialized);
      return hashAset(this.castedValues, name, deserialized);
    } else {
      const attr = this.defaultAttribute(name, valuePresent, value);
      return attr.value(block);
    }
  }

  protected override attributes(): RbHash<Attribute> {
    if (!this.materialized) {
      eachKey(this.values, (key) => this.getAttribute(key));
      eachKey(this.types, (key) => this.getAttribute(key));
      this.materialized = true;
    }
    return this._attributes;
  }

  protected override defaultAttribute(
    name: string,
    valuePresent: boolean = true,
    value: unknown = fetch<unknown>(
      this.values,
      name,
      rbBlock(() => {
        valuePresent = false;
      }),
    ),
  ): Attribute {
    const type = fetch<ValueType>(
      this.additionalTypes,
      name,
      hashAref(this.types, name) as ValueType,
    );

    if (valuePresent) {
      const attr = Attribute.fromDatabase(name, value, type, hashAref(this.castedValues, name));
      hashAset(this._attributes, name, attr);
      return attr;
    } else if (hasKey(this.types, name)) {
      const attr = hashAref(this.defaultAttributes, name) as Attribute | null;
      const built = attr ? attr.dup() : Attribute.uninitialized(name, type);
      hashAset(this._attributes, name, built);
      return built;
    } else {
      return Attribute.null(name);
    }
  }
}

export class LazyAttributeHash {
  declare private _delegateHash: RbHash<Attribute>;
  declare private types: RbHash<ValueType>;
  declare private values: RbHash<unknown>;
  declare private additionalTypes: RbHash<ValueType>;
  declare private defaultAttributes: RbHash<Attribute>;
  declare private materialized: boolean;

  transformValues<T>(fn: (attr: Attribute) => T): RbHash<T> {
    return transformValues(this.materialize(), fn);
  }

  eachValue(fn: (attr: Attribute) => void): void {
    eachValue(this.materialize(), fn);
  }

  fetch(name: string, ...rest: [] | [Attribute | Block<Attribute>]): Attribute {
    return fetch(this.materialize(), name, ...rest);
  }

  except(...names: string[]): RbHash<Attribute> {
    return except(this.materialize(), ...names);
  }

  constructor(
    types: RbHash<ValueType>,
    values: RbHash<unknown>,
    additionalTypes: RbHash<ValueType> = {},
    defaultAttributes: RbHash<Attribute> = {},
    delegateHash: RbHash<Attribute> = {},
  ) {
    this.initialize(types, values, additionalTypes, defaultAttributes, delegateHash);
  }

  isKey(key: string): boolean {
    return hasKey(this._delegateHash, key) || hasKey(this.values, key) || hasKey(this.types, key);
  }

  get(key: string): Attribute | undefined {
    return (hashAref(this.delegateHash(), key) as Attribute | null) ?? this.assignDefaultValue(key);
  }

  set(key: string, value: Attribute): void {
    hashAset(this.delegateHash(), key, value);
  }

  deepDup(): LazyAttributeHash {
    const copy = this.dup();
    copy._delegateHash = transformValues(this.delegateHash(), (attr) => attr.dup());
    return copy;
  }

  private initializeDup(_: LazyAttributeHash): void {
    this._delegateHash = dup(this.delegateHash());
  }

  eachKey(block?: (key: string) => void): string[] {
    const keys = [
      ...new Set([
        ...hashKeys(this.types),
        ...hashKeys(this.values),
        ...hashKeys(this.delegateHash()),
      ]),
    ];
    return each(keys, block);
  }

  equals(other: unknown): boolean {
    if (other instanceof LazyAttributeHash) {
      return rbEqual(this.materialize(), other.materialize());
    } else {
      return rbEqual(this.materialize(), other);
    }
  }

  marshalDump(): [
    RbHash<ValueType>,
    RbHash<unknown>,
    RbHash<ValueType>,
    RbHash<Attribute>,
    RbHash<Attribute>,
  ] {
    return [
      this.types,
      this.values,
      this.additionalTypes,
      this.defaultAttributes,
      this._delegateHash,
    ];
  }

  /** @missingRailsCall initialize — PERMANENT */
  marshalLoad(values: unknown[]): void {
    this.initialize(...(values as Parameters<LazyAttributeHash["initialize"]>));
  }

  /** @internal */
  protected materialize(): RbHash<Attribute> {
    if (!this.materialized) {
      eachKey(this.values, (key) => this.get(key));
      eachKey(this.types, (key) => this.get(key));
      if (!Object.isFrozen(this)) {
        this.materialized = true;
      }
    }
    return this._delegateHash;
  }

  /** @internal */
  delegateHash(): RbHash<Attribute> {
    return this._delegateHash;
  }

  /** @internal */
  assignDefaultValue(name: string): Attribute | undefined {
    const type = fetch<ValueType>(
      this.additionalTypes,
      name,
      hashAref(this.types, name) as ValueType,
    );
    let valuePresent: boolean = true;
    const value = fetch(
      this.values,
      name,
      rbBlock(() => {
        valuePresent = false;
      }),
    );

    if (valuePresent) {
      const attr = Attribute.fromDatabase(name, value, type);
      hashAset(this.delegateHash(), name, attr);
      return attr;
    } else if (hasKey(this.types, name)) {
      const attr = hashAref(this.defaultAttributes, name) as Attribute | null;
      const built = attr ? attr.dup() : Attribute.uninitialized(name, type);
      hashAset(this.delegateHash(), name, built);
      return built;
    }
  }

  private initialize(
    types: RbHash<ValueType>,
    values: RbHash<unknown>,
    additionalTypes: RbHash<ValueType> = {},
    defaultAttributes: RbHash<Attribute> = {},
    delegateHash: RbHash<Attribute> = {},
  ): void {
    this.types = types;
    this.values = values;
    this.additionalTypes = additionalTypes;
    this.materialized = false;
    this._delegateHash = delegateHash;
    this.defaultAttributes = defaultAttributes;
  }

  dup(): LazyAttributeHash {
    return rbObjDup(this);
  }
}

rbDeclareIvar(LazyAttributeHash, "@delegate_hash", "_delegateHash");
