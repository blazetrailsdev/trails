import type { Hash } from "@blazetrails/ruby-compat/hash";
import type { PermittedAttributes } from "@blazetrails/activemodel";
import type { PluckColumn, PluckedRow } from "../relation/calculations.js";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { extend, rbClearMethodCache } from "@blazetrails/ruby-compat/include";
import type { HasManyThroughAssociation } from "./has-many-through-association.js";
import type { Base } from "../base.js";
import { Relation } from "../relation.js";
import { QueryMethods } from "../relation/query-methods.js";
import { SpawnMethods } from "../relation/spawn-methods.js";
import {
  CollectionAssociation,
  callback as assocCallback,
  callbacksFor as assocCallbacksFor,
  type CallbackHost,
} from "./collection-association.js";
import type { PP } from "@blazetrails/ruby-compat/pp";
import type { Set } from "@blazetrails/ruby-compat/set";
import { relationClassFor } from "../relation/delegation.js";

import { stripThenable } from "@blazetrails/activesupport";
import {
  findNthFromLast as baseFindNthFromLast,
  findNthWithLimit as baseFindNthWithLimit,
  FinderMethods,
} from "../relation/finder-methods.js";
import type * as Arel from "@blazetrails/arel";
import type { Nodes, ArelNode } from "@blazetrails/arel";
import {
  singularize,
  camelize,
  constantize,
  publicInstanceMethods,
} from "@blazetrails/activesupport";
import type { AssociationDefinition } from "../associations.js";
import { Associations } from "../namespaces.js";
import { strictLoadingViolationBang } from "../core.js";
import type { Result } from "../result.js";
import { deprecator } from "../deprecator.js";

/** @ts-expect-error TS2430: docs/porting/override-arity.md, "Override signature on the instance side". */
export interface CollectionProxy<T extends Base = Base> {
  /** @noRailsEquivalent PERMANENT */
  then<TResult1 = T[], TResult2 = never>(
    onfulfilled?: ((value: T[]) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2>;
  /** @noRailsEquivalent PERMANENT */
  catch<TResult = never>(
    onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null,
  ): Promise<T[] | TResult>;
  /** @noRailsEquivalent PERMANENT */
  finally(onfinally?: (() => void) | null): Promise<T[]>;
}

type DelegatedRelationMethods<T extends Base> = {
  [
    K in keyof Omit<Relation<T>, keyof CollectionProxy<T>> as K extends `_${string}` ? never : K
  ]: Omit<Relation<T>, keyof CollectionProxy<T>>[K];
};

export type AssociationProxy<
  T extends Base = Base,
  TExtensions extends Record<string, (...args: any[]) => any> = Record<
    string,
    (...args: any[]) => any
  >,
> = CollectionProxy<T> &
  DelegatedRelationMethods<T> &
  TExtensions & {
    readonly [index: number]: T | undefined;
  };

function sameRecordList(a: Base[], b: Base[]): boolean {
  return a.length === b.length && a.every((record, i) => record.equals(b[i]));
}

export class CollectionProxy<T extends Base = Base> extends Relation<T, boolean> {
  private _association!: CollectionAssociation;
  private _assocName: string;
  private get _target(): T[] {
    return this._association._target as T[];
  }

  private set _target(records: T[]) {
    this._association._target = records;
  }

  protected override get _records(): T[] {
    return this._target;
  }

  protected override set _records(records: T[]) {
    this._target = records;
  }

  private get _targetLoaded(): boolean {
    return this._association._loaded;
  }

  private set _targetLoaded(value: boolean) {
    this._association._loaded = value;
  }
  private _scope: unknown;
  private get _replacedOrAddedTargets(): Set<T> {
    return this._association._replacedOrAddedTargets as Set<T>;
  }

  private set _replacedOrAddedTargets(value: Set<T>) {
    this._association._replacedOrAddedTargets = value as Set<Base>;
  }

  override get isLoaded(): boolean {
    return this._targetLoaded;
  }

  override get loaded(): boolean {
    return this.isLoaded;
  }

  get target(): T[] {
    return this._association.target as T[];
  }

  /** @internal */
  private get reflection(): AssociationDefinition {
    return this._association.reflection;
  }

  /** @internal */
  private get _callbackHost(): CallbackHost {
    return {
      owner: this._association.owner,
      reflection: this.reflection,
      callback: assocCallback,
      callbacksFor: assocCallbacksFor,
    };
  }

  /** @internal */
  private static _targetModelFor(
    record: Base,
    assocName: string,
    assocDef: AssociationDefinition,
  ): typeof Base {
    const className = assocDef.options.className ?? camelize(singularize(assocName));
    const ownerCtor = record.constructor as typeof Base & {
      _reflectOnAssociation?: (n: string) => { klass?: typeof Base } | null;
    };
    const richKlass = ownerCtor._reflectOnAssociation?.(assocName)?.klass;
    if (richKlass) return richKlass;
    return constantize(className) as typeof Base;
  }

  static create<T extends Base = Base>(
    model: typeof Base,
    association: CollectionAssociation,
  ): AssociationProxy<T> {
    const Ctor = relationClassFor.call(CollectionProxy, model);
    return new Ctor(model, association) as AssociationProxy<T>;
  }

  /** @internal */
  static _create<T extends Base = Base>(
    record: Base,
    assocName: string,
    assocDef: AssociationDefinition,
  ): CollectionProxy<T> {
    const targetModel = this._targetModelFor(record, assocName, assocDef);
    const Ctor = relationClassFor.call(CollectionProxy, targetModel);
    const association = record.association(assocName) as CollectionAssociation;
    return new Ctor(targetModel, association) as CollectionProxy<T>;
  }

  constructor(klass: Relation<T>["model"], association: CollectionAssociation) {
    super(klass);
    this._association = association;
    this._assocName = association.reflection.name;

    const extensions = association.extensions;
    if (extensions.length > 0) extend(this, ...extensions);
  }

  /** @internal */
  override async execQueries(): Promise<T[]> {
    return this.loadTarget();
  }

  build(attributes: Record<string, unknown>[], block?: (r: T) => void): T[];
  build(
    attributes?: Record<string, unknown> | Map<string, unknown> | PermittedAttributes,
    block?: (r: T) => void,
  ): T;
  build(
    attributes:
      | Record<string, unknown>
      | Map<string, unknown>
      | PermittedAttributes
      | Record<string, unknown>[] = {},
    block?: (r: T) => void,
  ): T | T[] {
    return this._association.build(attributes, block as (record: Base) => void) as T | T[];
  }

  new(attributes: Record<string, unknown>[], block?: (r: T) => void): T[];
  new(attributes?: Record<string, unknown> | PermittedAttributes, block?: (r: T) => void): T;
  new(
    attributes: Record<string, unknown> | PermittedAttributes | Record<string, unknown>[] = {},
    block?: (r: T) => void,
  ): T | T[] {
    return Array.isArray(attributes)
      ? this.build(attributes, block)
      : this.build(attributes, block);
  }

  async create(attributes: Record<string, unknown>[], block?: (r: T) => void): Promise<T[]>;
  async create(
    attributes?: Record<string, unknown> | PermittedAttributes,
    block?: (r: T) => void,
  ): Promise<T>;
  async create(
    attributes: Record<string, unknown> | PermittedAttributes | Record<string, unknown>[] = {},
    block?: (r: T) => void,
  ): Promise<T | T[]> {
    return (await this._association.create(
      attributes,
      block as ((record: Base) => void) | undefined,
    )) as T | T[];
  }

  async size(): Promise<number> {
    return this._association.size();
  }

  async isEmpty(): Promise<boolean> {
    return this._association.isEmpty();
  }

  push(...records: T[]): Promise<Omit<this, "then"> | false> {
    if (this.reflection.options.through) {
      return this._pushThrough(records).then(() => stripThenable(this));
    }

    return Promise.resolve(this._association.concat(...records)).then((concatResult) =>
      concatResult ? stripThenable(this) : false,
    );
  }

  private async _pushThrough(records: T[], throughScope?: unknown): Promise<void> {
    const assoc = this._association as HasManyThroughAssociation;
    const previousThroughScope = assoc._throughScope;
    if (throughScope != null) assoc._throughScope = throughScope;
    try {
      await assoc.concat(...records);
    } finally {
      assoc._throughScope = previousThroughScope;
    }
    this.resetScope();
  }

  async concat(...records: T[]): Promise<Omit<this, "then"> | false> {
    return this.push(...records);
  }

  /** @ts-expect-error TS2416: docs/porting/override-arity.md, "Override signature on the instance side". */
  async delete(...records: Array<T | number | string | bigint>): Promise<Base[] | undefined> {
    const removed = await this._association.delete(
      ...(records as Array<Base | number | string | bigint>),
    );
    this.resetScope();
    return removed;
  }

  /** @ts-expect-error TS2416: docs/porting/override-arity.md, "Override signature on the instance side". */
  async destroy(...records: Array<T | number | string | bigint>): Promise<Base[] | undefined> {
    const removed = await this._association.destroy(
      ...(records as Array<Base | number | string | bigint>),
    );
    this.resetScope();
    return removed;
  }

  async clear(): Promise<Omit<this, "then">> {
    await this.deleteAll();
    return stripThenable(this);
  }

  async isInclude(record: T): Promise<boolean> {
    return !!(await this._association.isInclude(record));
  }

  override last(): Promise<T | null>;
  override last(limit: number): Promise<T[]>;
  override async last(limit?: number): Promise<T | T[] | null> {
    if (this.isFindFromTarget()) await this.loadTarget();
    return FinderMethods.last.call(this as never, limit);
  }

  override take(): Promise<T | null>;
  override take(limit: number): Promise<T[]>;
  override async take(limit?: number): Promise<T | T[] | null> {
    if (this.isFindFromTarget()) await this.loadTarget();
    return super.take(limit as number);
  }

  /** @internal */
  override async findNthWithLimit(index: number, limit: number): Promise<T[]> {
    if (this.isFindFromTarget()) await this.loadTarget();
    return (await baseFindNthWithLimit.call(this as never, index, limit)) as T[];
  }

  /** @internal */
  override async findNthFromLast(index: number): Promise<T | null> {
    if (this.isFindFromTarget()) await this.loadTarget();
    return (await baseFindNthFromLast.call(this as never, index)) as T | null;
  }

  async replace(otherArray: T[]): Promise<T[] | undefined> {
    const association = this._association;
    return (await association.replace(otherArray)) as T[] | undefined;
  }

  async destroyAll(): Promise<T[]> {
    const records = (await this._association.destroyAll()) as T[];
    this.resetScope();
    return records;
  }

  override find(block: (record: T) => unknown): Promise<T | null>;
  override find(ids: unknown[]): Promise<T[]>;
  override find(id: unknown): Promise<T>;
  override find(...ids: unknown[]): Promise<T | T[]>;
  override async find(...args: unknown[]): Promise<T | T[] | null> {
    if (typeof args[args.length - 1] === "function") return super.find(...args);
    return (await this._association.find(...args)) as T | T[];
  }

  override pluck<K extends PluckColumn<T>>(column: K): Promise<T[K][]>;
  override pluck<K extends [PluckColumn<T>, PluckColumn<T>, ...PluckColumn<T>[]]>(
    ...columns: K
  ): Promise<PluckedRow<T, K>[]>;
  override pluck(
    ...columnNames: Array<string | Arel.Attribute | Nodes.NamedFunction | Nodes.SqlLiteral>
  ): Promise<unknown[]>;
  /** @missingRailsName class — PERMANENT */
  override async pluck(
    ...columnNames: Array<string | Arel.Attribute | Nodes.NamedFunction | Nodes.SqlLiteral>
  ): Promise<unknown[]> {
    if (this.proxyAssociation.isViolatesStrictLoading()) {
      strictLoadingViolationBang({
        owner: this.proxyAssociation.owner.constructor,
        reflection: this.proxyAssociation.reflection,
      });
    }

    return this.isNullScope() ? this.scope().pluck(...columnNames) : super.pluck(...columnNames);
  }

  async reload(): Promise<Omit<this, "then">> {
    await this.proxyAssociation.reload(true);
    this.resetScope();
    return stripThenable(this);
  }

  override reset(): this {
    super.reset();
    this._targetLoaded = false;
    this._target = [];
    this._replacedOrAddedTargets.clear();
    this.resetScope();
    return this;
  }

  scope(): any {
    return (this._scope ??= this._association.scope());
  }
  async loadTarget(): Promise<T[]> {
    return (await this._association.loadTarget()) as T[];
  }

  /** @internal */
  isNullScope(): boolean {
    return this._association.isNullScope();
  }

  /** @internal */
  isFindFromTarget(): boolean {
    return this._association.isFindFromTarget();
  }

  override inspect(): string | Promise<string> {
    if (this.isFindFromTarget()) {
      const loadTarget = this._association.loadTarget();
      if (loadTarget instanceof Promise) return loadTarget.then(() => super.inspect());
    }
    return super.inspect();
  }

  override async prettyPrint(pp: PP): Promise<void> {
    if (this.isFindFromTarget()) await this.loadTarget();
    return super.prettyPrint(pp);
  }

  async createBang(attributes: Record<string, unknown>[], block?: (r: T) => void): Promise<T[]>;
  async createBang(
    attributes?: Record<string, unknown> | PermittedAttributes,
    block?: (r: T) => void,
  ): Promise<T>;
  async createBang(
    attributes: Record<string, unknown> | PermittedAttributes | Record<string, unknown>[] = {},
    block?: (r: T) => void,
  ): Promise<T | T[]> {
    return (await this._association.createBang(
      attributes,
      block as ((record: Base) => void) | undefined,
    )) as T | T[];
  }

  async deleteAll(dependent?: string): Promise<number> {
    const count = await this._association.deleteAll(dependent);
    this.resetScope();
    return count;
  }

  override async calculate(
    operation: "count",
    column?: string,
  ): Promise<number | Hash<unknown, number>>;
  override async calculate(
    operation: "sum",
    column: string | ArelNode | number | null,
  ): Promise<number | bigint | Hash<unknown, number | bigint>>;
  override async calculate(
    operation: "average" | "minimum" | "maximum",
    column: string,
  ): Promise<unknown | null | Hash<unknown, unknown>>;
  override async calculate(
    operation: string,
    columnName?: string | ArelNode | number | null,
  ): Promise<unknown> {
    return this.isNullScope()
      ? this.scope().calculate(operation, columnName)
      : super.calculate(operation, columnName);
  }

  get proxyAssociation(): CollectionAssociation {
    return this._association;
  }

  async records(): Promise<T[]> {
    return this.loadTarget();
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  override get _isRecordsSynchronous(): boolean {
    return super._isRecordsSynchronous || !this._association.isFindTarget();
  }

  override async equals(other: unknown): Promise<boolean | undefined> {
    const loadTarget = await this.loadTarget();
    if (Array.isArray(other)) {
      return sameRecordList(loadTarget, other as Base[]);
    }
    const otherEquals = (other as { equals?: (o: unknown) => unknown } | null)?.equals;
    if (typeof otherEquals === "function") {
      return (await otherEquals.call(other, loadTarget)) as boolean | undefined;
    }
    return false;
  }

  async append(...records: T[]): Promise<Omit<this, "then"> | false> {
    return this.push(...records);
  }

  prepend(..._args: any[]): never {
    throw new NoMethodError("prepend on association is not defined. Please use <<, push or append");
  }

  resetScope(): this {
    this._offsets = null;
    this._take = null;
    this._scope = null;
    return this;
  }

  override async insert(...args: Parameters<Relation<T>["insert"]>): Promise<Result> {
    if (this._association?.target?.some((r) => r.isNewRecord())) {
      const associationName = this._association.reflection.name;
      deprecator().warn(`Using insert on association ${associationName} with unpersisted records
is deprecated and will be removed in Rails 8.2.
The unpersisted records will be lost after this operation.
Please either persist your records first or store them separately before
calling insert.
`);
      return this.scope().insert(...args);
    } else {
      const result = await this.scope().insert(...args);
      return (this.reset(), result);
    }
  }

  override async insertAll(...args: Parameters<Relation<T>["insertAll"]>): Promise<Result> {
    if (this._association?.target?.some((r) => r.isNewRecord())) {
      const associationName = this._association.reflection.name;
      deprecator().warn(`Using insertAll on association ${associationName} with unpersisted records
is deprecated and will be removed in Rails 8.2.
The unpersisted records will be lost after this operation.
Please either persist your records first or store them separately before
calling insertAll.
`);
      return this.scope().insertAll(...args);
    } else {
      const result = await this.scope().insertAll(...args);
      return (this.reset(), result);
    }
  }

  override async insertBang(...args: Parameters<Relation<T>["insertBang"]>): Promise<Result> {
    if (this._association?.target?.some((r) => r.isNewRecord())) {
      const associationName = this._association.reflection.name;
      deprecator().warn(`Using insertBang on association ${associationName} with unpersisted records
is deprecated and will be removed in Rails 8.2.
The unpersisted records will be lost after this operation.
Please either persist your records first or store them separately before
calling insertBang.
`);
      return this.scope().insertBang(...args);
    } else {
      const result = await this.scope().insertBang(...args);
      return (this.reset(), result);
    }
  }

  override async insertAllBang(...args: Parameters<Relation<T>["insertAllBang"]>): Promise<Result> {
    if (this._association?.target?.some((r) => r.isNewRecord())) {
      const associationName = this._association.reflection.name;
      deprecator()
        .warn(`Using insertAllBang on association ${associationName} with unpersisted records
is deprecated and will be removed in Rails 8.2.
The unpersisted records will be lost after this operation.
Please either persist your records first or store them separately before
calling insertAllBang.
`);
      return this.scope().insertAllBang(...args);
    } else {
      const result = await this.scope().insertAllBang(...args);
      return (this.reset(), result);
    }
  }

  override async upsert(...args: Parameters<Relation<T>["upsert"]>): Promise<Result> {
    if (this._association?.target?.some((r) => r.isNewRecord())) {
      const associationName = this._association.reflection.name;
      deprecator().warn(`Using upsert on association ${associationName} with unpersisted records
is deprecated and will be removed in Rails 8.2.
The unpersisted records will be lost after this operation.
Please either persist your records first or store them separately before
calling upsert.
`);
      return this.scope().upsert(...args);
    } else {
      const result = await this.scope().upsert(...args);
      return (this.reset(), result);
    }
  }

  override async upsertAll(...args: Parameters<Relation<T>["upsertAll"]>): Promise<Result> {
    if (this._association?.target?.some((r) => r.isNewRecord())) {
      const associationName = this._association.reflection.name;
      deprecator().warn(`Using upsertAll on association ${associationName} with unpersisted records
is deprecated and will be removed in Rails 8.2.
The unpersisted records will be lost after this operation.
Please either persist your records first or store them separately before
calling upsertAll.
`);
      return this.scope().upsertAll(...args);
    } else {
      const result = await this.scope().upsertAll(...args);
      return (this.reset(), result);
    }
  }
}

/** @internal */
export const MIXIN_PUBLIC_INSTANCE_METHODS = [QueryMethods, SpawnMethods].flatMap((klass) =>
  publicInstanceMethods(klass, false),
);

const ownPublicInstanceMethods = publicInstanceMethods(CollectionProxy, false);

const delegateMethods = MIXIN_PUBLIC_INSTANCE_METHODS.filter(
  (name) => !ownPublicInstanceMethods.includes(name) && name !== "select",
).concat(["scoping", "values", "loadAsync"]);

const valueAccessorNames = [
  ...Relation.MULTI_VALUE_METHODS.map((name) => `${name}Values`),
  ...Relation.SINGLE_VALUE_METHODS.map((name) => `${name}Value`),
  ...Relation.CLAUSE_METHODS.map((name) => `${name}Clause`),
];

for (const name of valueAccessorNames) {
  Object.defineProperty(CollectionProxy.prototype, name, {
    get(this: CollectionProxy<Base>): unknown {
      return (this.scope() as Record<string, unknown>)[name];
    },
    set(this: CollectionProxy<Base>, value: unknown) {
      (this.scope() as Record<string, unknown>)[name] = value;
    },
    configurable: true,
  });
  rbClearMethodCache();
}

for (const name of delegateMethods) {
  Object.defineProperty(CollectionProxy.prototype, name, {
    value: function (this: CollectionProxy<Base>, ...args: unknown[]): unknown {
      const scope = this.scope() as Record<string, (...a: unknown[]) => unknown>;
      return scope[name](...args);
    },
    writable: true,
    configurable: true,
  });
  rbClearMethodCache();
}

Associations.CollectionProxy = CollectionProxy;
