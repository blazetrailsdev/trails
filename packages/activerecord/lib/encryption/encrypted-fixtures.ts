import "../constants.encrypted-fixtures.generated.js";
import { Encryption } from "../namespaces.js";
import type { ValueType } from "@blazetrails/activemodel";

type FixtureRow = Record<string, unknown>;

export interface EncryptedFixtureHost {
  cleanValues: Record<string, unknown>;
  encryptFixtureData(fixture: FixtureRow, modelClass: unknown): void;
  processPreservedOriginalColumns(fixture: FixtureRow, modelClass: unknown): void;
  encrypt(
    modelClass: NonNullable<FixtureModelClass>,
    attributeName: string,
    cleanValue: unknown,
  ): unknown;
}

type FixtureModelClass = {
  sourceAttributeFromPreservedAttribute(attributeName: string): string | undefined;
  encryptedAttributes?: Set<string>;
  typeForAttribute(name: string): ValueType;
  columnsHash(): Record<string, { castType: ValueType | null } | undefined>;
} | null;

export const EncryptedFixtures = {
  /** @internal */
  encryptFixtureData(
    this: EncryptedFixtureHost,
    fixture: FixtureRow,
    modelClass: FixtureModelClass,
  ): void {
    for (const attributeName of modelClass?.encryptedAttributes ?? []) {
      const cleanValue = fixture[attributeName];
      if (cleanValue != null && cleanValue !== false) {
        this.cleanValues[attributeName] = cleanValue;

        fixture[attributeName] = this.encrypt(modelClass!, attributeName, cleanValue);
      }
    }
  },

  /** @internal */
  processPreservedOriginalColumns(
    this: EncryptedFixtureHost,
    fixture: FixtureRow,
    modelClass: FixtureModelClass,
  ): void {
    for (const attributeName of modelClass?.encryptedAttributes ?? []) {
      const sourceAttributeName = modelClass!.sourceAttributeFromPreservedAttribute(attributeName);
      if (sourceAttributeName != null) {
        const cleanValue = this.cleanValues[sourceAttributeName];
        fixture[attributeName] = this.encrypt(modelClass!, attributeName, cleanValue);
      }
    }
  },

  /** @internal */
  encrypt(
    this: EncryptedFixtureHost,
    modelClass: NonNullable<FixtureModelClass>,
    attributeName: string,
    cleanValue: unknown,
  ): unknown {
    const encryptedValue = modelClass.typeForAttribute(attributeName).serialize(cleanValue);

    const column = modelClass.columnsHash()[attributeName];
    if (column != null) {
      return column.castType!.deserialize(encryptedValue);
    } else {
      return encryptedValue;
    }
  },
};

Encryption.EncryptedFixtures = EncryptedFixtures;
