import { Scheme } from "./scheme.js";
import { Configuration } from "./errors.js";
import { type ValueType } from "@blazetrails/activemodel";
import {
  classAttribute,
  extractOptionsBang,
  included,
  kernelArray as Array,
  wrap,
} from "@blazetrails/activesupport";
import { filterMap } from "@blazetrails/ruby-compat/enumerable";
import { include, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { EncryptedAttributeType } from "./encrypted-attribute-type.js";
import { Encryption } from "../encryption.js";
import type { EncryptsOptions } from "../encryption.js";
import type { AbstractModel, Base } from "../base.js";

/**
 * Mirrors Rails' EncryptableRecord#global_previous_schemes_for.
 * Exported so encryption.ts (Base.encrypts path) can use the same logic.
 * Filters config.previousSchemes to those compatible with the given scheme
 * and merges each one so per-attribute settings (deterministic, downcase)
 * are preserved in the fallback scheme.
 *
 * @internal
 */
export function globalPreviousSchemesFor(scheme: Scheme): Scheme[] {
  return filterMap(Encryption.config.previousSchemes, (previousScheme) => {
    if (scheme.isCompatibleWith(previousScheme)) return scheme.merge(previousScheme);
  });
}

/** @internal */
function schemeFor(options: EncryptsOptions): Scheme {
  const { previous = [], ...rest } = options;
  const scheme = new Scheme(rest);
  scheme.previousSchemes = [
    ...globalPreviousSchemesFor(scheme),
    ...wrap(previous).map((schemeConfig) => new Scheme(schemeConfig)),
  ];
  return scheme;
}

const ORIGINAL_ATTRIBUTE_PREFIX = "original_";

export class EncryptableRecord {
  static [included](base: any): void {
    classAttribute.call(base, "encryptedAttributes");

    base.validate(":cantModifyEncryptedAttributesWhenFrozen", {
      if: (record: any) =>
        hasEncryptedAttributes.call(record) && Encryption.context.frozenEncryption,
    });
  }

  static loadSchemaBang(this: AbstractModel): void {
    rbCallSuper(this, EncryptableRecord.loadSchemaBang);

    if (Encryption.config.validateColumnSize) {
      addLengthValidationForEncryptedColumns.call(this);
    }
  }
}

/** @internal */
export function addLengthValidationForEncryptedColumns(this: AbstractModel): void {
  const attrs: Set<string> = this.encryptedAttributes ?? new Set<string>();
  for (const name of attrs) {
    validateColumnSize.call(this, name);
  }
}

/**
 * @internal
 * @inventedArm generatedAttributeMethods — PERMANENT
 * @missingRailsName Module.constructor — PERMANENT
 */
export function overrideAccessorsToPreserveOriginal(
  this: AbstractModel,
  name: string,
  originalAttributeName: string,
): void {
  this.generatedAttributeMethods();
  const accessor = {
    get(this: any) {
      const value = rbCallSuper(this, accessor.get);
      if (
        (value != null && value !== false && isEncryptedAttribute.call(this, name)) ||
        !Encryption.config.supportUnencryptedData
      ) {
        return this[originalAttributeName];
      } else {
        return value;
      }
    },
    set(this: any, value: unknown) {
      this[originalAttributeName] = value;
      rbCallSuper(this, accessor.set, value);
    },
  };
  include(
    this,
    Object.defineProperty({}, name, { ...accessor, enumerable: true, configurable: true }),
  );
}

/** @internal */
export function validateColumnSize(this: AbstractModel, attributeName: string): void {
  const limit = this.columnsHash()[attributeName]?.limit;
  if (limit != null) {
    this.validatesLengthOf(attributeName, { maximum: limit });
  }
}

export function encrypts(this: AbstractModel, ...names: unknown[]): void {
  const options: EncryptsOptions = extractOptionsBang(names);
  this.encryptedAttributes ||= new Set<string>();

  for (const name of names as string[]) {
    encryptAttribute.call(this, name, options);
  }
}

export function deterministicEncryptedAttributes(this: AbstractModel): string[] | undefined {
  return (
    Object.getOwnPropertyDescriptor(this, "_deterministicEncryptedAttributes")?.value ||
    (this._deterministicEncryptedAttributes =
      this.encryptedAttributes &&
      Array<string>(this.encryptedAttributes).filter(
        (attributeName) =>
          (this.typeForAttribute(attributeName) as EncryptedAttributeType).deterministic,
      ))
  );
}

export function sourceAttributeFromPreservedAttribute(
  this: unknown,
  attributeName: string,
): string | undefined {
  return attributeName.startsWith(ORIGINAL_ATTRIBUTE_PREFIX)
    ? attributeName.slice(ORIGINAL_ATTRIBUTE_PREFIX.length)
    : undefined;
}

export function isEncryptedAttribute(this: Base, attributeName: string): boolean {
  const klass = this.constructor;
  const name = klass.attributeAliases?.[attributeName] ?? attributeName;
  if (!(klass.encryptedAttributes ?? new Set<string>()).has(name)) return false;
  const type = klass.typeForAttribute(name) as EncryptedAttributeType;
  return type.isEncrypted(this.readAttributeBeforeTypeCast?.(name));
}

export function ciphertextFor(this: Base, attributeName: string): unknown {
  const klass = this.constructor;
  attributeName = klass.attributeAliases?.[attributeName] ?? attributeName;
  if (isEncryptedAttribute.call(this, attributeName)) {
    return this.readAttributeBeforeTypeCast?.(attributeName);
  }
  return this.readAttributeForDatabase(attributeName);
}

export async function encrypt(this: Base): Promise<boolean | undefined> {
  if (hasEncryptedAttributes.call(this)) {
    return await encryptAttributes.call(this);
  }
}

export async function decrypt(this: Base): Promise<boolean | undefined> {
  if (hasEncryptedAttributes.call(this)) {
    return await decryptAttributes.call(this);
  }
}

/** @internal */
export async function encryptAttributes(this: Base): Promise<boolean> {
  validateEncryptionAllowed.call(this);

  return await this.updateColumns(buildEncryptAttributeAssignments.call(this));
}

/** @internal */
export async function decryptAttributes(this: Base): Promise<boolean> {
  validateEncryptionAllowed.call(this);

  const decryptAttributeAssignments = buildDecryptAttributeAssignments.call(this);
  return await Encryption.withoutEncryption(() => this.updateColumns(decryptAttributeAssignments));
}

/** @internal */
export function validateEncryptionAllowed(this: unknown): void {
  if (Encryption.context.frozenEncryption) {
    throw new Configuration("can't be modified because it is encrypted");
  }
}

/** @internal */
export function hasEncryptedAttributes(this: Base): boolean {
  const klass = this.constructor;
  return (klass.encryptedAttributes ?? new Set<string>()).size > 0;
}

/** @internal */
export async function _createRecord(
  this: Base,
  attributeNames: string[] | undefined,
  superFn: (attributeNames: string[]) => Promise<unknown>,
): Promise<unknown> {
  const klass = this.constructor;
  attributeNames ??= this.attributeNames();
  if (hasEncryptedAttributes.call(this)) {
    attributeNames = [
      ...new Set([...attributeNames, ...[...klass.encryptedAttributes!].map(String)]),
    ];
  }
  return superFn(attributeNames);
}

/** @internal */
export function buildEncryptAttributeAssignments(this: Base): Record<string, unknown> {
  const klass = this.constructor;
  return Object.fromEntries(
    Array<string>(klass.encryptedAttributes).map((attributeName) => [
      attributeName,
      this.readAttribute(attributeName),
    ]),
  );
}

/** @internal */
export function buildDecryptAttributeAssignments(this: Base): Record<string, unknown> {
  const klass = this.constructor;
  return Object.fromEntries(
    Array<string>(klass.encryptedAttributes).map((attributeName) => {
      const type = klass.typeForAttribute(attributeName) as EncryptedAttributeType;
      const encryptedValue = ciphertextFor.call(this, attributeName);
      const newValue = type.deserialize(encryptedValue);
      return [attributeName, newValue];
    }),
  );
}

/** @internal */
export function encryptAttribute(
  this: AbstractModel,
  name: string,
  options: EncryptsOptions = {},
): void {
  const modelClass = this;
  modelClass.encryptedAttributes!.add(name);

  modelClass.decorateAttributes([name], (name: string, castType: ValueType | null) => {
    const scheme = schemeFor(options);

    return new EncryptedAttributeType({
      scheme,
      castType: castType!,
      default: modelClass.columnsHash()[name]?.default ?? undefined,
    });
  });

  if (options.ignoreCase) {
    preserveOriginalEncrypted.call(this, name);
  }

  Encryption.encryptedAttributeWasDeclared(this, name);
}

/**
 * @internal
 * @inventedArm if — CONVERGEABLE preserve-original-encrypted-skips-its-column-check-on-a-cold-schema-cache
 */
export function preserveOriginalEncrypted(this: AbstractModel, name: string): void {
  const originalAttributeName = `${ORIGINAL_ATTRIBUTE_PREFIX}${name}`;

  const columnNames: string[] = this.columnNames();
  if (columnNames.length !== 0) {
    if (!Encryption.config.supportUnencryptedData && !columnNames.includes(originalAttributeName)) {
      throw new Configuration(
        `To use :ignore_case for '${name}' you must create an additional column named '${originalAttributeName}'`,
      );
    }
  }

  encrypts.call(this, originalAttributeName);
  overrideAccessorsToPreserveOriginal.call(this, name, originalAttributeName);
}

/** @internal */
export function cantModifyEncryptedAttributesWhenFrozen(this: Base): void {
  const klass = this.constructor;
  for (const attribute of klass.encryptedAttributes!) {
    if (this.changedAttributes.isInclude(attribute)) {
      this.errors.add(attribute, "can't be modified because it is encrypted");
    }
  }
}

Object.assign(EncryptableRecord.prototype, {
  isEncryptedAttribute,
  ciphertextFor,
  encrypt,
  decrypt,
  cantModifyEncryptedAttributesWhenFrozen,
});

Encryption.EncryptableRecord = EncryptableRecord;
