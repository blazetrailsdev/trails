import type { AbstractModel, Base } from "./base.js";
import type { AssociationReflection, ThroughReflection } from "./reflection.js";
import "./relation.js";
import type { Relation } from "./relation.js";
import { Associations as AssociationsNamespace } from "./namespaces.js";

import { Deprecation } from "./associations/deprecation.js";
import { AssociationNotFoundError } from "./associations/errors.js";
import type { Association as AssociationInstance } from "./associations/association.js";
export { joinTableName as joinHabtmTableNames } from "./migration/join-table.js";
import { Autoload } from "@blazetrails/activesupport";
import { BelongsTo as BelongsToBuilder } from "./associations/builder/belongs-to.js";
import { HasOne as HasOneBuilder } from "./associations/builder/has-one.js";
import { HasMany as HasManyBuilder } from "./associations/builder/has-many.js";
import { HasAndBelongsToMany as HabtmBuilder } from "./associations/builder/has-and-belongs-to-many.js";
import * as Reflection from "./reflection.js";
import { include, constSet, rbCallSuper } from "@blazetrails/ruby-compat/include";

export type CollectionCallback<K extends string> =
  | string
  | ((owner: Base, record: Base) => void | false)
  | { [P in K]: (owner: Base, record: Base) => void | false };

export interface AssociationOptions {
  foreignKey?: string | string[];
  className?: string;
  anonymousClass?: typeof Base;
  primaryKey?: string | string[];
  queryConstraints?: string[];
  dependent?:
    | "destroy"
    | "destroyAsync"
    | "nullify"
    | "delete"
    | "deleteAll"
    | "restrictWithException"
    | "restrictWithError"
    | false;
  ensuringOwnerWas?: string;
  inverseOf?: string | false;
  through?: string;
  source?: string;
  sourceType?: string;
  polymorphic?: boolean;
  as?: string;
  counterCache?: boolean | string | { active?: boolean; column?: string };
  touch?: boolean | string | string[];
  autosave?: boolean;
  validate?: boolean;
  required?: boolean;
  optional?: boolean;
  default?: (owner: Base) => Base | null | Promise<Base | null>;
  beforeAdd?: CollectionCallback<"beforeAdd"> | CollectionCallback<"beforeAdd">[];
  afterAdd?: CollectionCallback<"afterAdd"> | CollectionCallback<"afterAdd">[];
  beforeRemove?: CollectionCallback<"beforeRemove"> | CollectionCallback<"beforeRemove">[];
  afterRemove?: CollectionCallback<"afterRemove"> | CollectionCallback<"afterRemove">[];
  extend?: object | object[];
  disableJoins?: boolean;
  associationForeignKey?: string;
  foreignType?: string;
  strictLoading?: boolean;
  deprecated?: boolean;
  indexErrors?: boolean | "nestedAttributesOrder";
}

export type AssociationDefinition = (AssociationReflection | ThroughReflection) & {
  readonly options: AssociationOptions & { joinTable?: string };
};

/** @internal */
export interface ReflectionLike {
  joinForeignKey: string | string[];
  throughReflection?: { joinForeignKey: string | string[] } | null;
  scope?: ((...args: any[]) => any) | null;
  klass: typeof Base;
  activeRecordPrimaryKey?: string | string[];
  isThroughReflection?: () => boolean;
  isNested?: () => boolean;
  sourceReflection?: { isBelongsTo?: () => boolean; isPolymorphic?: () => boolean } | null;
}

export class Associations {
  static belongsTo(
    this: AbstractModel,
    name: string,
    scope: ((this: Relation<any>, ...args: any[]) => any) | AssociationOptions | null = null,
    options: AssociationOptions = {},
  ): void {
    if (typeof scope === "object" && scope !== null) {
      options = scope;
      scope = null;
    }
    const reflection = BelongsToBuilder.build(
      this,
      name,
      scope,
      options as Record<string, unknown>,
    );
    Reflection.addReflection(this, name, reflection);
  }

  static hasOne(
    this: AbstractModel,
    name: string,
    scope: ((this: Relation<any>, ...args: any[]) => any) | AssociationOptions | null = null,
    options: AssociationOptions = {},
  ): void {
    if (typeof scope === "object" && scope !== null) {
      options = scope;
      scope = null;
    }
    const reflection = HasOneBuilder.build(this, name, scope, options as Record<string, unknown>);
    Reflection.addReflection(this, name, reflection);
  }

  static hasMany(
    this: AbstractModel,
    name: string,
    scope: ((this: Relation<any>, ...args: any[]) => any) | AssociationOptions | null = null,
    options: AssociationOptions = {},
    extension?: (mod: Record<string, unknown>) => void,
  ): void {
    if (typeof scope === "object" && scope !== null) {
      options = scope;
      scope = null;
    }
    const reflection = HasManyBuilder.build(
      this,
      name,
      scope,
      options as Record<string, unknown>,
      extension,
    );
    Reflection.addReflection(this, name, reflection);
  }

  static hasAndBelongsToMany(
    this: AbstractModel,
    name: string,
    scope:
      | ((this: Relation<any>, ...args: any[]) => any)
      | (AssociationOptions & { joinTable?: string })
      | null = null,
    options: AssociationOptions & { joinTable?: string } = {},
    extension?: (mod: Record<string, unknown>) => void,
  ): void {
    if (typeof scope === "object" && scope !== null) {
      options = scope;
      scope = null;
    }
    const habtmReflection = new Reflection.HasAndBelongsToManyReflection(
      name,
      scope,
      options as Record<string, unknown>,
      this,
    );

    const builder = new HabtmBuilder(name, this, options as Record<string, unknown>);

    const joinModel = builder.throughModel();

    constSet(this, joinModel.name, joinModel);

    const middleReflection = builder.middleReflection(joinModel);
    HasManyBuilder.defineCallbacks(this, middleReflection);
    Reflection.addReflection(this, middleReflection.name, middleReflection);
    middleReflection.parentReflection = habtmReflection;

    include(this, {
      destroyAssociations: async function destroyAssociations(this: any): Promise<void> {
        await this.association(middleReflection.name).deleteAll("deleteAll");
        this.association(name).reset();
        await rbCallSuper(this, destroyAssociations);
      },
    });

    const hmOptions: Record<string, unknown> = {};
    hmOptions.through = middleReflection.name;
    hmOptions.source = joinModel.rightReflection.name;

    for (const k of [
      "beforeAdd",
      "afterAdd",
      "beforeRemove",
      "afterRemove",
      "autosave",
      "validate",
      "joinTable",
      "className",
      "extend",
      "strictLoading",
      "deprecated",
    ] as const) {
      if (Object.hasOwn(options, k)) hmOptions[k] = options[k];
    }

    this.hasMany(name, scope as ((...args: any[]) => any) | null, hmOptions, extension);
    (this._reflections as Record<string, { parentReflection?: unknown }>)[name].parentReflection =
      habtmReflection;
  }
}

export function isAssociationCached(this: Base, name: string): boolean {
  return this._associationCache.has(name);
}

/** @internal */
function _buildAssociationInstance(
  this: Base,
  assocDef: AssociationDefinition,
): AssociationInstance {
  const opts = (assocDef.options ?? {}) as Record<string, unknown>;
  switch (assocDef.macro) {
    case "belongsTo":
      if (opts.polymorphic)
        return new AssociationsNamespace.BelongsToPolymorphicAssociation(this, assocDef);
      return new AssociationsNamespace.BelongsToAssociation(this, assocDef);
    case "hasOne":
      if (opts.through) return new AssociationsNamespace.HasOneThroughAssociation(this, assocDef);
      return new AssociationsNamespace.HasOneAssociation(this, assocDef);
    case "hasMany":
      if (opts.through) return new AssociationsNamespace.HasManyThroughAssociation(this, assocDef);
      return new AssociationsNamespace.HasManyAssociation(this, assocDef);
    default:
      return new AssociationsNamespace.HasManyThroughAssociation(this, assocDef);
  }
}

export async function eagerLoadBang(this: typeof AssociationsNamespace): Promise<void> {
  await Autoload.eagerLoadBang.call(this);
  await this.Preloader.eagerLoadBang();
  await this.JoinDependency.eagerLoadBang();
}

export function association(this: Base, name: string): AssociationInstance {
  const existing = associationInstanceGet.call(this, name) as AssociationInstance | null;
  if (existing) return existing;

  const ctor = this.constructor;
  const assocDef = ctor._reflectOnAssociation?.(name) as unknown as
    AssociationDefinition | undefined;
  if (!assocDef) {
    throw new AssociationNotFoundError(this, name);
  }

  const instance = _buildAssociationInstance.call(this, assocDef);
  associationInstanceSet.call(this, name, instance);
  return instance;
}

export function initializeDup(this: Base, other: unknown): void {
  this._associationCache = new Map();
  rbCallSuper(this, initializeDup, other);
}

/** @internal */
export function deprecatedAssociationsApiGuard(
  this: Base,
  association: AssociationInstance,
  methodName: string,
): void {
  Deprecation.guard(association.reflection, () => `the method ${methodName} was invoked`);
}

/** @internal */
export function reportDeprecatedAssociation(
  this: Base,
  reflection: AssociationReflection | ThroughReflection,
  { context }: { context: string },
): void {
  Deprecation.report(reflection, { context });
}

Object.assign(AssociationsNamespace, {
  initializeDup,
  deprecatedAssociationsApiGuard,
  reportDeprecatedAssociation,
});

/** @internal */
export function associationInstanceGet(
  this: Pick<Base, "_associationCache">,
  name: string,
): unknown {
  return (this._associationCache ??= new Map()).get(name) ?? null;
}

/** @internal */
export function associationInstanceSet(this: Base, name: string, association: unknown): void {
  this._associationCache.set(name, association as AssociationInstance);
}

Object.defineProperty(AssociationsNamespace, "eagerLoadBang", {
  value: eagerLoadBang,
  writable: true,
  configurable: true,
});

Object.assign(AssociationsNamespace, {
  association,
  isAssociationCached,
  associationInstanceGet,
  associationInstanceSet,
});
