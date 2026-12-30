import { Concern, classAttribute, extend, include, rbHash } from "@blazetrails/activesupport";
import { DelegateClass } from "@blazetrails/ruby-compat/delegate";
import { rbFSend, rbObjInspect, rbObjInstanceVariables } from "@blazetrails/ruby-compat/object";
import type { AttributeSet } from "../attribute-set.js";
import type { Attribute } from "../attribute.js";
import { Dirty } from "../dirty.js";
import { SerializeCastValue } from "../type/serialize-cast-value.js";
import { ValueType } from "../type/value.js";
import { Callbacks } from "../validations/callbacks.js";

type Normalizer<V> = { call(value: V): unknown }["call"];
type AttributeValue<T, K> = K extends keyof T ? T[K] : unknown;
type PresentValue<V> = unknown extends V ? unknown : NonNullable<V>;

export type NormalizesArgs<T = unknown, K extends string = string, N extends boolean = false> = [
  ...names: K[],
  options: {
    with: Normalizer<
      true extends N ? AttributeValue<T, K> | null : PresentValue<AttributeValue<T, K>>
    >;
    applyToNil?: N;
  },
];

/** @internal */
interface NormalizationClass {
  normalizedAttributes: Set<string>;
  decorateAttributes(
    names: string[],
    decorator: (name: string, castType: ValueType) => ValueType,
  ): void;
  typeForAttribute(name: string): ValueType;
}

/** @internal */
interface NormalizationRecord {
  constructor: unknown;
  /** @internal */
  _attributes: AttributeSet;
  normalizeAttribute(name: string): void;
}

export class NormalizedValueType extends DelegateClass(ValueType) {
  readonly castType: ValueType;
  readonly normalizer: (value: unknown) => unknown;
  readonly normalizeNil: boolean;

  get isNormalizeNil(): boolean {
    return this.normalizeNil;
  }

  constructor({
    castType,
    normalizer,
    normalizeNil,
  }: {
    castType: ValueType;
    normalizer: (value: unknown) => unknown;
    normalizeNil: boolean;
  }) {
    super(castType);
    this.castType = castType;
    this.normalizer = normalizer;
    this.normalizeNil = normalizeNil;
  }

  override cast(value: unknown): unknown {
    return this.normalize(super.cast(value));
  }

  override serialize(value: unknown): unknown {
    return this.serializeCastValue(this.cast(value));
  }

  override serializeCastValue(value: unknown): unknown {
    return SerializeCastValue.serialize(this.castType, value);
  }

  hash(): number {
    return rbHash([this.constructor, this.castType, this.normalizer, this.isNormalizeNil]);
  }

  declare eql: NormalizedValueType["equals"];

  /** @internal */
  protected instanceVariablesToInspect(): string[] {
    return rbObjInstanceVariables(this);
  }

  /** @internal */
  private normalize(value: unknown): unknown {
    if (!((value === null || value === undefined) && !this.isNormalizeNil)) {
      return this.normalizer(value);
    }
    return null;
  }

  equals(other: unknown): boolean {
    return (
      this.constructor === (other as object | null)?.constructor &&
      this.isNormalizeNil === (other as NormalizedValueType).isNormalizeNil &&
      this.normalizer === (other as NormalizedValueType).normalizer &&
      this.castType.equals((other as NormalizedValueType).castType)
    );
  }

  inspect(): string {
    return rbObjInspect(this);
  }
}

NormalizedValueType.prototype.eql = NormalizedValueType.prototype.equals;

include(NormalizedValueType, SerializeCastValue);

export const ClassMethods = {
  normalizes<T, K extends string, N extends boolean = false>(
    this: NormalizationClass & { prototype: T },
    ...args: NormalizesArgs<T, K, N>
  ): void {
    const options = args[args.length - 1] as {
      with: (value: unknown) => unknown;
      applyToNil?: boolean;
    };
    const names = args.slice(0, -1) as string[];
    const applyToNil = options.applyToNil ?? false;

    this.decorateAttributes(
      names,
      (name: string, castType: ValueType) =>
        new NormalizedValueType({
          castType,
          normalizer: options.with,
          normalizeNil: applyToNil,
        }),
    );

    this.normalizedAttributes = new Set([...this.normalizedAttributes, ...names]);
  },

  normalizeValueFor(this: NormalizationClass, name: string, value: unknown): unknown {
    return this.typeForAttribute(name).cast(value);
  },
};

type NormalizationHost = (new (...args: never[]) => unknown) & {
  prototype: object;
  beforeValidation(fn: (record: NormalizationRecord) => void): void;
};

export const Normalization = {
  ClassMethods,
  NormalizedValueType,

  normalizeAttribute(this: NormalizationRecord, name: string): void {
    rbFSend(this, `${name}=`, rbFSend(this, name));
  },

  /** @internal */
  normalizeChangedInPlaceAttributes(this: NormalizationRecord): void {
    for (const name of (this.constructor as NormalizationClass).normalizedAttributes) {
      const attribute = this._attributes.getAttribute(name);
      if (Normalization.isNormalizedAttributeChangedInPlace.call(this, attribute)) {
        this.normalizeAttribute(name);
      }
    }
  },

  /** @internal */
  isNormalizedAttributeChangedInPlace(this: NormalizationRecord, attribute: Attribute): boolean {
    return (
      !!attribute.changedInPlace() &&
      attribute.value() !== attribute.typeCast(attribute.valueBeforeTypeCast)
    );
  },
};
extend(Normalization, Concern).included(null, function (this: NormalizationHost) {
  include(this, Dirty);
  include(this, Callbacks);

  classAttribute.call(this, "normalizedAttributes", { default: new Set<string>() });

  this.beforeValidation((record) => Normalization.normalizeChangedInPlaceAttributes.call(record));
});
