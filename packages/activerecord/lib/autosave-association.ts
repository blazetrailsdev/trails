import { rbEnsure } from "@blazetrails/ruby-compat/ensure";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { rbFSend, rbModDefineMethod, rbModMethodDefined } from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import type { AbstractModel, Base } from "./base.js";
import type { AssociationReflection, ThroughReflection } from "./reflection.js";
import type { Association } from "./associations/association.js";
import type { BelongsToAssociation } from "./associations/belongs-to-association.js";
import type { CollectionAssociation } from "./associations/collection-association.js";
import type { HasOneAssociation } from "./associations/has-one-association.js";
import { RecordInvalid, type ValidationContextArg } from "./validations.js";
import { Rollback } from "./errors.js";
import { NestedError as AssociationsNestedError } from "./associations/nested-error.js";
import { associationInstanceGet } from "./associations.js";
import { hasQueryConstraints, queryConstraintsList } from "./persistence.js";
import { included, kernelArray, wrap } from "@blazetrails/activesupport";
import { Association as BuilderAssociation } from "./associations/builder/association.js";

const VALIDATING_BELONGS_TO_FOR = Symbol.for("blazetrails.validatingBelongsToFor");
const AUTOSAVING_BELONGS_TO_FOR = Symbol.for("blazetrails.autosavingBelongsToFor");

interface AutosaveAssociationHost {
  [key: symbol]: unknown;
  constructor: typeof Base;
  /** @internal */
  _markedForDestruction: boolean;
  /** @internal */
  _destroyedByAssociation: unknown;
  isNewRecord(): boolean;
  hasChangesToSave?: unknown;
  destroyedByAssociation?: unknown;
  changedForAutosave(): boolean;
  markedForDestruction(): boolean;
  isValidatingBelongsToFor(association: unknown): boolean;
  isAutosavingBelongsToFor(association: unknown): boolean;
  /** @internal */
  _alreadyCalled?: Record<string, boolean> | null;
  /** @internal */
  _newRecordBeforeSave?: boolean;
  _associationCache: Base["_associationCache"];
  _nestedRecordsChangedForAutosaveAlreadyCalled?: boolean;
  customValidationContext(): boolean;
  _readAttribute(name: string): unknown;
  get(attrName: string): unknown;
  set(attrName: string, value: unknown): void;
  errors: {
    add(attr: string, type?: string, opts?: Record<string, unknown>): void;
    uniqBang(): void;
    objects: unknown[];
    isAny(): boolean;
  };
  _validationContext?: ValidationContextArg;
}

type ReloadOptions = { lock?: boolean | string; unscoped?: boolean };

export function reload<T extends Base>(this: T, options: ReloadOptions | null = null): Promise<T> {
  const record = this as unknown as AutosaveAssociationHost;
  record._markedForDestruction = false;
  record.destroyedByAssociation = null;
  return rbCallSuper(this, reload, options) as Promise<T>;
}

export interface AutosaveAssociation {
  markForDestruction(): void;
  markedForDestruction(): boolean;
  destroyedByAssociation: unknown;
  changedForAutosave(): boolean;
  isValidatingBelongsToFor(association: unknown): boolean;
  isAutosavingBelongsToFor(association: unknown): boolean;
  associatedRecordsToValidateOrSave: OmitThisParameter<typeof associatedRecordsToValidateOrSave>;
  isNestedRecordsChangedForAutosave: OmitThisParameter<typeof isNestedRecordsChangedForAutosave>;
  validateHasOneAssociation: OmitThisParameter<typeof validateHasOneAssociation>;
  validateBelongsToAssociation: OmitThisParameter<typeof validateBelongsToAssociation>;
  validateCollectionAssociation: OmitThisParameter<typeof validateCollectionAssociation>;
  isAssociationValid: OmitThisParameter<typeof isAssociationValid>;
  aroundSaveCollectionAssociation: OmitThisParameter<typeof aroundSaveCollectionAssociation>;
  saveCollectionAssociation: OmitThisParameter<typeof saveCollectionAssociation>;
  saveHasOneAssociation: OmitThisParameter<typeof saveHasOneAssociation>;
  _isRecordChanged: OmitThisParameter<typeof _isRecordChanged>;
  isAssociationForeignKeyChanged: OmitThisParameter<typeof isAssociationForeignKeyChanged>;
  isInversePolymorphicAssociationChanged: OmitThisParameter<
    typeof isInversePolymorphicAssociationChanged
  >;
  saveBelongsToAssociation: OmitThisParameter<typeof saveBelongsToAssociation>;
  /** @internal */
  _alreadyCalled?: Record<string, boolean> | null;
}

export const AutosaveAssociation = {
  markForDestruction(this: AutosaveAssociationHost): void {
    this._markedForDestruction = true;
  },

  markedForDestruction(this: AutosaveAssociationHost): boolean {
    return this._markedForDestruction;
  },

  set destroyedByAssociation(reflection: unknown) {
    (this as unknown as AutosaveAssociationHost)._destroyedByAssociation = reflection;
  },

  get destroyedByAssociation(): unknown {
    return (this as unknown as AutosaveAssociationHost)._destroyedByAssociation;
  },

  changedForAutosave(this: AutosaveAssociationHost): boolean {
    return (
      this.isNewRecord() ||
      !!this.hasChangesToSave ||
      this.markedForDestruction() ||
      isNestedRecordsChangedForAutosave.call(this)
    );
  },

  isValidatingBelongsToFor(this: AutosaveAssociationHost, association: unknown): boolean {
    this[VALIDATING_BELONGS_TO_FOR] ??= new Map<unknown, boolean>();
    return (this[VALIDATING_BELONGS_TO_FOR] as Map<unknown, boolean>).get(association) ?? false;
  },

  isAutosavingBelongsToFor(this: AutosaveAssociationHost, association: unknown): boolean {
    this[AUTOSAVING_BELONGS_TO_FOR] ??= new Map<unknown, boolean>();
    return (this[AUTOSAVING_BELONGS_TO_FOR] as Map<unknown, boolean>).get(association) ?? false;
  },

  associatedRecordsToValidateOrSave,
  isNestedRecordsChangedForAutosave,
  validateHasOneAssociation,
  validateBelongsToAssociation,
  validateCollectionAssociation,
  isAssociationValid,
  aroundSaveCollectionAssociation,
  saveCollectionAssociation,
  saveHasOneAssociation,
  _isRecordChanged,
  isAssociationForeignKeyChanged,
  isInversePolymorphicAssociationChanged,
  saveBelongsToAssociation,
  computePrimaryKey,
  _ensureNoDuplicateErrors,
};

export function build(
  model: AbstractModel,
  reflection: AssociationReflection | ThroughReflection,
): unknown {
  return addAutosaveAssociationCallbacks.call(model, reflection);
}

export function validOptions(): string[] {
  return ["autosave"];
}

export const AssociationBuilderExtension = { build, validOptions };

/** @internal */
export async function saveCollectionAssociation(
  this: AutosaveAssociationHost,
  reflection: AssociationReflection | ThroughReflection,
): Promise<void> {
  const association = associationInstanceGet.call(
    this,
    reflection.name,
  ) as CollectionAssociation | null;
  if (!association) return;
  const autosave = reflection.options?.autosave;

  const newRecordBeforeSave = !!this._newRecordBeforeSave;

  association.resetScope();

  let records: Base[] | null = associatedRecordsToValidateOrSave.call(
    this,
    association,
    newRecordBeforeSave,
    autosave,
  );
  if (records) {
    if (autosave) {
      const recordsToDestroy = records.filter((record: Base) => record.markedForDestruction());
      for (const record of recordsToDestroy) {
        await association.destroy(record);
      }
      records = records.filter((record: Base) => !recordsToDestroy.includes(record));
    }

    for (const record of records) {
      if (record.isDestroyed?.()) continue;

      let saved = true;

      if (autosave !== false && (newRecordBeforeSave || record.isNewRecord())) {
        association.setInverseInstance(record);

        if (autosave) {
          saved = !!(await association.insertRecord(record, false));
        } else if (!reflection.isNested()) {
          const associationSaved = !!(await association.insertRecord(record));

          if (reflection.options?.validate !== false) {
            if (!associationSaved) this.errors.add(reflection.name);
            saved = associationSaved;
          }
        }
      } else if (autosave) {
        saved = !!(await record.save({ validate: false }));
      }

      if (!saved) throw new RecordInvalid(association.owner);
    }
  }
}

/** @internal */
export async function saveHasOneAssociation(
  this: AutosaveAssociationHost,
  reflection: AssociationReflection | ThroughReflection,
): Promise<unknown> {
  const association = associationInstanceGet.call(
    this,
    reflection.name,
  ) as HasOneAssociation | null;
  if (!(association && association.isLoaded())) return;

  const record = (await association.loadTarget()) as Base | null;
  if (!(record && !record.isDestroyed())) return;

  const autosave = reflection.options.autosave;

  if (autosave && record.markedForDestruction()) {
    return await record.destroy();
  } else if (autosave !== false) {
    const primaryKey = kernelArray(computePrimaryKey(reflection, this)).map(String);
    const primaryKeyValue = primaryKey.map((key) => this._readAttribute(key));
    if (!(
      (autosave && record.changedForAutosave()) ||
      _isRecordChanged(reflection, record, primaryKeyValue)
    ))
      return;

    if (!reflection.throughReflection) {
      const foreignKey = kernelArray<string>(reflection.foreignKey());
      const primaryKeyForeignKeyPairs = primaryKey.map((pk, i) => [pk, foreignKey[i] ?? null]);

      for (const [primaryKey, foreignKey] of primaryKeyForeignKeyPairs) {
        const associationId = this._readAttribute(primaryKey);
        if (!rbEqual(record.get(foreignKey), associationId)) record.set(foreignKey, associationId);
      }
      association.setInverseInstance(record);
    }

    const inverseAssociation =
      reflection.inverseOf() && record.association(reflection.inverseOf()!.name);
    if (inverseAssociation && record.isAutosavingBelongsToFor(inverseAssociation)) return;

    const saved = await record.save({ validate: !autosave });
    if (!saved && autosave) throw new Rollback();
    return saved;
  }
}

/** @internal */
export async function saveBelongsToAssociation(
  this: AutosaveAssociationHost,
  reflection: AssociationReflection | ThroughReflection,
) {
  const association = associationInstanceGet.call(
    this,
    reflection.name,
  ) as BelongsToAssociation | null;
  if (!(association && association.isLoaded() && !association.isStaleTarget())) return;

  const record = (await association.loadTarget()) as Base | null;
  if (record && !record.isDestroyed()) {
    const autosave = reflection.options.autosave;

    if (autosave && record.markedForDestruction()) {
      const foreignKey = kernelArray<string>(reflection.foreignKey());
      for (const key of foreignKey) this.set(key, null);
      return await record.destroy();
    } else if (autosave !== false) {
      let saved: unknown;
      if (record.isNewRecord() || (autosave && record.changedForAutosave())) {
        try {
          this[AUTOSAVING_BELONGS_TO_FOR] ||= new Map<unknown, boolean>();
          (this[AUTOSAVING_BELONGS_TO_FOR] as Map<unknown, boolean>).set(association, true);
          saved = await record.save({ validate: !autosave });
        } finally {
          (this[AUTOSAVING_BELONGS_TO_FOR] as Map<unknown, boolean>).set(association, false);
        }
      }

      if (association.isUpdated()) {
        const primaryKey = kernelArray(computePrimaryKey(reflection, record)).map(String);
        const foreignKey = kernelArray<string>(reflection.foreignKey());

        const primaryKeyForeignKeyPairs = primaryKey.map((pk, i) => [pk, foreignKey[i] ?? null]);
        for (const [primaryKey, foreignKey] of primaryKeyForeignKeyPairs) {
          const associationId = record._readAttribute(primaryKey);
          if (!rbEqual(this.get(foreignKey), associationId)) this.set(foreignKey, associationId);
        }
        association.loadedBang();
      }

      if (autosave) return saved;
    }
  }
}

Object.assign(AutosaveAssociation, {
  reload,
  AssociationBuilderExtension,
  [included](): void {
    BuilderAssociation.extensions.push(AssociationBuilderExtension);
  },
});

/** @internal */
export function associatedRecordsToValidateOrSave(
  this: AutosaveAssociationHost,
  association: any,
  newRecord: boolean,
  autosave: unknown,
): any[] | null {
  if (newRecord || this.customValidationContext()) {
    return association && association.target;
  } else if (autosave) {
    return association.target.filter((record: Base) => record.changedForAutosave());
  } else {
    return association.target.filter((record: Base) => record.isNewRecord());
  }
}

/** @internal */
export function isNestedRecordsChangedForAutosave(this: AutosaveAssociationHost): boolean {
  this._nestedRecordsChangedForAutosaveAlreadyCalled ||= false;
  if (this._nestedRecordsChangedForAutosaveAlreadyCalled) return false;
  try {
    this._nestedRecordsChangedForAutosaveAlreadyCalled = true;
    return Object.values<any>(this.constructor._reflections).some((reflection) => {
      if (reflection.options.autosave) {
        const association = associationInstanceGet.call(
          this,
          reflection.name,
        ) as Association | null;
        return (
          association &&
          wrap(association.target).some((record: Base) => record.changedForAutosave())
        );
      }
      return false;
    });
  } finally {
    this._nestedRecordsChangedForAutosaveAlreadyCalled = false;
  }
}

/** @internal */
export async function validateHasOneAssociation(
  this: AutosaveAssociationHost,
  reflection: AssociationReflection | ThroughReflection,
): Promise<void> {
  const association = associationInstanceGet.call(
    this,
    reflection.name,
  ) as HasOneAssociation | null;
  const record = association && (await association.reader);
  if (!(record && (record.changedForAutosave() || this.customValidationContext()))) return;

  const inverseAssociation =
    reflection.inverseOf() && record.association(reflection.inverseOf()!.name);
  if (
    inverseAssociation &&
    (record.isValidatingBelongsToFor(inverseAssociation) ||
      record.isAutosavingBelongsToFor(inverseAssociation))
  )
    return;

  await isAssociationValid.call(this, association, record);
}

/** @internal */
export async function validateBelongsToAssociation(
  this: AutosaveAssociationHost,
  reflection: AssociationReflection | ThroughReflection,
): Promise<void> {
  const association = associationInstanceGet.call(
    this,
    reflection.name,
  ) as BelongsToAssociation | null;
  const record = association && (await association.reader);
  if (!(record && (record.changedForAutosave() || this.customValidationContext()))) return;

  try {
    this[VALIDATING_BELONGS_TO_FOR] ||= new Map<unknown, boolean>();
    (this[VALIDATING_BELONGS_TO_FOR] as Map<unknown, boolean>).set(association, true);
    await isAssociationValid.call(this, association, record);
  } finally {
    (this[VALIDATING_BELONGS_TO_FOR] as Map<unknown, boolean>).set(association, false);
  }
}

/** @internal */
export async function validateCollectionAssociation(
  this: AutosaveAssociationHost,
  reflection: AssociationReflection | ThroughReflection,
): Promise<void> {
  const association = associationInstanceGet.call(
    this,
    reflection.name,
  ) as CollectionAssociation | null;
  if (association) {
    const records = associatedRecordsToValidateOrSave.call(
      this,
      association,
      this.isNewRecord(),
      reflection.options.autosave,
    );
    if (records) {
      for (const record of records) await isAssociationValid.call(this, association, record);
    }
  }
}

/** @internal */
export async function isAssociationValid(
  this: AutosaveAssociationHost,
  association: any,
  record: Base,
): Promise<boolean> {
  if (record.isDestroyed() || (association.options.autosave && record.markedForDestruction()))
    return true;

  const context = this.customValidationContext() ? this._validationContext : undefined;
  if (await record.isValid(context)) return true;

  let associatedErrors: any[];
  if (context || record.changedForAutosave()) {
    associatedErrors = record.errors.objects;
  } else {
    associatedErrors = record.errors.objects.filter(
      (error: unknown) => error instanceof AssociationsNestedError,
    );
  }

  if (association.options.autosave) {
    if ((this as object) === record) return false;
    for (const error of associatedErrors) {
      this.errors.objects.push(new AssociationsNestedError(association, error));
    }
  } else if (associatedErrors.length > 0) {
    this.errors.add(association.reflection.name);
  }

  return this.errors.isAny();
}

/** @internal */
export async function aroundSaveCollectionAssociation(
  this: AutosaveAssociationHost,
  block: () => unknown,
): Promise<unknown> {
  const previouslyNewRecordBeforeSave = (this._newRecordBeforeSave ||= false);
  this._newRecordBeforeSave = !previouslyNewRecordBeforeSave && this.isNewRecord();

  try {
    return await block();
  } finally {
    this._newRecordBeforeSave = previouslyNewRecordBeforeSave;
  }
}

/** @internal */
export function _isRecordChanged(
  reflection: AssociationReflection | ThroughReflection,
  record: Base,
  key: unknown[],
): boolean {
  return (
    record.isNewRecord() ||
    isAssociationForeignKeyChanged(reflection, record, key) ||
    isInversePolymorphicAssociationChanged(reflection, record) ||
    record.isWillSaveChangeToAttribute(reflection.foreignKey())
  );
}

/** @internal */
export function isAssociationForeignKeyChanged(
  reflection: AssociationReflection | ThroughReflection,
  record: Base,
  key: unknown[],
): boolean {
  if (reflection.isThroughReflection()) return false;

  const foreignKey = kernelArray<string>(reflection.foreignKey());
  if (!foreignKey.every((key) => record._hasAttribute(key))) return false;

  return !rbEqual(
    foreignKey.map((key) => record._readAttribute(key)),
    kernelArray(key),
  );
}

/** @internal */
export function isInversePolymorphicAssociationChanged(
  reflection: AssociationReflection | ThroughReflection,
  record: Base,
): boolean {
  if (!reflection.inverseOf()?.isPolymorphic()) return false;

  const className = record._readAttribute(reflection.inverseOf()!.foreignType!);
  return reflection.activeRecord.polymorphicName() !== className;
}

/** @internal */
export function computePrimaryKey(
  reflection: AssociationReflection | ThroughReflection,
  record: Pick<Base, "constructor">,
): string | string[] {
  let primaryKeyOptions, queryConstraints;
  if ((primaryKeyOptions = reflection.options.primaryKey)) {
    return primaryKeyOptions as string | string[];
  } else if (
    reflection.options.queryConstraints &&
    (queryConstraints = queryConstraintsList.call(record.constructor))
  ) {
    return queryConstraints;
  } else if (hasQueryConstraints.call(record.constructor) && !reflection.options.foreignKey) {
    return queryConstraintsList.call(record.constructor) as string[];
  } else if (record.constructor.isCompositePrimaryKey()) {
    const primaryKey = record.constructor.primaryKey;
    return primaryKey.includes("id") ? "id" : primaryKey;
  } else {
    return record.constructor.primaryKey;
  }
}

/** @internal */
export function _ensureNoDuplicateErrors(this: AutosaveAssociationHost): void {
  this.errors.uniqBang();
}

/** @internal */
export function defineNonCyclicMethod(
  this: AbstractModel,
  name: string,
  block: (this: Base) => any,
): void {
  if (rbModMethodDefined(this, name, false)) return;

  rbModDefineMethod(this, name, function (this: Base) {
    let result: any = true;
    this._alreadyCalled ||= {};
    if (!this._alreadyCalled[name]) {
      result = rbEnsure(
        () => {
          this._alreadyCalled![name] = true;
          return block.call(this);
        },
        () => {
          this._alreadyCalled![name] = false;
        },
      );
    }

    return result;
  });
}

/** @internal */
export function addAutosaveAssociationCallbacks(
  this: AbstractModel,
  reflection: AssociationReflection | ThroughReflection,
): void {
  const saveMethod = `:autosaveAssociatedRecordsFor_${reflection.name}`;

  if (reflection.isCollection()) {
    this.aroundSave(":aroundSaveCollectionAssociation");

    defineNonCyclicMethod.call(this, saveMethod.slice(1), async function (this: Base) {
      return this.saveCollectionAssociation(reflection);
    });
    this.afterCreate(saveMethod);
    this.afterUpdate(saveMethod);
  } else if (reflection.isHasOne()) {
    defineNonCyclicMethod.call(this, saveMethod.slice(1), async function (this: Base) {
      return this.saveHasOneAssociation(reflection);
    });
    this.afterCreate(saveMethod);
    this.afterUpdate(saveMethod);
  } else {
    defineNonCyclicMethod.call(this, saveMethod.slice(1), async function (this: Base) {
      if ((await this.saveBelongsToAssociation(reflection)) === false) kernelThrow(":abort");
    });
    this.beforeSave(saveMethod);
  }

  defineAutosaveValidationCallbacks.call(this, reflection);
}

/** @internal */
export function defineAutosaveValidationCallbacks(
  this: AbstractModel,
  reflection: AssociationReflection | ThroughReflection,
): void {
  const validationMethod = `:validateAssociatedRecordsFor_${reflection.name}`;
  if (reflection.isValidate() && !rbModMethodDefined(this, validationMethod.slice(1))) {
    let method: string;
    if (reflection.isCollection()) {
      method = "validateCollectionAssociation";
    } else if (reflection.isHasOne()) {
      method = "validateHasOneAssociation";
    } else {
      method = "validateBelongsToAssociation";
    }

    defineNonCyclicMethod.call(this, validationMethod.slice(1), function (this: Base) {
      return rbFSend(this, method, reflection);
    });
    this.validate(validationMethod);
    this.afterValidation(":_ensureNoDuplicateErrors");
  }
}
