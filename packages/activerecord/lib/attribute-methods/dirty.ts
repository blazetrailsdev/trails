import type { AttributeSet } from "@blazetrails/activemodel";
import { loadSerializedAttributes } from "../type/serialized.js";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import {
  classAttribute,
  type HashWithIndifferentAccess,
  included,
  isModuleIncluded,
} from "@blazetrails/activesupport";
import type {
  AttributeMutationTracker,
  DirtyOptions,
  NullMutationTracker,
} from "@blazetrails/activemodel";
import * as Timestamp from "../timestamp.js";
import { AttributeMethods } from "../namespaces.js";

interface DirtyRecord {
  mutationsFromDatabase: AttributeMutationTracker;
  mutationsBeforeLastSave: AttributeMutationTracker | NullMutationTracker;
}

export function isSavedChangeToAttribute(
  this: DirtyRecord,
  attrName: string | string[],
  options?: DirtyOptions,
): boolean | undefined {
  return this.mutationsBeforeLastSave.isChanged(
    isSymbol(attrName) ? symbolToS(attrName) : rbObjAsString(attrName),
    options,
  );
}

export function savedChangeToAttribute(
  this: DirtyRecord,
  attrName: string,
): [unknown, unknown] | null {
  return this.mutationsBeforeLastSave.changeToAttribute(attrName);
}

export function attributeBeforeLastSave(this: DirtyRecord, attrName: string): unknown {
  return this.mutationsBeforeLastSave.originalValue(attrName);
}

export function isSavedChanges(this: DirtyRecord): boolean {
  return this.mutationsBeforeLastSave.anyChanges();
}

export function isWillSaveChangeToAttribute(
  this: DirtyRecord,
  attrName: string | string[],
  options?: DirtyOptions,
): boolean | undefined {
  return this.mutationsFromDatabase.isChanged(
    isSymbol(attrName) ? symbolToS(attrName) : rbObjAsString(attrName),
    options,
  );
}

export function attributeChangeToBeSaved(
  this: DirtyRecord,
  attrName: string,
): [unknown, unknown] | null {
  return this.mutationsFromDatabase.changeToAttribute(attrName);
}

export function attributeInDatabase(this: DirtyRecord, attrName: string): unknown {
  return this.mutationsFromDatabase.originalValue(attrName);
}

interface DirtyIncludeHost {
  prototype: object;
  attributeMethodPrefix(...prefixes: Array<string | { parameters?: string | null | false }>): void;
  attributeMethodSuffix(...suffixes: Array<string | { parameters?: string | null | false }>): void;
  attributeMethodAffix(
    ...affixes: Array<{ prefix?: string; suffix?: string; parameters?: string | null | false }>
  ): void;
}

export const Dirty = {
  get savedChanges():
    HashWithIndifferentAccess<[unknown, unknown]> | Record<string, [unknown, unknown]> {
    return (this as unknown as DirtyRecord).mutationsBeforeLastSave.changes();
  },

  get hasChangesToSave(): boolean {
    return (this as unknown as DirtyRecord).mutationsFromDatabase.anyChanges();
  },

  get changesToSave(): HashWithIndifferentAccess<[unknown, unknown]> {
    return (this as unknown as DirtyRecord).mutationsFromDatabase.changes();
  },

  get changedAttributeNamesToSave(): string[] {
    return (this as unknown as DirtyRecord).mutationsFromDatabase.changedAttributeNames();
  },

  get attributesInDatabase(): HashWithIndifferentAccess<unknown> {
    return (this as unknown as DirtyRecord).mutationsFromDatabase.changedValues();
  },
};

(Dirty as { [included]?: (base: DirtyIncludeHost) => void })[included] = function (
  base: DirtyIncludeHost,
): void {
  if (isModuleIncluded(base, Timestamp.Timestamp)) {
    throw new RuntimeError("You cannot include Dirty after Timestamp");
  }

  classAttribute.call(base, "partialUpdates", { instanceWriter: false, default: true });
  classAttribute.call(base, "partialInserts", { instanceWriter: false, default: true });

  base.attributeMethodAffix({ prefix: "isSavedChangeTo", parameters: "**options" });
  base.attributeMethodPrefix("savedChangeTo", { parameters: false });
  base.attributeMethodSuffix("BeforeLastSave", { parameters: false });

  base.attributeMethodAffix({ prefix: "isWillSaveChangeTo", parameters: "**options" });
  base.attributeMethodSuffix("ChangeToBeSaved", "InDatabase", { parameters: false });
};

interface DirtyPrivateHost {
  /** @internal */
  _attributes: AttributeSet;
  /** @internal */
  _mutationsBeforeLastSave: unknown;
  /** @internal */
  _mutationsFromDatabase: unknown;
  _touchAttrNames: Set<string> | null;
  _skipDirtyTracking: boolean | null;
  attributeChanged(name: string): boolean | undefined;
  attributeWas(name: string): unknown;
  /** @internal */
  clearAttributeChange(name: string): void;
  clearAttributeChanges(names: Iterable<string>): void;
  changesApplied(): void;
  /** @internal */
  _readAttribute(name: string): unknown;
  _writeAttribute(name: string, value: unknown): void;
  changedAttributeNamesToSave: string[];
  constructor: {
    attributeNames(): string[];
    columnForAttribute(name: string): { isAutoPopulated(): boolean } | undefined;
    partialUpdates: boolean;
    partialInserts: boolean;
  };
}

export async function reload<T extends DirtyPrivateHost>(this: T, ...args: unknown[]): Promise<T> {
  const record = (await rbCallSuper(this, reload, ...args)) as T;
  this._mutationsBeforeLastSave = null;
  this._mutationsFromDatabase = null;
  return record;
}

/**
 * @internal
 * @inventedArm loadSerializedAttributes — PERMANENT
 */
export async function _touchRow(
  this: DirtyPrivateHost,
  attributeNames: string[],
  time: unknown,
  superFn: (attributeNames: string[], time: unknown) => Promise<number>,
): Promise<number> {
  this._touchAttrNames = new Set(attributeNames);

  try {
    const affectedRows = await superFn(attributeNames, time);

    this._skipDirtyTracking ??= false;
    if (this._skipDirtyTracking) {
      this.clearAttributeChanges(this._touchAttrNames);
      return affectedRows;
    }

    const changes: Array<[string, unknown]> = [];
    for (const attrName of this._attributes.keys()) {
      if (this._touchAttrNames.has(attrName)) continue;

      if (this.attributeChanged(attrName)) {
        changes.push([attrName, this._readAttribute(attrName)]);
        this._writeAttribute(attrName, this.attributeWas(attrName));
        this.clearAttributeChange(attrName);
      }
    }

    this.changesApplied();
    await loadSerializedAttributes(this);
    for (const [attrName, value] of changes) {
      this._writeAttribute(attrName, value);
    }

    return affectedRows;
  } finally {
    this._touchAttrNames = null;
    this._skipDirtyTracking = null;
  }
}

/**
 * @internal
 * @inventedArm loadSerializedAttributes — PERMANENT
 */
export async function _updateRecord(
  this: DirtyPrivateHost,
  attributeNames: string[] | undefined,
  superFn: (attributeNames: string[]) => Promise<unknown>,
): Promise<unknown> {
  await loadSerializedAttributes(this, null);
  attributeNames ??= attributeNamesForPartialUpdates.call(this);
  const affectedRows = await superFn(attributeNames);
  this.changesApplied();
  await loadSerializedAttributes(this);
  return affectedRows;
}

/**
 * @internal
 * @inventedArm loadSerializedAttributes — PERMANENT
 */
export async function _createRecord(
  this: DirtyPrivateHost,
  attributeNames: string[] | undefined,
  superFn: (attributeNames: string[]) => Promise<unknown>,
): Promise<unknown> {
  await loadSerializedAttributes(this, null);
  attributeNames ??= attributeNamesForPartialInserts.call(this);
  const id = await superFn(attributeNames);
  this.changesApplied();
  await loadSerializedAttributes(this);
  return id;
}

/** @internal */
export function attributeNamesForPartialUpdates(this: DirtyPrivateHost): string[] {
  return this.constructor.partialUpdates
    ? this.changedAttributeNamesToSave
    : this.constructor.attributeNames();
}

/** @internal */
export function attributeNamesForPartialInserts(this: DirtyPrivateHost): string[] {
  if (this.constructor.partialInserts) {
    return this.changedAttributeNamesToSave;
  }
  return this.constructor.attributeNames().filter((attrName) => {
    const col = this.constructor.columnForAttribute(attrName);
    if (col?.isAutoPopulated()) {
      return this.attributeChanged(attrName);
    }
    return true;
  });
}

Object.assign(Dirty, {
  reload,
  isSavedChangeToAttribute,
  isWillSaveChangeToAttribute,
  savedChangeToAttribute,
  attributeBeforeLastSave,
  attributeChangeToBeSaved,
  attributeInDatabase,
  attributeNamesForPartialUpdates,
  attributeNamesForPartialInserts,
  isSavedChanges,
});

AttributeMethods.Dirty = Dirty;
