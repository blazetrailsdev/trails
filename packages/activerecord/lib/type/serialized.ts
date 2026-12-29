import {
  Mutable,
  ValueType,
  BinaryData,
  type Attribute,
  type AttributeSet,
} from "@blazetrails/activemodel";
import { include } from "@blazetrails/activesupport";
import { DelegateClass } from "@blazetrails/ruby-compat/delegate";
import { type Hash, hashAref, keys } from "@blazetrails/ruby-compat/hash";
import {
  rbObjInspect,
  rbObjInstanceVariables,
  rbObjRespondTo,
} from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { IndifferentHashAccessor } from "../store.js";
import { EncryptedAttributeType } from "../encryption/encrypted-attribute-type.js";
import type { ColumnSerializer } from "../coders/column-serializer.js";

type Coder = Pick<ColumnSerializer, "dump" | "load"> &
  Partial<Pick<ColumnSerializer, "objectClass" | "assertValidValue">> & { loadsAsync?: boolean };

export class Serialized extends DelegateClass(ValueType) {
  readonly subtype: ValueType | null;
  readonly coder: Coder;
  /** @internal */
  private _comparable: boolean;
  constructor(
    subtype: ValueType | null,
    coder: Coder,
    { comparable = false }: { comparable?: boolean } = {},
  ) {
    super(subtype);
    this.subtype = subtype;
    this.coder = coder;
    this._comparable = comparable;
  }

  accessor(): unknown {
    return IndifferentHashAccessor;
  }

  /** @inventedArm then — PERMANENT */
  deserialize(value: unknown): unknown {
    if (value instanceof Promise) return value.then((v) => this.deserialize(v));
    if (this.isDefaultValue(value)) {
      return value;
    } else {
      return this.coder.load(super.deserialize(value));
    }
  }

  /** @inventedArm then — PERMANENT */
  serialize(value: unknown): unknown {
    if (value == null) return null;
    if (!this.isDefaultValue(value)) {
      const dumped: unknown = this.coder.dump(value);
      if (dumped instanceof Promise) return dumped.then((d) => super.serialize(d));
      return super.serialize(dumped);
    }
    return null;
  }

  inspect(): string {
    return rbObjInspect(this);
  }

  override isChangedInPlace(rawOldValue: unknown, value: unknown): boolean {
    if (value === null || value === undefined) return false;

    if (this._comparable) {
      const oldValue = this.deserialize(rawOldValue);
      return !rbEqual(oldValue, value);
    } else {
      const rawNewValue = this.encoded(value);
      const oldNil = rawOldValue === null || rawOldValue === undefined;
      const newNil = rawNewValue === null || rawNewValue === undefined;
      return (
        oldNil !== newNil || (this.subtype!.isChangedInPlace?.(rawOldValue, rawNewValue) ?? false)
      );
    }
  }

  assertValidValue(value: unknown): void {
    if (this.coder.assertValidValue) {
      this.coder.assertValidValue(value, { action: "serialize" });
    }
  }

  override isForceEquality(value: unknown): boolean {
    return rbObjRespondTo(this.coder, "objectClass") && value instanceof this.coder.objectClass!;
  }

  override isSerialized(): boolean {
    return true;
  }

  /** @internal */
  protected instanceVariablesToInspect(): string[] {
    return rbObjInstanceVariables(this);
  }

  private isDefaultValue(value: unknown): boolean {
    return rbEqual(value, this.coder.load(null));
  }

  private encoded(value: unknown): unknown {
    if (this.isDefaultValue(value)) return undefined;
    const payload = this.coder.dump(value);
    if (payload && this.subtype!.isBinary()) {
      return new BinaryData(payload);
    }
    return payload;
  }
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- the merge carries `include ActiveModel::Type::Helpers::Mutable`'s members onto the class; it declares none of its own.
export interface Serialized extends Mutable {}

include(Serialized, Mutable);

interface SerializedRecord {
  _attributes: AttributeSet;
  _associationCache?: Map<string, { target: unknown }>;
  constructor: unknown;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export function loadSerializedAttributes(
  record: { _attributes: AttributeSet; constructor: unknown },
  seen: Set<object> | null = new Set(),
): Promise<void> | void {
  if (seen?.has(record)) return;
  const attributeTypes = (
    record.constructor as { attributeTypes(): Record<string, unknown> | Hash<string, unknown> }
  ).attributeTypes();
  const associationCache =
    seen === null ? undefined : (record as SerializedRecord)._associationCache;
  if (!_hasAsyncCapableTypes(attributeTypes) && !associationCache?.size) return;
  return _loadSerializedAttributes(record, attributeTypes, seen);
}

/** @perf 20x — PERMANENT */
export const _asyncCapableTypes = new WeakMap<object, boolean>();

function _coderLoadsAsync(coder: Coder): boolean {
  return (
    coder.loadsAsync === true ||
    Object.prototype.toString.call(coder.load) === "[object AsyncFunction]"
  );
}

/** @perf 20x — PERMANENT */
function _asyncCapableType(type: unknown): Serialized | null {
  const castType = type instanceof EncryptedAttributeType ? type.castType : type;
  if (!(castType instanceof Serialized)) return null;
  return _coderLoadsAsync(castType.coder) ? castType : null;
}

/** @perf 20x — PERMANENT */
function _hasAsyncCapableTypes(attributeTypes: Record<string, unknown> | Hash<string, unknown>) {
  let found = _asyncCapableTypes.get(attributeTypes);
  if (found === undefined) {
    found = keys(attributeTypes).some(
      (name) => _asyncCapableType(hashAref(attributeTypes, name)) !== null,
    );
    _asyncCapableTypes.set(attributeTypes, found);
  }
  return found;
}

/** @perf 20x — PERMANENT */
async function _loadSerializedAttributes(
  record: SerializedRecord,
  attributeTypes: Record<string, unknown> | Hash<string, unknown>,
  seen: Set<object> | null,
): Promise<void> {
  if (seen?.has(record)) return;
  seen?.add(record);
  for (const name of _hasAsyncCapableTypes(attributeTypes) ? keys(attributeTypes) : []) {
    if (_asyncCapableType(hashAref(attributeTypes, name)) === null) continue;
    if (!record._attributes.isKey(name)) continue;

    const attribute = record._attributes.getAttribute(name) as Attribute & {
      _value?: unknown;
      typeCast(value: unknown): unknown;
    };
    const value = Object.hasOwn(attribute, "_value")
      ? attribute._value
      : attribute.typeCast(attribute.valueBeforeTypeCast);
    if (value instanceof Promise) attribute._value = await value;
  }

  const associationCache = record._associationCache;
  if (seen === null || !associationCache) return;
  for (const association of associationCache.values()) {
    const target = association.target;
    for (const child of Array.isArray(target) ? target : target == null ? [] : [target]) {
      const loading = loadSerializedAttributes(child as SerializedRecord, seen);
      if (loading) await loading;
    }
  }
}
