import { TypeError } from "@blazetrails/ruby-compat/type-error";
import type * as Arel from "@blazetrails/arel";
import {
  Expressions,
  Nodes,
  Table,
  SelectManager,
  arelNode,
  sql,
  star,
  type ArelNode,
} from "@blazetrails/arel";
import { ArgumentError } from "@blazetrails/activemodel";
import {
  any,
  defineModule,
  isPresent,
  kernelArray,
  many,
  pick as enumerablePick,
  pluck as enumerablePluck,
  Tryable,
} from "@blazetrails/activesupport";
import { toD } from "@blazetrails/ruby-compat/big-decimal";
import { eachWithObject } from "@blazetrails/ruby-compat/enumerable";
import { block, fetch, hashAref, Hash } from "@blazetrails/ruby-compat/hash";
import { isModuleIncluded } from "@blazetrails/ruby-compat/include";
import { toI } from "@blazetrails/ruby-compat/numeric";
import { rbFSend, rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";
import { isEmpty } from "@blazetrails/ruby-compat/ruby-empty";
import type { Base } from "../base.js";
import type { JoinDependency } from "../associations/join-dependency.js";
import { Result, type ColumnType, type ColumnTypes } from "../result.js";
import { FutureResult } from "../future-result.js";
import { ActiveRecord } from "../namespaces.js";
import { defaultValue } from "../type.js";
import {
  arelColumn,
  arelColumns,
  buildJoinDependencies,
  eachJoinDependencies,
  type QueryMethodsHost,
} from "./query-methods.js";
import { ONE_AS_ONE } from "./finder-methods.js";

export class ColumnAliasTracker {
  private connection: AliasingConnection;
  private aliases: Hash<string, number>;

  constructor(connection: AliasingConnection) {
    this.connection = connection;
    this.aliases = new Hash<string, number>(0);
  }

  aliasFor(field: string): string {
    const aliasedName = this.columnAliasFor(field);

    if (this.aliases.get(aliasedName) === 0) {
      this.aliases.set(aliasedName, 1);
      return aliasedName;
    } else {
      const count = this.aliases.get(aliasedName)! + 1;
      this.aliases.set(aliasedName, count);
      return `${this.truncate(aliasedName)}_${count}`;
    }
  }

  private columnAliasFor(field: string): string {
    let columnAlias = field;
    columnAlias = columnAlias.replace(/\*/g, "all");
    columnAlias = columnAlias.replace(/\W+/g, " ");
    columnAlias = columnAlias.trim();
    columnAlias = columnAlias.replace(/ +/g, "_");
    return this.connection.tableAliasFor(columnAlias);
  }

  private truncate(name: string): string {
    return name.slice(0, this.connection.tableAliasLength() - 2);
  }
}

/** @internal */
interface AliasingConnection {
  tableAliasFor(tableName: string): string;
  tableAliasLength(): number;
}

interface CalculationConnection {
  adapterName: string;
  visitor: { compile(node: any, collector?: any): any };
  toSql(arel: unknown): string;
  quote(value: unknown): string;
  quoteTableName(name: unknown): string;
  quoteColumnName(name: unknown): string;
  tableAliasFor(tableName: string): string;
  tableAliasLength(): number;
  columnsForDistinct(columns: string | string[], orders?: (string | ArelNode)[]): string | string[];
  execute(sql: string): Promise<Record<string, unknown>[]>;
  selectAll(
    arel: unknown,
    name?: string | null,
    binds?: unknown[],
    opts?: { async?: boolean },
  ): Promise<import("../result.js").Result>;
}

interface CalculationRelation extends QueryMethodsHost {
  /** @internal */
  skipQueryCacheIfNecessary<R>(block: () => R | Promise<R>): R | Promise<R>;
  model: CalculationRelation["_model"] & QueryMethodsHost["model"];
  primaryKey: string | string[];
  _model: {
    arelTable: any;
    primaryKey: string | string[];
    name: string;
    typeForAttribute?(name: string, block?: () => ColumnType): ColumnType | null;
    attributeTypes(): ColumnTypes | Hash<string, ColumnType>;
    _serializedAttributes?: { get(name: string): { load(raw: unknown): unknown } | undefined };
    withConnection<R>(fn: (conn: CalculationConnection) => R | Promise<R>): Promise<R>;
    ensureSchemaLoaded(): Promise<void>;
    _reflectOnAssociation?(name: string): any;
    disallowRawSqlBang(args: (string | symbol | ArelNode)[], options?: { permit?: RegExp }): void;
    attributeNames(): string[];
    attributeAliases: Record<string, string>;
  };
  withConnection<R>(fn: (conn: CalculationConnection) => R | Promise<R>): Promise<R>;
  limitValue: number | string | null;
  offsetValue: number | string | null;
  optimizerHintsValues: string[];
  /** @internal */
  _none: boolean;
  _async?: boolean;
  async(): CalculationRelation;
  /** @internal */
  isNullRelation(): boolean;
  distinctValue: boolean;
  distinctBang(value?: boolean): unknown;
  unscope(...args: unknown[]): CalculationRelation;
  unscopeBang(...args: unknown[]): CalculationRelation;
  arel(): SelectManager;
  buildSubquery(subqueryAlias: string | Nodes.SqlLiteral, selectValue: unknown): SelectManager;
  /** @internal */
  aggregateColumn(columnName: string | ArelNode | number | null): unknown;
  _values: Record<string, unknown>;
  groupValues: Array<string | ArelNode>;
  orderValues: Array<string | ArelNode>;
  withValues: Array<Record<string, unknown>>;
  /** @internal */
  applyJoinDependency(options?: {
    eagerLoading?: boolean;
  }): CalculationRelation | Promise<CalculationRelation>;
  /** @internal */
  applyJoinDependency<R>(
    options: { eagerLoading?: boolean },
    block: (relation: CalculationRelation, joinDependency: JoinDependency) => R | Promise<R>,
  ): R | Promise<R>;
  calculate(operation: string, columnName?: string | ArelNode | number | null): Promise<unknown>;
  toArray(): Promise<any[]>;
  loaded: boolean;
  /** @internal */
  readonly isScheduled: boolean;
  /** @internal */
  readonly _loadResult?: Promise<unknown> | null;
  /** @internal */
  _records: Array<{ _readAttribute(name: string): unknown; get(attrName: string): unknown }>;
  table: Table;
  limit(value: number | null): CalculationRelation;
  where(opts: unknown): CalculationRelation;
  group(...args: unknown[]): CalculationRelation;
  leftOuterJoins(...args: unknown[]): CalculationRelation;
  pluck(
    ...columns: Array<
      | string
      | Arel.Attribute
      | Nodes.NamedFunction
      | Nodes.SqlLiteral
      | string[]
      | Record<string, string | string[]>
    >
  ): Promise<unknown[]>;
  pick(
    ...columnNames: Array<
      | string
      | Arel.Attribute
      | Nodes.NamedFunction
      | Nodes.SqlLiteral
      | string[]
      | Record<string, string | string[]>
    >
  ): Promise<unknown>;
  ids(): Promise<unknown[]> | unknown[];
  count(
    columnName?: string | ArelNode | null | CountBlock,
    block?: CountBlock,
  ): Promise<number | Hash<unknown, number>>;
  sum(
    initialValueOrColumn?: string | ArelNode | number | null,
  ): Promise<number | bigint | Hash<unknown, number | bigint>>;
  average(columnName: string | ArelNode): Promise<unknown | null | Hash<unknown, unknown>>;
  minimum(columnName: string | ArelNode): Promise<unknown | null | Hash<unknown, unknown>>;
  maximum(columnName: string | ArelNode): Promise<unknown | null | Hash<unknown, unknown>>;
  arelColumns(columns: unknown[]): unknown[];
  flattenedArgs(args: unknown[]): unknown[];
  skipQueryCacheIfNecessary<R>(block: () => R): R;
  /** @internal */
  _materializeDeferredDistinctPkPredicates(): Promise<void> | void;
  hasLimitOrOffset: boolean;
  /** @internal */
  readonly isEagerLoading: boolean;
  group(...args: unknown[]): CalculationRelation;
  ids(): Promise<unknown[]> | unknown[];
  /** @internal */
  arel(aliases?: unknown): SelectManager;
}

type AggFn = "count" | "sum" | "average" | "minimum" | "maximum";

export type SumBlock = (record: any) => number | bigint | string;

export type CountBlock = (record: any) => unknown;

export async function count(
  this: CalculationRelation,
  columnName?: string | ArelNode | null | CountBlock,
  block?: CountBlock,
): Promise<number | Hash<unknown, number>> {
  if (arguments.length > 2) {
    throw new ArgumentError(`wrong number of arguments (given ${arguments.length}, expected 0..1)`);
  }
  if (typeof columnName === "function") {
    block = columnName;
    columnName = null;
  }
  if (block !== undefined) {
    if (columnName != null) {
      throw new ArgumentError("Column name argument is not supported when a block is passed.");
    }

    return (await this.toArray()).filter((record) => {
      const result = block(record);
      return result != null && result !== false;
    }).length;
  } else {
    return this.calculate("count", columnName) as Promise<number | Hash<unknown, number>>;
  }
}

export function asyncCount(
  this: CalculationRelation,
  columnName?: string,
): Promise<number | Hash<unknown, number>> {
  return this.async().count(columnName);
}

export async function average(
  this: CalculationRelation,
  columnName: string | ArelNode,
): Promise<unknown | null | Hash<unknown, unknown>> {
  return this.calculate("average", columnName);
}

export function asyncAverage(
  this: CalculationRelation,
  columnName: string | ArelNode,
): Promise<unknown | null | Hash<unknown, unknown>> {
  return this.async().average(columnName);
}

export async function minimum(
  this: CalculationRelation,
  columnName: string | ArelNode,
): Promise<unknown | null | Hash<unknown, unknown>> {
  return this.calculate("minimum", columnName);
}

export function asyncMinimum(
  this: CalculationRelation,
  columnName: string | ArelNode,
): Promise<unknown | null | Hash<unknown, unknown>> {
  return this.async().minimum(columnName);
}

export async function maximum(
  this: CalculationRelation,
  columnName: string | ArelNode,
): Promise<unknown | null | Hash<unknown, unknown>> {
  return this.calculate("maximum", columnName);
}

export function asyncMaximum(
  this: CalculationRelation,
  columnName: string | ArelNode,
): Promise<unknown | null | Hash<unknown, unknown>> {
  return this.async().maximum(columnName);
}

function sumAdd(
  memo: number | bigint | string,
  value: number | bigint | string,
): number | bigint | string {
  if (typeof memo === "string") {
    if (typeof value === "string") return memo + value;
    throw new TypeError(
      `no implicit conversion of ${
        typeof value === "bigint" || Number.isInteger(value) ? "Integer" : "Float"
      } into String`,
    );
  }
  if (typeof memo !== "number" && typeof memo !== "bigint") {
    throw new TypeError(
      `no implicit conversion of ${
        typeof value === "bigint" || Number.isInteger(value) ? "Integer" : "Float"
      } into ${(memo as object).constructor.name}`,
    );
  }
  if (typeof value === "string") {
    throw new TypeError(
      `String can't be coerced into ${
        typeof memo === "bigint" || Number.isInteger(memo) ? "Integer" : "Float"
      }`,
    );
  }
  if (typeof memo === typeof value) {
    return typeof memo === "bigint" ? memo + (value as bigint) : memo + (value as number);
  }
  const [n, b] = typeof memo === "bigint" ? [value as number, memo] : [memo, value];
  if (!Number.isInteger(n)) return n + Number(b);
  return BigInt(n) + (b as bigint);
}

export async function sum(
  this: CalculationRelation,
  initialValueOrColumn: string | ArelNode | number | null | SumBlock = 0,
  block?: SumBlock,
): Promise<number | bigint | Hash<unknown, number | bigint>> {
  if (typeof initialValueOrColumn === "function") {
    block = initialValueOrColumn;
    initialValueOrColumn = 0;
  }
  if (block !== undefined) {
    const records = await this.toArray();
    return records.map(block).reduce(sumAdd, initialValueOrColumn as number | bigint | string) as
      number | bigint;
  }
  return this.calculate("sum", initialValueOrColumn) as Promise<
    number | bigint | Hash<unknown, number | bigint>
  >;
}

export function asyncSum(
  this: CalculationRelation,
  identityOrColumn: string | ArelNode | number | null = null,
): Promise<number | bigint | Hash<unknown, number | bigint>> {
  return this.async().sum(identityOrColumn);
}

export async function calculate(
  this: CalculationRelation,
  operation: string,
  columnName?: string | ArelNode | number | null,
): Promise<unknown> {
  operation = operation.toLowerCase();

  if (this.isNullRelation()) {
    switch (operation) {
      case "count":
      case "sum":
        return any(this.groupValues) ? new Hash() : 0;
      case "average":
      case "minimum":
      case "maximum":
        return any(this.groupValues) ? new Hash() : null;
    }
  }

  if (hasInclude.call(this, columnName ?? null)) {
    const relation = await this.applyJoinDependency();

    if (operation === "count") {
      if (
        !this.distinctValue &&
        !isDistinctSelect.call(this, columnName ?? (await selectForCount.call(this)))
      ) {
        relation.distinctBang();
        const primaryKey = this.model.primaryKey;
        relation.selectValues =
          primaryKey == null
            ? [this.table.get(star())]
            : Array.isArray(primaryKey)
              ? [...primaryKey]
              : [primaryKey];
      }
      if (this.groupValues.length === 0) relation.orderValues = [];
    }

    return relation.calculate(operation, columnName);
  } else {
    return performCalculation.call(this, operation, columnName ?? null);
  }
}

export async function pluck(
  this: CalculationRelation,
  ...columnNames: Array<
    | string
    | Arel.Attribute
    | Nodes.NamedFunction
    | Nodes.SqlLiteral
    | Record<string, string | string[]>
  >
): Promise<unknown[]> {
  if (this.isNullRelation()) return [];

  if (this.loaded && isAllAttributes.call(this, columnNames)) {
    return enumerablePluck(await this.records(), ...(columnNames as (keyof Base)[]));
  }

  if (hasInclude.call(this, columnNames[0] ?? null)) {
    const relation = await this.applyJoinDependency();
    return relation.pluck(...columnNames);
  }

  this._model.disallowRawSqlBang(this.flattenedArgs(columnNames) as (string | symbol | ArelNode)[]);
  const relation = this.spawn();
  const columns = relation.arelColumns(columnNames);
  relation.selectValues = columns;
  const result = await this.skipQueryCacheIfNecessary(() =>
    this.whereClause.isContradiction() && !isPossibleAggregation.call(this, columnNames)
      ? Result.empty({ async: this._async })
      : this.model.withConnection((c) =>
          c.selectAll(relation.arel(), `${this.model.name} Pluck`, [], { async: this._async }),
        ),
  );

  return await typeCastPluckValues.call(this, result, columns);
}

export function asyncPluck(
  this: CalculationRelation,
  ...columnNames: Array<
    | string
    | Arel.Attribute
    | Nodes.NamedFunction
    | Nodes.SqlLiteral
    | Record<string, string | string[]>
  >
): Promise<unknown[]> {
  return this.async().pluck(...columnNames);
}

export async function pick(
  this: CalculationRelation,
  ...columnNames: Array<
    | string
    | Arel.Attribute
    | Nodes.NamedFunction
    | Nodes.SqlLiteral
    | Record<string, string | string[]>
  >
): Promise<unknown> {
  if (this.loaded && isAllAttributes.call(this, columnNames)) {
    return enumerablePick(await this.records(), ...(columnNames as (keyof Base)[]));
  }

  return this.limit(1)
    .pluck(...columnNames)
    .then((values) => values[0] ?? null);
}

export function asyncPick(
  this: CalculationRelation,
  ...columnNames: Array<
    | string
    | Arel.Attribute
    | Nodes.NamedFunction
    | Nodes.SqlLiteral
    | Record<string, string | string[]>
  >
): Promise<unknown> {
  return this.async().pick(...columnNames);
}

export function ids(this: CalculationRelation): Promise<unknown[]> | unknown[] {
  const primaryKey = this.model.primaryKey as string | string[] | null;
  const primaryKeyArray = kernelArray<string>(primaryKey);

  if (this.loaded) {
    const toId = (record: { _readAttribute(name: string): unknown }): unknown => {
      if (primaryKeyArray.length === 1) {
        return record._readAttribute(primaryKeyArray[0]);
      }
      return primaryKeyArray.map((column) => record._readAttribute(column));
    };
    return this.isScheduled || this._loadResult
      ? this.records().then((records) => records.map(toId))
      : this._records.map(toId);
  }

  if (hasInclude.call(this, primaryKey as string)) {
    return (async () => {
      const relation = (await this.applyJoinDependency()).group(...primaryKeyArray);
      return relation.ids();
    })();
  }

  const columns = this.arelColumns(primaryKeyArray);
  const relation = this.spawn();
  relation.selectValues = columns;

  return (async () => {
    const result = relation.whereClause.isContradiction()
      ? await Result.empty({ async: this._async })
      : await this.skipQueryCacheIfNecessary(() =>
          this.withConnection(async (c) => {
            const manager = relation.arel();
            return c.selectAll(manager, `${this.model.name} Ids`, [], { async: this._async });
          }),
        );

    return await typeCastPluckValues.call(this, result, columns);
  })();
}

export function asyncIds(this: CalculationRelation): Promise<unknown[]> {
  return Promise.resolve(this.async().ids());
}

export type PluckColumn<T> = {
  [K in keyof T & string]: K extends `_${string}`
    ? never
    : T[K] extends (...args: never[]) => unknown
      ? never
      : K;
}[keyof T & string];

export type PluckedRow<T, K extends readonly unknown[]> = { [I in keyof K]: T[K[I] & keyof T] };

export type GroupKey = unknown;

/** @internal */
export type GroupParts<T, A extends readonly unknown[]> = {
  -readonly [I in keyof A]: [A[I], A[I] extends PluckColumn<T> ? T[A[I]] : GroupKey];
};

/** @internal */
export type GroupedParts<
  G extends boolean,
  P extends readonly unknown[],
  A extends readonly unknown[],
> = [G] extends [false] ? A : [G] extends [true] ? [...P, ...A] : unknown[];

/** @internal */
export type GroupKeyOf<
  P extends readonly unknown[],
  N = never,
  K extends readonly unknown[] = [],
> = number extends P["length"]
  ? GroupKey
  : P extends readonly [readonly [infer Name, infer Key], ...infer Rest]
    ? [Name] extends [N]
      ? Name extends string
        ? GroupKeyOf<Rest, N, K>
        : GroupKey
      : string extends Name
        ? [...K, ...Rest] extends readonly []
          ? Key
          : GroupKey
        : GroupKeyOf<Rest, N | Name, [...K, Key]>
    : K extends readonly [infer Only]
      ? Only
      : K;

/** @internal */
export type Grouped<G extends boolean, S, M> = boolean extends G ? S | M : G extends true ? M : S;

export interface CalculationMethods<G extends boolean = boolean, K = unknown> {
  calculate(operation: "count", column?: string): Promise<Grouped<G, number, Hash<K, number>>>;
  calculate(
    operation: "sum",
    column: string | ArelNode | number | null,
  ): Promise<Grouped<G, number | bigint, Hash<K, number | bigint>>>;
  calculate(
    operation: "average" | "minimum" | "maximum",
    column: string,
  ): Promise<Grouped<G, unknown, Hash<K, unknown>>>;
  calculate(operation: string, column?: string | ArelNode | number | null): Promise<unknown>;
  count(
    column?: string | ArelNode | null | CountBlock,
    block?: CountBlock,
  ): Promise<Grouped<G, number, Hash<K, number>>>;
  sum(block: SumBlock): Promise<number | bigint>;
  sum(initialValue: number | string, block: SumBlock): Promise<number | bigint>;
  sum(
    initialValueOrColumn?: string | ArelNode | number | null,
  ): Promise<Grouped<G, number | bigint, Hash<K, number | bigint>>>;
  average(column: string | ArelNode): Promise<Grouped<G, unknown, Hash<K, unknown>>>;
  minimum(column: string | ArelNode): Promise<Grouped<G, unknown, Hash<K, unknown>>>;
  maximum(column: string | ArelNode): Promise<Grouped<G, unknown, Hash<K, unknown>>>;
  asyncCount(columnName?: string): Promise<Grouped<G, number, Hash<K, number>>>;
  asyncSum(
    identityOrColumn?: string | ArelNode | number | null,
  ): Promise<Grouped<G, number | bigint, Hash<K, number | bigint>>>;
  asyncAverage(columnName: string | ArelNode): Promise<Grouped<G, unknown, Hash<K, unknown>>>;
  asyncMinimum(columnName: string | ArelNode): Promise<Grouped<G, unknown, Hash<K, unknown>>>;
  asyncMaximum(columnName: string | ArelNode): Promise<Grouped<G, unknown, Hash<K, unknown>>>;
  pluck(
    ...columns: Array<
      | string
      | Arel.Attribute
      | Nodes.NamedFunction
      | Nodes.SqlLiteral
      | string[]
      | Record<string, string | string[]>
    >
  ): Promise<unknown[]>;
  asyncPluck(
    ...columns: Array<
      | string
      | Arel.Attribute
      | Nodes.NamedFunction
      | Nodes.SqlLiteral
      | string[]
      | Record<string, string | string[]>
    >
  ): Promise<unknown[]>;
  pick(
    ...columnNames: Array<
      | string
      | Arel.Attribute
      | Nodes.NamedFunction
      | Nodes.SqlLiteral
      | string[]
      | Record<string, string | string[]>
    >
  ): Promise<unknown>;
  asyncPick(
    ...columnNames: Array<
      | string
      | Arel.Attribute
      | Nodes.NamedFunction
      | Nodes.SqlLiteral
      | string[]
      | Record<string, string | string[]>
    >
  ): Promise<unknown>;
  ids(): Promise<unknown[]> | unknown[];
  asyncIds(): Promise<unknown[]>;
}

function inQueryConnection<F extends (this: CalculationRelation, ...args: never[]) => Promise<any>>(
  fn: F,
): F {
  return function (this: CalculationRelation, ...args: never[]) {
    const modelClass = (this as { _model?: unknown })._model as typeof Base;
    return modelClass.withConnection(() => fn.apply(this, args));
  } as unknown as F;
}

function withDeferredDistinctPkPredicates<
  F extends (this: CalculationRelation, ...args: never[]) => unknown,
>(fn: F): F {
  return function (this: CalculationRelation, ...args: never[]) {
    const materializing = (
      this as { _materializeDeferredDistinctPkPredicates?(): Promise<void> | void }
    )._materializeDeferredDistinctPkPredicates?.();
    if (materializing == null) return fn.apply(this, args);
    return materializing.then(() => fn.apply(this, args));
  } as unknown as F;
}

/** @internal */
export const CalculationsPublicInstanceMethods = {
  count: inQueryConnection(count),
  asyncCount,
  average: inQueryConnection(average),
  asyncAverage,
  minimum: inQueryConnection(minimum),
  asyncMinimum,
  maximum: inQueryConnection(maximum),
  asyncMaximum,
  sum: inQueryConnection(sum),
  asyncSum,
  calculate: inQueryConnection(withDeferredDistinctPkPredicates(calculate)),
  pluck: withDeferredDistinctPkPredicates(pluck),
  asyncPluck,
  pick,
  asyncPick,
  ids: withDeferredDistinctPkPredicates(ids),
  asyncIds,
} as const;

/** @internal */
export const CalculationsProtectedInstanceMethods = {
  aggregateColumn,
} as const;

/** @internal */
export const CalculationsPrivateInstanceMethods = {
  isAllAttributes,
  hasInclude,
  performCalculation,
  isDistinctSelect,
  isPossibleAggregation,
  operationOverAggregateColumn,
  executeSimpleCalculation,
  executeGroupedCalculation,
  typeFor,
  lookupCastTypeFromJoinDependencies,
  typeCastPluckValues,
  typeCastCalculatedValue,
  selectForCount,
  isBuildCountSubquery,
  buildCountSubquery,
} as const;

export const Calculations = defineModule(
  CalculationsPublicInstanceMethods,
  CalculationsProtectedInstanceMethods,
  CalculationsPrivateInstanceMethods,
);

/** @internal */
export function aggregateColumn(
  this: CalculationRelation,
  columnName: string | ArelNode | number | null,
): unknown {
  if (
    columnName != null &&
    typeof columnName === "object" &&
    isModuleIncluded(columnName.constructor, Expressions)
  ) {
    return columnName;
  }
  if (columnName === ":all") return star();
  return arelColumn.call(this, columnName == null ? "" : String(columnName));
}

/** @internal */
export function isAllAttributes(
  this: CalculationRelation,
  columnNames: readonly unknown[],
): boolean {
  const attributeNames: string[] = this.model.attributeNames();
  const attributeAliases = Object.keys(this.model.attributeAliases);
  return isEmpty(
    columnNames
      .map(String)
      .filter((name) => !attributeNames.includes(name))
      .filter((name) => !attributeAliases.includes(name)),
  );
}

/** @internal */
export function hasInclude(this: CalculationRelation, columnName: unknown): boolean {
  return (
    this.isEagerLoading ||
    (isPresent(this.includesValues) && columnName != null && columnName !== ":all")
  );
}

/** @internal */
function aggregateTarget(
  columnName: string | string[] | ArelNode | number | null,
): string | ArelNode | number | null {
  return Array.isArray(columnName) ? columnName.join(",") : columnName;
}

/** @internal */
export async function performCalculation(
  this: CalculationRelation,
  operation: string,
  columnName: string | string[] | ArelNode | number | null,
): Promise<unknown> {
  operation = operation.toLowerCase();

  let distinct: boolean | null = this.distinctValue;
  if (operation === "count") {
    columnName ??= await selectForCount.call(this);
    if (columnName === ":all") {
      if (!distinct) {
        if (this.groupValues.length === 0)
          distinct = isDistinctSelect.call(this, await selectForCount.call(this));
      } else if (
        any(this.groupValues) ||
        (this.selectValues.length === 0 && this.orderValues.length === 0)
      ) {
        columnName = this.primaryKey;
      }
    } else if (isDistinctSelect.call(this, columnName)) {
      distinct = null;
    }
  }

  if (any(this.groupValues)) {
    return executeGroupedCalculation.call(this, operation, columnName, distinct);
  }
  return executeSimpleCalculation.call(this, operation, columnName, distinct);
}

/** @internal */
export function isDistinctSelect(
  this: CalculationRelation,
  columnName: string | string[] | ArelNode | number,
): boolean {
  return typeof columnName === "string" && /\bDISTINCT[\s(]/i.test(columnName);
}

/** @internal */
export function isPossibleAggregation(
  this: CalculationRelation,
  columnNames: readonly unknown[],
): boolean {
  return columnNames.every((columnName) => {
    if (typeof columnName === "string" || columnName instanceof Nodes.SqlLiteral) {
      return String(columnName).includes("(");
    } else {
      return arelNode(columnName);
    }
  });
}

/** @internal */
export function operationOverAggregateColumn(
  this: CalculationRelation,
  column: any,
  operation: string,
  distinct: boolean,
): unknown {
  return operation === "count" ? column.count(distinct) : rbFSend(column, operation);
}

/** @internal */
function buildCountSubquery(
  this: CalculationRelation,
  relation: CalculationRelation,
  columnName: string | ArelNode | number | null,
  distinct: boolean,
): SelectManager {
  const isAll = columnName === ":all";
  let columnAlias: Nodes.SqlLiteral;
  if (isAll) {
    columnAlias = star();
    if (!distinct) relation.selectValues = [sql(ONE_AS_ONE)];
    relation.unscopeBang(":order");
  } else {
    columnAlias = sql("count_column");
    const column = relation.aggregateColumn(columnName) as ArelNode & {
      as(alias: Nodes.SqlLiteral): Nodes.Node;
    };
    relation.selectValues = [column.as(columnAlias)];
  }

  const subqueryAlias = sql("subquery_for_count", { retryable: true });
  const selectValue = operationOverAggregateColumn.call(this, columnAlias, "count", false);

  return relation.buildSubquery(subqueryAlias, selectValue);
}

/** @internal */
export async function executeSimpleCalculation(
  this: CalculationRelation,
  operation: string,
  columnName: string | string[] | ArelNode | number | null,
  distinct: boolean | null,
): Promise<unknown> {
  let relation: CalculationRelation;
  let queryBuilder: unknown;
  let column: unknown = null;

  if (isBuildCountSubquery.call(this, operation, columnName, distinct === true)) {
    if (this.limitValue === 0) return 0;

    relation = this;
    queryBuilder = buildCountSubquery.call(
      this,
      this.spawn(),
      columnName as string | ArelNode | null,
      distinct === true,
    );
  } else {
    relation = this.unscope(":order").distinctBang(false) as CalculationRelation;

    column = relation.aggregateColumn(columnName as string | ArelNode | number | null);
    const selectValue = operationOverAggregateColumn.call(
      this,
      column,
      operation,
      distinct === true,
    ) as Nodes.Node & { distinct: boolean; as(alias: string): Nodes.Node };
    if (distinct && (operation === "sum" || operation === "average")) selectValue.distinct = true;

    relation.selectValues = [selectValue];

    queryBuilder = relation.arel();
  }

  const queryResult = relation.whereClause.isContradiction()
    ? this._async
      ? FutureResult.wrap(Result.empty())
      : Result.empty()
    : this.skipQueryCacheIfNecessary(() =>
        this.model.withConnection((c) =>
          c.selectAll(
            queryBuilder,
            `${this.model.name} ${operation.charAt(0).toUpperCase() + operation.slice(1)}`,
            [],
            { async: this._async },
          ),
        ),
      );

  const result = await queryResult;

  let type: unknown;
  if (operation !== "count") {
    type =
      typeCasterFor(column) ??
      lookupCastTypeFromJoinDependencies.call(this, String(columnName ?? "")) ??
      defaultValue();
    if (type instanceof ActiveRecord.Enum.EnumType) type = type.subtype;
  }

  return typeCastCalculatedValue.call(this, result.castValues()[0] ?? null, operation, type);
}

/** @internal */
export async function executeGroupedCalculation(
  this: CalculationRelation,
  operation: string,
  columnName: string | string[] | ArelNode | number | null,
  distinct: boolean | null,
): Promise<Hash<unknown, unknown>> {
  const fn = operation.toLowerCase() as AggFn;
  columnName = aggregateTarget(columnName);
  let groupFields: unknown[] = this.groupValues;
  let association: any = null;
  let associated = false;
  if (groupFields.length === 1 && typeof groupFields[0] === "string") {
    association = this.model._reflectOnAssociation?.(groupFields[0]) ?? null;
    associated = association != null && association.isBelongsTo();
    if (associated) groupFields = kernelArray(association.foreignKey());
  }
  const relation = this.except("group").distinctBang(false) as CalculationRelation;
  const groupNodes = arelColumns.call(relation, groupFields) as ArelNode[];

  return this.model.withConnection(async (connection) => {
    const columnAliasTracker = new ColumnAliasTracker(connection);

    const groupAliases = groupNodes.map((field: ArelNode | string) => {
      if (arelNode(field)) field = connection.visitor.compile(field);
      return columnAliasTracker.aliasFor(String(field).toLowerCase());
    });
    const groupColumns = groupAliases.map((aliaz, i) => [aliaz, groupNodes[i]] as const);

    const column = relation.aggregateColumn(columnName);
    const columnAlias = columnAliasTracker.aliasFor(
      `${fn} ${(columnName == null ? "" : String(columnName)).toLowerCase()}`,
    );
    let selectValue = operationOverAggregateColumn.call(this, column, fn, distinct ?? false) as any;
    if (distinct && (fn === "sum" || fn === "average")) selectValue.distinct = true;
    selectValue = selectValue.as(connection.quoteColumnName(columnAlias));

    const selectValues: ArelNode[] = [selectValue];
    if (!this.havingClause.isEmpty()) {
      selectValues.push(...(arelColumns.call(this, this.selectValues) as ArelNode[]));
    }
    selectValues.push(
      ...groupColumns.map(([aliaz, field]) => {
        aliaz = connection.quoteColumnName(aliaz);
        if (rbObjRespondTo(field, "as")) {
          return (field as unknown as { as(aliaz: string): ArelNode }).as(aliaz);
        } else {
          return `${field} AS ${aliaz}` as unknown as ArelNode;
        }
      }),
    );

    relation.groupValues = groupNodes;
    relation.selectValues = selectValues;

    const opName = fn.charAt(0).toUpperCase() + fn.slice(1);
    const calculatedData = await this.skipQueryCacheIfNecessary(() =>
      connection.selectAll(relation.arel(), `${this.model.name} ${opName}`),
    );

    let keyRecords: Hash<string | number, Base> | undefined;
    if (association) {
      const keyIds = association.klass.baseClass.isCompositePrimaryKey()
        ? calculatedData.toArray().map((row) => groupAliases.map((groupAlias) => row[groupAlias]))
        : calculatedData.toArray().map((row) => row[groupAliases[0]]);
      keyRecords = await (association.klass.baseClass as typeof Base)
        .where(new Map([[association.klass.baseClass.primaryKey, keyIds]]))
        .indexBy((record) => record.id as string | number);
    }

    const keyTypes = eachWithObject(groupColumns, {} as ColumnTypes, ([aliaz, colName], types) => {
      types[aliaz] = (typeCasterFor(colName) ??
        typeFor.call(this, colName, () =>
          fetch(calculatedData.columnTypes, aliaz, defaultValue()),
        )) as ColumnType;
    });

    const hashRows = (calculatedData.castValues(keyTypes) as unknown[][]).map(
      (row) =>
        eachWithObject(calculatedData.columns, {} as Record<string, unknown>).withIndex(
          null,
          ([colName, hash]: [string, Record<string, unknown>], i: number) => {
            hash[colName] = row[i];
          },
        ) as Record<string, unknown>,
    );

    let type: unknown;
    if (fn !== "count") {
      type =
        typeCasterFor(column) ??
        lookupCastTypeFromJoinDependencies.call(this, String(columnName)) ??
        defaultValue();
      if (type instanceof ActiveRecord.Enum.EnumType) type = type.subtype;
    }

    return eachWithObject(hashRows, new Hash<unknown, unknown>(), (row, result) => {
      let key: unknown = groupAliases.map((aliaz) => row[aliaz]);
      if ((key as unknown[]).length === 1) key = (key as unknown[])[0];
      if (associated) key = hashAref(keyRecords!, key);

      result.set(key, typeCastCalculatedValue.call(this, row[columnAlias], fn, type));
    });
  });
}

function typeCasterFor(column: unknown): unknown {
  const relation = (column as { relation?: { isAbleToTypeCast?(): boolean } } | null)?.relation;
  if (relation?.isAbleToTypeCast?.() !== true) return null;
  return Tryable.try(column, "typeCaster") ?? null;
}

/** @internal */
export function typeFor(
  this: CalculationRelation,
  field: string | ArelNode | number,
  block?: () => ColumnType,
): unknown {
  const fieldName =
    (field as unknown as { name?: unknown }).name != null
      ? String((field as unknown as { name: unknown }).name)
      : (String(field).split(".").pop() ?? "");
  return this.model.typeForAttribute?.(fieldName, block);
}

/** @internal */
export function lookupCastTypeFromJoinDependencies(
  this: CalculationRelation,
  name: string,
  joinDependencies: JoinDependency[] = buildJoinDependencies.call(this as any),
): unknown {
  let found: unknown = null;
  eachJoinDependencies.call(this as any, joinDependencies, (join: any) => {
    const type = fetch(join.baseKlass.attributeTypes(), name, null);
    if (rtest(type)) found ??= type;
  });
  return found;
}

/** @internal */
export async function typeCastPluckValues(
  this: CalculationRelation,
  result: Result,
  columns: Array<string | ArelNode | unknown>,
): Promise<unknown[]> {
  await this.model.ensureSchemaLoaded();
  let castTypes: ColumnTypes | Hash<string, ColumnType> | ColumnType[];
  if (result.columns.length !== columns.length) {
    castTypes = this.model.attributeTypes();
  } else {
    let joinDependencies: JoinDependency[] | undefined;
    castTypes = columns.map((column, i) => {
      let name: string;
      return (typeCasterFor(column) ??
        fetch(
          this.model.attributeTypes(),
          (name = result.columns[i]),
          block(() => {
            joinDependencies ??= buildJoinDependencies.call(this as any);
            return (
              (lookupCastTypeFromJoinDependencies.call(this, name, joinDependencies) as
                ColumnType | undefined) ??
              result.columnTypes[i] ??
              defaultValue()
            );
          }),
        )) as ColumnType;
    });
  }
  return result.castValues(castTypes);
}

/** @internal */
export function typeCastCalculatedValue(
  this: CalculationRelation,
  value: unknown,
  operation: string,
  type: any,
): unknown {
  switch (operation) {
    case "count":
      return toI(value);
    case "sum":
      return type.deserialize(rtest(value) ? value : 0);
    case "average":
      switch (type.type()) {
        case "integer":
        case "decimal":
          return value == null ? null : toD(String(value));
        default:
          return type.deserialize(value);
      }
    default:
      return type.deserialize(value);
  }
}

/** @internal */
export async function selectForCount(this: CalculationRelation): Promise<string> {
  if (this.selectValues.length === 0) return ":all";
  return this.withConnection((conn) =>
    (arelColumns.call(this, this.selectValues) as ArelNode[])
      .map((column) => conn.visitor.compile(column))
      .join(", "),
  );
}

/** @internal */
export function isBuildCountSubquery(
  this: CalculationRelation,
  operation: string,
  columnName: string | string[] | ArelNode | number | null,
  distinct: boolean,
): boolean {
  const isAll = columnName === ":all";
  const selectValues = this.selectValues ?? [];
  return (
    operation === "count" && (((isAll || many(selectValues)) && distinct) || this.hasLimitOrOffset)
  );
}
