import { Nodes, sql } from "@blazetrails/arel";
import type { Table } from "@blazetrails/arel";
import {
  first as aryFirst,
  last as aryLast,
  take as aryTake,
  uniq,
  arySlice,
} from "@blazetrails/ruby-compat/array";
import { cmp, rbCmpint } from "@blazetrails/ruby-compat/comparable";
import { Enumerable, type Each } from "@blazetrails/ruby-compat/enumerable";
import { numericMinus } from "@blazetrails/ruby-compat/numeric";
import { rbObjAsString, rtest, rbInspect } from "@blazetrails/ruby-compat/object";
import { inOrderOf, isPlainObject, kernelArray, squish, wrap } from "@blazetrails/activesupport";
import { pluralize } from "@blazetrails/activesupport/core-ext/string/inflections";
import {
  ArgumentError,
  sanitizeForMassAssignment as sanitizeForbiddenAttributes,
} from "@blazetrails/activemodel";
import type { AbstractAdapter as DatabaseAdapter } from "../connection-adapters/abstract-adapter.js";
import type { Base } from "../base.js";
import type { RelationName } from "../relation.js";
import {
  MissingRequiredOrderError,
  RecordNotFound,
  SoleRecordExceeded,
  UnknownPrimaryKey,
} from "../errors.js";
import { raiseOnMissingRequiredFinderOrderColumns } from "../active-record.js";
import { deprecator } from "../deprecator.js";
import { ActiveRecord } from "../namespaces.js";
import type { AssociationSpec, SelectArg } from "./query-methods.js";
import type { JoinDependency } from "../associations/join-dependency.js";
import { defineModule, stripThenable } from "@blazetrails/activesupport";

export const ONE_AS_ONE = "1 AS one";

interface FinderRelation {
  readonly name: RelationName;
  table: Table;
  primaryKey: string | string[];
  model: {
    name: string;
    primaryKey: string | string[];
    isCompositePrimaryKey(): boolean;
    implicitOrderColumn?: string | (string | null)[] | null;
    typeForAttribute(attrName: string): { cast(value: unknown): unknown };
    queryConstraintsList(): string[] | null;
    createBang(attrs: unknown): Promise<Base>;
    withConnection<R>(block: (c: DatabaseAdapter) => R | Promise<R>): Promise<R>;
    transaction<R>(
      fn: (tx: unknown) => Promise<R>,
      options?: { isolation?: string; requiresNew?: boolean; joinable?: boolean },
    ): Promise<R | undefined>;
  };
  /** @internal */
  _none: boolean;
  /** @internal */
  isNullRelation(): boolean;
  limitValue: number | string | null;
  offsetValue: number | string | null;
  distinctValue: unknown;
  limitBang(value: unknown): FinderRelation;
  /** @internal */
  _selectBang(...fields: unknown[]): FinderRelation;
  orderValues: unknown[];
  createWithValue: Record<string, unknown>;
  scopeForCreate(): Record<string, unknown>;
  clone(): FinderRelation;
  whereClause: { isEmpty(): boolean; isContradiction(): boolean };
  havingClause: { isEmpty(): boolean };
  arel(): { whereSql(engine: unknown): Nodes.SqlLiteral | null };
  where(conditions: unknown, ...rest: unknown[]): FinderRelation;
  findBy(conditions: unknown): Promise<Base | null>;
  findByBang(conditions: unknown): Promise<Base>;
  limit(n: number | null): FinderRelation;
  offset(n: number): FinderRelation;
  whereBang(...args: unknown[]): FinderRelation;
  order(...args: unknown[]): FinderRelation;
  reverseOrder(): FinderRelation;
  reverseOrderBang(): FinderRelation;
  take(): Promise<Base | null>;
  takeBang(): Promise<Base>;
  first(): Promise<Base | null>;
  toArray(): Promise<Base[]>;
  isLoaded: boolean;
  records(): Promise<Base[]>;
  raiseRecordNotFoundExceptionBang(
    ids?: unknown,
    resultSize?: number,
    expectedSize?: number,
    key?: string | string[],
    notFoundIds?: unknown[],
  ): never;
  /** @internal */
  findTake(): Promise<Base | null>;
  /** @internal */
  findTakeWithLimit(limit: number): Promise<Base[]>;
  /** @internal */
  findNthWithLimit(index: number, limit: number): Promise<Base[]>;
  /** @internal */
  findNthFromLast(index: number): Promise<Base | null>;
  /** @internal */
  isExists(conditions?: unknown): Promise<boolean>;
  /** @internal */
  constructRelationForExists(conditions: unknown): FinderRelation;
  /** @internal */
  readonly isEagerLoading: boolean;
  /** @internal */
  applyJoinDependency(options?: {
    eagerLoading?: boolean;
  }): FinderRelation | Promise<FinderRelation>;
  /** @internal */
  applyJoinDependency<R>(
    options: { eagerLoading?: boolean },
    block: (relation: FinderRelation) => R | Promise<R>,
  ): R | Promise<R>;
  /** @internal */
  usingLimitableReflections(reflections: Array<{ isCollection(): boolean }>): boolean;
  readonly hasLimitOrOffset: boolean;
  groupValues: unknown[];
  eagerLoadValues: AssociationSpec[];
  includesValues: AssociationSpec[];
  joinsValues: unknown[];
  leftOuterJoinsValues: unknown[];
  except(...skips: string[]): FinderRelation;
  joinsBang(...args: unknown[]): FinderRelation;
  /** @internal */
  constructJoinDependency(associations: AssociationSpec[], joinType: unknown): JoinDependency;
  /** @internal */
  selectAssociationList(associations: unknown[]): AssociationSpec[];
  /** @internal */
  _materializeDeferredDistinctPkPredicates(): void | Promise<void>;
  arel(): { ast: unknown };
  /** @internal */
  skipQueryCacheIfNecessary<R>(block: () => R | Promise<R>): R | Promise<R>;
  withConnection<R>(block: (c: DatabaseAdapter) => R | Promise<R>): Promise<R>;
  selectValues: unknown[];
  select(...fields: SelectArg[]): FinderRelation;
  /** @internal */
  findSome(ids: unknown[]): Promise<Base[]>;
  /** @internal */
  findSomeOrdered(ids: unknown[]): Promise<Base[]>;
  castPrimaryKey(id: unknown): unknown;
  /** @internal */
  _take?: Base | null;
  /** @internal */
  _offsets?: Record<number, Base | null> | null;
}

export function find(this: FinderRelation, block: (record: Base) => unknown): Promise<Base | null>;
export function find(this: FinderRelation, ...args: unknown[]): Promise<any>;
export async function find(this: FinderRelation, ...args: unknown[]): Promise<any> {
  if (typeof args[args.length - 1] === "function") {
    return Enumerable.prototype.find.call(
      this as unknown as Each<unknown, Promise<unknown>>,
      ...args,
    );
  }
  return findWithIds.call(this, ...args);
}

export async function findBy(
  this: FinderRelation,
  arg: unknown,
  ...args: unknown[]
): Promise<Base | null> {
  if (arguments.length === 0) {
    throw new ArgumentError("wrong number of arguments (given 0, expected 1+)");
  }
  return this.where(arg, ...args).take();
}

export async function findByBang(
  this: FinderRelation,
  arg: unknown,
  ...args: unknown[]
): Promise<any> {
  if (arguments.length === 0) {
    throw new ArgumentError("wrong number of arguments (given 0, expected 1+)");
  }
  return this.where(arg, ...args).takeBang();
}

export async function findSoleBy(this: FinderRelation, ...conditions: unknown[]): Promise<any> {
  return sole.call(this.where(...(conditions as [unknown, ...unknown[]])));
}

export async function first(this: FinderRelation, limit?: number): Promise<any> {
  if (limit !== undefined) return this.findNthWithLimit(0, limit);
  return findNth.call(this, 0);
}

export async function firstBang(this: FinderRelation): Promise<any> {
  return (await first.call(this)) || raiseRecordNotFoundExceptionBang.call(this);
}

export async function last(this: FinderRelation, limit?: number): Promise<any> {
  if (this.isLoaded || this.hasLimitOrOffset) {
    return findLast.call(this, limit);
  }
  let result = orderedRelation.call(this).limit(limit ?? null);
  result = result.reverseOrderBang();
  if (limit !== undefined) return (await result.toArray()).reverse();
  return await first.call(result);
}

export async function lastBang(this: FinderRelation): Promise<any> {
  return (await last.call(this)) || raiseRecordNotFoundExceptionBang.call(this);
}

export async function sole(this: FinderRelation): Promise<any> {
  const [found, undesired] = await take.call(this, 2);

  if (found == null) {
    raiseRecordNotFoundExceptionBang.call(this);
  } else if (undesired == null) {
    return found;
  } else {
    throw new SoleRecordExceeded(this);
  }
}

export async function take(this: FinderRelation, limit?: number): Promise<any> {
  return limit !== undefined ? this.findTakeWithLimit(limit) : this.findTake();
}

export async function takeBang(this: FinderRelation): Promise<any> {
  return (await take.call(this)) || raiseRecordNotFoundExceptionBang.call(this);
}

/** @internal */
export async function findNthWithLimit(
  this: FinderRelation,
  index: number,
  limit: number,
): Promise<Base[]> {
  if (this.isLoaded) {
    return (await this.records()).slice(index, index + limit) ?? [];
  }
  let relation = orderedRelation.call(this);
  const limitValue = this.limitValue;
  if (limitValue != null) {
    limit = Math.min(numericMinus(limitValue, index) as number, limit);
  }
  if (limit <= 0) return [];
  if (index > 0) {
    relation = relation.offset(((this.offsetValue ?? 0) as number) + index);
  }
  return relation.limit(limit).toArray();
}

/** @internal */
export async function findNthFromLast(this: FinderRelation, index: number): Promise<Base | null> {
  if (this.isLoaded) {
    const records = await this.records();
    return records[records.length - index] ?? null;
  }
  const relation = orderedRelation.call(this);
  if (relation.orderValues.length === 0 || relation.hasLimitOrOffset) {
    const records = await relation.records();
    return records[records.length - index] ?? null;
  }
  return relation
    .reverseOrder()
    .offset(index - 1)
    .first();
}

export async function second(this: FinderRelation): Promise<Base | null> {
  return findNth.call(this, 1);
}

export async function third(this: FinderRelation): Promise<Base | null> {
  return findNth.call(this, 2);
}

export async function fourth(this: FinderRelation): Promise<Base | null> {
  return findNth.call(this, 3);
}

export async function fifth(this: FinderRelation): Promise<Base | null> {
  return findNth.call(this, 4);
}

export async function fortyTwo(this: FinderRelation): Promise<Base | null> {
  return findNth.call(this, 41);
}

export async function secondToLast(this: FinderRelation): Promise<Base | null> {
  return this.findNthFromLast(2);
}

export async function thirdToLast(this: FinderRelation): Promise<Base | null> {
  return this.findNthFromLast(3);
}

function bangFinder(finder: (this: FinderRelation) => Promise<Base | null>) {
  return async function (this: FinderRelation): Promise<any> {
    const record = await finder.call(this);
    if (!record) {
      raiseRecordNotFoundExceptionBang.call(this);
    }
    return record;
  };
}

export const secondBang = bangFinder(second);
export const thirdBang = bangFinder(third);
export const fourthBang = bangFinder(fourth);
export const fifthBang = bangFinder(fifth);
export const fortyTwoBang = bangFinder(fortyTwo);
export const secondToLastBang = bangFinder(secondToLast);
export const thirdToLastBang = bangFinder(thirdToLast);

export async function isExists(
  this: FinderRelation,
  conditions: Record<string, unknown> | unknown = ":none",
): Promise<boolean> {
  if (this.isNullRelation()) return false;
  if (conditions instanceof ActiveRecord.Base) {
    throw new ArgumentError(
      "You are passing an instance of ActiveRecord::Base to `exists?`. " +
        "Please pass the id of the object by calling `.id`.",
    );
  }
  if (conditions === false || conditions === null || this.limitValue === 0) return false;
  if (this.isEagerLoading) {
    const relation = await this.applyJoinDependency({ eagerLoading: false });
    return relation.isExists(conditions);
  }
  const relation = this.constructRelationForExists(conditions);
  await relation._materializeDeferredDistinctPkPredicates();
  if (relation.whereClause.isContradiction()) return false;
  return await this.skipQueryCacheIfNecessary(() =>
    this.withConnection(
      async (c) => (await c.selectRows(relation.arel(), `${this.model.name} Exists?`)).length === 1,
    ),
  );
}

export async function isInclude(this: FinderRelation, record: unknown): Promise<boolean> {
  if (!(record instanceof (this.model as unknown as new (...args: any[]) => any))) return false;
  if (
    this.isLoaded ||
    this.offsetValue !== null ||
    this.limitValue !== null ||
    !this.havingClause.isEmpty()
  ) {
    const records = await this.toArray();
    return records.some((r) => r.equals(record));
  }
  const recordClass = record.constructor;
  const id = recordClass.isCompositePrimaryKey()
    ? Object.fromEntries(
        (recordClass.primaryKey as string[]).map((column, index) => [column, record.id[index]]),
      )
    : record.id;

  return this.isExists(id);
}

export const isMember = isInclude;

export function raiseRecordNotFoundExceptionBang(
  this: FinderRelation,
  ids?: unknown,
  resultSize?: number,
  expectedSize?: number,
  key?: string | string[],
  notFoundIds?: unknown[],
): never {
  const model = this.model;
  const conditions = this.whereClause.isEmpty()
    ? ""
    : ` [${
        this.arel()
          .whereSql({
            withConnection: <T>(block: (connection: DatabaseAdapter) => T): T =>
              (model as any).connectionPool().withConnectionSync(block),
          })
          ?.toString() ?? ""
      }]`;

  const name = this.model.name;
  key ??= this.model.primaryKey;

  if (ids === undefined || ids === null) {
    let error = `Couldn't find ${name}`;
    if (conditions) error += ` with${conditions}`;
    throw new RecordNotFound(error, name, key);
  }

  if (wrap(ids).length === 1) {
    const id = wrap(ids)[0];
    throw new RecordNotFound(
      `Couldn't find ${name} with '${rbObjAsString(key)}'=${rbInspect(id)}${conditions}`,
      name,
      key,
      ids,
    );
  }

  let error = `Couldn't find all ${pluralize(name)} with '${rbObjAsString(key)}': `;
  error += `(${(ids as unknown[]).map((id) => rbInspect(id)).join(", ")})${conditions} (found ${resultSize} results, but was looking for ${expectedSize}).`;
  if (notFoundIds) {
    error +=
      ` Couldn't find ${pluralize(name, notFoundIds.length)}` +
      ` with ${pluralize(rbObjAsString(key), notFoundIds.length)} ${notFoundIds.map((id) => rbInspect(id)).join(", ")}.`;
  }
  throw new RecordNotFound(error, name, key, ids);
}

/** @internal */
export const FinderMethodsPublicInstanceMethods = {
  find,
  findBy,
  findByBang,
  findSoleBy,
  first,
  firstBang,
  last,
  lastBang,
  sole,
  take,
  takeBang,
  second,
  secondBang,
  third,
  thirdBang,
  fourth,
  fourthBang,
  fifth,
  fifthBang,
  fortyTwo,
  fortyTwoBang,
  secondToLast,
  secondToLastBang,
  thirdToLast,
  thirdToLastBang,
  isExists,
  isInclude,
  isMember,
  raiseRecordNotFoundExceptionBang,
} as const;

/** @internal */
export const FinderMethodsPrivateInstanceMethods = {
  constructRelationForExists,
  applyJoinDependency,
  usingLimitableReflections,
  findWithIds,
  findOne,
  findSome,
  findSomeOrdered,
  castPrimaryKey,
  findTake,
  findTakeWithLimit,
  findNth,
  findNthWithLimit,
  findNthFromLast,
  findLast,
  orderedRelation,
  _orderColumns,
} as const;

export const FinderMethods = defineModule(
  FinderMethodsPublicInstanceMethods,
  undefined,
  FinderMethodsPrivateInstanceMethods,
);

/** @internal */
export function constructRelationForExists(
  this: FinderRelation,
  conditions: unknown,
): FinderRelation {
  conditions = sanitizeForbiddenAttributes(conditions as Record<string, unknown>);

  let relation: FinderRelation;
  if (rtest(this.distinctValue) && this.offsetValue != null) {
    relation = this.except("order").limitBang(1);
  } else {
    relation = this.except("select", "distinct", "order")
      ._selectBang(sql(ONE_AS_ONE, { retryable: true }))
      .limitBang(1);
  }

  if (conditions instanceof Map) {
    if (conditions.size > 0) relation.whereBang(conditions);
  } else if (Array.isArray(conditions) || isPlainObject(conditions)) {
    if (Object.keys(conditions).length > 0) relation.whereBang(conditions);
  } else {
    if (conditions !== ":none") relation.whereBang(new Map([[this.primaryKey, conditions]]));
  }

  return relation;
}

/** @internal */
export function applyJoinDependency<R>(
  this: FinderRelation,
  { eagerLoading = this.groupValues.length === 0 }: { eagerLoading?: boolean } = {},
  block?: (relation: FinderRelation, joinDependency: JoinDependency) => R | Promise<R>,
): unknown {
  const yieldRelation = (): unknown => {
    if (block) {
      return block(relation, joinDependency);
    } else {
      return stripThenable(relation);
    }
  };
  const joinDependency = this.constructJoinDependency(
    [...new Set([...this.eagerLoadValues, ...this.includesValues])],
    Nodes.OuterJoin,
  );
  const relation = this.except("includes", "eagerLoad", "preload").joinsBang(joinDependency);

  if (
    eagerLoading &&
    this.hasLimitOrOffset &&
    !(
      this.usingLimitableReflections(joinDependency.reflections) &&
      this.usingLimitableReflections(
        this.constructJoinDependency(
          this.selectAssociationList(this.joinsValues).concat(
            this.selectAssociationList(this.leftOuterJoinsValues),
          ),
          null,
        ).reflections,
      )
    )
  ) {
    return Promise.resolve(
      this.skipQueryCacheIfNecessary(() =>
        this.model.withConnection((c: DatabaseAdapter) =>
          (
            c as unknown as {
              distinctRelationForPrimaryKey(rel: unknown): Promise<void>;
            }
          ).distinctRelationForPrimaryKey(relation),
        ),
      ),
    ).then(yieldRelation);
  }

  return yieldRelation();
}

/** @internal */
export function usingLimitableReflections(
  this: FinderRelation,
  reflections: Array<{ isCollection(): boolean }>,
): boolean {
  return reflections.every((r) => !r.isCollection());
}

/** @internal */
export async function findWithIds(this: FinderRelation, ...ids: unknown[]): Promise<any> {
  if (this.primaryKey == null) throw new UnknownPrimaryKey(this.model as any);

  const firstItem = ids[0] ?? null;
  if (Array.isArray(firstItem) && firstItem.length === 0) return [];

  const expectsArray = this.model.isCompositePrimaryKey()
    ? Array.isArray(aryFirst(firstItem as Iterable<unknown>))
    : Array.isArray(firstItem);

  if (expectsArray) ids = firstItem as unknown[];

  ids = uniq(ids.filter((x) => x != null));

  const modelName = this.model.name;

  switch (ids.length) {
    case 0: {
      const errorMessage = `Couldn't find ${modelName} without an ID`;
      throw new RecordNotFound(errorMessage, modelName, this.primaryKey);
    }
    case 1: {
      const result = await findOne.call(this, ids[0] ?? null);
      return expectsArray ? [result] : result;
    }
    default:
      return this.findSome(ids);
  }
}

/** @internal */
export async function findOne(this: FinderRelation, id: unknown): Promise<any> {
  if (id instanceof ActiveRecord.Base) {
    throw new ArgumentError(
      "You are passing an instance of ActiveRecord::Base to `find`. " +
        "Please pass the id of the object by calling `.id`.",
    );
  }

  const pk = this.primaryKey;
  const relation = Array.isArray(pk)
    ? this.where(Object.fromEntries(pk.map((col, i) => [col, (id as unknown[])[i] ?? null])))
    : this.where({ [pk]: id });
  const record = await relation.take();
  if (!record) {
    this.raiseRecordNotFoundExceptionBang(id, 0, 1);
  }
  return record;
}

/** @internal */
export async function findSome(this: FinderRelation, ids: unknown[]): Promise<Base[]> {
  if (this.orderValues.length === 0) return this.findSomeOrdered(ids);

  const limitValue = this.limitValue;
  const offsetValue = this.offsetValue;
  let expectedSize: unknown;
  if (limitValue != null && rbCmpint(cmp(ids.length, limitValue), ids.length, limitValue) > 0) {
    expectedSize = limitValue;
  } else {
    expectedSize = ids.length;
  }

  if (offsetValue != null) {
    if (rbCmpint(cmp(ids.length, offsetValue), ids.length, offsetValue) <= 0) {
      return [];
    } else if (
      rbCmpint(cmp(numericMinus(ids.length, offsetValue), expectedSize), ids.length, expectedSize) <
      0
    ) {
      expectedSize = numericMinus(ids.length, offsetValue);
    }
  }

  const pk = this.primaryKey;
  let relation = this.where(new Map([[pk, ids]]));
  if (this.selectValues.length > 0) {
    relation = relation.select(this.table.get(pk as string));
  }
  const result = await relation.toArray();

  if (result.length === expectedSize) {
    return result;
  } else {
    this.raiseRecordNotFoundExceptionBang(ids, result.length, expectedSize as number);
  }
}

/** @internal */
export async function findSomeOrdered(this: FinderRelation, ids: unknown[]): Promise<Base[]> {
  ids =
    (arySlice(ids, this.offsetValue ?? 0, this.limitValue ?? ids.length) as unknown[] | null) ?? [];
  if (ids.length === 0) return [];

  let relation = this.except("limit", "offset");
  relation = relation.where(new Map([[this.primaryKey, ids]]));
  if (this.selectValues.length > 0) {
    relation = relation.select(this.table.get(this.primaryKey as string));
  }
  const result = await relation.records();

  if (result.length === ids.length) {
    return inOrderOf(
      result,
      (record: Base) => record.id,
      ids.map((id) => this.castPrimaryKey(id)),
    );
  } else {
    this.raiseRecordNotFoundExceptionBang(ids, result.length, ids.length);
  }
}

/** @internal */
export function castPrimaryKey(this: FinderRelation, id: unknown): unknown {
  if (this.model.isCompositePrimaryKey()) {
    return (this.primaryKey as string[]).map((attr, i) =>
      this.model.typeForAttribute(attr).cast((id as unknown[])[i] ?? null),
    );
  } else {
    return this.model.typeForAttribute(this.primaryKey as string).cast(id);
  }
}

/** @internal */
export async function findTake(this: FinderRelation): Promise<Base | null> {
  if (this.isLoaded) return (await this.records())[0] ?? null;
  this._take ??= (await this.limit(1).records())[0] ?? null;
  return this._take;
}

/** @internal */
export async function findTakeWithLimit(this: FinderRelation, limit: number): Promise<Base[]> {
  if (this.isLoaded) return aryTake(await this.records(), limit);
  return this.limit(limit).toArray();
}

/** @internal */
export async function findNth(this: FinderRelation, index: number): Promise<Base | null> {
  this._offsets ||= {};
  return (this._offsets[index] ||= (await this.findNthWithLimit(index, 1))[0] ?? null);
}

/** @internal */
export async function findLast(this: FinderRelation, limit?: number): Promise<any> {
  const records = await this.records();
  // eslint-disable-next-line blazetrails/ruby-compat-native-required -- limit may be 0, where slice(-0) answers every record
  return limit != null ? aryLast(records, limit) : (records.at(-1) ?? null);
}

/** @internal */
export function orderedRelation(this: FinderRelation): FinderRelation {
  if (this.orderValues.length === 0) {
    if (_orderColumns.call(this).length !== 0) {
      return this.order(_orderColumns.call(this).map((column) => this.table.get(column).asc()));
    }

    if (raiseOnMissingRequiredFinderOrderColumns()) {
      throw new MissingRequiredOrderError(
        squish(`Relation has no order values, and ${rbObjAsString(this.model)} has no order columns to use as a default.
        Set at least one of \`implicit_order_column\`, \`query_constraints\` or \`primary_key\` on
        the model when no \`order \`is specified on the relation.`),
      );
    } else {
      deprecator()
        .warn(`Calling order dependent finder methods (e.g. \`#first\`, \`#second\`) without \`order\` values on the relation,
and on a model (${rbObjAsString(this.model)}) that does not have any order columns (\`implicit_order_column\`, \`query_constraints\`,
or \`primary_key\`) to fall back on is deprecated and will raise \`ActiveRecord::MissingRequiredOrderError\`
in Rails 8.2.
`);

      return this;
    }
  } else {
    return this;
  }
}

/** @internal */
export function _orderColumns(this: FinderRelation): string[] {
  let columns: unknown[] = kernelArray(this.model.implicitOrderColumn);

  if (columns.length > 0 && columns.at(-1) == null) {
    return columns.filter((x): x is string => x != null);
  }

  columns = columns.concat(kernelArray(this.model.queryConstraintsList() ?? this.model.primaryKey));

  return [...new Set(columns)].filter((x): x is string => x != null);
}
