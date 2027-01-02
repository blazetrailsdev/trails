import { Nodes } from "@blazetrails/arel";
import { loadSerializedAttributes } from "./type/serialized.js";
import { type Block, type Hash, hasKey, rbBlockGivenP } from "@blazetrails/ruby-compat/hash";
import { toI } from "@blazetrails/ruby-compat/numeric";
import type { TouchAllArgs } from "./timestamp.js";
import {
  Notifications,
  isPlainObject as _isPlainObject,
  with as objectWith,
} from "@blazetrails/activesupport";
import type { PermittedAttributes } from "@blazetrails/activemodel";
import type { AbstractModel, Base } from "./base.js";
import type { PreloadedBy } from "./associations/singular-association.js";
import type { AbstractAdapter as DatabaseAdapter } from "./connection-adapters/abstract-adapter.js";
import type { FutureResult, Complete } from "./future-result.js";
import type { GroupParts } from "./relation/calculations.js";
import type { FindEachOptions, IsGrouped, Relation } from "./relation.js";
import type { Result } from "./result.js";
import type {
  AssociationSpec,
  ExceptSkip,
  JoinSpec,
  UnscopeArg,
  CheckedHash,
  OrderArg,
  UncheckedColumns,
} from "./relation/query-methods.js";
import type {
  CalculationMethods,
  PluckColumn,
  PluckedRow,
  SumBlock,
} from "./relation/calculations.js";
import { ActiveRecord } from "./namespaces.js";
import * as Querying from "./querying.js";

export const QUERYING_METHODS = [
  "find",
  "findBy",
  "findByBang",
  "take",
  "takeBang",
  "sole",
  "findSoleBy",
  "first",
  "firstBang",
  "last",
  "lastBang",
  "second",
  "secondBang",
  "third",
  "thirdBang",
  "fourth",
  "fourthBang",
  "fifth",
  "fifthBang",
  "fortyTwo",
  "fortyTwoBang",
  "thirdToLast",
  "thirdToLastBang",
  "secondToLast",
  "secondToLastBang",
  "isExists",
  "isAny",
  "isMany",
  "isNone",
  "isOne",
  "firstOrCreate",
  "firstOrCreateBang",
  "firstOrInitialize",
  "findOrCreateBy",
  "findOrCreateByBang",
  "findOrInitializeBy",
  "createOrFindBy",
  "createOrFindByBang",
  "destroy",
  "destroyAll",
  "delete",
  "deleteAll",
  "updateAll",
  "touchAll",
  "destroyBy",
  "deleteBy",
  "findEach",
  "findInBatches",
  "inBatches",
  "select",
  "reselect",
  "order",
  "regroup",
  "inOrderOf",
  "reorder",
  "group",
  "limit",
  "offset",
  "joins",
  "leftJoins",
  "leftOuterJoins",
  "where",
  "rewhere",
  "invertWhere",
  "preload",
  "extractAssociated",
  "eagerLoad",
  "includes",
  "from",
  "lock",
  "readonly",
  "and",
  "or",
  "annotate",
  "optimizerHints",
  "extending",
  "having",
  "createWith",
  "distinct",
  "references",
  "none",
  "unscope",
  "merge",
  "except",
  "only",
  "count",
  "average",
  "minimum",
  "maximum",
  "sum",
  "calculate",
  "pluck",
  "pick",
  "ids",
  "asyncIds",
  "strictLoading",
  "excluding",
  "without",
  "with",
  "withRecursive",
  "asyncCount",
  "asyncAverage",
  "asyncMinimum",
  "asyncMaximum",
  "asyncSum",
  "asyncPluck",
  "asyncPick",
  "insert",
  "insertAll",
  "insertBang",
  "insertAllBang",
  "upsert",
  "upsertAll",
] as const;

/** @inventedArm loadSerializedAttributes — PERMANENT */
export async function findBySql<T extends AbstractModel>(
  this: T,
  sql: string | [string, ...unknown[]],
  binds: unknown[] = [],
  {
    preparable = null,
    allowRetry = false,
  }: { preparable?: boolean | null; allowRetry?: boolean } = {},
  block?: (record: InstanceType<T>) => void,
): Promise<InstanceType<T>[]> {
  const result = await this.withConnection(
    (c) =>
      _queryBySql.call(this, c, sql, binds, {
        preparable,
        allowRetry,
      }) as Promise<Result>,
  );
  const records = _loadFromSql.call<T, [Result, typeof block], InstanceType<T>[]>(
    this,
    result,
    block,
  );
  const seen = new Set<object>();
  for (const record of records) {
    const loading = loadSerializedAttributes(record, seen);
    if (loading) await loading;
  }
  return records;
}

/** @inventedArm loadSerializedAttributes — PERMANENT */
export async function asyncFindBySql<T extends AbstractModel>(
  this: T,
  sql: string | [string, ...unknown[]],
  binds: unknown[] = [],
  {
    preparable = null,
    allowRetry = false,
  }: { preparable?: boolean | null; allowRetry?: boolean } = {},
  block?: (record: InstanceType<T>) => void,
): Promise<InstanceType<T>[]> {
  return this.withConnection(
    (c) =>
      _queryBySql.call(this, c, sql, binds, {
        preparable,
        allowRetry,
        async: true,
      }) as Promise<Result>,
  ).then(async (result) => {
    const records = _loadFromSql.call<T, [Result, typeof block], InstanceType<T>[]>(
      this,
      result,
      block,
    );
    const seen = new Set<object>();
    for (const record of records) {
      const loading = loadSerializedAttributes(record, seen);
      if (loading) await loading;
    }
    return records;
  });
}

export async function countBySql(
  this: AbstractModel,
  sql: string | [string, ...unknown[]],
): Promise<number | bigint> {
  return this.withConnection(async (c) => {
    return toI(await c.selectValue(this.sanitizeSql(sql), `${this.name} Count`));
  });
}

export function asyncCountBySql(
  this: AbstractModel,
  sql: string | [string, ...unknown[]],
): Promise<number | bigint> {
  return this.withConnection((c) => {
    return c
      .selectValue(this.sanitizeSql(sql), `${this.name} Count`, undefined, {
        async: true,
      })
      .then((value) => toI(value));
  });
}

/** @internal */
export function _queryBySql(
  this: AbstractModel,
  connection: DatabaseAdapter,
  sql: unknown,
  binds: unknown[] = [],
  {
    preparable = null,
    async = false,
    allowRetry = false,
  }: { preparable?: boolean | null; async?: boolean; allowRetry?: boolean } = {},
): Promise<Result> | FutureResult | Complete {
  return connection.selectAll(this.sanitizeSql(sql as string), `${this.name} Load`, binds, {
    preparable,
    async,
    allowRetry,
  });
}

/**
 * @internal
 * @perf 3x — PERMANENT
 */
export function _loadFromSql<T extends AbstractModel>(
  this: T,
  resultSet: Result,
  block?: (record: InstanceType<T>) => void,
): InstanceType<T>[] {
  if (resultSet.isEmpty()) return [];

  let columnTypes = resultSet.columnTypes as Record<
    string,
    { deserialize(value: unknown): unknown }
  >;

  if (Object.keys(columnTypes).length !== 0) {
    const attributeTypes = this.attributeTypes();
    const rejected: typeof columnTypes = {};
    for (const k of Object.keys(columnTypes)) {
      if (!hasKey(attributeTypes, k)) rejected[k] = columnTypes[k];
    }
    columnTypes = rejected;
  }

  const messageBus = Notifications.instrumenter;

  const payload = { record_count: resultSet.length, class_name: this.name };

  return messageBus.instrument("instantiation.active_record", payload, () => {
    if (resultSet.includesColumn(this.inheritanceColumn)) {
      return resultSet.indexedRows.map((record) => this.instantiate(record, columnTypes, block));
    } else {
      return resultSet.indexedRows.map((record) =>
        this.instantiateInstanceOf(this, record, columnTypes, block),
      );
    }
  });
}

type _FromSource = string | Relation<any, boolean> | import("@blazetrails/arel").ArelNode;

export function from<T extends AbstractModel>(
  this: T,
  source: _FromSource,
  subqueryName?: string,
): Relation<InstanceType<T>>;
export function from<T extends AbstractModel>(
  this: T,
  source: _FromSource,
  subqueryName?: string,
): Relation<InstanceType<T>> {
  return this.all().from(source, subqueryName);
}

export function select<T extends AbstractModel>(
  this: T,
  ...columns: (string | import("@blazetrails/arel").ArelNode | Record<string, unknown>)[]
): Relation<InstanceType<T>> {
  return this.all().select(...columns);
}

export function order<T extends AbstractModel & { prototype: UncheckedColumns }>(
  this: T,
  ...args: OrderArg[]
): Relation<InstanceType<T>>;
export function order<T extends AbstractModel, const A extends readonly OrderArg[]>(
  this: T,
  ...args: { [I in keyof A]: A[I] & CheckedHash<InstanceType<T>, A[I]> }
): Relation<InstanceType<T>>;
export function order<T extends AbstractModel>(
  this: T,
  ...args: OrderArg[]
): Relation<InstanceType<T>> {
  return this.all().order(...args);
}

export function group<
  T extends AbstractModel,
  const A extends readonly (string | import("@blazetrails/arel").ArelNode)[],
>(
  this: T,
  ...columns: A
): Relation<InstanceType<T>, true, InstanceType<T>, GroupParts<InstanceType<T>, A>> {
  return this.all().group(...columns) as ReturnType<typeof group<T, A>>;
}

export function limit<T extends AbstractModel>(
  this: T,
  value: number | string | null,
): Relation<InstanceType<T>> {
  return this.all().limit(value);
}

export function offset<T extends AbstractModel>(
  this: T,
  value: number | string | null,
): Relation<InstanceType<T>> {
  return this.all().offset(value);
}

export function distinct<T extends AbstractModel>(this: T): Relation<InstanceType<T>> {
  return this.all().distinct();
}

export function joins<T extends AbstractModel>(
  this: T,
  ...nodes: import("@blazetrails/arel").Nodes.Join[]
): Relation<InstanceType<T>>;
export function joins<T extends AbstractModel>(
  this: T,
  specArray: JoinSpec[],
): Relation<InstanceType<T>>;
export function joins<T extends AbstractModel>(
  this: T,
  hashSpec: Record<string, AssociationSpec | AssociationSpec[]>,
): Relation<InstanceType<T>>;
export function joins<T extends AbstractModel>(
  this: T,
  ...args: Array<JoinSpec>
): Relation<InstanceType<T>>;
export function joins<T extends AbstractModel>(
  this: T,
  ...args: Array<JoinSpec>
): Relation<InstanceType<T>> {
  const relation = this.all();
  if (args.length === 1 && Array.isArray(args[0])) {
    return relation.joins(args[0]);
  }
  if (args.length === 1 && _isPlainObject(args[0])) {
    return relation.joins(args[0]);
  }
  if (args.length === 0 || typeof args[0] === "string" || args[0] === undefined) {
    return relation.joins(...(args as Array<string>));
  }
  return relation.joins(...(args as import("@blazetrails/arel").Nodes.Join[]));
}

export function optimizerHints<T extends AbstractModel>(
  this: T,
  ...hints: string[]
): Relation<InstanceType<T>> {
  return this.all().optimizerHints(...hints);
}

export function leftJoins<T extends AbstractModel>(
  this: T,
  ...args: Array<AssociationSpec | AssociationSpec[]>
): Relation<InstanceType<T>> {
  return this.all().leftJoins(...args);
}

export function leftOuterJoins<T extends AbstractModel>(
  this: T,
  ...args: Array<AssociationSpec | AssociationSpec[]>
): Relation<InstanceType<T>> {
  return this.all().leftOuterJoins(...args);
}

export function none<T extends AbstractModel>(this: T): Relation<InstanceType<T>> {
  return this.all().none();
}

export function insert<T extends AbstractModel>(
  this: T,
  record: Record<string, unknown>,
  options?: Parameters<Relation<InstanceType<T>>["insert"]>[1],
): Promise<Result> {
  return this.all().insert(record, options);
}

export function insertBang<T extends AbstractModel>(
  this: T,
  record: Record<string, unknown>,
  options?: Parameters<Relation<InstanceType<T>>["insertBang"]>[1],
): Promise<Result> {
  return this.all().insertBang(record, options);
}

export function insertAll<T extends AbstractModel>(
  this: T,
  records: Record<string, unknown>[],
  options?: Parameters<Relation<InstanceType<T>>["insertAll"]>[1],
): Promise<Result> {
  return this.all().insertAll(records, options);
}

export function insertAllBang<T extends AbstractModel>(
  this: T,
  records: Record<string, unknown>[],
  options?: Parameters<Relation<InstanceType<T>>["insertAllBang"]>[1],
): Promise<Result> {
  return this.all().insertAllBang(records, options);
}

export function upsert<T extends AbstractModel>(
  this: T,
  attrs: Record<string, unknown>,
  options?: Parameters<Relation<InstanceType<T>>["upsert"]>[1],
): Promise<Result> {
  return this.all().upsert(attrs, options);
}

export function upsertAll<T extends AbstractModel>(
  this: T,
  records: Record<string, unknown>[],
  options?: Parameters<Relation<InstanceType<T>>["upsertAll"]>[1],
): Promise<Result> {
  return this.all().upsertAll(records, options);
}

export async function touchAll<T extends AbstractModel>(
  this: T,
  ...args: TouchAllArgs
): Promise<number> {
  return this.all().touchAll(...args);
}

export async function updateAll<T extends AbstractModel>(
  this: T,
  updates: Record<string, unknown> | string | [string, ...unknown[]],
): Promise<number> {
  return this.all().updateAll(updates);
}

export async function deleteAll<T extends AbstractModel>(this: T): Promise<number> {
  return this.all().deleteAll();
}

export function destroy<T extends AbstractModel>(
  this: T,
  id: unknown,
): Promise<InstanceType<T> | InstanceType<T>[]> {
  return this.all().destroy(id);
}

export function destroyAll<T extends AbstractModel>(this: T): Promise<InstanceType<T>[]> {
  return this.all().destroyAll();
}

export function destroyBy<T extends AbstractModel>(
  this: T,
  conditions: Record<string, unknown>,
): Promise<InstanceType<T>[]> {
  return this.all().where(conditions).destroyAll();
}

export function deleteBy<T extends AbstractModel>(
  this: T,
  conditions: Record<string, unknown>,
): Promise<number> {
  return this.all().where(conditions).deleteAll();
}

export function second<T extends AbstractModel>(this: T): Promise<InstanceType<T> | null> {
  return this.all().second();
}

export function secondBang<T extends AbstractModel>(this: T): Promise<InstanceType<T>> {
  return this.all().secondBang();
}

export function third<T extends AbstractModel>(this: T): Promise<InstanceType<T> | null> {
  return this.all().third();
}

export function thirdBang<T extends AbstractModel>(this: T): Promise<InstanceType<T>> {
  return this.all().thirdBang();
}

export function fourth<T extends AbstractModel>(this: T): Promise<InstanceType<T> | null> {
  return this.all().fourth();
}

export function fourthBang<T extends AbstractModel>(this: T): Promise<InstanceType<T>> {
  return this.all().fourthBang();
}

export function fifth<T extends AbstractModel>(this: T): Promise<InstanceType<T> | null> {
  return this.all().fifth();
}

export function fifthBang<T extends AbstractModel>(this: T): Promise<InstanceType<T>> {
  return this.all().fifthBang();
}

export function fortyTwo<T extends AbstractModel>(this: T): Promise<InstanceType<T> | null> {
  return this.all().fortyTwo();
}

export function fortyTwoBang<T extends AbstractModel>(this: T): Promise<InstanceType<T>> {
  return this.all().fortyTwoBang();
}

export function secondToLast<T extends AbstractModel>(this: T): Promise<InstanceType<T> | null> {
  return this.all().secondToLast();
}

export function secondToLastBang<T extends AbstractModel>(this: T): Promise<InstanceType<T>> {
  return this.all().secondToLastBang();
}

export function thirdToLast<T extends AbstractModel>(this: T): Promise<InstanceType<T> | null> {
  return this.all().thirdToLast();
}

export function thirdToLastBang<T extends AbstractModel>(this: T): Promise<InstanceType<T>> {
  return this.all().thirdToLastBang();
}

export function count<T extends AbstractModel>(
  this: T,
  ...args: Parameters<ReturnType<T["all"]>["count"]>
): ReturnType<ReturnType<T["all"]>["count"]> {
  const rel = this.all() as ReturnType<T["all"]>;
  return rel.count(...args) as ReturnType<ReturnType<T["all"]>["count"]>;
}

export function minimum<T extends AbstractModel, K extends keyof InstanceType<T> & string>(
  this: T,
  column: K,
): Promise<InstanceType<T>[K] | null>;
/** @returnsUnknown PERMANENT */
export function minimum<T extends AbstractModel>(
  this: T,
  column: string | import("@blazetrails/arel").ArelNode,
): Promise<unknown>;
export function minimum<T extends AbstractModel>(
  this: T,
  column: string | import("@blazetrails/arel").ArelNode,
): Promise<unknown> {
  return this.all().minimum(column);
}

export function maximum<T extends AbstractModel, K extends keyof InstanceType<T> & string>(
  this: T,
  column: K,
): Promise<InstanceType<T>[K] | null>;
export function maximum<T extends AbstractModel>(
  this: T,
  column: string | import("@blazetrails/arel").ArelNode,
): Promise<unknown>;
export function maximum<T extends AbstractModel>(
  this: T,
  column: string | import("@blazetrails/arel").ArelNode,
): Promise<unknown> {
  return this.all().maximum(column);
}

export function average<T extends AbstractModel>(
  this: T,
  column: Parameters<ReturnType<T["all"]>["average"]>[0],
): ReturnType<ReturnType<T["all"]>["average"]> {
  const rel = this.all() as ReturnType<T["all"]>;
  return rel.average(column) as ReturnType<ReturnType<T["all"]>["average"]>;
}

export function sum<T extends AbstractModel>(this: T, block: SumBlock): Promise<number | bigint>;
export function sum<T extends AbstractModel>(
  this: T,
  initialValue: number,
  block: SumBlock,
): Promise<number | bigint>;
export function sum<T extends AbstractModel>(
  this: T,
  column?: string | import("@blazetrails/arel").ArelNode | number,
): Promise<number | bigint | Hash<unknown, number | bigint>>;
export function sum<T extends AbstractModel>(
  this: T,
  column?: string | import("@blazetrails/arel").ArelNode | number | SumBlock,
  block?: SumBlock,
): Promise<number | bigint | Hash<unknown, number | bigint>> {
  const rel = this.all() as ReturnType<T["all"]>;
  return (
    rel.sum as (
      c?: unknown,
      b?: unknown,
    ) => Promise<number | bigint | Hash<unknown, number | bigint>>
  )(column, block);
}

export function pluck<T extends AbstractModel, K extends PluckColumn<InstanceType<T>>>(
  this: T,
  column: K,
): Promise<InstanceType<T>[K][]>;
export function pluck<
  T extends AbstractModel,
  K extends [
    PluckColumn<InstanceType<T>>,
    PluckColumn<InstanceType<T>>,
    ...PluckColumn<InstanceType<T>>[],
  ],
>(this: T, ...columns: K): Promise<PluckedRow<InstanceType<T>, K>[]>;
export function pluck<T extends AbstractModel>(
  this: T,
  ...columns: Parameters<CalculationMethods["pluck"]>
): Promise<unknown[]>;
export function pluck<T extends AbstractModel>(
  this: T,
  ...columns: Parameters<CalculationMethods["pluck"]>
): Promise<unknown[]> {
  const rel = this.all();
  return rel.pluck(...columns);
}

export function ids<T extends AbstractModel>(this: T): Promise<unknown[]> | unknown[] {
  return this.all().ids();
}

export function pick<T extends AbstractModel>(
  this: T,
  ...columns: Parameters<ReturnType<T["all"]>["pick"]>
): ReturnType<ReturnType<T["all"]>["pick"]> {
  const rel = this.all() as ReturnType<T["all"]>;
  return rel.pick(...columns) as ReturnType<ReturnType<T["all"]>["pick"]>;
}

export function first<T extends AbstractModel>(this: T): Promise<InstanceType<T> | null>;
export function first<T extends AbstractModel>(this: T, n: number): Promise<InstanceType<T>[]>;
export function first<T extends AbstractModel>(
  this: T,
  n?: number,
): Promise<InstanceType<T> | InstanceType<T>[] | null> {
  return n === undefined ? this.all().first() : this.all().first(n);
}

export function firstBang<T extends AbstractModel>(this: T): Promise<InstanceType<T>> {
  return this.all().firstBang();
}

export function last<T extends AbstractModel>(this: T): Promise<InstanceType<T> | null>;
export function last<T extends AbstractModel>(this: T, n: number): Promise<InstanceType<T>[]>;
export function last<T extends AbstractModel>(
  this: T,
  n?: number,
): Promise<InstanceType<T> | InstanceType<T>[] | null> {
  return n === undefined ? this.all().last() : this.all().last(n);
}

export function lastBang<T extends AbstractModel>(this: T): Promise<InstanceType<T>> {
  return this.all().lastBang();
}

export function take<T extends AbstractModel>(this: T): Promise<InstanceType<T> | null>;
export function take<T extends AbstractModel>(this: T, n: number): Promise<InstanceType<T>[]>;
export function take<T extends AbstractModel>(
  this: T,
  n?: number,
): Promise<InstanceType<T> | InstanceType<T>[] | null> {
  return n === undefined ? this.all().take() : this.all().take(n);
}

export function takeBang<T extends AbstractModel>(this: T): Promise<InstanceType<T>> {
  return this.all().takeBang();
}

export function sole<T extends AbstractModel>(this: T): Promise<InstanceType<T>> {
  return this.all().sole();
}

export async function isExists<T extends AbstractModel>(
  this: T,
  idOrConditions?: unknown,
): Promise<boolean> {
  return this.all().isExists(idOrConditions);
}

export function findOrCreateBy<T extends typeof Base>(
  this: T,
  conditions: Record<string, unknown> | PermittedAttributes,
  block?: (r: InstanceType<T>) => void | Promise<void>,
): Promise<InstanceType<T>> {
  return this.all().findOrCreateBy(conditions, block);
}

export function findOrCreateByBang<T extends typeof Base>(
  this: T,
  conditions: Record<string, unknown> | PermittedAttributes,
  block?: (r: InstanceType<T>) => void | Promise<void>,
): Promise<InstanceType<T>> {
  return this.all().findOrCreateByBang(conditions, block);
}

export function findOrInitializeBy<T extends typeof Base>(
  this: T,
  conditions: Record<string, unknown> | PermittedAttributes,
  block?: (r: InstanceType<T>) => void | Promise<void>,
): Promise<InstanceType<T>> {
  return this.all().findOrInitializeBy(conditions, block);
}

export function isAny<T extends AbstractModel>(
  this: T,
  ...args: Parameters<ReturnType<T["all"]>["isAny"]>
): Promise<boolean> {
  return this.all().isAny(...args);
}

export function isMany<T extends AbstractModel>(
  this: T,
  ...args: Parameters<ReturnType<T["all"]>["isMany"]>
): Promise<boolean> {
  return this.all().isMany(...args);
}

export function isOne<T extends AbstractModel>(
  this: T,
  ...args: Parameters<ReturnType<T["all"]>["isOne"]>
): Promise<boolean> {
  return this.all().isOne(...args);
}

export function isNone<T extends AbstractModel>(
  this: T,
  ...args: Parameters<ReturnType<T["all"]>["isNone"]>
): Promise<boolean> {
  return this.all().isNone(...args);
}

export function firstOrCreate<T extends typeof Base>(
  this: T,
  attributes?: Parameters<ReturnType<T["all"]>["firstOrCreate"]>[0],
  block?: Parameters<ReturnType<T["all"]>["firstOrCreate"]>[1],
): ReturnType<ReturnType<T["all"]>["firstOrCreate"]> {
  return this.all().firstOrCreate(attributes, block) as ReturnType<
    ReturnType<T["all"]>["firstOrCreate"]
  >;
}

export function firstOrCreateBang<T extends typeof Base>(
  this: T,
  attributes?: Parameters<ReturnType<T["all"]>["firstOrCreateBang"]>[0],
  block?: Parameters<ReturnType<T["all"]>["firstOrCreateBang"]>[1],
): ReturnType<ReturnType<T["all"]>["firstOrCreateBang"]> {
  return this.all().firstOrCreateBang(attributes, block) as ReturnType<
    ReturnType<T["all"]>["firstOrCreateBang"]
  >;
}

export function firstOrInitialize<T extends typeof Base>(
  this: T,
  attributes?: Parameters<ReturnType<T["all"]>["firstOrInitialize"]>[0],
  block?: Parameters<ReturnType<T["all"]>["firstOrInitialize"]>[1],
): ReturnType<ReturnType<T["all"]>["firstOrInitialize"]> {
  return this.all().firstOrInitialize(attributes, block) as ReturnType<
    ReturnType<T["all"]>["firstOrInitialize"]
  >;
}

export function findEach<T extends AbstractModel>(
  this: T,
  opts: FindEachOptions,
  block: (record: InstanceType<T>) => void | Promise<void>,
): Promise<null>;
export function findEach<T extends AbstractModel>(
  this: T,
  opts?: FindEachOptions,
): AsyncGenerator<InstanceType<T>> & { size(): Promise<number> };
export function findEach<T extends AbstractModel>(
  this: T,
  opts?: FindEachOptions,
  block?: (record: InstanceType<T>) => void | Promise<void>,
): (AsyncGenerator<InstanceType<T>> & { size(): Promise<number> }) | Promise<null> {
  return (this.all() as any).findEach(opts, block);
}

export function findInBatches<T extends AbstractModel>(
  this: T,
  opts: FindEachOptions,
  block: (batch: InstanceType<T>[]) => void | Promise<void>,
): Promise<null>;
export function findInBatches<T extends AbstractModel>(
  this: T,
  opts?: FindEachOptions,
): AsyncGenerator<InstanceType<T>[]> & { size(): Promise<number> };
export function findInBatches<T extends AbstractModel>(
  this: T,
  opts?: FindEachOptions,
  block?: (batch: InstanceType<T>[]) => void | Promise<void>,
): (AsyncGenerator<InstanceType<T>[]> & { size(): Promise<number> }) | Promise<null> {
  return (this.all() as any).findInBatches(opts, block);
}

export function inBatches<T extends AbstractModel>(
  this: T,
  opts: Parameters<ReturnType<T["all"]>["inBatches"]>[0],
  block: (relation: any) => void | Promise<void>,
): Promise<null>;
export function inBatches<T extends AbstractModel>(
  this: T,
  opts?: Parameters<ReturnType<T["all"]>["inBatches"]>[0],
): ReturnType<ReturnType<T["all"]>["inBatches"]>;
export function inBatches<T extends AbstractModel>(
  this: T,
  opts?: Parameters<ReturnType<T["all"]>["inBatches"]>[0],
  block?: (relation: any) => void | Promise<void>,
): ReturnType<ReturnType<T["all"]>["inBatches"]> | Promise<null> {
  return (this.all() as any).inBatches(opts, block);
}

export function includes<T extends AbstractModel, const A extends readonly AssociationSpec[]>(
  this: T,
  ...associations: A
): Relation<PreloadedBy<InstanceType<T>, A>, false, InstanceType<T>> {
  return this.all().includes(...associations);
}

export function preload<T extends AbstractModel, const A extends readonly AssociationSpec[]>(
  this: T,
  ...associations: A
): Relation<PreloadedBy<InstanceType<T>, A>, false, InstanceType<T>> {
  return this.all().preload(...associations);
}

export function eagerLoad<T extends AbstractModel, const A extends readonly AssociationSpec[]>(
  this: T,
  ...associations: A
): Relation<PreloadedBy<InstanceType<T>, A>, false, InstanceType<T>> {
  return this.all().eagerLoad(...associations);
}

export function references<T extends AbstractModel>(
  this: T,
  ...tables: string[]
): Relation<InstanceType<T>> {
  return this.all().references(...tables);
}

export function extending<
  T extends AbstractModel,
  M extends Record<string, (...args: any[]) => any>,
>(this: T, mod: M): Relation<InstanceType<T>> & M;
export function extending<T extends AbstractModel>(this: T, mod: object): Relation<InstanceType<T>>;
export function extending<T extends AbstractModel>(
  this: T,
  block: (mod: Record<string, unknown>) => void,
): Relation<InstanceType<T>>;
export function extending<T extends AbstractModel>(this: T): Relation<InstanceType<T>>;
export function extending<T extends AbstractModel>(
  this: T,
  mod?: Record<string, (...args: any[]) => any> | object | ((mod: Record<string, unknown>) => void),
): Relation<InstanceType<T>> {
  return mod
    ? this.all().extending(mod as Record<string, (...args: any[]) => any>)
    : this.all().extending();
}

export function unscope<T extends AbstractModel, A extends UnscopeArg[]>(
  this: T,
  ...args: A
): Relation<InstanceType<T>, UnscopeArg extends A[number] ? boolean : false> {
  return this.all().unscope(...args);
}

export function reselect<T extends AbstractModel>(
  this: T,
  ...columns: Parameters<Relation<InstanceType<T>>["reselect"]>
): Relation<InstanceType<T>> {
  return this.all().reselect(...columns);
}

export function reorder<T extends AbstractModel>(
  this: T,
  ...args: Parameters<Relation<InstanceType<T>>["reorder"]>
): Relation<InstanceType<T>> {
  return this.all().reorder(...args);
}

export function rewhere<T extends AbstractModel>(
  this: T,
  conditions: Record<string, unknown> | PermittedAttributes,
): Relation<InstanceType<T>> {
  return this.all().rewhere(conditions);
}

export function regroup<T extends AbstractModel, const A extends readonly string[]>(
  this: T,
  ...columns: A
): Relation<InstanceType<T>, true, InstanceType<T>, GroupParts<InstanceType<T>, A>> {
  return this.all().regroup(...columns) as ReturnType<typeof regroup<T, A>>;
}

export function having<T extends AbstractModel>(
  this: T,
  condition: string | import("@blazetrails/arel").Nodes.SqlLiteral,
  ...binds: unknown[]
): Relation<InstanceType<T>>;
export function having<T extends AbstractModel>(
  this: T,
  condition: Record<string, unknown>,
): Relation<InstanceType<T>>;
export function having<T extends AbstractModel>(
  this: T,
  condition: import("@blazetrails/arel").Nodes.Node,
): Relation<InstanceType<T>>;
export function having<T extends AbstractModel>(
  this: T,
  condition:
    | string
    | Record<string, unknown>
    | import("@blazetrails/arel").Nodes.Node
    | import("@blazetrails/arel").Nodes.SqlLiteral,
  ...binds: unknown[]
): Relation<InstanceType<T>> {
  if (typeof condition === "string" || condition instanceof Nodes.SqlLiteral) {
    return this.all().having(condition, ...binds);
  }
  return this.all().having(condition as Record<string, unknown>);
}

export function lock<T extends AbstractModel>(
  this: T,
  clause?: string | Nodes.SqlLiteral | boolean,
): Relation<InstanceType<T>> {
  return this.all().lock(clause);
}

export function readonly<T extends AbstractModel>(
  this: T,
  value?: boolean,
): Relation<InstanceType<T>> {
  return this.all().readonly(value);
}

function with_<
  T extends AbstractModel,
  A extends
    | Parameters<Relation<InstanceType<T>>["with"]>
    | [attributes: Record<string, unknown>, block: Block<unknown>],
>(
  this: T,
  ...args: A
): A extends [Record<string, unknown>, Block<infer R>] ? R : Relation<InstanceType<T>> {
  type Result = A extends [Record<string, unknown>, Block<infer R>] ? R : Relation<InstanceType<T>>;
  const splat: readonly unknown[] = args;
  const block = splat.at(-1) as ((klass: T) => Result) | undefined;
  if (rbBlockGivenP(block)) {
    return objectWith<T, Result>(this, splat[0] as Record<string, unknown>, block);
  }
  return this.all().with(...(args as Parameters<Relation<InstanceType<T>>["with"]>)) as Result;
}

export function withRecursive<T extends AbstractModel>(
  this: T,
  ...ctes: Parameters<Relation<InstanceType<T>>["withRecursive"]>
): Relation<InstanceType<T>> {
  return this.all().withRecursive(...ctes);
}

export function annotate<T extends AbstractModel>(
  this: T,
  ...comments: string[]
): Relation<InstanceType<T>> {
  return this.all().annotate(...comments);
}

export function excluding<T extends AbstractModel>(
  this: T,
  ...records: unknown[]
): Relation<InstanceType<T>> {
  return this.all().excluding(...records);
}

export function or<T extends AbstractModel>(
  this: T,
  other: Relation<InstanceType<T>>,
): Relation<InstanceType<T>> {
  return this.all().or(other);
}

export function and<T extends AbstractModel>(
  this: T,
  other: Relation<InstanceType<T>>,
): Relation<InstanceType<T>> {
  return this.all().and(other);
}

export function inOrderOf<T extends AbstractModel>(
  this: T,
  column: string | import("@blazetrails/arel").ArelNode,
  values: unknown[],
  filter?: boolean,
): Relation<InstanceType<T>> {
  return this.all().inOrderOf(column, values, filter);
}

export function strictLoading<T extends AbstractModel>(
  this: T,
  value?: boolean,
): Relation<InstanceType<T>> {
  return this.all().strictLoading(value);
}

export function createWith<T extends AbstractModel>(
  this: T,
  attrs: Record<string, unknown> | null,
): Relation<InstanceType<T>> {
  return this.all().createWith(attrs);
}

export function invertWhere<T extends AbstractModel>(this: T): Relation<InstanceType<T>> {
  return this.all().invertWhere();
}

export function without<T extends AbstractModel>(
  this: T,
  ...records: unknown[]
): Relation<InstanceType<T>> {
  return this.all().without(...records);
}

export function only<T extends AbstractModel, A extends ExceptSkip[]>(
  this: T,
  ...types: A
): Relation<InstanceType<T>, string extends A[number] ? boolean : false> {
  return this.all().only(...types);
}

export function merge<
  T extends AbstractModel,
  R extends Pick<Relation<Base, boolean>, "asyncCount" | "isNullRelation">,
>(
  this: T,
  other: R,
): Relation<InstanceType<T>, [IsGrouped<R>] extends [true] ? true : false | IsGrouped<R>> {
  return this.all().merge(other);
}

export function asyncIds<T extends AbstractModel>(this: T): Promise<unknown[]> {
  return this.all().asyncIds();
}

export function extractAssociated<T extends AbstractModel>(this: T, name: string): Promise<Base[]> {
  return this.all().extractAssociated(name);
}

export function except<T extends AbstractModel, A extends ExceptSkip[]>(
  this: T,
  ...skips: A
): Relation<InstanceType<T>, string extends A[number] ? boolean : false> {
  return this.all().except(...skips);
}

export function calculate<T extends AbstractModel>(
  this: T,
  operation: "count" | "sum" | "average" | "minimum" | "maximum",
  column?: Parameters<Relation<InstanceType<T>>["calculate"]>[1],
): ReturnType<Relation<InstanceType<T>>["calculate"]> {
  const rel = this.all();
  return rel.calculate(operation, column);
}

export function asyncCount<T extends AbstractModel>(
  this: T,
  ...args: Parameters<ReturnType<T["all"]>["asyncCount"]>
): ReturnType<ReturnType<T["all"]>["asyncCount"]> {
  const rel = this.all() as ReturnType<T["all"]>;
  return rel.asyncCount(...args) as ReturnType<ReturnType<T["all"]>["asyncCount"]>;
}

export function asyncAverage<T extends AbstractModel>(
  this: T,
  column: string | import("@blazetrails/arel").ArelNode,
): ReturnType<Relation<InstanceType<T>>["asyncAverage"]> {
  return this.all().asyncAverage(column);
}

export function asyncMinimum<T extends AbstractModel>(
  this: T,
  column: string | import("@blazetrails/arel").ArelNode,
): ReturnType<Relation<InstanceType<T>>["asyncMinimum"]> {
  return this.all().asyncMinimum(column);
}

export function asyncMaximum<T extends AbstractModel>(
  this: T,
  column: string | import("@blazetrails/arel").ArelNode,
): ReturnType<Relation<InstanceType<T>>["asyncMaximum"]> {
  return this.all().asyncMaximum(column);
}

export function asyncSum<T extends AbstractModel>(
  this: T,
  identityOrColumn?: Parameters<Relation<InstanceType<T>>["asyncSum"]>[0],
): ReturnType<Relation<InstanceType<T>>["asyncSum"]> {
  return this.all().asyncSum(identityOrColumn);
}

export function asyncPluck<T extends AbstractModel>(
  this: T,
  ...args: Parameters<ReturnType<T["all"]>["asyncPluck"]>
): ReturnType<ReturnType<T["all"]>["asyncPluck"]> {
  const rel = this.all() as ReturnType<T["all"]>;
  return rel.asyncPluck(...args) as ReturnType<ReturnType<T["all"]>["asyncPluck"]>;
}

export function asyncPick<T extends AbstractModel>(
  this: T,
  ...args: Parameters<ReturnType<T["all"]>["asyncPick"]>
): ReturnType<ReturnType<T["all"]>["asyncPick"]> {
  const rel = this.all() as ReturnType<T["all"]>;
  return rel.asyncPick(...args) as ReturnType<ReturnType<T["all"]>["asyncPick"]>;
}

export { with_ as with };

ActiveRecord.Querying = Querying;
