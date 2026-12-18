import {
  Attribute,
  AttributeSet,
  UserProvidedDefault,
  type ValueType,
  AttributeRegistration,
  Normalization,
} from "@blazetrails/activemodel";
import { reloadSchemaFromCache as inheritanceReloadSchemaFromCache } from "./inheritance.js";
import { Concern, extend, include, registerSubclass } from "@blazetrails/activesupport";
import { block, hashAset } from "@blazetrails/ruby-compat/hash";
import type { Column } from "./connection-adapters/column.js";
import { _asyncCapableTypes } from "./type/serialized.js";
import { lookup as typeLookup, adapterNameFrom } from "./type.js";
import { isSchemaLoaded, typeForColumn as modelSchemaTypeForColumn } from "./model-schema.js";

type AnyClass = any;

export interface Attributes {
  attribute(
    name: string,
    type: string,
    options?: { default?: unknown; limit?: number | null },
  ): void;
  defineAttribute(
    name: string,
    castType: ValueType,
    options?: { default?: unknown; userProvidedDefault?: boolean },
  ): void;
  _defaultAttributes(): AttributeSet;
}

/** @inventedArm delete — PERMANENT */
export function defineAttribute(
  this: AnyClass,
  name: string,
  castType: ValueType,
  options: { default?: unknown; userProvidedDefault?: boolean } = {},
): void {
  const { default: default_ = NO_DEFAULT_PROVIDED, userProvidedDefault = true } = options;

  hashAset(this.attributeTypes(), name, castType);
  _asyncCapableTypes.delete(this.attributeTypes());
  defineDefaultAttribute.call(this, name, default_, castType, {
    fromUser: userProvidedDefault,
  });
}

let replayingOverColdSchema = false;

/** @noRailsEquivalent CONVERGEABLE enum-undeclared-type-raise-reads-no-cold-schema-replay-flag */
export function isReplayingOverColdSchema(): boolean {
  return replayingOverColdSchema;
}

/** @inventedArm try — CONVERGEABLE enum-undeclared-type-raise-reads-no-cold-schema-replay-flag */
export function _defaultAttributes(this: AnyClass): AttributeSet {
  return (
    Object.getOwnPropertyDescriptor(this, "_cachedDefaultAttributes")?.value ||
    (this._cachedDefaultAttributes = (() => {
      registerSubclass(Object.getPrototypeOf(this), this);

      const attributesHash = this.connectionPool().withConnectionSync((connection: unknown) =>
        Object.fromEntries(
          Object.entries(this.columnsHash() as Record<string, Column>).map(([key, column]) => [
            key,
            Attribute.fromDatabase(
              column.name,
              column.default ?? null,
              typeForColumn.call(this, connection, column),
            ),
          ]),
        ),
      );

      const attributeSet = new AttributeSet(attributesHash);
      const cold = !isSchemaLoaded.call(this) && !this.isAbstractClass() && !!this.tableName;
      const wasCold = replayingOverColdSchema;
      replayingOverColdSchema = cold;
      try {
        AttributeRegistration.ClassMethods.applyPendingAttributeModifications.call(
          this,
          attributeSet,
        );
      } finally {
        replayingOverColdSchema = wasCold;
      }
      return attributeSet;
    })())
  );
}

/** @internal */
export function reloadSchemaFromCache(this: AnyClass, recursive = true): void {
  this.resetDefaultAttributesBang();
  inheritanceReloadSchemaFromCache.call(this as never, recursive);
}

const NO_DEFAULT_PROVIDED = Symbol("NO_DEFAULT_PROVIDED");

/** @internal */
function defineDefaultAttribute(
  this: AnyClass,
  name: string,
  value: unknown,
  type: ValueType,
  { fromUser }: { fromUser: boolean },
): void {
  let defaultAttribute: Attribute;
  if (value === NO_DEFAULT_PROVIDED) {
    defaultAttribute = this._defaultAttributes().getAttribute(name).withType(type);
  } else if (fromUser) {
    defaultAttribute = new UserProvidedDefault(
      name,
      value,
      type,
      this._defaultAttributes().fetch(
        name,
        block(() => null),
      ),
    );
  } else {
    defaultAttribute = Attribute.fromDatabase(name, value, type);
  }
  this._defaultAttributes().set(name, defaultAttribute);
}

/** @internal */
export function resetDefaultAttributes(this: AnyClass): void {
  reloadSchemaFromCache.call(this);
}

/** @internal */
export function resolveTypeName(
  this: AnyClass,
  name: string,
  options?: Record<string, unknown>,
): ValueType {
  return typeLookup(name, {
    ...options,
    adapter: adapterNameFrom(this),
  });
}

/** @internal */
function typeForColumn(this: AnyClass, connection: unknown, column: unknown): ValueType {
  return this.hookAttributeType(
    (column as { name: string }).name,
    modelSchemaTypeForColumn.call(this, connection, column),
  );
}

export const Attributes = {
  ClassMethods: { defineAttribute, _defaultAttributes, resetDefaultAttributes },
};
extend(Attributes, Concern);
include(Attributes, AttributeRegistration);
include(Attributes, Normalization);
