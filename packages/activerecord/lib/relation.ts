import { numericAbs as abs, type Float } from "@blazetrails/ruby-compat/numeric";
import { Time as RubyTime } from "@blazetrails/date";
import { loadSerializedAttributes } from "./type/serialized.js";
import {
  IsolatedExecutionState,
  isBlank,
  isPresent,
  stripThenable,
  type Thenless,
} from "@blazetrails/activesupport";
import { Digest } from "@blazetrails/activesupport/digest";
import { rbEnsure } from "@blazetrails/ruby-compat/ensure";
import { hashAset, hashDelete, hasKey } from "@blazetrails/ruby-compat/hash";
import { isModuleIncluded } from "@blazetrails/ruby-compat/include";
import { rtest } from "@blazetrails/ruby-compat/object";
import { rbObjHash } from "@blazetrails/ruby-compat/rb-hash";
import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import { Range } from "@blazetrails/ruby-compat/range";
import { Enumerable, type Each } from "@blazetrails/ruby-compat/enumerable";
import { rbObjClone } from "@blazetrails/ruby-compat/include";
import { rbDeclareIvar, toS } from "@blazetrails/ruby-compat/object";
import { isEmpty } from "@blazetrails/ruby-compat/ruby-empty";
import { RelationMethods as SignedIdRelationMethods } from "./signed-id.js";
import { RelationMethods as TokenForRelationMethods } from "./token-for.js";
import { ARRAY_METHOD_TABLE } from "@blazetrails/ruby-compat/array";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { rbClearMethodCache } from "@blazetrails/ruby-compat/method-cache";
import { toYaml } from "@blazetrails/ruby-compat/yaml";
import type { Psych } from "@blazetrails/ruby-compat/psych";
import * as Arel from "@blazetrails/arel";
import { Table, SelectManager, Nodes, sql, star, type ArelNode } from "@blazetrails/arel";
import type { Base } from "./base.js";
import { ActiveRecordError, ReadOnlyError, RecordNotUnique, Rollback } from "./errors.js";
import { deprecator } from "./deprecator.js";
import { max, min } from "@blazetrails/ruby-compat/comparable";
import { groupBy } from "@blazetrails/ruby-compat/enumerable";
import { ArgumentError, awaitingAssignment } from "@blazetrails/activemodel";
import type { PermittedAttributes, SerializeOptions } from "@blazetrails/activemodel";

import { applyThenable } from "./relation/thenable.js";
import { QueryAttribute } from "./relation/query-attribute.js";
import {
  wrap,
  any,
  compactBlank,
  extractOptionsBang,
  indexBy,
  many,
} from "@blazetrails/activesupport";

export { Range };
import {
  WhereChain,
  QueryMethods,
  type UnscopeArg,
  type ExceptSkip,
  type AssociationSpec,
  type CheckedHash,
  type UncheckedColumns,
  type JoinSpec,
  type OrderArg,
  type WithArg,
} from "./relation/query-methods.js";
import * as _qm from "./relation/query-methods.js";
import { Batches } from "./relation/batches.js";
import {
  ClassSpecificRelation,
  create as _delegationCreate,
  Delegation,
  type ToSentenceOptions,
  type ToXmlOptions,
  isClassAccessor,
} from "./relation/delegation.js";
import { ActiveRecord, Associations } from "./namespaces.js";
import { Preloader } from "./associations/preloader.js";
import { InsertAll, type InsertAllOptions } from "./insert-all.js";
import { Result } from "./result.js";
import { isSchemaLoaded } from "./model-schema.js";
import { FutureResult, Complete } from "./future-result.js";
import { ScopeRegistry } from "./scoping.js";
import { PredicateBuilder } from "./relation/predicate-builder.js";
import { include, type Included } from "@blazetrails/activesupport";
import {
  Calculations,
  type CalculationMethods,
  type Grouped,
  type GroupedParts,
  type GroupKeyOf,
  type GroupParts,
  type PluckColumn,
  type PluckedRow,
} from "./relation/calculations.js";
import { FinderMethods } from "./relation/finder-methods.js";
import { SpawnMethods } from "./relation/spawn-methods.js";
import { FromClause } from "./relation/from-clause.js";
import { TableMetadata } from "./table-metadata.js";
import { WhereClause } from "./relation/where-clause.js";
import type { BatchEnumerator } from "./relation/batches/batch-enumerator.js";
import {
  type TouchAllArgs,
  type TouchAllOptions,
  type CounterCacheTouchOption,
} from "./timestamp.js";
import { Explain } from "./explain.js";
import type { ExplainOption } from "./connection-adapters/abstract/database-statements.js";
import type { AbstractAdapter as DatabaseAdapter } from "./connection-adapters/abstract-adapter.js";
import type { PP } from "@blazetrails/ruby-compat/pp";
import type { JoinDependency } from "./associations/join-dependency.js";
import type { PreloadedBy } from "./associations/singular-association.js";
import {
  DeferredIdsIn,
  DeferredIdsNotIn,
  ensureSchemasLoaded,
  modelsAwaitingSchema,
  type PendingNone,
} from "./relation/predicate-builder/deferred-distinct-pk-in.js";
import { AliasTracker } from "./associations/alias-tracker.js";
import type { Hash } from "@blazetrails/ruby-compat/hash";
import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";

export type LoadedRelation<R> = Thenless<R>;

/** @internal */
export type IsGrouped<R> = 0 extends 1 & R
  ? false
  : R extends { asyncCount(): Promise<infer C> }
    ? [C] extends [number]
      ? false
      : [number] extends [C]
        ? boolean
        : true
    : boolean;

/** @internal */
export type FindEachOptions = {
  start?: unknown;
  finish?: unknown;
  batchSize?: number;
  errorOnIgnore?: boolean;
  cursor?: string | string[];
  order?: ":asc" | ":desc" | (":asc" | ":desc")[];
};

export type InBatchesOptions = {
  of?: number;
  start?: unknown;
  finish?: unknown;
  order?: ":asc" | ":desc" | (":asc" | ":desc")[];
  cursor?: string | string[];
  errorOnIgnore?: boolean;
  load?: boolean;
  useRanges?: boolean | null;
};

/** @internal */
export type EnumerablePattern<T extends Base> =
  ((record: T) => boolean) | (new (...args: never[]) => Base);

function valuesEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((element, i) => valuesEqual(element, b[i]))
    );
  }
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return false;
  const x = a as { equals?: (o: unknown) => unknown; eql?: (o: unknown) => unknown };
  if (typeof x.equals === "function") return x.equals(b) === true;
  if (typeof x.eql === "function") return Boolean(x.eql(b));
  if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every(
    (key) =>
      Object.hasOwn(b, key) &&
      valuesEqual((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]),
  );
}

export type ValueMethod =
  | (typeof Relation.MULTI_VALUE_METHODS)[number]
  | (typeof Relation.SINGLE_VALUE_METHODS)[number]
  | (typeof Relation.CLAUSE_METHODS)[number];

export type ValuesHash = {
  includes?: AssociationSpec[];
  eagerLoad?: AssociationSpec[];
  preload?: AssociationSpec[];
  select?: (string | ArelNode)[];
  group?: string[];
  order?: Array<string | ArelNode>;
  joins?: (AssociationSpec | string | Nodes.Join)[];
  leftOuterJoins?: AssociationSpec[];
  references?: string[];
  extending?: Array<Record<string, (...args: never[]) => unknown>>;
  unscope?: UnscopeArg[];
  optimizerHints?: string[];
  annotate?: string[];
  with?: Array<{ name: string; expression: Nodes.Node; recursive: boolean }>;
  limit?: number | string | null;
  offset?: number | string | null;
  lock?: string | null;
  readonly?: boolean;
  reordering?: boolean;
  strictLoading?: boolean;
  reverseOrder?: boolean;
  distinct?: boolean;
  createWith?: Record<string, unknown>;
  skipQueryCache?: boolean;
  where?: WhereClause;
  having?: WhereClause;
  from?: FromClause;
};

declare const relationNameBrand: unique symbol;

export type RelationName = string | { readonly [relationNameBrand]: never };

/** @internal */
export class ExplainProxy<T extends M, M extends Base = T> {
  private readonly _relation: Relation<T, boolean, M>;
  private readonly _options: ExplainOption[];

  constructor(relation: Relation<T, boolean, M>, options: ExplainOption[]) {
    this._relation = relation;
    this._options = options;
  }

  inspect(): Promise<string> {
    return this.execExplain(() => this._relation.execQueries());
  }

  average(columnName: string | ArelNode): Promise<string> {
    return this.execExplain(() => this._relation.average(columnName));
  }

  count(columnName?: string | ArelNode): Promise<string> {
    return this.execExplain(() => this._relation.count(columnName));
  }

  first(limit?: number): Promise<string> {
    return this.execExplain(() => this._relation.first(limit));
  }

  last(limit?: number): Promise<string> {
    return this.execExplain(() => this._relation.last(limit));
  }

  maximum(columnName: string | ArelNode): Promise<string> {
    return this.execExplain(() => this._relation.maximum(columnName));
  }

  minimum(columnName: string | ArelNode): Promise<string> {
    return this.execExplain(() => this._relation.minimum(columnName));
  }

  pluck(...columnNames: Parameters<CalculationMethods<false>["pluck"]>): Promise<string> {
    return this.execExplain(() => this._relation.pluck(...columnNames));
  }

  sum(identityOrColumn?: string | ArelNode): Promise<string> {
    return this.execExplain(() => this._relation.sum(identityOrColumn));
  }

  private async execExplain(block: () => unknown): Promise<string> {
    const queries = await this._relation.collectingQueriesForExplain(async () => block());
    return this._relation.execExplain(queries, this._options);
  }
}

const ENUMERABLE_DELEGATES = {
  detect: fetch<<T>(records: T[], ifNone: undefined, fn: (record: T) => unknown) => T | undefined>(
    ARRAY_METHOD_TABLE,
    "detect",
  ),

  reject: fetch<<T>(records: T[], fn: (record: T) => boolean) => T[]>(ARRAY_METHOD_TABLE, "reject"),

  sortBy: fetch<<T>(records: T[], key: (record: T) => any) => T[]>(ARRAY_METHOD_TABLE, "sortBy"),

  indexBy,

  compactBlank,
};

/** @perf 11x — PERMANENT */
const _placeholderFields: object = Object.create(null);

type ScopeRegistryLike = {
  currentScope(model: unknown, skipInheritedScope?: boolean): unknown;
  setCurrentScope(model: unknown, scope: unknown): void;
  globalCurrentScope(model: unknown, skipInheritedScope?: boolean): unknown;
  setGlobalCurrentScope(model: unknown, scope: unknown): void;
};

/** @perf 8x — PERMANENT */
const CLASS_SPECIFIC_RELATION_HANDLER: ProxyHandler<object> = {
  get(target: object, prop: string | symbol, receiver: any) {
    if (prop === Symbol.iterator) return receiver._isRecordsSynchronous ? _enumIterator : undefined;
    const value = Reflect.get(target, prop, receiver);
    if (
      value !== undefined ||
      typeof prop === "symbol" ||
      Reflect.has(target, prop) ||
      !isModuleIncluded(receiver.constructor, ClassSpecificRelation)
    ) {
      return value;
    }
    if (/^(0|[1-9]\d*)$/.test(prop)) {
      return receiver._isRecordsSynchronous
        ? (receiver.target ?? receiver._records)[Number(prop)]
        : receiver.records().then((records: unknown[]) => records[Number(prop)]);
    }
    const enumerable = ENUMERABLE_METHODS[prop];
    if (enumerable) {
      return (...args: unknown[]) => {
        const records = receiver.each(() => {});
        return records instanceof Promise
          ? records.then((records: unknown[]) => enumerable([...records], args))
          : enumerable([...records], args);
      };
    }
    if (isClassAccessor(receiver.model, prop)) return receiver.methodMissing(prop);
    if (receiver.respondToMissing(prop, false)) {
      return (...args: unknown[]) => receiver.methodMissing(prop, ...args);
    }
    return value;
  },
  set(target: object, prop: string | symbol, value: unknown, receiver: object) {
    if (typeof prop === "string" && prop.startsWith("_")) {
      Object.defineProperty(_placeholderFields, prop, {
        value: undefined,
        writable: true,
        configurable: true,
      });
    }
    return Reflect.set(target, prop, value, receiver);
  },
  has(target: object, prop: string | symbol) {
    if (prop === Symbol.iterator) return false;
    if (Reflect.has(target, prop)) return true;
    if (typeof prop === "symbol") return false;
    return Object.hasOwn(ENUMERABLE_METHODS, prop);
  },
};

export class Relation<
  T extends M,
  G extends boolean = false,
  M extends Base = T,
  P extends readonly unknown[] = unknown[],
> {
  declare static WhereClause: typeof WhereClause;
  declare static QueryAttribute: typeof QueryAttribute;
  static create = _delegationCreate;

  static readonly MULTI_VALUE_METHODS = [
    "includes",
    "eagerLoad",
    "preload",
    "select",
    "group",
    "order",
    "joins",
    "leftOuterJoins",
    "references",
    "extending",
    "unscope",
    "optimizerHints",
    "annotate",
    "with",
  ] as const;

  static readonly SINGLE_VALUE_METHODS = [
    "limit",
    "offset",
    "lock",
    "readonly",
    "reordering",
    "strictLoading",
    "reverseOrder",
    "distinct",
    "createWith",
    "skipQueryCache",
  ] as const;

  static readonly INVALID_METHODS_FOR_UPDATE_AND_DELETE_ALL = [
    "distinct",
    "with",
    "with_recursive",
  ] as const;

  static readonly CLAUSE_METHODS = ["where", "having", "from"] as const;

  static readonly VALUE_METHODS: readonly ValueMethod[] = [
    ...Relation.MULTI_VALUE_METHODS,
    ...Relation.SINGLE_VALUE_METHODS,
    ...Relation.CLAUSE_METHODS,
  ];

  private _model: typeof Base & (new (attributes?: any, block?: any) => M);
  /** @internal */
  _values: ValuesHash = {};
  /** @internal */
  _withIsRecursive = false;
  /** @internal */
  _none = false;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _pendingNone: readonly PendingNone[] = [];
  skipPreloadingValue = false;
  private _loaded = false;
  private _delegateToModel = false;
  private _recordsStore: T[] = [];
  protected get _records(): T[] {
    return this._recordsStore;
  }

  protected set _records(records: T[]) {
    this._recordsStore = records;
  }
  /** @internal */
  _offsets: Record<number, T | null> | null = null;
  private _futureResult:
    FutureResult | Complete | Promise<{ rows: Result } | { error: unknown }> | null = null;
  /**
   * @internal
   * @noRailsEquivalent CONVERGEABLE relation-load-result-and-deferred-distinct-pk-names-converge
   */
  _loadResult: Promise<T[]> | null = null;
  private _loadToken = 0;

  private _joinDependency: JoinDependency | null = null;
  /**
   * @internal
   * @noRailsEquivalent CONVERGEABLE relation-load-result-and-deferred-distinct-pk-names-converge
   */
  _fromLimitedIds: [from: object, ids: unknown[]] | null = null;

  private _table: Table;

  constructor(
    model: typeof Base & (new (attributes?: any, block?: any) => M),
    {
      table = null,
      predicateBuilder = null,
      values = {},
    }: {
      table?: Table | Nodes.TableAlias | null;
      predicateBuilder?: PredicateBuilder | null;
      values?: ValuesHash;
    } = {},
  ) {
    if (table) {
      predicateBuilder ||= model.predicateBuilder.with(new TableMetadata(model, table));
    } else {
      table = model.arelTable;
      predicateBuilder ||= model.predicateBuilder;
    }

    this._model = model;
    this._table = table as Table;
    this._values = values;
    this._predicateBuilder = predicateBuilder;
  }

  inspect(): string | Promise<string> {
    const subject = this.isLoaded
      ? this.isScheduled || this._loadResult
        ? this.records()
        : this._records
      : this.annotate("loading for inspect");
    const inspectEntries = (records: T[]): string => {
      const entries = records
        .slice(0, min([this.limitValue, 11].filter((x) => x != null)) as number)
        .map((record) => record.inspect());
      if (entries.length === 11) entries[10] = "...";
      return `#<${(this.constructor as typeof Relation).name} [${entries.join(", ")}]>`;
    };
    if (Array.isArray(subject)) return inspectEntries(subject);
    return (
      subject instanceof Promise
        ? subject
        : subject.take(min([this.limitValue, 11].filter((x) => x != null)) as number)
    ).then(inspectEntries);
  }

  async prettyPrint(pp: PP): Promise<void> {
    const subject = this.isLoaded ? await this.records() : this.annotate("loading for pp");
    const entries = (
      Array.isArray(subject)
        ? subject.slice(0, min([this.limitValue, 11].filter((x) => x != null)) as number)
        : await subject.take(min([this.limitValue, 11].filter((x) => x != null)) as number)
    ) as (T | string)[];
    if (entries.length === 11) entries[10] = "...";
    await pp.pp(entries);
  }

  get isReadonly(): boolean | null {
    return this.readonlyValue;
  }

  get isLocked(): string | Nodes.SqlLiteral | boolean | null {
    return this.lockValue;
  }

  get isLoaded(): boolean {
    return this._loaded;
  }

  /** @inventedArm if — PERMANENT */
  reset(): this {
    this._arel = null;
    this._fromLimitedIds = null;
    this._loaded = false;
    this._delegateToModel = false;
    this._offsets = null;
    this._take = null;
    this._records = [];
    this._shouldEagerLoad = null;
    this._cacheKeys = null;
    this._cacheVersions = null;
    this._loadToken += 1;
    if (this._futureResult instanceof FutureResult) this._futureResult.cancel();
    this._futureResult = null;
    this._loadResult = null;
    return this;
  }

  async reload(): Promise<LoadedRelation<this>> {
    this.reset();
    await this.load();
    return stripThenable(this);
  }

  async records(): Promise<T[]> {
    await this.load();
    return this._records;
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  get _isRecordsSynchronous(): boolean {
    return this.isLoaded && !this.isScheduled && !this._loadResult;
  }

  /**
   * @inventedArm synchronize — PERMANENT
   * @inventedArm if — PERMANENT
   * @inventedArm if — PERMANENT
   * @inventedArm if — PERMANENT
   * @inventedArm if — PERMANENT
   * @inventedArm if — PERMANENT
   * @inventedArm loadSerializedAttributes — PERMANENT
   * @inventedArm ensureSchemaLoaded — CONVERGEABLE activerecord-converge-schema-load-and-primary-key-convergeable-receipts
   * @inventedArm _materializeDeferredDistinctPkPredicates — PERMANENT
   */
  loadAsync(): Relation<T, G, M, P> {
    this._model.connectionPool().withConnectionSync((c: DatabaseAdapter) => {
      if (!c.isAsyncEnabled()) {
        const token = this._loadToken;
        void (async () =>
          c.lock.synchronize(() => {
            if (this._loadResult) return;
            const loaded = this.load();
            this._loaded = true;
            return loaded;
          }))().catch(() => {
          if (token === this._loadToken) this._loaded = false;
        });
        return;
      }

      if (!this.isLoaded) {
        const async = !c.currentTransaction().joinable;
        const from: unknown = this.fromClause.value;
        if (
          !isSchemaLoaded.call(this._model) ||
          (from instanceof Relation && from._isDeferredDistinctPkSubquery()) ||
          this.whereClause.predicates.some(
            (node) => node instanceof DeferredIdsNotIn || node instanceof DeferredIdsIn,
          )
        ) {
          const token = this._loadToken;
          const scheduling = (async () =>
            c.lock.synchronize(async () => {
              await this._model.ensureSchemaLoaded();
              await this._materializeDeferredDistinctPkPredicates();
              if (token !== this._loadToken) return Result.empty();
              const result = this.execMainQuery(async);
              if (result instanceof Result || result instanceof Promise) return result;
              if (this._futureResult === scheduling) {
                this._futureResult = result;
                return Result.empty();
              }
              return result instanceof FutureResult ? result.result() : result.result;
            }))().then(
            (rows) => ({ rows }),
            (error: unknown) => ({ error }),
          );
          this._futureResult = scheduling;
          this._loaded = true;
          return;
        }

        const result = this.execMainQuery(async);
        if (result instanceof Result) {
          const records = this.instantiateRecords(result);
          this.loadRecords(records);
          const prewarm: Promise<T[]> = (async () => {
            for (const record of records) {
              const loading = loadSerializedAttributes(record);
              if (loading) await loading;
            }
            return records;
          })().finally(() => {
            if (this._loadResult === prewarm) this._loadResult = null;
          });
          this._loadResult = prewarm;
        } else if (result instanceof Promise) {
          this._futureResult = result.then(
            (rows) => ({ rows }),
            (error: unknown) => ({ error }),
          );
        } else {
          this._futureResult = result;
        }
        this._loaded = true;
      }
    });
    return this;
  }

  build(attributes: Record<string, unknown>[], block?: (r: M) => void): M[];
  build(attributes?: Record<string, unknown> | PermittedAttributes, block?: (r: M) => void): M;
  build(
    attributes: Record<string, unknown> | PermittedAttributes | Record<string, unknown>[] = {},
    block?: (r: M) => void,
  ): M | M[] {
    if (Array.isArray(attributes)) {
      return attributes.map((a) => this.build(a, block));
    }
    const restoring = block ? this.currentScopeRestoringBlock(block) : undefined;
    const modelClass = this._model;
    const prev = ScopeRegistry.currentScope(modelClass);
    modelClass.setCurrentScope(this);
    try {
      return this._new(attributes, restoring);
    } finally {
      modelClass.setCurrentScope(prev);
    }
  }

  async create(
    attributes: Record<string, unknown>[],
    block?: (r: M) => void | Promise<void>,
  ): Promise<M[]>;
  async create(
    attributes?: Record<string, unknown> | PermittedAttributes,
    block?: (r: M) => void | Promise<void>,
  ): Promise<M>;
  async create(
    attributes: Record<string, unknown> | PermittedAttributes | Record<string, unknown>[] = {},
    block?: (r: M) => void | Promise<void>,
  ): Promise<M | M[]> {
    if (Array.isArray(attributes)) {
      const records: M[] = [];
      for (const a of attributes) {
        records.push(await this.create(a, block));
      }
      return records;
    }
    const restoring = this.currentScopeRestoringBlock(block);
    return await this.scoping(() => this._create(attributes, restoring));
  }

  async createBang(
    attributes: Record<string, unknown>[],
    block?: (r: M) => void | Promise<void>,
  ): Promise<M[]>;
  async createBang(
    attributes?: Record<string, unknown> | PermittedAttributes,
    block?: (r: M) => void | Promise<void>,
  ): Promise<M>;
  async createBang(
    attributes: Record<string, unknown> | PermittedAttributes | Record<string, unknown>[] = {},
    block?: (r: M) => void | Promise<void>,
  ): Promise<M | M[]> {
    if (Array.isArray(attributes)) {
      const records: M[] = [];
      for (const a of attributes) {
        records.push(await this.createBang(a, block));
      }
      return records;
    }
    const restoring = this.currentScopeRestoringBlock(block);
    return await this.scoping(() => this._createBang(attributes, restoring));
  }

  /** @noRailsEquivalent PERMANENT */
  async toYaml(): Promise<string> {
    await this.load();
    return toYaml(this);
  }

  encodeWith(coder: Psych.Coder): void {
    coder.representSeq(null, this._records);
  }

  async size(): Promise<number> {
    if (this.isLoaded) return (await this.records()).length;
    return this.count(":all") as Promise<number>;
  }

  async isEmpty(): Promise<boolean> {
    if (this.isNullRelation()) return true;

    if (this.isLoaded) {
      return (await this.records()).length === 0;
    } else {
      return !(await this.isExists());
    }
  }

  async isAny(...args: EnumerablePattern<T>[]): Promise<boolean> {
    if (this.isNullRelation()) return false;

    if (isPresent(args))
      return Enumerable.prototype.isAny.call<Each<T, Promise<T[]>>, unknown[], Promise<boolean>>(
        this,
        ...args,
      );
    return !(await this.isEmpty());
  }

  async isMany(predicate?: (record: T) => boolean): Promise<boolean> {
    if (this.isNullRelation()) return false;

    if (predicate !== undefined) return many(await this.toArray(), predicate);
    if (this.isLoaded) return many(await this.records());
    return (await this.limitedCount()) > 1;
  }

  async isOne(...args: EnumerablePattern<T>[]): Promise<boolean> {
    if (this.isNullRelation()) return false;

    if (isPresent(args))
      return Enumerable.prototype.isOne.call<Each<T, Promise<T[]>>, unknown[], Promise<boolean>>(
        this,
        ...args,
      );
    if (this.isLoaded) return (await this.records()).length === 1;
    return (await this.limitedCount()) === 1;
  }

  async isBlank(): Promise<boolean> {
    return isBlank(await this.records());
  }

  async detect(fn: (record: T) => unknown): Promise<T | undefined> {
    return ENUMERABLE_DELEGATES.detect(await this.toArray(), undefined, fn);
  }

  async reject(fn: (record: T) => boolean): Promise<T[]> {
    return ENUMERABLE_DELEGATES.reject(await this.toArray(), fn);
  }

  async sortBy(key: (record: T) => any): Promise<T[]> {
    return ENUMERABLE_DELEGATES.sortBy(await this.toArray(), key);
  }

  async groupBy<K>(fn: (record: T) => K): Promise<Hash<K, T[]>> {
    return groupBy(await this.toArray(), fn);
  }

  async indexBy<K>(fn: (record: T) => K): Promise<Hash<K, T>> {
    return ENUMERABLE_DELEGATES.indexBy(await this.toArray(), fn);
  }

  async compactBlank(): Promise<T[]> {
    return ENUMERABLE_DELEGATES.compactBlank(await this.toArray());
  }

  async isExclude(object: T): Promise<boolean> {
    return !(await this.isInclude(object));
  }

  /**
   * @inventedArm if — PERMANENT
   * @inventedArm if — PERMANENT
   * @inventedArm if — PERMANENT
   * @inventedArm try — PERMANENT
   */
  async load(block?: (record: T) => void): Promise<LoadedRelation<this>> {
    if (this._loadResult) await this._loadResult;
    if (!this.isLoaded || this.isScheduled) {
      const token = this._loadToken;
      const loadResult = this.withConnection(() => this.execQueries(block));
      this._loadResult = loadResult;
      let records: T[];
      try {
        records = await loadResult;
      } finally {
        if (this._loadResult === loadResult) this._loadResult = null;
      }
      if (token === this._loadToken) this.loadRecords(records);
    }
    return stripThenable(this);
  }

  toAry(): T[] | null {
    return this._isRecordsSynchronous ? Array.from(this as Iterable<T>) : null;
  }

  async toArray(): Promise<T[]> {
    return [...(await this.records())];
  }

  /**
   * @internal
   * @inventedArm if — PERMANENT
   * @inventedArm if — PERMANENT
   * @inventedArm if — PERMANENT
   * @inventedArm if — PERMANENT
   * @inventedArm if — PERMANENT
   * @inventedArm throw — PERMANENT
   * @inventedArm loadSerializedAttributes — PERMANENT
   */
  async execQueries(block?: (record: T) => void): Promise<T[]> {
    if (rtest(this.lockValue) && this.model.currentPreventingWrites()) {
      throw new ReadOnlyError("Lock query attempted while in readonly mode");
    }

    return this.skipQueryCacheIfNecessary(async () => {
      await this._model.ensureSchemaLoaded();

      if (!this.isScheduled) await this._materializeDeferredDistinctPkPredicates();

      const token = this._loadToken;

      let rows: Result;
      if (this.isScheduled) {
        const future = this._futureResult!;
        this._futureResult = null;
        if (future instanceof Promise) {
          const settled = await future;
          if ("error" in settled) throw settled.error;
          rows = settled.rows;
        } else {
          rows = await (future instanceof FutureResult ? future.result() : future);
        }
      } else {
        rows = await this.execMainQuery();
      }
      if (token !== this._loadToken) return [];
      const records = this.instantiateRecords(rows, block);
      const seen = new Set<object>();
      for (const record of records) {
        const loading = loadSerializedAttributes(record, seen);
        if (loading) await loading;
      }

      if (!this.skipPreloadingValue) {
        await this.preloadAssociations(records);
        if (token !== this._loadToken) return [];
      }

      if (this.readonlyValue) {
        for (const record of records) {
          record._readonly = true;
        }
      }
      if (this.strictLoadingValue != null) {
        for (const record of records) {
          record._strictLoading = this.strictLoadingValue;
        }
      }

      return records;
    });
  }

  /** @missingRailsCall with_connection — PERMANENT */
  private execMainQuery(async = false): Result | Promise<Result> | FutureResult | Complete {
    if (this._none) {
      if (async) {
        return FutureResult.wrap(Result.empty());
      } else {
        return Result.empty();
      }
    }

    return this.skipQueryCacheIfNecessary(() => {
      if (this.whereClause.isContradiction()) {
        return Result.empty();
      } else if (this.isEagerLoading) {
        return this.model.connectionPool().withConnectionSync((c: DatabaseAdapter) => {
          return this.applyJoinDependency({}, (relation, joinDependency) => {
            if (relation.isNullRelation()) {
              return Result.empty();
            } else {
              joinDependency.applyColumnAliases(relation);
              this._joinDependency = joinDependency;
              return c.selectAll(relation.arel(), `${this.model.name} Eager Load`, [], { async });
            }
          });
        });
      } else {
        return this.model.connectionPool().withConnectionSync((c: DatabaseAdapter) => {
          return this.model._queryBySql(c, this.arel(), [], { async });
        });
      }
    }) as Result | Promise<Result> | FutureResult | Complete;
  }

  private referencesEagerLoadedTables(): boolean {
    let joinedTables = this.buildJoins([]).flatMap((join: Nodes.Join) =>
      join instanceof Nodes.StringJoin
        ? this.tablesInString(join.left as Nodes.SqlLiteral)
        : [(join.left as unknown as { name: string }).name],
    );

    joinedTables.push(String(this.table.name));

    joinedTables = joinedTables.map((name) => name.toLowerCase());

    return !isEmpty(
      this.referencesValues
        .map((ref) => (isSymbol(ref) ? symbolToS(ref) : toS(ref)))
        .filter((ref) => !joinedTables.includes(ref)),
    );
  }

  private tablesInString(string: Nodes.SqlLiteral | string): string[] {
    if (isBlank(string)) return [];
    const matches = string.toString().match(/[a-zA-Z_][\w.]+(?=.?\.)/g) ?? [];
    return matches.map((s) => s.toLowerCase()).filter((s) => s !== "raw_sql_");
  }

  private limitedCount(): Promise<number> {
    if (this.limitValue != null) return this.count() as Promise<number>;
    return this.limit(2).count() as Promise<number>;
  }

  /** @noRailsEquivalent PERMANENT */
  async *[Symbol.asyncIterator](): AsyncIterableIterator<T> {
    const records = await this.toArray();
    for (const record of records) {
      yield record;
    }
  }

  explain(...options: ExplainOption[]): ExplainProxy<T, M> {
    return new ExplainProxy(this, options);
  }

  async updateAll(
    updates:
      Record<string, unknown> | Map<string | symbol, unknown> | string | [string, ...unknown[]],
  ): Promise<number> {
    if (isBlank(updates)) throw new ArgumentError("Empty list of attributes to change");
    if (this.isNullRelation()) return 0;

    const invalidMethods = Relation.INVALID_METHODS_FOR_UPDATE_AND_DELETE_ALL.filter((method) => {
      const value = (this._values as Record<string, unknown>)[method];
      return method === "distinct" ? Boolean(value) : any((value ?? []) as unknown[]);
    });
    if (any(invalidMethods)) {
      deprecator().warn(
        `\`${invalidMethods.join(", ")}\` is not supported by \`update_all\` and was never included in the generated query.\n\nCalling \`${invalidMethods.join(", ")}\` with \`update_all\` will raise an error in Rails 8.2.\n`,
      );
    }

    let values: [Nodes.Node, unknown][] | Nodes.SqlLiteral;
    if (typeof updates !== "string" && !Array.isArray(updates)) {
      if (
        this.model.lockingEnabled &&
        !hasKey(updates, this.model.lockingColumn) &&
        !hasKey(updates, Symbol.for(this.model.lockingColumn))
      ) {
        const attr = this.table.get(this.model.lockingColumn);
        hashAset(updates, String(attr.name), this._incrementAttribute(attr));
      }
      values = await this._substituteValues(
        updates instanceof Map ? [...updates] : Object.entries(updates),
      );
    } else {
      values = sql(this.model.sanitizeSqlForAssignment(updates, String(this.table.name)));
    }

    return this.model.withConnection(async (c) => {
      const arel = this.isEagerLoading ? (await this.applyJoinDependency()).arel() : this.arel();
      arel.source.left = this.table;
      const primaryKey = this.primaryKey;
      const key = this.model.isCompositePrimaryKey()
        ? (primaryKey as string[]).map((pk) => this.table.get(pk))
        : this.table.get((primaryKey as string | null) ?? null);
      const stmt = arel.compileUpdate(values, key).ast;
      const count = await c.update(stmt, `${this.model.name} Update All`);
      this.reset();
      return count;
    });
  }

  async destroyAll(): Promise<T[]> {
    const recs = await this.records();
    for (const record of recs) {
      await record.destroy();
    }
    this.reset();
    return recs;
  }

  async deleteAll(): Promise<number> {
    if (this.isNullRelation()) return 0;

    const invalidMethods = Relation.INVALID_METHODS_FOR_UPDATE_AND_DELETE_ALL.filter((method) => {
      const value = (this._values as Record<string, unknown>)[method];
      return method === "distinct" ? Boolean(value) : any((value ?? []) as unknown[]);
    });
    if (invalidMethods.length > 0) {
      throw new ActiveRecordError(`delete_all doesn't support ${invalidMethods.join(", ")}`);
    }

    return this.model.withConnection(async (c) => {
      const arel = this.isEagerLoading ? (await this.applyJoinDependency()).arel() : this.arel();
      arel.source.left = this.table;
      const primaryKey = this.model.primaryKey;
      const key = this.model.isCompositePrimaryKey()
        ? (primaryKey as string[]).map((pk) => this.table.get(pk))
        : this.table.get((primaryKey as string | null) ?? null);
      const stmt = arel.compileDelete(key).ast;

      const count = await c.delete(stmt, `${this.model.name} Delete All`);
      this.reset();
      return count;
    });
  }

  async touchAll(...names: TouchAllArgs): Promise<number> {
    const options = extractOptionsBang(names as unknown[]) as TouchAllOptions;
    rbGetKwargs(options, ["time"]);
    const { time = null } = options;

    return this.updateAll(
      await this.model.touchAttributesWithTime(...(names as string[]), { time }),
    );
  }

  async findOrCreateBy(
    attributes: Record<string, unknown> | PermittedAttributes,
    block?: (r: M) => void | Promise<void>,
  ): Promise<T | M> {
    return (await this.findBy(attributes)) || this.createOrFindBy(attributes, block);
  }

  async findOrCreateByBang(
    attributes: Record<string, unknown> | PermittedAttributes,
    block?: (r: M) => void | Promise<void>,
  ): Promise<T | M> {
    return (await this.findBy(attributes)) || this.createOrFindByBang(attributes, block);
  }

  async createOrFindBy(
    attributes: Record<string, unknown> | PermittedAttributes,
    block?: (r: M) => void | Promise<void>,
  ): Promise<T | M> {
    return this.withConnection(async (connection) => {
      try {
        let record!: M;
        await this.transaction(
          async () => {
            record = await this.create(attributes, block);
            if (!rtest(record._lastTransactionReturnStatus)) throw new Rollback();
          },
          { requiresNew: true },
        );
        return record;
      } catch (e) {
        if (!(e instanceof RecordNotUnique)) throw e;
        if (connection.isTransactionOpen()) {
          return this.rewhere(attributes)
            .lock(await connection.createOrFindByLock())
            .takeBang();
        }
        return this.findByBang(attributes);
      }
    });
  }

  async createOrFindByBang(
    attributes: Record<string, unknown> | PermittedAttributes,
    block?: (r: M) => void | Promise<void>,
  ): Promise<T | M> {
    return this.withConnection(async (connection) => {
      try {
        let record!: M;
        await this.transaction(
          async () => {
            record = await this.createBang(attributes, block);
            if (!rtest(record._lastTransactionReturnStatus)) throw new Rollback();
          },
          { requiresNew: true },
        );
        return record;
      } catch (e) {
        if (!(e instanceof RecordNotUnique)) throw e;
        if (connection.isTransactionOpen()) {
          return this.rewhere(attributes)
            .lock(await connection.createOrFindByLock())
            .takeBang();
        }
        return this.findByBang(attributes);
      }
    });
  }

  async findOrInitializeBy(
    attributes: Record<string, unknown> | PermittedAttributes,
    block?: (r: M) => void | Promise<void>,
  ): Promise<T | M> {
    return (
      (await this.findBy(attributes)) ||
      awaitingAssignment(attributes, block, (block) => this.new(attributes, block))
    );
  }

  async firstOrCreate(
    attributes?: Record<string, unknown>,
    block?: (r: M) => void | Promise<void>,
  ): Promise<T | M> {
    return (await this.first()) || this.create(attributes, block);
  }

  async firstOrCreateBang(
    attributes?: Record<string, unknown>,
    block?: (r: M) => void | Promise<void>,
  ): Promise<T | M> {
    return (await this.first()) || this.createBang(attributes, block);
  }

  async firstOrInitialize(
    attributes?: Record<string, unknown>,
    block?: (r: M) => void | Promise<void>,
  ): Promise<T | M> {
    return (
      (await this.first()) ||
      awaitingAssignment((attributes ??= {}), block, (block) => this.new(attributes, block))
    );
  }

  async insertAll(
    attributes: Record<string, unknown>[],
    options?: {
      uniqueBy?: string | string[];
      returning?: InsertAllOptions["returning"];
      recordTimestamps?: boolean;
    },
  ): Promise<Result> {
    return InsertAll.execute(this, attributes, {
      uniqueBy: options?.uniqueBy,
      onDuplicate: ":skip",
      returning: options?.returning,
      recordTimestamps: options?.recordTimestamps,
    });
  }

  async upsertAll(
    attributes: Record<string, unknown>[],
    options?: {
      uniqueBy?: string | string[];
      updateOnly?: string | string[];
      onDuplicate?: ":skip" | ":update" | Nodes.SqlLiteral;
      returning?: InsertAllOptions["returning"];
      recordTimestamps?: boolean;
    },
  ): Promise<Result> {
    return InsertAll.execute(this, attributes, {
      uniqueBy: options?.uniqueBy,
      updateOnly: options?.updateOnly,
      onDuplicate: options?.onDuplicate ?? ":update",
      returning: options?.returning,
      recordTimestamps: options?.recordTimestamps,
    });
  }

  scopeForCreate(): Record<string, unknown> {
    const hash = this.whereClause.toH(this.model.tableName, { equalityOnly: true });
    if (Object.keys(this.createWithValue).length > 0) {
      for (const [k, v] of Object.entries(this.createWithValue)) hash[k] = v;
    }
    return hash;
  }

  whereValuesHash(
    relationTableName: string | null = this.model.tableName,
  ): Record<string, unknown> {
    return this.whereClause.toH(relationTableName);
  }

  /**
   * @internal
   * @noRailsEquivalent CONVERGEABLE relation-load-result-and-deferred-distinct-pk-names-converge
   */
  _isDeferredDistinctPkSubquery(): boolean {
    if (this.groupValues.length > 0) return false;
    if (!this.isEagerLoading) return false;
    if (!this.hasLimitOrOffset) return false;
    return !this._eagerJoinDependencyIsLimitable(
      QueryMethods.constructJoinDependency.call(
        this,
        [...new Set([...this.eagerLoadValues, ...this.includesValues])],
        Nodes.OuterJoin,
      ),
    );
  }

  /**
   * @internal
   * @noRailsEquivalent CONVERGEABLE relation-load-result-and-deferred-distinct-pk-names-converge
   */
  _buildDeferredDistinctPkInlineSubquery(): SelectManager {
    const basePk = this._model.primaryKey ?? "id";
    const jd = QueryMethods.constructJoinDependency.call(
      this,
      [...new Set([...this.eagerLoadValues, ...this.includesValues])],
      Nodes.OuterJoin,
    );
    return this._limitedDistinctRelation(jd, basePk).arel();
  }

  /**
   * @internal
   * @noRailsEquivalent CONVERGEABLE relation-load-result-and-deferred-distinct-pk-names-converge
   */
  async _materializeDistinctPkIds(): Promise<unknown[]> {
    const basePk = this._model.primaryKey ?? "id";
    const jd = QueryMethods.constructJoinDependency.call(
      this,
      [...new Set([...this.eagerLoadValues, ...this.includesValues])],
      Nodes.OuterJoin,
    );
    if (jd.reflections.length === 0) return [];
    return this.withConnection((c) => this._materializeLimitedIds(c, jd, basePk));
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _materializeDeferredDistinctPkPredicates(): Promise<void> | void {
    if (this.isNullRelation()) return;
    const predicates = this.whereClause.predicates;
    const from: unknown = this.fromClause.value;
    const deferredFrom = from instanceof Relation && from._isDeferredDistinctPkSubquery();
    const cold = !isSchemaLoaded.call(this._model);
    const awaiting = modelsAwaitingSchema(this);
    if (
      !cold &&
      awaiting.length === 0 &&
      !deferredFrom &&
      !predicates.some((node) => node instanceof DeferredIdsNotIn || node instanceof DeferredIdsIn)
    ) {
      return;
    }
    return (async () => {
      await ensureSchemasLoaded(new Set(cold ? [this._model, ...awaiting] : awaiting));
      if (deferredFrom) {
        this._arel = null;
        this._fromLimitedIds = [from, await from._materializeDistinctPkIds()];
      }
      for (let i = 0; i < predicates.length; i++) {
        const node = predicates[i];
        if (node instanceof DeferredIdsNotIn || node instanceof DeferredIdsIn) {
          const ids: unknown[] = [];
          for (const rel of node.innerRelations) {
            ids.push(...(await rel.ids()));
          }
          if (node.left instanceof Nodes.Grouping) {
            const key = (node.left.expr as Arel.Attribute[]).map((attribute) => attribute.name);
            const clause = new WhereClause(
              this.predicateBuilder.buildFromHash(new Map([[key, ids]])),
            );
            const built = (node instanceof DeferredIdsNotIn ? clause.invert() : clause).predicates;
            const at = predicates.indexOf(node);
            if (at === -1) continue;
            predicates.splice(at, 1, ...built);
            i = at + built.length - 1;
            continue;
          }
          const attribute = node.left as Arel.Attribute;
          const built = this.predicateBuilder.build(attribute, ids);
          predicates[i] = node instanceof DeferredIdsNotIn ? built.invert() : built;
        }
      }
    })();
  }

  /**
   * @missingRailsCall apply_join_dependency — PERMANENT
   * @missingRailsCall with_connection — PERMANENT
   */
  toSql(): string {
    return this._model.connectionPool().withConnectionSync(
      (conn: DatabaseAdapter) =>
        conn.unpreparedStatement(() => {
          if (this.isEagerLoading) {
            return conn.toSql(this._buildEagerOperandManager());
          } else {
            return conn.toSql(this.arel());
          }
        }) as string,
    );
  }

  private instantiateRecords(rows: Result, block?: (record: T) => void): T[] {
    if (rows.isEmpty()) return [];

    if (this.isEagerLoading) {
      const records = this._joinDependency!.instantiate(
        rows,
        this.strictLoadingValue,
        block,
      ) as T[];
      this._joinDependency = null;
      return records;
    }

    return this._model._loadFromSql(rows, block as ((record: M) => void) | undefined) as T[];
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _applyEagerJoinDependency(options?: {
    eagerLoading?: boolean;
    limitedIds?: unknown[];
  }): Relation<M, G, M, P>;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _applyEagerJoinDependency<R>(
    options: { eagerLoading?: boolean; limitedIds?: unknown[] },
    block: (relation: Relation<M, G, M, P>, joinDependency: JoinDependency) => R,
  ): R;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _applyEagerJoinDependency<R>(
    {
      eagerLoading = this.groupValues.length === 0,
      limitedIds,
    }: { eagerLoading?: boolean; limitedIds?: unknown[] } = {},
    block?: (relation: Relation<M, G, M, P>, joinDependency: JoinDependency) => R,
  ): R | Relation<M, G, M, P> {
    const jd = QueryMethods.constructJoinDependency.call(
      this,
      [...new Set([...this.eagerLoadValues, ...this.includesValues])],
      Nodes.OuterJoin,
    );
    let rel = this.except("includes", "eagerLoad", "preload");
    QueryMethods.joinsBang.call(rel, jd);
    if (
      eagerLoading &&
      this.hasLimitOrOffset &&
      !(
        this.usingLimitableReflections(jd.reflections) &&
        this.usingLimitableReflections(
          QueryMethods.constructJoinDependency.call(
            this,
            _qm.selectAssociationList
              .call(this, this.joinsValues, null)
              .concat(_qm.selectAssociationList.call(this, this.leftOuterJoinsValues, null)),
            null,
          ).reflections,
        )
      )
    ) {
      const basePk: string | string[] = this._model.primaryKey ?? "id";
      if (Array.isArray(basePk)) {
        const tuples = limitedIds as unknown[][] | undefined;
        basePk.forEach((column, i) => {
          const ids =
            tuples !== undefined
              ? tuples.map((tuple) => tuple[i])
              : this._limitedDistinctRelation(jd, column).arel();
          rel = rel.where(this.table.get(column).in(ids));
        });
      } else {
        const ids = limitedIds ?? this._limitedDistinctRelation(jd, basePk).arel();
        rel = rel.where(this.table.get(basePk).in(ids));
      }
      rel.limitValue = null;
      rel.offsetValue = null;
    }
    if (block) {
      return block(rel, jd);
    } else {
      return rel;
    }
  }

  private _eagerJoinDependencyIsLimitable(jd: JoinDependency): boolean {
    return (
      this.usingLimitableReflections(jd.reflections) &&
      this.usingLimitableReflections(
        QueryMethods.constructJoinDependency.call(
          this,
          _qm.selectAssociationList
            .call(this, this.joinsValues, null)
            .concat(_qm.selectAssociationList.call(this, this.leftOuterJoinsValues, null)),
          null,
        ).reflections,
      )
    );
  }

  private _limitedDistinctRelation(
    jd: JoinDependency,
    basePk: string | string[],
    distinctSelectSql?: string,
  ): Relation<M, G, M, P> {
    const relation = this.except("includes", "eagerLoad", "preload");
    QueryMethods.joinsBang.call(relation, jd);
    const values =
      distinctSelectSql !== undefined
        ? [new Nodes.SqlLiteral(distinctSelectSql)]
        : (Array.isArray(basePk) ? basePk : [basePk]).map((column) => this.table.get(column));
    const limited = relation.reselect(...values);
    QueryMethods.distinctBang.call(limited);
    return limited;
  }

  /** @internal */
  private async _materializeLimitedIds(
    c: DatabaseAdapter,
    jd: JoinDependency,
    basePk: string | string[],
  ): Promise<unknown[]> {
    const distinctSelect = this._distinctSelectForLimitedIds(c, basePk);
    const idResult = await c.selectAll(
      this._limitedDistinctRelation(jd, basePk, distinctSelect).arel(),
      "SQL",
    );
    const idRows = idResult.toArray();
    if (Array.isArray(basePk)) return idRows.map((row) => basePk.map((column) => row[column]));
    return idRows.map((row) => row[basePk] ?? Object.values(row).pop());
  }

  private _distinctSelectForLimitedIds(c: DatabaseAdapter, basePk: string | string[]): string {
    const table = this.table;
    const pkColumns = (Array.isArray(basePk) ? basePk : [basePk]).map((column) =>
      c.toSql(table.get(column)),
    );
    const pkSql = pkColumns.length === 1 ? pkColumns[0] : pkColumns;
    const adapter = c as unknown as {
      columnsForDistinct?: (
        cols: string | string[],
        orders: (string | ArelNode)[],
      ) => string | string[];
    };
    const orders = this.orderValues.map((clause) => {
      if (Arel.arelNode(clause)) return clause;
      const raw = Array.isArray(clause) ? `${clause[0]} ${clause[1]}` : clause;
      const bare = raw
        .trim()
        .replace(/\s+(?:ASC|DESC)\b.*$/i, "")
        .trim();
      if (!/^[A-Za-z_$][\w$]*$/.test(bare)) return new Nodes.SqlLiteral(raw);
      return this.arelColumn(bare, () => new Nodes.SqlLiteral(raw)) as ArelNode;
    });
    const values = adapter.columnsForDistinct ? adapter.columnsForDistinct(pkSql, orders) : pkSql;
    return Array.isArray(values) ? values.join(", ") : values;
  }

  private _buildEagerOperandManager(): SelectManager {
    return this._applyEagerJoinDependency({}, (eagerRelation, jd) => {
      jd.applyColumnAliases(eagerRelation);
      return eagerRelation.arel();
    });
  }

  static StrictLoadingScope = class StrictLoadingScope {
    static get isEmptyScope(): boolean {
      return true;
    }

    static get strictLoadingValue(): boolean {
      return true;
    }
  };

  async preloadAssociations(records: T[]): Promise<void> {
    const preload: AssociationSpec[] = [
      ...this.preloadValues,
      ...(this.isEagerLoading ? [] : this.includesValues),
    ];
    const scope = this.strictLoadingValue ? Relation.StrictLoadingScope : undefined;
    for (const associations of preload) {
      await Preloader.new({
        records,
        associations: [associations],
        scope,
      }).call();
    }
  }

  new(attrs: Record<string, unknown>[], block?: (r: M) => void): M[];
  new(attrs?: Record<string, unknown> | PermittedAttributes, block?: (r: M) => void): M;
  new(
    attrs: Record<string, unknown> | PermittedAttributes | Record<string, unknown>[] = {},
    block?: (r: M) => void,
  ): M | M[] {
    if (Array.isArray(attrs)) return this.build(attrs, block);
    return this.build(attrs, block);
  }

  update(attributes: Record<string, unknown>): Promise<T[]>;
  update(id: ":all", attributes: Record<string, unknown>): Promise<T[]>;
  update(id: unknown, attributes: Record<string, unknown>): Promise<M>;
  async update(id?: unknown, attributes?: Record<string, unknown>): Promise<M | T[]> {
    if (arguments.length === 0) {
      throw new ArgumentError("wrong number of arguments (given 0, expected 1..2)");
    }
    if (attributes === undefined) [id, attributes] = [":all", id as Record<string, unknown>];
    if (id === ":all") {
      const records = await this.toArray();
      for (const record of records) {
        await record.update(attributes);
      }
      return records;
    } else {
      return await this.model.update(id, attributes);
    }
  }

  updateBang(attributes: Record<string, unknown>): Promise<T[]>;
  updateBang(id: ":all", attributes: Record<string, unknown>): Promise<T[]>;
  updateBang(id: unknown, attributes: Record<string, unknown>): Promise<M>;
  async updateBang(id?: unknown, attributes?: Record<string, unknown>): Promise<M | T[]> {
    if (arguments.length === 0) {
      throw new ArgumentError("wrong number of arguments (given 0, expected 1..2)");
    }
    if (attributes === undefined) [id, attributes] = [":all", id as Record<string, unknown>];
    if (id === ":all") {
      const records = await this.toArray();
      for (const record of records) {
        await record.updateBang(attributes);
      }
      return records;
    } else {
      return await this.model.updateBang(id, attributes);
    }
  }

  async insert(
    attributes: Record<string, unknown>,
    options?: { uniqueBy?: string | string[]; returning?: InsertAllOptions["returning"] },
  ): Promise<Result> {
    return this.insertAll([attributes], options);
  }

  async insertBang(
    attributes: Record<string, unknown>,
    options?: Pick<InsertAllOptions, "returning" | "recordTimestamps">,
  ): Promise<Result> {
    return this.insertAllBang([attributes], options);
  }

  async insertAllBang(
    attributes: Record<string, unknown>[],
    options?: Pick<InsertAllOptions, "returning" | "recordTimestamps">,
  ): Promise<Result> {
    return InsertAll.execute(this, attributes, {
      onDuplicate: ":raise",
      returning: options?.returning,
      recordTimestamps: options?.recordTimestamps,
    });
  }

  async upsert(
    attributes: Record<string, unknown>,
    options?: { uniqueBy?: string | string[]; returning?: InsertAllOptions["returning"] },
  ): Promise<Result> {
    return this.upsertAll([attributes], options);
  }

  async updateCounters(
    counters: Record<
      string,
      number | Float | { time?: Temporal.Instant } | CounterCacheTouchOption | undefined
    >,
  ): Promise<number> {
    const touch = hashDelete(counters, "touch") as CounterCacheTouchOption | null;

    const updates: Record<string, unknown> = {};
    for (const [counterName, value] of Object.entries(counters)) {
      const attr = this.table.get(counterName);
      updates[String(attr.name)] = this._incrementAttribute(attr, value as number);
    }

    if (rtest(touch)) {
      let names: CounterCacheTouchOption | undefined;
      if (touch !== true) names = touch;
      names = wrap(names) as Array<string | TouchAllOptions>;
      const options = extractOptionsBang(names) as TouchAllOptions;
      const touchUpdates = await this.model.touchAttributesWithTime(
        ...(names as string[]),
        options,
      );
      if (Object.keys(touchUpdates).length !== 0) Object.assign(updates, touchUpdates);
    }

    return this.updateAll(updates);
  }

  async delete(idOrArray: unknown): Promise<number> {
    if (idOrArray == null || (Array.isArray(idOrArray) && idOrArray.length === 0)) return 0;

    if (this.model.isCompositePrimaryKey() && !Array.isArray((idOrArray as unknown[])[0])) {
      idOrArray = [idOrArray];
    }

    return this.where(new Map([[this.model.primaryKey, idOrArray]])).deleteAll();
  }

  async destroy(id: unknown): Promise<T | T[]> {
    const multipleIds = this.model.isCompositePrimaryKey()
      ? Array.isArray((id as unknown[])[0])
      : Array.isArray(id);

    if (multipleIds) {
      const records = (await this.find(id)) as unknown as T[];
      for (const record of records) {
        await record.destroy();
      }
      return records;
    } else {
      const record = await this.find(id);
      await record.destroy();
      return record;
    }
  }

  async destroyBy(args: Record<string, unknown> = {}): Promise<T[]> {
    return this.where(args).destroyAll();
  }

  async deleteBy(args: Record<string, unknown> = {}): Promise<number> {
    return this.where(args).deleteAll();
  }

  /** @noRailsEquivalent PERMANENT */
  hash(): number {
    return rbObjHash(this);
  }

  equals(other: unknown): boolean | undefined | Promise<boolean | undefined> {
    if (
      other instanceof Associations.CollectionProxy ||
      other instanceof ActiveRecord.AssociationRelation
    ) {
      const records = other.toAry();
      if (records != null) return this.equals(records);
      return other.records().then((records) => this.equals(records));
    }
    if (other instanceof Relation) {
      return other.toSql() === this.toSql();
    }
    if (Array.isArray(other)) {
      const isEqual = (records: T[]) =>
        records.length === other.length && records.every((rec, i) => rec.equals(other[i]));
      const records = this.toAry();
      return records != null ? isEqual(records) : this.records().then(isEqual);
    }
    return undefined;
  }

  get table(): Table {
    return this._table;
  }

  get model(): typeof Base & (new (attributes?: any, block?: any) => M) {
    return this._model;
  }

  get klass(): typeof Base & (new (attributes?: any, block?: any) => M) {
    return this._model;
  }

  get loaded(): boolean {
    return this._loaded;
  }

  async isNone(...args: EnumerablePattern<T>[]): Promise<boolean> {
    if (this.isNullRelation()) return true;

    if (isPresent(args))
      return Enumerable.prototype.isNone.call<Each<T, Promise<T[]>>, unknown[], Promise<boolean>>(
        this,
        ...args,
      );
    return this.isEmpty();
  }

  private _predicateBuilder: PredicateBuilder;

  get predicateBuilder(): PredicateBuilder {
    return this._predicateBuilder;
  }

  get isScheduled(): boolean {
    return !!this._futureResult;
  }

  get isEagerLoading(): boolean {
    return (this._shouldEagerLoad ||=
      any(this.eagerLoadValues) ||
      (any(this.includesValues) &&
        (any(this.joinedIncludesValues) || this.referencesEagerLoadedTables())));
  }

  get joinedIncludesValues(): AssociationSpec[] {
    const joinsValues = new Set<unknown>(this.joinsValues);
    return [...new Set(this.includesValues)].filter((spec) => joinsValues.has(spec));
  }

  values(): Record<string, unknown> {
    return { ...this._values };
  }

  /** @missingRailsName values — PERMANENT */
  valuesForQueries(): Record<string, unknown> {
    const { extending, skipQueryCache, strictLoading, ...values } = this._values;
    return values;
  }

  get isEmptyScope(): boolean {
    return valuesEqual(this.values(), this.model.unscoped().values());
  }

  get hasLimitOrOffset(): boolean {
    return this.limitValue != null || this.offsetValue != null;
  }

  aliasTracker(joins: Nodes.Node[] = [], aliases?: Hash<string, number>): AliasTracker {
    return AliasTracker.create(
      this.model.connectionPool(),
      String(this.table.name),
      joins,
      aliases,
    );
  }

  bindAttribute<R>(
    name: string,
    value: unknown,
    block: (attr: Arel.Attribute, bind: QueryAttribute) => R,
  ): R {
    const reflection = this.model._reflectOnAssociation(name);
    if (reflection) {
      name = reflection.foreignKey() as string;
      if (value != null) {
        value = (value as { readAttribute(n: string): unknown }).readAttribute(
          reflection.associationPrimaryKey() as string,
        );
      }
    }

    const attr = this.table.get(name);
    const bind = this.predicateBuilder.buildBindAttribute(String(attr.name), value);
    return block(attr, bind);
  }

  scoping<R>(callback: () => R): R;
  scoping<R>(options: { allQueries?: boolean | null }, callback: () => R): R;
  scoping<R>(options: { allQueries?: boolean | null } | (() => R) = {}, block?: () => R): R {
    if (typeof options === "function") {
      block = options;
      options = {};
    }
    const { allQueries = null } = options;
    const registry = this.model.scopeRegistry();

    if (this.isGlobalScope(registry) && allQueries === false) {
      throw new ArgumentError(
        "Scoping is set to apply to all queries and cannot be unset in a nested block.",
      );
    } else if (this.isAlreadyInScope(registry)) {
      return block!();
    } else {
      return this._scoping(this, registry, allQueries, block!);
    }
  }

  private _shouldEagerLoad: boolean | null = null;

  private _cacheKeys: Record<string, Promise<string>> | null = null;
  private _cacheVersions: Record<string, Promise<string>> | null = null;

  async cacheKey(timestampColumn = "updated_at"): Promise<string> {
    this._cacheKeys ||= {};
    return (this._cacheKeys[timestampColumn] ||= this.model.collectionCacheKey(
      this,
      timestampColumn,
    ));
  }

  /** @internal */
  async computeCacheKey(timestampColumn = "updated_at"): Promise<string> {
    const querySignature = Digest.hexdigest(this.toSql());
    const key = `${this.model.modelName.cacheKey}/query-${querySignature}`;

    if (this.model.collectionCacheVersioning) {
      return key;
    }
    const version = await this.computeCacheVersion(timestampColumn);
    return `${key}-${version}`;
  }

  async cacheVersion(timestampColumn = "updated_at"): Promise<string | null> {
    if (this.model.collectionCacheVersioning) {
      this._cacheVersions ||= {};
      return (this._cacheVersions[timestampColumn] ||= this.computeCacheVersion(timestampColumn));
    }
    return null;
  }

  /** @internal */
  async computeCacheVersion(timestampColumn: string): Promise<string> {
    timestampColumn = String(timestampColumn);

    let size: unknown;
    let timestamp: unknown;

    if (this.isLoaded) {
      const records = await this.records();
      size = records.length;
      if ((size as number) > 0) {
        timestamp = max(
          records
            .map((record) => record.readAttribute(timestampColumn))
            .filter((value) => value != null && value !== false),
        );
      }
    } else {
      const collection = this.isEagerLoading ? await this.applyJoinDependency() : this;

      await this.withConnection(async (c) => {
        const column = c.visitor.compile(this.table.get(timestampColumn));
        const selectValues = `COUNT(*) AS ${this.model.adapterClass().quoteColumnName("size")}, MAX(%s) AS timestamp`;

        let arel: unknown;
        if (collection.hasLimitOrOffset) {
          const query = collection.select(sql(`${column} AS collection_cache_key_timestamp`));
          if (this.distinctValue && collection.selectValues.length === 0) {
            query.selectValues = [...query.selectValues, this.table.get(star())];
          }
          const subqueryAlias = "subquery_for_cache_key";
          const subqueryColumn = `${subqueryAlias}.collection_cache_key_timestamp`;
          arel = query.buildSubquery(
            subqueryAlias,
            sql(selectValues.replace("%s", subqueryColumn)),
          );
        } else {
          const query = collection.unscope(":order");
          query.selectValues = [sql(selectValues.replace("%s", column))];
          arel = query.arel();
        }

        [size, timestamp] = (await c.selectRows(arel, null))[0] ?? [];

        if (size != null) {
          const columnType = this.model.typeForAttribute(timestampColumn);
          timestamp = columnType.deserialize(timestamp);
        } else {
          size = 0;
        }
      });
    }

    if (timestamp != null) {
      return `${size}-${(timestamp as RubyTime).utc().toFs(this.model.cacheTimestampFormat)}`;
    }
    return `${size}`;
  }

  async cacheKeyWithVersion(): Promise<string> {
    const version = await this.cacheVersion();
    if (version) {
      return `${await this.cacheKey()}-${version}`;
    }
    return this.cacheKey();
  }

  initializeCopy(other: Relation<M, boolean, M>): this {
    this._values = { ...this._values };
    this.reset();
    this._fromLimitedIds = other._fromLimitedIds;
    return this;
  }

  clone(): Relation<T, G, M, P> {
    return rbObjClone(this);
  }

  _execScope(...args: unknown[]): unknown {
    this._delegateToModel = true;
    const registry = this.model.scopeRegistry();
    const body = args.pop() as (this: Relation<T, G, M, P>, ...rest: unknown[]) => unknown;
    try {
      return this._scoping(null, registry, false, () => body.call(this, ...args) || this);
    } finally {
      this._delegateToModel = false;
    }
  }

  protected loadRecords(records: T[]): void {
    this._records = [...records];
    this._loaded = true;
  }

  /** @internal */
  isAlreadyInScope(registry: ScopeRegistryLike | null | undefined): boolean {
    return this._delegateToModel && !!registry?.currentScope?.(this.model, true);
  }

  private isGlobalScope(registry: ScopeRegistryLike | null | undefined): boolean {
    return !!registry?.globalCurrentScope?.(this.model, true);
  }

  private currentScopeRestoringBlock<R extends void | Promise<void> = void>(
    block?: (record: M) => R,
  ): (record: M) => R | undefined {
    const modelClass = this.model;
    const currentScope = modelClass.currentScope(true);
    return (record: M): R | undefined => {
      modelClass.setCurrentScope(currentScope ?? null);
      if (block) return block(record);
    };
  }

  protected _new(
    attributes: Record<string, unknown> | PermittedAttributes,
    block?: (record: M) => void,
  ): M {
    return new this.model(attributes, block);
  }

  protected _create(
    attributes: Record<string, unknown> | PermittedAttributes,
    block?: (record: M) => void | Promise<void>,
  ): Promise<M> {
    return this.model.create(attributes, block);
  }

  protected _createBang(
    attributes: Record<string, unknown> | PermittedAttributes,
    block?: (record: M) => void | Promise<void>,
  ): Promise<M> {
    return this.model.createBang(attributes, block);
  }

  /** @inventedArm fork — PERMANENT */
  private _scoping<R>(
    scope: unknown,
    registry: ScopeRegistryLike,
    allQueries: boolean | null = false,
    block: () => R,
  ): R {
    let previous: unknown;
    let previousGlobal: unknown;
    return IsolatedExecutionState.fork("active_record_scope_registry", () => {
      registry = this.model.scopeRegistry();
      return rbEnsure(
        () => {
          previous = registry.currentScope(this.model, true);
          registry.setCurrentScope(this.model, scope);

          if (allQueries) {
            previousGlobal = registry.globalCurrentScope(this.model, true);
            registry.setGlobalCurrentScope(this.model, scope);
          }
          return block();
        },
        () => {
          registry.setCurrentScope(this.model, previous);
          if (allQueries) {
            registry.setGlobalCurrentScope(this.model, previousGlobal);
          }
        },
      );
    });
  }

  private async _substituteValues(values: [string | symbol, unknown][]): Promise<[any, unknown][]> {
    const substitutes: [any, unknown][] = [];
    for (const [name, uncast] of values) {
      let value = uncast;
      const attr = this.table.get(toS(name));
      if (Arel.arelNode(value)) {
        if (value instanceof Nodes.SqlLiteral) {
          value = new Nodes.Grouping(value);
        }
      } else {
        const type = this.model.typeForAttribute(String(attr.name));
        value = type.cast(value);
        if (value instanceof Promise) value = await value;
        value = this.predicateBuilder.buildBindAttribute(String(attr.name), value);
      }
      substitutes.push([attr, value]);
    }
    return substitutes;
  }

  private _incrementAttribute(attribute: any, value = 1): any {
    const bind = this.predicateBuilder.buildBindAttribute(attribute.name, abs(value));
    let expr: Nodes.NamedFunction | Nodes.Grouping = this.table.coalesce(attribute, 0);
    expr = value < 0 ? expr.subtract(bind) : expr.add(bind);
    return expr.expr;
  }

  /** @internal */
  skipQueryCacheIfNecessary<R>(block: () => R | Promise<R>): R | Promise<R> {
    if (this.skipQueryCacheValue) {
      return this.model.uncached(block);
    }
    return block();
  }
}

ActiveRecord.Relation = Relation;
rbDeclareIvar(Relation, "@values", "_values", { isPlainObject: true });
Relation.WhereClause = WhereClause;
Relation.QueryAttribute = QueryAttribute;

/* eslint-disable @typescript-eslint/no-empty-object-type */
export interface RelationScopes<T extends Base> {}

export interface RelationClassMethods {}
/* eslint-enable @typescript-eslint/no-empty-object-type */

export type RelationMethodName =
  | keyof typeof Base
  | keyof typeof QueryMethods
  | keyof typeof FinderMethods
  | keyof typeof SpawnMethods
  | keyof typeof Batches
  | keyof typeof Delegation
  | keyof typeof Enumerable
  | keyof typeof Explain
  | keyof typeof Calculations
  | keyof unknown[]
  | keyof Promise<unknown>
  | `_${string}`
  | `${ValueMethod}${"Value" | "Values" | "Clause"}`
  | "append"
  | "clear"
  | "isFindFromTarget"
  | "isNullScope"
  | "loadTarget"
  | "prepend"
  | "proxyAssociation"
  | "replace"
  | "resetScope"
  | "scope"
  | "target"
  | "aliasTracker"
  | "asJson"
  | "bindAttribute"
  | "cacheKey"
  | "cacheKeyWithVersion"
  | "cacheVersion"
  | "clone"
  | "compact"
  | "compactBlank"
  | "computeCacheKey"
  | "computeCacheVersion"
  | "detect"
  | "difference"
  | "drop"
  | "each"
  | "encodeWith"
  | "equals"
  | "execQueries"
  | "explain"
  | "extensions"
  | "findAll"
  | "groupBy"
  | "hasLimitOrOffset"
  | "hash"
  | "inGroups"
  | "inGroupsOf"
  | "index"
  | "indexBy"
  | "initializeCopy"
  | "intersection"
  | "isAlreadyInScope"
  | "isBlank"
  | "isEagerLoading"
  | "isEmpty"
  | "isEmptyScope"
  | "isExclude"
  | "isIntersect"
  | "isLoaded"
  | "isLocked"
  | "isReadonly"
  | "isScheduled"
  | "joinedIncludesValues"
  | "klass"
  | "load"
  | "loadAsync"
  | "loaded"
  | "model"
  | "name"
  | "new"
  | "plus"
  | "preloadAssociations"
  | "prettyPrint"
  | "records"
  | "reject"
  | "reload"
  | "reset"
  | "rindex"
  | "rotate"
  | "sample"
  | "scopeForCreate"
  | "scoping"
  | "shuffle"
  | "size"
  | "skipPreloadingValue"
  | "skipQueryCacheIfNecessary"
  | "sortBy"
  | "split"
  | "table"
  | "toArray"
  | "toAry"
  | "toFormattedS"
  | "toFs"
  | "toSentence"
  | "toSql"
  | "toXml"
  | "toYaml"
  | "union"
  | "valuesForQueries"
  | "whereValuesHash";

type RelationDelegates<T extends Base> = RelationScopes<T> &
  Omit<RelationClassMethods, RelationMethodName>;

export interface Relation<
  T extends M,
  G extends boolean = false,
  M extends Base = T,
  P extends readonly unknown[] = unknown[],
> extends RelationDelegates<T> {
  isNullRelation(): boolean;
  then<TResult1 = T[], TResult2 = never>(
    onfulfilled?: ((value: T[]) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2>;
  /** @noRailsEquivalent PERMANENT */
  catch<TResult = never>(
    onrejected?: ((reason: unknown) => TResult | PromiseLike<TResult>) | null,
  ): Promise<T[] | TResult>;
  /** @noRailsEquivalent PERMANENT */
  finally(onfinally?: (() => void) | null): Promise<T[]>;
  /** @internal */
  _take?: T | null;
}

export interface Relation<
  T extends M,
  G extends boolean = false,
  M extends Base = T,
  P extends readonly unknown[] = unknown[],
> {
  includesValues: AssociationSpec[];
  eagerLoadValues: AssociationSpec[];
  preloadValues: AssociationSpec[];
  selectValues: (string | ArelNode)[];
  groupValues: Array<string | ArelNode>;
  orderValues: Array<string | ArelNode>;
  joinsValues: (AssociationSpec | string | Nodes.Join | JoinDependency)[];
  leftOuterJoinsValues: AssociationSpec[];
  referencesValues: Array<string | Nodes.SqlLiteral>;
  extendingValues: object[];
  readonly extensions: object[];
  unscopeValues: UnscopeArg[];
  optimizerHintsValues: string[];
  annotateValues: string[];
  withValues: Array<Record<string, unknown>>;
  limitValue: number | string | null;
  offsetValue: number | string | null;
  lockValue: string | Nodes.SqlLiteral | boolean | null;
  readonlyValue: boolean | null;
  reorderingValue: boolean | null;
  strictLoadingValue: boolean | null;
  reverseOrderValue: boolean | null;
  distinctValue: boolean | null;
  createWithValue: Record<string, unknown>;
  skipQueryCacheValue: boolean | null;
  whereClause: WhereClause;
  havingClause: WhereClause;
  fromClause: FromClause;
  /** @internal */
  _arel?: SelectManager | null;
}

type QueryMethodsChainKeys = {
  [K in keyof typeof QueryMethods]: (typeof QueryMethods)[K] extends (
    this: never,
    ...args: never[]
  ) => infer R
    ? 0 extends 1 & R
      ? never
      : R extends _qm.QueryMethodsHost
        ? K
        : never
    : never;
}[Exclude<
  keyof typeof QueryMethods,
  QueryMethodsDeclaredKeys | "groupBang" | "regroupBang" | "unscopeBang"
>];

type QueryMethodsDeclaredKeys =
  | "includes"
  | "preload"
  | "eagerLoad"
  | "group"
  | "regroup"
  | "unscope"
  | "and"
  | "or"
  | "from"
  | "isStructurallyCompatible"
  | "extractAssociated";

type QueryMethodsChain<Self> = {
  [K in QueryMethodsChainKeys]: (typeof QueryMethods)[K] extends (
    this: never,
    ...args: infer A
  ) => unknown
    ? (...args: A) => K extends `${string}Bang` ? Omit<Self, "then" | "catch" | "finally"> : Self
    : never;
};

export interface Relation<
  T extends M,
  G extends boolean = false,
  M extends Base = T,
  P extends readonly unknown[] = unknown[],
>
  extends
    Omit<Included<typeof QueryMethods>, QueryMethodsChainKeys | QueryMethodsDeclaredKeys>,
    QueryMethodsChain<Relation<T, G, M, P>>,
    Included<typeof Explain>,
    Included<SignedIdRelationMethods<T>>,
    Included<TokenForRelationMethods<T>>,
    CalculationMethods<G, GroupKeyOf<P>> {
  includes<const A extends readonly AssociationSpec[]>(
    ...args: A
  ): Relation<PreloadedBy<T, A>, G, M>;
  preload<const A extends readonly AssociationSpec[]>(
    ...args: A
  ): Relation<PreloadedBy<T, A>, G, M>;
  eagerLoad<const A extends readonly AssociationSpec[]>(
    ...args: A
  ): Relation<PreloadedBy<T, A>, G, M>;
  pluck<K extends PluckColumn<T>>(column: K): Promise<T[K][]>;
  pluck<K extends [PluckColumn<T>, PluckColumn<T>, ...PluckColumn<T>[]]>(
    ...columns: K
  ): Promise<PluckedRow<T, K>[]>;
  pluck(...columns: Parameters<CalculationMethods<G>["pluck"]>): Promise<unknown[]>;
  find(block: (record: T) => unknown): Promise<T | null>;
  find(ids: unknown[]): Promise<T[]>;
  find(id: unknown): Promise<T>;
  find(...ids: unknown[]): Promise<T | T[]>;
  findBy(arg: Record<string, unknown> | PermittedAttributes): Promise<T | null>;
  findBy(arg: Map<unknown, unknown>): Promise<T | null>;
  findByBang(arg: Record<string, unknown> | PermittedAttributes): Promise<T>;
  findSoleBy(...conditions: unknown[]): Promise<T>;
  first(): Promise<T | null>;
  first(n: number): Promise<T[]>;
  first(n?: number): Promise<T | T[] | null>;
  firstBang(): Promise<T>;
  last(): Promise<T | null>;
  last(n: number): Promise<T[]>;
  last(n?: number): Promise<T | T[] | null>;
  lastBang(): Promise<T>;
  sole(): Promise<T>;
  take(): Promise<T | null>;
  take(limit: number): Promise<T[]>;
  takeBang(): Promise<T>;
  second(): Promise<T | null>;
  third(): Promise<T | null>;
  fourth(): Promise<T | null>;
  fifth(): Promise<T | null>;
  fortyTwo(): Promise<T | null>;
  secondToLast(): Promise<T | null>;
  thirdToLast(): Promise<T | null>;
  secondBang(): Promise<T>;
  thirdBang(): Promise<T>;
  fourthBang(): Promise<T>;
  fifthBang(): Promise<T>;
  fortyTwoBang(): Promise<T>;
  secondToLastBang(): Promise<T>;
  thirdToLastBang(): Promise<T>;
  isExists(conditions?: Record<string, unknown> | unknown): Promise<boolean>;
  isInclude(record: T): Promise<boolean>;
  isMember(record: T): Promise<boolean>;
  raiseRecordNotFoundExceptionBang(
    ids?: unknown,
    resultSize?: number,
    expectedSize?: number,
    key?: string | string[],
    notFoundIds?: unknown[],
  ): never;
  unscope<A extends UnscopeArg[]>(
    ...args: A
  ): Relation<
    UnscopeArg extends A[number]
      ? M
      : [Extract<A[number], ":includes" | ":eagerLoad" | ":preload">] extends [never]
        ? T
        : M,
    UnscopeArg extends A[number] ? boolean : ":group" extends A[number] ? false : G,
    M,
    P
  >;
  lock(locks?: string | Nodes.SqlLiteral | boolean | null): Relation<T, G, M, P>;
  maximum<K extends keyof T & string>(
    columnName: K,
  ): Promise<Grouped<G, T[K] | null, Hash<GroupKeyOf<P>, T[K]>>>;
  maximum(
    columnName: string | ArelNode,
  ): Promise<Grouped<G, unknown, Hash<GroupKeyOf<P>, unknown>>>;
  minimum<K extends keyof T & string>(
    columnName: K,
  ): Promise<Grouped<G, T[K] | null, Hash<GroupKeyOf<P>, T[K]>>>;
  minimum(
    columnName: string | ArelNode,
  ): Promise<Grouped<G, unknown, Hash<GroupKeyOf<P>, unknown>>>;
  none(): Relation<T, G, M, P>;
  readonly(value?: boolean): Relation<T, G, M, P>;
  strictLoading(value?: boolean): Relation<T, G, M, P>;
  createWith(value: Record<string, unknown> | Map<string, unknown> | null): Relation<T, G, M, P>;
  from(
    value: string | Relation<any, boolean> | ArelNode,
    subqueryName?: string,
  ): Relation<T, G, M, P>;
  extending<E extends Record<string, (...args: never[]) => unknown>>(
    mod: E,
  ): Relation<T, G, M, P> & E;
  extending<E extends Record<string, (...args: never[]) => unknown>>(
    mod: E | undefined,
  ): Relation<T, G, M, P> & Partial<E>;
  extending(...modules: object[]): Relation<T, G, M, P>;
  extending(block: (mod: Record<string, unknown>) => void): Relation<T, G, M, P>;
  extending(): Relation<T, G, M, P>;
  optimizerHints(...args: string[]): Relation<T, G, M, P>;
  annotate(...args: string[]): Relation<T, G, M, P>;
  all(): Relation<T, G, M, P>;
  extractAssociated(association: string): Promise<Base[]>;
  references(...tableNames: Array<string | Nodes.SqlLiteral>): Relation<T, G, M, P>;
  with(...args: WithArg[]): Relation<T, G, M, P>;
  withRecursive(...args: WithArg[]): Relation<T, G, M, P>;
  joins(...nodes: Nodes.Join[]): Relation<T, G, M, P>;
  joins(specArray: JoinSpec[]): Relation<T, G, M, P>;
  joins(hashSpec: Record<string, AssociationSpec | AssociationSpec[]>): Relation<T, G, M, P>;
  joins(...args: Array<JoinSpec>): Relation<T, G, M, P>;
  leftOuterJoins(...args: Array<AssociationSpec | AssociationSpec[]>): Relation<T, G, M, P>;
  leftJoins(...args: Array<AssociationSpec | AssociationSpec[]>): Relation<T, G, M, P>;
  arel(aliases?: AliasTracker): SelectManager;
  /** @internal */
  assertModifiableBang(): void;
  /** @internal */
  checkIfMethodHasArgumentsBang(
    methodName: string,
    args: unknown[],
    message?: string,
    block?: (args: unknown[]) => void,
  ): void;
  /** @internal */
  arelColumns(columns: ReadonlyArray<unknown>): unknown[];
  /** @internal */
  arelColumnsFromHash(fields: Record<PropertyKey, unknown>): unknown[];
  select(fn: (record: T) => boolean): Promise<T[]>;
  select(...fields: _qm.SelectArg[]): Relation<T, G, M, P>;
  reselect(
    ...args: (string | ArelNode | Record<string, unknown> | readonly (string | ArelNode)[])[]
  ): Relation<T, G, M, P>;
  group<const A extends readonly (string | ArelNode)[]>(
    ...args: A
  ): Relation<T, true, M, GroupedParts<G, P, GroupParts<T, A>>>;
  regroup<const A extends readonly string[]>(...args: A): Relation<T, true, M, GroupParts<T, A>>;
  order(this: { _take?: UncheckedColumns | null }, ...args: OrderArg[]): Relation<T, G, M, P>;
  order<const A extends readonly OrderArg[]>(
    ...args: { [I in keyof A]: A[I] & CheckedHash<T, A[I]> }
  ): Relation<T, G, M, P>;
  inOrderOf(column: string | ArelNode, values: unknown[], filter?: boolean): Relation<T, G, M, P>;
  reorder(...args: OrderArg[]): Relation<T, G, M, P>;
  where(): WhereChain<Relation<T, G, M, P>>;
  where(args: undefined): WhereChain<Relation<T, G, M, P>>;
  where(
    this: { _take?: UncheckedColumns | null },
    args: Record<string, unknown> | null,
  ): Relation<T, G, M, P>;
  where<H extends Record<string, unknown> | null>(
    args: H & CheckedHash<T, H>,
  ): Relation<T, G, M, P>;
  where(args: Map<unknown, unknown> | PermittedAttributes): Relation<T, G, M, P>;
  where(sql: string | Nodes.SqlLiteral, ...binds: unknown[]): Relation<T, G, M, P>;
  where(args: Nodes.Node | Nodes.SqlLiteral): Relation<T, G, M, P>;
  where(args: unknown[]): Relation<T, G, M, P>;
  rewhere(
    conditions: Record<string, unknown> | Map<unknown, unknown> | PermittedAttributes | null,
  ): Relation<T, G, M, P>;
  invertWhere(): Relation<T, G, M, P>;
  isStructurallyCompatible(other: Relation<M, boolean, M>): boolean;
  and(other: Relation<M, boolean, M>): Relation<T, G, M, P>;
  or(other: Relation<M, boolean, M>): Relation<T, G, M, P>;
  excluding(...records: unknown[]): Relation<T, G, M, P>;
  without(...records: unknown[]): Relation<T, G, M, P>;
  having(condition: string | Nodes.SqlLiteral, ...binds: unknown[]): Relation<T, G, M, P>;
  having(condition: Record<string, unknown>): Relation<T, G, M, P>;
  having(condition: Nodes.Node): Relation<T, G, M, P>;
  having(
    condition: string | Record<string, unknown> | Nodes.Node | Nodes.SqlLiteral,
    ...binds: unknown[]
  ): Relation<T, G, M, P>;
  limit(value: number | string | null): Relation<T, G, M, P>;
  offset(value: number | string | null): Relation<T, G, M, P>;
  distinct(value?: boolean): Relation<T, G, M, P>;
  reverseOrder(): Relation<T, G, M, P>;
  spawn(): Relation<T, G, M, P>;
  merge<R extends Pick<Relation<Base, boolean>, "asyncCount" | "isNullRelation">>(
    other: R,
  ): Relation<
    M,
    [G] extends [true] ? true : [IsGrouped<R>] extends [true] ? true : G | IsGrouped<R>,
    M,
    [IsGrouped<R>] extends [false] ? P : unknown[]
  >;
  merge<V extends Partial<Record<ValueMethod, unknown>>>(
    other: V,
  ): Relation<"unscope" extends keyof V ? M : T, G, M>;
  mergeBang<U extends Base, H extends boolean>(
    other: Relation<U, H> | ((this: Relation<T, G, M>) => unknown),
  ): Relation<M, [G] extends [true] ? true : [H] extends [true] ? true : G | H, M>;
  mergeBang<V>(other: V): Relation<"unscope" extends keyof V ? M : T, G, M>;
  except<A extends ExceptSkip[]>(
    ...skips: A
  ): Relation<
    string extends A[number]
      ? M
      : [Extract<A[number], "includes" | "eagerLoad" | "preload">] extends [never]
        ? T
        : M,
    string extends A[number] ? boolean : "group" extends A[number] ? false : G,
    M,
    P
  >;
  only<A extends ExceptSkip[]>(
    ...onlies: A
  ): Relation<M, string extends A[number] ? boolean : "group" extends A[number] ? G : false, M, P>;
  /** @internal */
  relationWith(values: Record<string, unknown>): Relation<T, G, M, P>;
  /** @internal */
  constructRelationForExists(conditions: unknown): Relation<T, G, M, P>;
  /** @internal */
  applyJoinDependency(options?: {
    eagerLoading?: boolean;
  }): LoadedRelation<Relation<T, G, M, P>> | Promise<LoadedRelation<Relation<T, G, M, P>>>;
  /** @internal */
  applyJoinDependency<R>(
    options: { eagerLoading?: boolean },
    block: (relation: Relation<T, G, M, P>, joinDependency: JoinDependency) => R | Promise<R>,
  ): R | Promise<R>;
  /** @internal */
  usingLimitableReflections(reflections: Array<{ isCollection(): boolean }>): boolean;
  /** @internal */
  findWithIds(...ids: unknown[]): Promise<T | T[]>;
  /** @internal */
  findOne(id: unknown): Promise<T>;
  /** @internal */
  findSome(ids: unknown[]): Promise<T[]>;
  /** @internal */
  findSomeOrdered(ids: unknown[]): Promise<T[]>;
  /** @internal */
  castPrimaryKey(id: unknown): unknown;
  /** @internal */
  findTake(): Promise<T | null>;
  /** @internal */
  findTakeWithLimit(limit: number): Promise<T[]>;
  /** @internal */
  findNth(index: number): Promise<T | null>;
  /** @internal */
  findNthWithLimit(index: number, limit: number): Promise<T[]>;
  /** @internal */
  findNthFromLast(index: number): Promise<T | null>;
  /** @internal */
  findLast(limit?: number): Promise<T | T[] | null>;
  /** @internal */
  orderedRelation(): Relation<T, G, M, P>;
  /** @internal */
  _orderColumns(): string[];
  findEach(opts: FindEachOptions, block: (record: T) => void | Promise<void>): Promise<null>;
  findEach(opts?: FindEachOptions): AsyncGenerator<T> & { size(): Promise<number> };
  findInBatches(opts: FindEachOptions, block: (batch: T[]) => void | Promise<void>): Promise<null>;
  findInBatches(opts?: FindEachOptions): AsyncGenerator<T[]> & { size(): Promise<number> };
  inBatches(
    opts: InBatchesOptions,
    block: (relation: LoadedRelation<Relation<T, G, M, P>>) => void | Promise<void>,
  ): Promise<null>;
  inBatches(opts?: InBatchesOptions): BatchEnumerator<LoadedRelation<Relation<T, G, M, P>>>;
}

export interface Relation<
  T extends M,
  G extends boolean = false,
  M extends Base = T,
  P extends readonly unknown[] = unknown[],
> {
  [Symbol.iterator](): IterableIterator<T>;
  map<R>(block: (record: T) => R): R[] | Promise<R[]>;
  findAll(block: (record: T) => unknown): T[] | Promise<T[]>;
  drop(n: number): T[] | Promise<T[]>;
}

export interface Relation<
  T extends M,
  G extends boolean = false,
  M extends Base = T,
  P extends readonly unknown[] = unknown[],
> {
  length(): Promise<number>;
  each(fn: (record: T, index: number) => unknown): Promise<T[]>;
  join(separator?: string): Promise<string>;
  at(index: number | Range<number>, length?: number): Promise<T | T[] | null>;
  intersection(other: T[]): Promise<T[]>;
  union(other: T[]): Promise<T[]>;
  plus(other: T[]): Promise<T[]>;
  difference(other: T[]): Promise<T[]>;
  slice(index: number | Range<number>, length?: number): T | T[] | null | Promise<T | T[] | null>;
  isIntersect(other: T[]): Promise<boolean>;
  reverse(): Promise<T[]>;
  compact(): Promise<T[]>;
  index(valueOrFn: M | ((record: T) => unknown)): Promise<number | null>;
  rindex(valueOrFn: M | ((record: T) => unknown)): Promise<number | null>;
  sample(n?: number): Promise<T | T[] | null>;
  rotate(count?: number): Promise<T[]>;
  shuffle(): Promise<T[]>;
  split(valueOrFn: M | ((record: T) => boolean)): Promise<T[][]>;
  inGroups(number: number, fillWith?: T | null | false): Promise<(T | null | false)[][]>;
  inGroupsOf(number: number, fillWith?: T | null | false): Promise<(T | null | false)[][]>;
  toSentence(options?: ToSentenceOptions): Promise<string>;
  asJson(options?: SerializeOptions): Promise<unknown[]>;
  toFs(format?: string): Promise<string>;
  toFormattedS(format?: string): Promise<string>;
  toXml(options?: ToXmlOptions): Promise<string>;
  get connection(): DatabaseAdapter;
  get primaryKey(): string | string[];
  get tableName(): string;
  get name(): RelationName;
  withConnection<R>(
    fn: (conn: DatabaseAdapter) => R | Promise<R>,
    options?: { preventPermanentCheckout?: boolean; checkoutTimeout?: number },
  ): Promise<R>;
  transaction<R>(
    fn: (tx: unknown) => Promise<R>,
    options?: { isolation?: string; requiresNew?: boolean; joinable?: boolean },
  ): Promise<R | undefined>;
  sanitizeSqlLike(value: string, escapeChar?: string): string;
  unscoped(): Relation<M>;
}

const arrayMethod = (name: string) => {
  const method = fetch<(records: unknown[], ...args: unknown[]) => unknown>(
    ARRAY_METHOD_TABLE,
    name,
  );
  return (records: unknown[], args: unknown[]) => method(records, ...args);
};

const ENUMERABLE_METHODS: Record<string, (records: unknown[], args: unknown[]) => unknown> = {
  partition: arrayMethod("partition"),
  isAll: arrayMethod("isAll"),
  eachCons: arrayMethod("eachCons"),
  eachWithIndex: arrayMethod("eachWithIndex"),
  toSet: arrayMethod("toSet"),
  collect: arrayMethod("collect"),
};
for (const name of [
  "forEach",
  "at",
  "indexOf",
  "lastIndexOf",
  "concat",
  "filter",
  "some",
  "every",
  "reduce",
  "sort",
  "flatMap",
]) {
  ENUMERABLE_METHODS[name] = (records, args) =>
    (records as unknown[] & Record<string, (...a: unknown[]) => unknown>)[name](...args);
}

include(Relation, Enumerable);
include(Relation, Delegation);
include(Relation, Explain);
include(Relation, Batches);
include(Relation, QueryMethods);
include(Relation, SpawnMethods);
include(Relation, Calculations);
include(Relation, FinderMethods);
include(Relation, SignedIdRelationMethods);
include(Relation, TokenForRelationMethods);

for (const name of ["updateAll", "deleteAll"] as const) {
  const body = Relation.prototype[name] as (
    this: Relation<Base>,
    ...args: unknown[]
  ) => Promise<number>;
  Object.defineProperty(Relation.prototype, name, {
    value: async function (this: Relation<Base>, ...args: unknown[]): Promise<number> {
      await this._materializeDeferredDistinctPkPredicates();
      return body.apply(this, args);
    },
    writable: true,
    configurable: true,
  });
  rbClearMethodCache();
}

applyThenable(Relation.prototype);

const _enumIterator = Relation.prototype[Symbol.iterator];
Reflect.deleteProperty(Relation.prototype, Symbol.iterator);
Object.setPrototypeOf(
  _placeholderFields,
  new Proxy(Object.getPrototypeOf(Relation.prototype), CLASS_SPECIFIC_RELATION_HANDLER),
);
Object.setPrototypeOf(Relation.prototype, _placeholderFields);
