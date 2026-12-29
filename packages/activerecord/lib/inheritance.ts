import type { AbstractModel, Base } from "./base.js";
import { ActiveRecordError, NameError, SubclassNotFound } from "./errors.js";
import { ActiveRecord } from "./namespaces.js";
import type { IndexedRow } from "./result.js";
import {
  classAttribute,
  constantize,
  included,
  isPlainObject,
  isPresent,
  safeConstantize,
} from "@blazetrails/activesupport";
import { ArgumentError, type PermittedAttributes } from "@blazetrails/activemodel";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbClassSuperclass, rbModName, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { demodulize } from "@blazetrails/activesupport";
import { applicationRecordClass, setApplicationRecordClass } from "./active-record.js";
import { discriminateClassForRecord as persistenceDiscriminateClassForRecord } from "./persistence.js";
import { reloadSchemaFromCache as modelSchemaReloadSchemaFromCache } from "./model-schema.js";

export interface Inheritance {
  readonly storeFullClassName: boolean;
  readonly storeFullStiClass: boolean;
}

export const Inheritance = {
  [included](base: object): void {
    classAttribute.call(base, "storeFullClassName", { instanceWriter: false, default: true });
    classAttribute.call(base, "storeFullStiClass", { instanceWriter: false, default: true });

    setBaseClass(base as typeof Base);
  },
  ensureProperType,
};

/**
 * @internal
 * @inventedArm if — PERMANENT
 */
export function computeType(baseClass: AbstractModel, typeName: string): typeof Base {
  if (typeName.startsWith("::")) {
    return constantize(typeName) as typeof Base;
  } else {
    const klass = baseClass as typeof Base & { _typeCandidatesCache: Map<string, string> };
    if (!Object.hasOwn(klass, "_typeCandidatesCache")) {
      klass._typeCandidatesCache = new Map();
    }
    const typeCandidate = klass._typeCandidatesCache.get(typeName);
    let typeConstant: typeof Base | null | undefined;
    if (
      typeCandidate != null &&
      (typeConstant = safeConstantize(typeCandidate) as typeof Base | null | undefined) != null
    ) {
      return typeConstant;
    }

    const candidates: string[] = [];
    const name = rbModName(baseClass)!;
    for (const match of name.matchAll(/::|$/g)) {
      candidates.unshift(`${name.slice(0, match.index)}::${typeName}`);
    }
    candidates.push(typeName);

    for (const candidate of candidates) {
      const constant = safeConstantize(candidate) as typeof Base | null | undefined;
      if (constant != null && candidate === rbModName(constant)) {
        klass._typeCandidatesCache.set(typeName, candidate);
        return constant;
      }
    }

    throw new NameError(`uninitialized constant ${candidates[0]}`, candidates[0]);
  }
}

export function isDescendsFromActiveRecord(this: AbstractModel): boolean {
  if (this === ActiveRecord.Base) {
    return false;
  } else if (rbClassSuperclass(this)!.isAbstractClass()) {
    return rbClassSuperclass(this)!.isDescendsFromActiveRecord();
  } else {
    return (
      rbClassSuperclass(this) === ActiveRecord.Base ||
      !Object.keys(this.columnsHash()).includes(this.inheritanceColumn as string)
    );
  }
}

export function isBaseClass(modelClass: AbstractModel): boolean {
  return modelClass.baseClass === modelClass;
}

const _SCHEMA_WRITERS = [
  "tableName",
  "primaryKey",
  "sequenceName",
  "inheritanceColumn",
  "ignoredColumns",
  "onlyColumns",
] as const;

/** @noRailsEquivalent PERMANENT */
function _assignStaticFields(modelClass: AbstractModel): void {
  const chain: object[] = [];
  for (
    let k: object | null = modelClass;
    k && k !== ActiveRecord.Base;
    k = Object.getPrototypeOf(k)
  ) {
    chain.unshift(k);
  }
  for (const k of chain) {
    for (const name of _SCHEMA_WRITERS) {
      const field = Object.getOwnPropertyDescriptor(k, name);
      if (field === undefined || !("value" in field)) continue;
      delete (k as Record<string, unknown>)[name];
      (k as Record<string, unknown>)[name] = field.value;
    }
  }
}

/** @internal */
export function setBaseClass(modelClass: AbstractModel): void {
  const klass = modelClass as typeof Base & { _computedBaseClass?: typeof Base };
  if (modelClass === ActiveRecord.Base) {
    klass._computedBaseClass = klass;
  } else {
    if (!(modelClass.prototype instanceof ActiveRecord.Base)) {
      throw new ActiveRecordError(
        `${modelClass.name} doesn't belong in a hierarchy descending from ActiveRecord`,
      );
    }

    const superclass = rbClassSuperclass(modelClass)!;
    if (superclass === ActiveRecord.Base || superclass.isAbstractClass()) {
      klass._computedBaseClass = klass;
    } else {
      klass._computedBaseClass = baseClass.call(superclass);
    }
  }
}

export function stiName(modelClass: AbstractModel): string | null {
  const name = rbModName(modelClass);
  const klass = modelClass as typeof Base & {
    storeFullStiClass?: boolean;
    storeFullClassName?: boolean;
  };
  return klass.storeFullStiClass && klass.storeFullClassName ? name : demodulize(name!);
}

export function polymorphicName(modelClass: AbstractModel): string {
  const base = baseClass.call(modelClass);
  const name = rbModName(base)!;
  const klass = modelClass as typeof Base & { storeFullClassName?: boolean };
  return klass.storeFullClassName ? name : demodulize(name);
}

export function baseClass(this: AbstractModel): typeof Base {
  if (!Object.hasOwn(this, "_computedBaseClass")) {
    _assignStaticFields(this);
    setBaseClass(this);
  }
  return (this as typeof Base & { _computedBaseClass: typeof Base })._computedBaseClass;
}

type AbstractClassHost = { _abstractClass: boolean };

export const ClassMethods: ThisType<AbstractClassHost> & {
  abstractClass: boolean;
  isAbstractClass(this: object): boolean;
} = {
  get abstractClass(): boolean {
    return Object.hasOwn(this, "_abstractClass") ? this._abstractClass : false;
  },

  set abstractClass(value: boolean) {
    this._abstractClass = value;
  },

  isAbstractClass(this: object): boolean {
    const field = Object.getOwnPropertyDescriptor(this, "abstractClass");
    if (field && "value" in field) return field.value === true;
    return (
      Object.hasOwn(this, "_abstractClass") && (this as AbstractClassHost)._abstractClass === true
    );
  },
};

/** @internal */
export function findStiClass(this: AbstractModel, typeName: string): typeof Base {
  typeName = this.baseClass.typeForAttribute(this.inheritanceColumn).cast(typeName) as string;

  const subclass = this.stiClassFor(typeName);

  if (!(subclass === this || this.descendants.includes(subclass))) {
    throw new SubclassNotFound(
      `Invalid single-table inheritance type: ${rbModName(subclass)} is not a subclass of ${rbModName(this)}`,
    );
  }

  return subclass;
}

export function isFinderNeedsTypeCondition(
  modelClass: AbstractModel & { _finderNeedsTypeCondition?: boolean },
): boolean {
  if (
    !Object.hasOwn(modelClass, "_finderNeedsTypeCondition") ||
    modelClass._finderNeedsTypeCondition == null
  ) {
    modelClass._finderNeedsTypeCondition = !modelClass.isDescendsFromActiveRecord();
  }
  return modelClass._finderNeedsTypeCondition === true;
}

export function primaryAbstractClass(modelClass: AbstractModel): void {
  if (applicationRecordClass() && applicationRecordClass()!.name !== modelClass.name) {
    throw new ArgumentError(
      `The \`primary_abstract_class\` is already set to ${applicationRecordClass()!.name}. ` +
        "There can only be one `primary_abstract_class` in an application.",
    );
  }
  modelClass.abstractClass = true;
  setApplicationRecordClass(modelClass);
}

export function stiClassFor(modelClass: AbstractModel, typeName: string): typeof Base {
  const klass = modelClass as typeof Base & {
    storeFullStiClass?: boolean;
    storeFullClassName?: boolean;
  };
  let subclass: typeof Base;
  try {
    if (klass.storeFullStiClass && klass.storeFullClassName) {
      subclass = constantize(typeName) as typeof Base;
    } else {
      subclass = modelClass.computeType(typeName);
    }
  } catch (cause) {
    if (!(cause instanceof NameError)) throw cause;
    throw new SubclassNotFound(
      `The single-table inheritance mechanism failed to locate the subclass: '${typeName}'. ` +
        `This error is raised because the column '${modelClass.inheritanceColumn}' is reserved for storing the class in case of inheritance. ` +
        "Please rename this column if you didn't intend it to be used for storing the inheritance class " +
        `or overwrite ${rbModName(modelClass)}.inheritanceColumn to use another column for that information. ` +
        `If you wish to disable single-table inheritance for ${rbModName(modelClass)} set ` +
        `${rbModName(modelClass)}.inheritanceColumn to nil`,
      { cause },
    );
  }
  return subclass;
}

export function polymorphicClassFor(modelClass: AbstractModel, name: string): typeof Base {
  const klass = modelClass as typeof Base & { storeFullClassName?: boolean };
  if (klass.storeFullClassName) {
    return constantize(name) as typeof Base;
  }
  return modelClass.computeType(name);
}

export function dup(this: AbstractModel): typeof Base {
  const other = rbCallSuper(this, dup) as typeof Base;
  setBaseClass(other);
  return other;
}

Object.assign(ClassMethods, { dup });

export function initializeClone(this: AbstractModel, other: unknown): void {
  rbCallSuper(this, initializeClone, other);
  setBaseClass(this);
}

Object.assign(ClassMethods, { initializeClone });

/** @internal */
export function reloadSchemaFromCache(
  this: AbstractModel & { _finderNeedsTypeCondition?: boolean | null },
  recursive = true,
): void {
  this._finderNeedsTypeCondition = null;
  modelSchemaReloadSchemaFromCache.call(this as never, recursive);
}

export function initializeDup(this: Base, other: unknown): void {
  rbCallSuper(this, initializeDup, other);
  ensureProperType.call(this);
}

/** @internal */
export function initializeInternalsCallback(this: Base): void {
  rbCallSuper(this, initializeInternalsCallback);
  ensureProperType.call(this);
}

Object.assign(Inheritance, { initializeDup, initializeInternalsCallback });

/** @internal */
export function ensureProperType(this: Base): void {
  const klass = this.constructor;
  if (klass.isFinderNeedsTypeCondition()) {
    this._writeAttribute(klass.inheritanceColumn as string, klass.stiName());
  }
}

/** @internal */
export function discriminateClassForRecord(
  this: AbstractModel,
  record: Record<string, unknown> | IndexedRow,
): AbstractModel {
  if (this.usingSingleTableInheritance(record)) {
    return this.findStiClass(hashAref(record, this.inheritanceColumn) as string);
  } else {
    return persistenceDiscriminateClassForRecord.call(this, record);
  }
}

/** @internal */
export function usingSingleTableInheritance(
  this: AbstractModel,
  record: Record<string, unknown> | IndexedRow,
): boolean {
  return (
    isPresent(hashAref(record, this.inheritanceColumn)) &&
    this._hasAttribute(this.inheritanceColumn as string)
  );
}

/** @internal */
export function typeCondition(modelClass: AbstractModel, table: any = modelClass.arelTable): any {
  const stiColumn = table.get(modelClass.inheritanceColumn);
  const stiNames = ([modelClass] as (typeof Base)[])
    .concat(modelClass.descendants)
    .map((klass) => stiName(klass));

  return modelClass.predicateBuilder.build(stiColumn, stiNames);
}

/** @internal */
export function subclassFromAttributes(this: AbstractModel, attrs: unknown): typeof Base | null {
  if (rbObjRespondTo(attrs, "isPermitted")) {
    attrs = (attrs as PermittedAttributes).toH();
  }

  if (attrs instanceof Map || isPlainObject(attrs)) {
    const subclassName = hashAref(attrs, this.inheritanceColumn);

    if (isPresent(subclassName)) {
      return this.findStiClass(subclassName as string);
    }
  }
  return null;
}
