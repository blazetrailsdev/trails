import { classAttribute, include, included, rbHash } from "@blazetrails/activesupport";
import { SerializeCastValue, ValueType } from "@blazetrails/activemodel";
import { DelegateClass } from "@blazetrails/ruby-compat/delegate";
import { rbObjInspect } from "@blazetrails/ruby-compat/object";

export type NormalizesArgs = [
  ...names: string[],
  options: { with: (value: never) => unknown; applyToNil?: boolean },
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
  attributeChangedInPlace(name: string): boolean;
  readAttribute(name: string): unknown;
  writeAttribute(name: string, value: unknown): void;
}

export function normalizeAttribute(this: NormalizationRecord, name: string): void {
  this.writeAttribute(name, this.readAttribute(name));
}

/** @noRailsEquivalent CONVERGEABLE converge-rails-8-1-flip-skips-remainder */
export const ClassMethods = {
  normalizes(this: NormalizationClass, ...args: NormalizesArgs): void {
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

/**
 * @internal
 * @noRailsEquivalent CONVERGEABLE converge-rails-8-1-flip-skips-remainder
 */
export function normalizeChangedInPlaceAttributes(
  this: NormalizationRecord & { normalizeAttribute(name: string): void },
): void {
  for (const name of (this.constructor as unknown as NormalizationClass).normalizedAttributes) {
    if (this.attributeChangedInPlace(name)) this.normalizeAttribute(name);
  }
}

/** @noRailsEquivalent CONVERGEABLE converge-rails-8-1-flip-skips-remainder */
export const Normalization = {
  normalizeAttribute,
  normalizeChangedInPlaceAttributes,

  [included](base: any): void {
    classAttribute.call(base, "normalizedAttributes", { default: new Set<string>() });
    base.beforeValidation((record: { normalizeChangedInPlaceAttributes(): void }) => {
      record.normalizeChangedInPlaceAttributes();
    });
  },
};

/** @noRailsEquivalent CONVERGEABLE converge-rails-8-1-flip-skips-remainder */
export class NormalizedValueType extends DelegateClass(ValueType) {
  /** @noRailsEquivalent CONVERGEABLE converge-rails-8-1-flip-skips-remainder */
  declare static serializeCastValueCompatible: () => boolean;

  /** @noRailsEquivalent CONVERGEABLE converge-rails-8-1-flip-skips-remainder */
  readonly castType: ValueType;
  /** @noRailsEquivalent CONVERGEABLE converge-rails-8-1-flip-skips-remainder */
  readonly normalizer: (value: unknown) => unknown;
  /** @noRailsEquivalent CONVERGEABLE converge-rails-8-1-flip-skips-remainder */
  readonly normalizeNil: boolean;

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

  /** @noRailsEquivalent CONVERGEABLE converge-rails-8-1-flip-skips-remainder */
  equals(other: ValueType): boolean {
    return (
      this.constructor === (other as object)?.constructor &&
      this.normalizeNil === (other as unknown as NormalizedValueType).normalizeNil &&
      this.normalizer === (other as unknown as NormalizedValueType).normalizer &&
      castTypesEqual(this.castType, (other as unknown as NormalizedValueType).castType)
    );
  }

  /** @noRailsEquivalent CONVERGEABLE converge-rails-8-1-flip-skips-remainder */
  declare eql: NormalizedValueType["equals"];

  hash(): number {
    return rbHash([this.constructor, this.castType, this.normalizer, this.normalizeNil]);
  }

  /** @noRailsEquivalent CONVERGEABLE converge-rails-8-1-flip-skips-remainder */
  inspect(): string {
    return rbObjInspect(this);
  }

  private normalize(value: unknown): unknown {
    if ((value === null || value === undefined) && !this.normalizeNil) return value;
    return this.normalizer(value);
  }
}

NormalizedValueType.prototype.eql = NormalizedValueType.prototype.equals;

include(NormalizedValueType, SerializeCastValue);

function castTypesEqual(a: ValueType, b: ValueType): boolean {
  const equals = (a as { equals?(other: ValueType): boolean }).equals;
  return equals ? equals.call(a, b) : a === b;
}
