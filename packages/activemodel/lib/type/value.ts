import { type Included, include } from "@blazetrails/ruby-compat/include";
import { rbDeclareIvar, rbInspect as inspect } from "@blazetrails/ruby-compat/object";
import { isPlainObject } from "@blazetrails/activesupport";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { rbHash } from "@blazetrails/ruby-compat/rb-hash";
import { NoMethodError } from "../attribute-assignment.js";
import { SerializeCastValue } from "./serialize-cast-value.js";

export interface ValueType<T = unknown> extends Included<typeof SerializeCastValue> {
  serializeCastValue(value: T | null): unknown;
}

export class ValueType<T = unknown> {
  declare static serializeCastValueCompatible: () => boolean;

  private _precision: number | null;
  private _scale: number | null;
  private __limit: number | null;

  get precision(): number | null {
    return this._precision;
  }

  get scale(): number | null {
    return this._scale;
  }

  get limit(): number | null {
    return this.__limit;
  }

  /** @inlinedFrom ActiveModel::Type::SerializeCastValue#initialize rails/v8.1.4.1/activemodel/lib/active_model/type/serialize_cast_value.rb:41-44 */
  constructor(
    kwargs: {
      precision?: number | null;
      limit?: number | null;
      scale?: number | null;
    } = {},
  ) {
    const { precision = null, limit = null, scale = null } = kwargs;
    (this.constructor as typeof ValueType).serializeCastValueCompatible();
    this._precision = precision;
    this._scale = scale;
    this.__limit = limit;
  }

  isSerializable(value: unknown, _block?: (castValue: unknown) => void): boolean {
    return true;
  }

  type(): string | undefined {
    return undefined;
  }

  deserialize(value: unknown): T | null {
    return this.cast(value);
  }

  cast(value: unknown): T | null {
    if (value === null || value === undefined) return null;
    return this.castValue(value);
  }

  serialize(value: unknown): unknown {
    return value;
  }

  typeCastForSchema(value: unknown): unknown {
    if (typeof value === "bigint") return `${value}n`;
    if (value == null || typeof value === "string") return JSON.stringify(value ?? null);
    if (value instanceof Uint8Array) {
      const isText = value.every((byte) => byte >= 0x20 && byte < 0x7f);
      if (isText) return JSON.stringify(String.fromCharCode(...value));
      return `new Uint8Array([${value.join(", ")}])`;
    }
    if (Array.isArray(value)) {
      return `[${value.map((item) => this.typeCastForSchema(item)).join(", ")}]`;
    }
    if (isPlainObject(value)) {
      const pairs = Object.entries(value).map(([key, item]) => {
        const name = key === "__proto__" ? '["__proto__"]' : JSON.stringify(key);
        return `${name}: ${this.typeCastForSchema(item)}`;
      });
      return `{${pairs.join(", ")}}`;
    }
    return inspect(value);
  }

  isBinary(): boolean {
    return false;
  }

  isChanged(oldValue: unknown, newValue: unknown, _newValueBeforeTypeCast?: unknown): boolean {
    return !rbEqual(oldValue, newValue);
  }

  isChangedInPlace(_rawOldValue: unknown, _newValue: unknown): boolean | undefined {
    return false;
  }

  isValueConstructedByMassAssignment(_value: unknown): boolean {
    return false;
  }

  isForceEquality(_value: unknown): boolean {
    return false;
  }

  map(value: T | null, _block: (value: unknown) => unknown): T | null {
    return value;
  }

  equals(other: ValueType): boolean {
    return (
      this.constructor === other.constructor &&
      this.precision === other.precision &&
      this.scale === other.scale &&
      this.limit === other.limit
    );
  }

  declare eql: ValueType["equals"];

  hash(): number {
    return rbHash([this.constructor, this.precision, this.scale, this.limit]);
  }

  assertValidValue(_: unknown): void {}

  isSerialized(): boolean {
    return false;
  }

  isMutable(): boolean {
    return true;
  }

  asJson(): never {
    throw new NoMethodError();
  }

  /** @internal */
  protected castValue(value: unknown): T | null {
    return value as T | null;
  }
}

include(ValueType, SerializeCastValue);

rbDeclareIvar(ValueType, "@precision", "_precision");
rbDeclareIvar(ValueType, "@scale", "_scale");
rbDeclareIvar(ValueType, "@limit", "__limit");

ValueType.prototype.eql = ValueType.prototype.equals;
