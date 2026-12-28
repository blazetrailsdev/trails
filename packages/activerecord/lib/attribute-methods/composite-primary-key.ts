import { zip } from "@blazetrails/ruby-compat/array";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { PrimaryKey, type PrimaryKeyInstance, type PrimaryKeyRecord } from "./primary-key.js";
import { AttributeMethods } from "../namespaces.js";
import type { Base } from "../base.js";

function primaryKeyOf(record: object): string[] {
  return (record as { _primaryKey: string[] })._primaryKey;
}

function columnForDatabase(record: PrimaryKeyRecord, key: string): unknown {
  const attrs = record._attributes;
  if (attrs?.getAttribute) {
    const attr = attrs.getAttribute(key);
    if (attr != null && "valueForDatabase" in attr) return attr.valueForDatabase;
  }
  return record._readAttribute(key);
}

export class CompositePrimaryKey extends PrimaryKey {
  override get id(): unknown {
    const record = this as unknown as PrimaryKeyRecord;
    if ((record.constructor as typeof Base).isCompositePrimaryKey())
      return primaryKeyOf(record).map((pk) => record._readAttribute(pk));
    return super.id;
  }

  override isPrimaryKeyValuesPresent(): boolean {
    const record = this as unknown as PrimaryKeyRecord;
    if ((record.constructor as typeof Base).isCompositePrimaryKey())
      return [...(record.id as unknown[])].every((v) => v != null && v !== false);
    return super.isPrimaryKeyValuesPresent();
  }

  override set id(value: unknown) {
    const record = this as unknown as PrimaryKeyInstance & { _primaryKey: string[] };
    if ((record.constructor as typeof Base).isCompositePrimaryKey()) {
      if (!Array.isArray(value) && !(value instanceof Set)) {
        // eslint-disable-next-line blazetrails/rails-error-parity -- composite_primary_key.rb:27 raises the native TypeError
        throw new TypeError(
          `Expected value matching ${rbInspect((record.constructor as typeof Base).primaryKey)}, got ${rbInspect(value)}.`,
        );
      }
      zip(record._primaryKey, value).forEach(([attr, value]) =>
        record._writeAttribute(attr, value),
      );
    } else {
      super.id = value;
    }
  }

  override get isId(): boolean {
    const record = this as unknown as PrimaryKeyRecord;
    if ((record.constructor as typeof Base).isCompositePrimaryKey())
      return primaryKeyOf(record).every((col) => record._queryAttribute(col));
    return super.isId;
  }

  override get idBeforeTypeCast(): unknown {
    const record = this as unknown as PrimaryKeyRecord;
    if ((record.constructor as typeof Base).isCompositePrimaryKey()) {
      return primaryKeyOf(record).map((col) => record.attributeBeforeTypeCast(col));
    }
    return super.idBeforeTypeCast;
  }

  override get idWas(): unknown {
    const record = this as unknown as PrimaryKeyRecord;
    if ((record.constructor as typeof Base).isCompositePrimaryKey()) {
      return primaryKeyOf(record).map((col) => record.attributeWas(col));
    }
    return super.idWas;
  }

  override get idInDatabase(): unknown {
    const record = this as unknown as PrimaryKeyRecord;
    if ((record.constructor as typeof Base).isCompositePrimaryKey()) {
      return primaryKeyOf(record).map((col) => record.attributeInDatabase(col));
    }
    return super.idInDatabase;
  }

  override get idForDatabase(): unknown {
    const record = this as unknown as PrimaryKeyRecord;
    if ((record.constructor as typeof Base).isCompositePrimaryKey()) {
      return primaryKeyOf(record).map((col) => columnForDatabase(record, col));
    }
    return super.idForDatabase;
  }
}

AttributeMethods.CompositePrimaryKey = CompositePrimaryKey;
