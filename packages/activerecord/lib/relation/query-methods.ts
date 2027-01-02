import { flatten, union, uniq, toA } from "@blazetrails/ruby-compat/array";
import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { squish } from "@blazetrails/activesupport";
import { eachWithIndex, partition, filterMap } from "@blazetrails/ruby-compat/enumerable";
import { eachPair, Hash, merge, rbBlockGivenP } from "@blazetrails/ruby-compat/hash";
import { extend, isModuleIncluded, rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rbClearMethodCache } from "@blazetrails/ruby-compat/method-cache";
import { toI } from "@blazetrails/ruby-compat/numeric";
import {
  rbFSend,
  rbInspect,
  rbObjAsString,
  rbObjClassname,
  rbObjRespondTo,
  toS,
} from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { strCount } from "@blazetrails/ruby-compat/string/tr";
import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import * as Arel from "@blazetrails/arel";
import {
  Nodes,
  Predications,
  SelectManager,
  Table as ArelTable,
  type ArelNode,
} from "@blazetrails/arel";
import {
  ArgumentError,
  Attribute,
  sanitizeForMassAssignment as sanitizeForbiddenAttributes,
} from "@blazetrails/activemodel";
import { PredicateBuilder } from "./predicate-builder.js";
import type { TableMetadata } from "../table-metadata.js";
import {
  deferUntilSchemaLoads,
  DeferredIdsNotIn,
  isSchemaCold,
  type PendingNone,
  whereUnlessNone,
} from "./predicate-builder/deferred-distinct-pk-in.js";
import { ActiveRecord } from "../namespaces.js";
import { defaultValue } from "../type.js";
import {
  IrreversibleOrderError,
  PreparedStatementInvalid,
  UnmodifiableRelation,
} from "../errors.js";
import { FromClause } from "./from-clause.js";
import type { ValueType } from "@blazetrails/activemodel";
import { WhereClause } from "./where-clause.js";
import type { JoinDependency } from "../associations/join-dependency.js";
import type { AliasTracker } from "../associations/alias-tracker.js";
import {
  any,
  actsLike,
  compactBlank,
  defineModule,
  foreignKey,
  included,
  indexWith,
  isBlank,
  kernelArray,
  transformKeys,
  wrap,
} from "@blazetrails/activesupport";

export class WhereChain<R extends QueryMethodsHost = QueryMethodsHost> {
  private _scope: R;

  constructor(scope: R) {
    this._scope = scope;
  }

  not(opts: Record<string, unknown> | Map<unknown, unknown>): R;
  not(opts: unknown[]): R;
  not(opts: string, ...rest: unknown[]): R;
  not(
    opts: Record<string, unknown> | Map<unknown, unknown> | unknown[] | string,
    ...rest: unknown[]
  ): R {
    const scope = this._scope;
    const whereClause = buildWhereClause.call(scope, opts, rest);
    scope.whereClause = scope.whereClause.plus(whereClause.invert());
    return this._scope;
  }

  associated(...associations: string[]): R {
    const scope = this._scope;
    for (const association of associations) {
      const reflection = this.scopeAssociationReflection(association);
      if (!(
        scope.joinsValues.includes(`:${reflection.name}`) ||
        scope.leftOuterJoinsValues.includes(`:${reflection.name}`)
      )) {
        joinsBang.call(scope, association);
      }

      const associationConditions = indexWith(
        kernelArray(reflection.associationPrimaryKey()),
        null,
      );
      if (reflection.options.className) {
        this.not({
          [isSymbol(association) ? symbolToS(association) : association]: associationConditions,
        });
      } else {
        this.not({ [reflection.tableName!]: associationConditions });
      }
    }

    return this._scope;
  }

  missing(...associations: string[]): R {
    const scope = this._scope;
    for (const association of associations) {
      const reflection = this.scopeAssociationReflection(association);
      leftOuterJoinsBang.call(scope, association);
      const associationConditions = indexWith(
        kernelArray(reflection.associationPrimaryKey()),
        null,
      );
      if (reflection.options.className) {
        whereBang.call(scope, {
          [isSymbol(association) ? symbolToS(association) : association]: associationConditions,
        });
      } else {
        whereBang.call(scope, { [reflection.tableName!]: associationConditions });
      }
    }

    return this._scope;
  }

  private scopeAssociationReflection(association: string): WhereChainReflection {
    const model = this._scope.model;
    const reflection = model._reflectOnAssociation(association);
    if (!reflection) {
      throw new ArgumentError(
        `An association named \`:${isSymbol(association) ? symbolToS(association) : toS(association)}\` does not exist on the model \`${model.name}\`.`,
      );
    }
    return reflection;
  }
}

interface WhereChainReflection {
  name: string;
  tableName: string | null;
  options: Record<string, unknown>;
  associationPrimaryKey(): string | string[];
}

export class CTEJoin {
  readonly name: string;

  constructor(name: string) {
    this.name = name;
  }
}

export type AssociationSpec =
  | string
  | null
  | undefined
  | AssociationSpec[]
  | { [assoc: string]: AssociationSpec | AssociationSpec[] };

export type SelectArg =
  string | ArelNode | Record<string, unknown> | readonly (string | ArelNode)[];

type WithValue =
  | import("../relation.js").Relation<any, boolean>
  | import("../associations/collection-proxy.js").CollectionProxy<any>
  | Nodes.SqlLiteral
  | Nodes.BoundSqlLiteral
  | SelectManager
  | WithValue[];

export type WithArg = Record<string, WithValue>;

export type JoinSpec = AssociationSpec | Nodes.Join | JoinSpec[];

export const FROZEN_EMPTY_ARRAY: readonly never[] = Object.freeze([]);

export const FROZEN_EMPTY_HASH: Readonly<Record<string, never>> = Object.freeze({});

type OrderDirection = ":asc" | ":desc" | ":ASC" | ":DESC" | "asc" | "desc" | "ASC" | "DESC";

export type OrderArg =
  | string
  | Record<string, OrderDirection | Record<string, OrderDirection>>
  | ArelNode
  | string[]
  | [ArelNode, ...unknown[]]
  | Map<ArelNode | string, OrderDirection>
  | null;

export interface UncheckedColumns {
  isNewRecord(): boolean;
  /** @noRailsEquivalent PERMANENT */
  readonly _schemaColumns?: undefined;
}

type ColumnName<T> = T extends { readonly _schemaColumns?: infer C }
  ? C extends string
    ? string extends C
      ? never
      : C
    : never
  : never;

type AttributeName<T> = {
  [K in keyof T]: T[K] extends (...args: never[]) => unknown ? never : K;
}[keyof T];

type IsTable<V> = 0 extends 1 & V
  ? true
  : [V] extends [never]
    ? false
    : [V extends unknown ? keyof V : never] extends [never]
      ? false
      : [V] extends [object]
        ? [MethodName<V>] extends [never]
          ? true
          : false
        : false;

type MethodName<V> = V extends unknown
  ? {
      [K in keyof V]-?: unknown extends V[K]
        ? never
        : V[K] extends (...args: never[]) => unknown
          ? K
          : never;
    }[keyof V]
  : never;

type CheckedKeys<T, H> = {
  [K in keyof H]: string extends K
    ? H[K]
    : K extends ColumnName<T> | AttributeName<T> | "rowid" | `${string}.${string}`
      ? H[K]
      : IsTable<NonNullable<H[K]>> extends true
        ? H[K]
        : never;
};

export type CheckedHash<T, H> = H extends
  string | null | undefined | ArelNode | readonly unknown[] | Map<never, unknown>
  ? H
  : CheckedKeys<T, H>;

export interface QueryMethodsHost {
  primaryKey: string | string[];
  /** @internal */
  _values: Record<string, unknown>;
  /** @internal */
  _arel?: SelectManager | null;
  whereClause: WhereClause;
  havingClause: WhereClause;
  fromClause: FromClause;
  /**
   * @internal
   * @noRailsEquivalent CONVERGEABLE relation-load-result-and-deferred-distinct-pk-names-converge
   */
  _fromLimitedIds: [from: object, ids: unknown[]] | null;
  includesValues: AssociationSpec[];
  eagerLoadValues: AssociationSpec[];
  preloadValues: AssociationSpec[];
  selectValues: unknown[];
  groupValues: Array<string | ArelNode>;
  orderValues: Array<string | ArelNode>;
  joinsValues: (AssociationSpec | string | Nodes.Join | JoinDependency)[];
  leftOuterJoinsValues: AssociationSpec[];
  referencesValues: Array<string | Nodes.SqlLiteral>;
  extendingValues: object[];
  unscopeValues: UnscopeArg[];
  optimizerHintsValues: string[];
  annotateValues: string[];
  withValues: Array<Record<string, unknown>>;
  /** @internal */
  _withIsRecursive: boolean;
  limitValue: number | string | null;
  offsetValue: number | string | null;
  lockValue: string | Arel.Nodes.SqlLiteral | boolean | null;
  readonlyValue: boolean | null;
  reorderingValue: boolean | null;
  strictLoadingValue: boolean | null;
  reverseOrderValue: boolean | null;
  distinctValue: boolean | null;
  createWithValue: Record<string, unknown>;
  skipQueryCacheValue: boolean | null;
  /** @internal */
  _none: boolean;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _pendingNone: readonly PendingNone[];
  /** @internal */
  _async?: boolean;
  readonly isLoaded: boolean;
  records(): Promise<import("../base.js").Base[]>;
  aliasTracker(joins?: Nodes.Node[], aliases?: Hash<string, number>): AliasTracker;
  clone(): this;
  spawn(): this;
  except(...skips: ExceptSkip[]): this;
  /** @internal */
  buildArel(aliases?: AliasTracker): any;
  arel(aliases?: AliasTracker): SelectManager;
  skipPreloadingValue: boolean;
  model: typeof import("../base.js").Base;
  table: ArelTable;
  predicateBuilder: import("./predicate-builder.js").PredicateBuilder;
}

function includes<R extends QueryMethodsHost>(this: R, ...args: AssociationSpec[]): R {
  checkIfMethodHasArgumentsBang.call(this, ":includes", args);
  return (includesBang<R>).apply(this.spawn(), args);
}

function includesBang<R extends QueryMethodsHost>(this: R, ...args: AssociationSpec[]): R {
  this.includesValues = union(this.includesValues, args);
  return this;
}

function all<R extends QueryMethodsHost>(this: R): R {
  return this.spawn();
}

function eagerLoad<R extends QueryMethodsHost>(this: R, ...args: AssociationSpec[]): R {
  checkIfMethodHasArgumentsBang.call(this, ":eager_load", args);
  return (eagerLoadBang<R>).apply(this.spawn(), args);
}

function eagerLoadBang<R extends QueryMethodsHost>(this: R, ...args: AssociationSpec[]): R {
  this.eagerLoadValues = union(this.eagerLoadValues, args);
  return this;
}

function preload<R extends QueryMethodsHost>(this: R, ...args: AssociationSpec[]): R {
  checkIfMethodHasArgumentsBang.call(this, ":preload", args);
  return (preloadBang<R>).apply(this.spawn(), args);
}

function preloadBang<R extends QueryMethodsHost>(this: R, ...args: AssociationSpec[]): R {
  this.preloadValues = union(this.preloadValues, args);
  return this;
}

async function extractAssociated(this: QueryMethodsHost, association: string): Promise<unknown[]> {
  const records = await preload.call(this, association).records();
  const associated: unknown[] = [];
  for (const record of records) associated.push(await rbFSend(record, association));
  return associated;
}

function references<R extends QueryMethodsHost>(
  this: R,
  ...tableNames: Array<string | Nodes.SqlLiteral>
): R {
  checkIfMethodHasArgumentsBang.call(this, ":references", tableNames);
  return referencesBang.apply(this.spawn(), tableNames);
}

function referencesBang(
  this: QueryMethodsHost,
  ...tableNames: Array<string | Nodes.SqlLiteral>
): any {
  this.referencesValues = unionReferences(this.referencesValues, tableNames);
  return this;
}

function referenceName(reference: string | Nodes.SqlLiteral): string {
  return reference instanceof Nodes.SqlLiteral ? reference.toString() : reference;
}

function unionReferences(
  a: Array<string | Nodes.SqlLiteral>,
  b: Array<string | Nodes.SqlLiteral>,
): Array<string | Nodes.SqlLiteral> {
  const result = [...a];
  const seen = new Set(a.map(referenceName));
  for (const reference of b) {
    const name = referenceName(reference);
    if (!name || seen.has(name)) continue;
    seen.add(name);
    result.push(reference);
  }
  return result;
}

function withCte<R extends QueryMethodsHost>(
  this: R,
  block: (...args: unknown[]) => unknown,
): never;
function withCte<R extends QueryMethodsHost>(this: R, ...args: WithArg[]): R;
function withCte<R extends QueryMethodsHost>(this: R, ...args: unknown[]): R {
  if (args.some((cte) => typeof cte === "function")) {
    throw new ArgumentError("ActiveRecord::Relation#with does not accept a block");
  }
  checkIfMethodHasArgumentsBang.call(this, ":with", args);
  return (withBang<R>).apply(this.spawn(), args as WithArg[]);
}

function withBang<R extends QueryMethodsHost>(this: R, ...args: WithArg[]): R {
  const processed = processWithArgs.call(this, args);
  this.withValues = union(this.withValues, processed);
  return this;
}

function withRecursive<R extends QueryMethodsHost>(this: R, ...args: WithArg[]): R {
  checkIfMethodHasArgumentsBang.call(this, ":with_recursive", args);
  return (withRecursiveBang<R>).apply(this.spawn(), args);
}

function withRecursiveBang<R extends QueryMethodsHost>(this: R, ...args: WithArg[]): R {
  const processed = processWithArgs.call(this, args);
  this.withValues = union(this.withValues, processed);
  this._withIsRecursive = true;
  return this;
}

function select<R extends QueryMethodsHost>(
  this: R,
  block: (record: import("../base.js").Base) => unknown,
): Promise<import("../base.js").Base[]>;
function select<R extends QueryMethodsHost>(this: R, ...fields: SelectArg[]): R;
function select<R extends QueryMethodsHost>(
  this: R,
  ...fields: (SelectArg | ((record: import("../base.js").Base) => unknown))[]
): R | Promise<import("../base.js").Base[]> {
  if (fields.length >= 1 && typeof fields[fields.length - 1] === "function") {
    if (fields.length > 1) {
      throw new ArgumentError("`select' with block doesn't take arguments.");
    }
    return this.records().then((records) =>
      records.filter(fields[0] as (record: import("../base.js").Base) => unknown),
    );
  }
  checkIfMethodHasArgumentsBang.call(
    this,
    ":select",
    fields,
    "Call `select' with at least one field.",
  );
  fields = processSelectArgs.call(this, fields as SelectArg[]);
  return (_selectBang<R>).apply(this.spawn(), fields as SelectArg[]);
}

function reselect<R extends QueryMethodsHost>(this: R, ...args: SelectArg[]): R {
  checkIfMethodHasArgumentsBang.call(this, ":reselect", args);
  args = processSelectArgs.call(this, args);
  return (reselectBang<R>).apply(this.spawn(), args);
}

function reselectBang<R extends QueryMethodsHost>(this: R, ...args: SelectArg[]): R {
  this.selectValues = args;
  return this;
}

function _selectBang<R extends QueryMethodsHost>(this: R, ...fields: unknown[]): R {
  this.selectValues = union(this.selectValues, fields);
  return this;
}

function group<R extends QueryMethodsHost>(this: R, ...args: (string | ArelNode)[]): R {
  checkIfMethodHasArgumentsBang.call(this, ":group", args);
  return (groupBang<R>).apply(this.spawn(), args);
}

function groupBang<R extends QueryMethodsHost>(
  this: R,
  ...args: (string | import("@blazetrails/arel").ArelNode)[]
): R {
  this.groupValues = union(this.groupValues, args as string[]);
  return this;
}

function regroup<R extends QueryMethodsHost>(this: R, ...args: string[]): R {
  checkIfMethodHasArgumentsBang.call(this, ":regroup", args);
  return (regroupBang<R>).apply(this.spawn(), args);
}

function regroupBang<R extends QueryMethodsHost>(
  this: R,
  ...args: (string | import("@blazetrails/arel").ArelNode)[]
): R {
  this.groupValues = [...(args as string[])];
  return this;
}

function order<R extends QueryMethodsHost>(this: R, ...args: OrderArg[]): R {
  checkIfMethodHasArgumentsBang.call(this, ":order", args, undefined, () => {
    sanitizeOrderArguments.call(this, args);
  });
  return (orderBang<R>).apply(this.spawn(), args);
}

function orderBang<R extends QueryMethodsHost>(this: R, ...args: OrderArg[]): R {
  if (args.length > 0) preprocessOrderArgs.call(this, args);
  this.orderValues = union(this.orderValues, args as unknown[]) as typeof this.orderValues;
  return this;
}

function inOrderOf<R extends QueryMethodsHost>(
  this: R,
  column: string | ArelNode,
  values: unknown[],
  filter = true,
): R {
  this.model.disallowRawSqlBang([column], {
    permit: this.model.adapterClass().columnNameWithOrderMatcher(),
  });
  if (values.length === 0) return (noneBang<R>).call(this.spawn());

  const references = columnReferences([column]);
  if (references.length > 0) referencesBang.call(this, ...references);

  const given = values;
  let columnTable: TableMetadata | null = null;
  let columnName = String(column);
  let arelColumn: any;
  if (column instanceof Nodes.SqlLiteral) {
    arelColumn = column;
  } else {
    const dotMatch = columnName.match(/^((?:\w+\.)?\w+)\.(\w+)$/);
    columnTable = this.predicateBuilder.table;
    if (dotMatch) {
      columnName = dotMatch[2];
      columnTable = columnTable.associatedTable(
        dotMatch[1],
        (name) => lookupTableKlassFromJoinDependencies.call(this, name) as TableMetadata["klass"],
      );
    }
    if (!isSchemaCold(columnTable, columnName)) columnTable = null;
    const from = this.fromClause.name || this.fromClause.value;
    const table = columnTable;
    const attribute = (this.model.attributeAliases[columnName] as string | undefined) || columnName;
    arelColumn =
      table == null || dotMatch || (from && !isTableNameMatches.call(this, from))
        ? orderColumn.call(this, String(column))
        : deferUntilSchemaLoads(table, columnName, columnName, (columnName) =>
            isSchemaCold(table, columnName)
              ? this.table.get(attribute)
              : (orderColumn.call(this, columnName) as Arel.Attribute),
          );

    if (!(arelColumn instanceof Nodes.SqlLiteral)) {
      values = castValuesForInOrderOf.call(this, values, arelColumn.typeCaster);
    }
    if (values.length === 0) return (noneBang<R>).call(this.spawn());
  }

  const deferred = <T extends object>(build: (values: unknown[]) => T): T =>
    columnTable == null
      ? build(values)
      : deferUntilSchemaLoads(columnTable, columnName, given, (given) =>
          build(
            arelColumn instanceof Nodes.SqlLiteral
              ? given
              : castValuesForInOrderOf.call(this, given, arelColumn.typeCaster),
          ),
        );

  let scope = (orderBang<R>).call(
    this.spawn(),
    deferred((values) =>
      values.length === 0
        ? new Nodes.Ascending(new Nodes.Case().when(Arel.sql("1=0")).then(1))
        : buildCaseForValuePosition.call(this, arelColumn, values, { filter }),
    ),
  );

  if (filter) {
    const whereClause: Nodes.Node = deferred((values) =>
      values.includes(null)
        ? (arelColumn.in(values.filter((v) => v !== null)) as Nodes.Node).or(arelColumn.eq(null))
        : arelColumn.in(values),
    );

    scope = (whereBang<R>).call(scope, whereClause);
  }

  if (columnTable != null) {
    const isNone = (): boolean =>
      !(arelColumn instanceof Nodes.SqlLiteral) &&
      castValuesForInOrderOf.call(this, given, arelColumn.typeCaster).length === 0;
    scope._pendingNone = [...scope._pendingNone, { table: columnTable, columnName, isNone }];
  }

  return scope;
}

function reorder<R extends QueryMethodsHost>(this: R, ...args: OrderArg[]): R {
  checkIfMethodHasArgumentsBang.call(this, ":reorder", args, undefined, () => {
    sanitizeOrderArguments.call(this, args);
  });
  return (reorderBang<R>).apply(this.spawn(), args);
}

function reorderBang<R extends QueryMethodsHost>(this: R, ...args: OrderArg[]): R {
  preprocessOrderArgs.call(this, args);
  args = uniq(args);
  this.reorderingValue = true;
  this.orderValues = args as typeof this.orderValues;
  return this;
}
export type UnscopeType =
  | "where"
  | "select"
  | "group"
  | "order"
  | "lock"
  | "limit"
  | "offset"
  | "joins"
  | "leftOuterJoins"
  | "includes"
  | "preload"
  | "eagerLoad"
  | "from"
  | "readonly"
  | "having"
  | "optimizerHints"
  | "annotate"
  | "with";

export const VALID_UNSCOPING_VALUES: ReadonlySet<UnscopeType> = new Set<UnscopeType>([
  "where",
  "select",
  "group",
  "order",
  "lock",
  "limit",
  "offset",
  "joins",
  "leftOuterJoins",
  "includes",
  "preload",
  "eagerLoad",
  "from",
  "readonly",
  "having",
  "optimizerHints",
  "annotate",
  "with",
]);

export type UnscopeArg = `:${UnscopeType}` | ":leftJoins" | { ":where": string | string[] };

export type ExceptKey =
  | UnscopeType
  | "createWith"
  | "distinct"
  | "strictLoading"
  | "references"
  | "extending"
  | "unscope"
  | "reordering"
  | "skipQueryCache"
  | "reverseOrder";

export const EXCEPT_ONLY_KEYS: readonly ExceptKey[] = [
  ...VALID_UNSCOPING_VALUES,
  "createWith",
  "distinct",
  "strictLoading",
  "references",
  "extending",
  "unscope",
  "reordering",
  "skipQueryCache",
  "reverseOrder",
];

export type ExceptSkip = ExceptKey | (string & {});

function unscope<R extends QueryMethodsHost>(this: R, ...args: UnscopeArg[]): R {
  checkIfMethodHasArgumentsBang.call(this, ":unscope", args);
  return (unscopeBang<R>).apply(this.spawn(), args);
}

function unscopeBang<R extends QueryMethodsHost>(this: R, ...args: UnscopeArg[]): R {
  this.unscopeValues = union(this.unscopeValues, args) as typeof this.unscopeValues;

  for (let scope of args as unknown[]) {
    if (isRubySymbol(scope)) {
      if (scope === ":leftJoins") scope = ":leftOuterJoins";
      const name = (scope as string).slice(1) as UnscopeType;
      if (!VALID_UNSCOPING_VALUES.has(name)) {
        throw new ArgumentError(
          `Called unscope() with invalid unscoping argument '${scope}'. Valid arguments are :${[...VALID_UNSCOPING_VALUES].join(", :")}.`,
        );
      }
      assertModifiableBang.call(this);
      delete this._values[name];
    } else if (rbObjIsKindOf(scope, Hash)) {
      for (const [key, targetValue] of Object.entries(scope as object)) {
        if (key !== ":where") {
          throw new ArgumentError("Hash arguments in .unscope(*args) must have :where as the key.");
        }

        const targetValues = resolveArelAttributes.call(this, wrap(targetValue));
        this.whereClause = this.whereClause.except(...targetValues);
      }
    } else {
      throw new ArgumentError(
        `Unrecognized scoping: ${rbInspect(args)}. Use .unscope(where: :attribute_name) or .unscope(:order), for example.`,
      );
    }
  }

  return this;
}

function tableNameQualifiedUnscopeValues<R extends QueryMethodsHost>(this: R): UnscopeArg[] {
  return this.unscopeValues.map((scope) => {
    if (rbObjIsKindOf(scope, Hash)) {
      return Object.fromEntries(
        Object.entries(scope as object).map(([key, targetValue]) => {
          if (Array.isArray(targetValue)) {
            return [
              key,
              targetValue.map((value) => qualifyAttributeWithTableName.call(this, value)),
            ];
          } else if (typeof targetValue === "string") {
            return [key, qualifyAttributeWithTableName.call(this, targetValue)];
          } else {
            return [key, targetValue];
          }
        }),
      ) as UnscopeArg;
    } else {
      return scope;
    }
  });
}

function joins<R extends QueryMethodsHost>(this: R, ...args: JoinSpec[]): R {
  checkIfMethodHasArgumentsBang.call(this, ":joins", args);
  return (joinsBang<R>).apply(this.spawn(), args as (string | Nodes.Join)[]);
}

function joinsBang<R extends QueryMethodsHost>(
  this: R,
  ...args: (string | Nodes.Join | JoinDependency)[]
): R {
  this.joinsValues = union(this.joinsValues, args);
  return this;
}

function leftOuterJoins<R extends QueryMethodsHost>(this: R, ...args: AssociationSpec[]): R {
  checkIfMethodHasArgumentsBang.call(this, ":left_outer_joins", args);
  return (leftOuterJoinsBang<R>).apply(this.spawn(), args);
}

function leftJoins<R extends QueryMethodsHost>(this: R, ...args: AssociationSpec[]): R {
  checkIfMethodHasArgumentsBang.call(this, ":left_joins", args);
  return (leftOuterJoinsBang<R>).apply(this.spawn(), args);
}

function leftOuterJoinsBang<R extends QueryMethodsHost>(this: R, ...args: AssociationSpec[]): R {
  this.leftOuterJoinsValues = union(this.leftOuterJoinsValues, args);
  return this;
}

/** @internal */
export function buildWhereClause(
  this: QueryMethodsHost,
  opts: unknown,
  rest: unknown[] = [],
): WhereClause {
  opts = sanitizeForbiddenAttributes(opts as Record<string, unknown>);

  if (Array.isArray(opts)) {
    [opts, ...rest] = opts as unknown[];
  }

  let parts: (Nodes.Node | Nodes.SqlLiteral | string)[];
  if (typeof opts === "string" || opts instanceof Nodes.SqlLiteral) {
    if (rest.length === 0) {
      parts = [Arel.sql(opts)];
    } else if (isPlainObject(rest[0]) && /:\w+/.test(opts.toString())) {
      parts = [buildNamedBoundSqlLiteral.call(this, opts.toString(), rest[0])];
    } else if (opts.toString().includes("?")) {
      parts = [buildBoundSqlLiteral.call(this, opts.toString(), rest)];
    } else {
      parts = [Arel.sql(this.model.sanitizeSql([opts.toString(), ...rest])!)];
    }
  } else if (isHash(opts)) {
    opts = transformKeys(opts as Record<string, unknown>, (key: string | string[]) => {
      if (Array.isArray(key)) {
        return key.map((k) => {
          k = isSymbol(k) ? symbolToS(k) : toS(k);
          return this.model.attributeAliases[k] || k;
        });
      } else {
        key = isSymbol(key) ? symbolToS(key) : toS(key);
        return this.model.attributeAliases[key] || key;
      }
    });
    const references = PredicateBuilder.references(opts as Record<string, unknown>);
    if (references.length !== 0) {
      this.referencesValues = unionReferences(this.referencesValues, references);
    }

    parts = this.predicateBuilder.buildFromHash(
      opts as Record<string, unknown>,
      (tableName: string) => lookupTableKlassFromJoinDependencies.call(this, tableName),
    );
  } else if (opts instanceof Nodes.Node) {
    parts = [opts];
  } else {
    throw new ArgumentError(`Unsupported argument type: ${String(opts)} (${rbObjClassname(opts)})`);
  }

  return new WhereClause(parts);
}

function where(
  this: QueryMethodsHost,
  conditionsOrSql?:
    | Record<string, unknown>
    | Map<unknown, unknown>
    | string
    | Nodes.Node
    | Nodes.SqlLiteral
    | string[]
    | unknown[]
    | null,
  ...rest: unknown[]
): any {
  if (conditionsOrSql === undefined) return new WhereChain(this.spawn());
  if (rest.length === 0 && isBlank(conditionsOrSql)) {
    return this;
  }
  return whereBang.call(
    this.spawn(),
    conditionsOrSql as Record<string, unknown> | string | ArelNode | null,
    ...rest,
  );
}

function whereBang<R extends QueryMethodsHost>(this: R, opts: unknown, ...rest: unknown[]): R {
  const clause = buildWhereClause.call(this, opts, rest);
  this.whereClause = this.whereClause.plus(clause);
  return this;
}

function rewhere<R extends QueryMethodsHost>(
  this: R,
  conditions: Record<string, unknown> | Map<unknown, unknown> | null,
): R {
  if (conditions == null) return (unscope<R>).call(this, ":where");
  conditions = sanitizeForbiddenAttributes(conditions);
  const rel = this.spawn();
  const newClause = buildWhereClause.call(rel, conditions);
  rel.whereClause = rel.whereClause.except(...newClause.extractAttributes());
  rel.whereClause = rel.whereClause.plus(newClause);
  return rel;
}

function isRelationLike(value: unknown): value is import("../relation.js").Relation<any, boolean> {
  return (
    typeof value === "object" &&
    value !== null &&
    "_model" in value &&
    typeof (value as { arel?: unknown }).arel === "function"
  );
}

function invertWhere<R extends QueryMethodsHost>(this: R): R {
  return (invertWhereBang<R>).call(this.spawn());
}

function invertWhereBang<R extends QueryMethodsHost>(this: R): R {
  this.whereClause = this.whereClause.invert();
  return this;
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a == null || b == null) return false;
  if (typeof a !== typeof b) return false;
  if (typeof a !== "object") return false;

  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }
  if (Array.isArray(b)) return false;

  // boundary: deepEqual underpins the and!/or! merge-compatibility check
  if (a instanceof Date) return b instanceof Date && Object.is(a.getTime(), b.getTime());
  // boundary: paired with the `a instanceof Date` branch above.
  if (b instanceof Date) return false;

  // boundary: every caller here is a Ruby `Array#|` union or a `Hash#eql?`
  const aAny = a as { eql?: (x: unknown) => boolean; equals?: (x: unknown) => boolean };
  if (typeof aAny.eql === "function") return aAny.eql(b);
  if (isComparedByQuery(a, b)) return false;
  if (typeof aAny.equals === "function") return aAny.equals(b) === true;

  if (!isPlainObject(a) || !isPlainObject(b)) return false;

  const ak = Object.keys(a).sort();
  const bk = Object.keys(b).sort();
  if (ak.length !== bk.length) return false;
  for (let i = 0; i < ak.length; i++) {
    if (ak[i] !== bk[i]) return false;
    if (!deepEqual(a[ak[i]], b[bk[i]])) return false;
  }
  return true;
}

function isComparedByQuery(...operands: unknown[]): boolean {
  const relations = operands.filter((operand) => operand instanceof ActiveRecord.Relation);
  return (
    relations.some(
      (relation) =>
        relation instanceof ActiveRecord.Associations.CollectionProxy ||
        relation instanceof ActiveRecord.AssociationRelation,
    ) && !relations.every((relation) => relation._isRecordsSynchronous)
  );
}

function isHash(value: unknown): value is Record<string, unknown> | Map<unknown, unknown> {
  return isPlainObject(value) || value instanceof Map;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

const STRUCTURAL_VALUE_METHODS: readonly string[] = [
  "includes",
  "eagerLoad",
  "preload",
  "select",
  "group",
  "order",
  "joins",
  "leftOuterJoins",
  "with",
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
  "from",
];

/** @internal */
export function structurallyIncompatibleValuesFor(
  this: QueryMethodsHost,
  other: QueryMethodsHost,
): string[] {
  const values = other._values;
  const incompat = STRUCTURAL_VALUE_METHODS.filter((method) => {
    const v1 = this._values[method];
    const v2 = values[method];

    if (Array.isArray(v1) && v2 == null) return false;

    return !deepEqual(v1, v2);
  });
  return incompat;
}

function rubyClassNameOf(value: unknown): string {
  if (value === null) return "NilClass";
  if (Array.isArray(value)) return "Array";
  switch (typeof value) {
    case "object": {
      const ctor = value.constructor;
      return ctor && ctor !== Object ? ctor.name : "Hash";
    }
    case "string":
      return "String";
    case "boolean":
      return value ? "TrueClass" : "FalseClass";
    case "number":
      return Number.isInteger(value) ? "Integer" : "Float";
    default:
      return typeof value;
  }
}

function assertRelationForCombining(other: unknown, methodName: string): void {
  if (!(other instanceof ActiveRecord.Relation)) {
    throw new ArgumentError(
      `You have passed ${rubyClassNameOf(other)} object to #${methodName}. Pass an ActiveRecord::Relation object instead.`,
    );
  }
}

function assertStructurallyCompatible(
  self: QueryMethodsHost,
  other: QueryMethodsHost,
  methodName: string,
): void {
  const incompat = structurallyIncompatibleValuesFor.call(self, other);
  if (incompat.length > 0) throwIncompatible(incompat, methodName);
}

function throwIncompatible(incompat: string[], methodName: string): never {
  throw new ArgumentError(
    `Relation passed to #${methodName} must be structurally compatible. Incompatible values: [${incompat.map((v) => `:${v}`).join(", ")}]`,
  );
}

/** @noRailsEquivalent PERMANENT */
function deferUntilNone(
  self: QueryMethodsHost,
  other: QueryMethodsHost,
  pending: readonly PendingNone[],
): PendingNone[] | null {
  const incompat = structurallyIncompatibleValuesFor.call(self, other);
  if (pending.length === 0 || incompat.length === 0) return null;
  return pending.map(({ table, columnName }) => ({
    table,
    columnName,
    isNone: () => {
      const isCold = pending.some((none) => isSchemaCold(none.table, none.columnName));
      if (!isCold && !pending.some((none) => none.isNone())) throwIncompatible(incompat, "or");
      return false;
    },
  }));
}

function isStructurallyCompatible<R extends QueryMethodsHost>(this: R, other: R): boolean {
  return structurallyIncompatibleValuesFor.call(this, other).length === 0;
}

function and<R extends QueryMethodsHost>(this: R, other: R): R {
  return (andBang<R>).call(this.spawn(), other);
}

function andBang<R extends QueryMethodsHost>(this: R, other: R): R {
  assertRelationForCombining(other, "and");
  assertStructurallyCompatible(this, other, "and");
  this.whereClause = this.whereClause.union(other.whereClause);
  this._pendingNone = [...this._pendingNone, ...other._pendingNone];
  this.havingClause = this.havingClause.union(other.havingClause);
  this.referencesValues = unionReferences(this.referencesValues, other.referencesValues);
  return this;
}

function or<R extends QueryMethodsHost>(this: R, other: R): R {
  assertRelationForCombining(other, "or");
  if (this._none) return other.spawn();
  const undecided = deferUntilNone(this, other, this._pendingNone);
  if (undecided !== null) {
    const relation = other.spawn();
    relation._pendingNone = [...undecided, ...relation._pendingNone];
    return relation;
  }
  return (orBang<R>).call(this.spawn(), other);
}

function orBang<R extends QueryMethodsHost>(this: R, other: R): R {
  assertRelationForCombining(other, "or");
  const [pending, others] = [this._pendingNone, other._pendingNone];
  const undecided = others.length > 0 ? deferUntilNone(this, other, others) : null;
  if (undecided === null) assertStructurallyCompatible(this, other, "or");
  if (pending.length > 0) this.whereClause = whereUnlessNone(pending, this.whereClause);
  if (others.length > 0) {
    const { whereClause } = other;
    other = other.clone();
    other.whereClause = whereUnlessNone(others, whereClause);
  }
  this.whereClause = this.whereClause.or(other.whereClause);
  this._pendingNone =
    pending.length === 0 || others.length === 0
      ? []
      : pending.map((none) => ({
          ...none,
          isNone: () => none.isNone() && others.some((other) => other.isNone()),
        }));
  if (undecided !== null) this._pendingNone = [...undecided, ...this._pendingNone];
  this.havingClause = this.havingClause.or(other.havingClause);
  this.referencesValues = unionReferences(this.referencesValues, other.referencesValues);
  return this;
}

function having<R extends QueryMethodsHost>(
  this: R,
  opts: string | Record<string, unknown> | Nodes.Node | Nodes.SqlLiteral,
  ...rest: unknown[]
): R {
  if (opts == null || isBlank(opts)) return this;
  return (havingBang<R>).call(this.spawn(), opts, ...rest);
}

function havingBang<R extends QueryMethodsHost>(
  this: R,
  opts: string | Record<string, unknown> | Nodes.Node | Nodes.SqlLiteral,
  ...rest: unknown[]
): R {
  this.havingClause = this.havingClause.plus(buildWhereClause.call(this, opts, rest));
  return this;
}

function limit<R extends QueryMethodsHost>(this: R, value: number | string | null): R {
  return (limitBang<R>).call(this.spawn(), value);
}

function limitBang<R extends QueryMethodsHost>(this: R, value: number | string | null): R {
  if (value != null) value = kernelInteger(value) as number;
  this.limitValue = value;
  return this;
}

function offset<R extends QueryMethodsHost>(this: R, value: number | string | null): R {
  return (offsetBang<R>).call(this.spawn(), value);
}

function offsetBang<R extends QueryMethodsHost>(this: R, value: number | string | null): R {
  this.offsetValue = value;
  return this;
}

function lock<R extends QueryMethodsHost>(
  this: R,
  locks: string | Arel.Nodes.SqlLiteral | boolean | null = true,
): R {
  return (lockBang<R>).call(this.spawn(), locks);
}

function lockBang<R extends QueryMethodsHost>(
  this: R,
  locks: string | Arel.Nodes.SqlLiteral | boolean | null = true,
): R {
  if (
    typeof locks === "string" ||
    locks instanceof Arel.Nodes.SqlLiteral ||
    locks === true ||
    locks == null
  ) {
    this.lockValue = locks ?? true;
  } else {
    this.lockValue = false;
  }
  return this;
}

function none<R extends QueryMethodsHost>(this: R): R {
  return (noneBang<R>).call(this.spawn());
}

function noneBang<R extends QueryMethodsHost>(this: R): R {
  if (!this._none) {
    this.whereClause = this.whereClause.plus(new WhereClause([new Nodes.SqlLiteral("1=0")]));
    this._none = true;
  }
  return this;
}

function isNullRelation<R extends QueryMethodsHost>(this: R): boolean {
  return this._none;
}

function readonly<R extends QueryMethodsHost>(this: R, value = true): R {
  return (readonlyBang<R>).call(this.spawn(), value);
}

function readonlyBang<R extends QueryMethodsHost>(this: R, value = true): R {
  this.readonlyValue = value;
  return this;
}

function strictLoading<R extends QueryMethodsHost>(this: R, value = true): R {
  return (strictLoadingBang<R>).call(this.spawn(), value);
}

function strictLoadingBang<R extends QueryMethodsHost>(this: R, value = true): R {
  this.strictLoadingValue = value;
  return this;
}

function createWith<R extends QueryMethodsHost>(
  this: R,
  value: Record<string, unknown> | Map<string, unknown> | null,
): R {
  return (createWithBang<R>).call(this.spawn(), value);
}

function createWithBang<R extends QueryMethodsHost>(
  this: R,
  value: Record<string, unknown> | Map<string, unknown> | null,
): R {
  if (value) {
    value = sanitizeForbiddenAttributes(value);

    this.createWithValue = merge(this.createWithValue, value);
  } else {
    this.createWithValue = {};
  }
  return this;
}

function from<R extends QueryMethodsHost>(
  this: R,
  value: string | QueryMethodsHost | ArelNode,
  subqueryName?: string,
): R {
  return (fromBang<R>).call(this.spawn(), value, subqueryName);
}

function fromBang<R extends QueryMethodsHost>(
  this: R,
  value: string | QueryMethodsHost | ArelNode,
  subqueryName?: string,
): R {
  this.fromClause = new FromClause(value ?? null, subqueryName ?? null);
  return this;
}

function distinct<R extends QueryMethodsHost>(this: R, value = true): R {
  return (distinctBang<R>).call(this.spawn(), value);
}

function distinctBang<R extends QueryMethodsHost>(this: R, value = true): R {
  this.distinctValue = value;
  return this;
}

function extending<R extends QueryMethodsHost>(
  this: R,
  block: (mod: Record<string, unknown>) => void,
): R;
function extending<R extends QueryMethodsHost>(this: R, ...modules: object[]): R;
function extending<R extends QueryMethodsHost>(this: R, ...modules: object[]): R {
  const block = rbBlockGivenP(modules[modules.length - 1]) ? modules.pop() : undefined;
  if (any(modules) || block) {
    return (extendingBang<R>).call(this.spawn(), ...modules, ...(block ? [block] : []));
  } else {
    return this;
  }
}

function extendingBang<R extends QueryMethodsHost>(
  this: R,
  block: (mod: Record<string, unknown>) => void,
): R;
function extendingBang<R extends QueryMethodsHost>(this: R, ...modules: object[]): R;
function extendingBang<R extends QueryMethodsHost>(this: R, ...modules: object[]): R {
  const block = rbBlockGivenP(modules[modules.length - 1]) ? modules.pop() : undefined;
  if (block) {
    const mod: Record<string, unknown> = {};
    (block as (mod: Record<string, unknown>) => void)(mod);
    modules.push(mod);
  }
  modules.splice(0, modules.length, ...(flatten(modules) as object[]));

  this.extendingValues = union(this.extendingValues, modules);
  if (any(this.extendingValues)) extend(this, ...this.extendingValues);

  return this;
}

function optimizerHints<R extends QueryMethodsHost>(this: R, ...args: string[]): R {
  checkIfMethodHasArgumentsBang.call(this, ":optimizer_hints", args);
  return (optimizerHintsBang<R>).apply(this.spawn(), args);
}

function optimizerHintsBang<R extends QueryMethodsHost>(this: R, ...args: string[]): R {
  this.optimizerHintsValues = [...new Set([...this.optimizerHintsValues, ...args])];
  return this;
}

function reverseOrder<R extends QueryMethodsHost>(this: R): R {
  return (reverseOrderBang<R>).call(this.spawn());
}

function reverseOrderBang<R extends QueryMethodsHost>(this: R): R {
  const orders = compactBlank(this.orderValues as unknown[]);
  this.orderValues = reverseSqlOrder.call(this, orders) as typeof this.orderValues;
  return this;
}

function skipQueryCacheBang<R extends QueryMethodsHost>(this: R, value = true): R {
  this.skipQueryCacheValue = value;
  return this;
}

function skipPreloadingBang<R extends QueryMethodsHost>(this: R): R {
  this.skipPreloadingValue = true;
  return this;
}

function annotate<R extends QueryMethodsHost>(this: R, ...args: string[]): R {
  checkIfMethodHasArgumentsBang.call(this, ":annotate", args);
  return (annotateBang<R>).apply(this.spawn(), args);
}

function annotateBang<R extends QueryMethodsHost>(this: R, ...args: string[]): R {
  this.annotateValues = [...new Set([...this.annotateValues, ...args])];
  return this;
}

function uniqBang<R extends QueryMethodsHost>(this: R, name?: string): R {
  if (name === undefined) return this;
  const values = this._values[name];
  if (Array.isArray(values) && values.length > 0) {
    this._values[name] = uniq(values);
  }
  return this;
}

function excludingWithCallee(callee: "excluding" | "without") {
  return function (this: QueryMethodsHost, ...records: unknown[]): any {
    const relations = records.filter((r) => r instanceof ActiveRecord.Relation);
    records = records
      .filter((r) => !(r instanceof ActiveRecord.Relation))
      .flat(1)
      .filter((r) => r != null);

    const model = this.model;
    if (
      !records.every((r) => r instanceof model) ||
      !relations.every((relation) => relation.model === model)
    ) {
      throw new ArgumentError(
        `You must only pass a single or collection of ${model.name} objects to #${callee}.`,
      );
    }

    const flatMappedIds: unknown[] = [];
    const deferredRelations: any[] = [];
    for (const relation of relations) {
      if (!relation.isLoaded || relation.isScheduled || relation._loadResult) {
        deferredRelations.push(relation);
        continue;
      }
      flatMappedIds.push(...(relation.ids() as unknown[]));
    }
    const combined: unknown[] = [...records, ...flatMappedIds, ...deferredRelations];
    return excludingBang.call(this.spawn(), combined);
  };
}

const excluding = excludingWithCallee("excluding");

const without = excludingWithCallee("without");

function excludingBang<R extends QueryMethodsHost>(this: R, records: unknown[]): R {
  const pk = this.primaryKey;

  const deferredRelations = records.filter((r) => isRelationLike(r));
  const literalRecords = records.filter((r) => !isRelationLike(r));

  if (deferredRelations.length === 0) {
    const ids = literalRecords.map((record) =>
      record instanceof this.model ? (record as { id: unknown }).id : record,
    );
    this.whereClause = this.whereClause.plus(
      buildWhereClause.call(this, new Map([[pk, ids]])).invert(),
    );
    return this;
  }

  const arelTable = this.predicateBuilder.table.arelTable;
  const attribute = Array.isArray(pk)
    ? new Nodes.Grouping(pk.map((col) => arelTable.get(col)))
    : arelTable.get(pk);
  const literalIds = literalRecords.map((r) => (r instanceof ActiveRecord.Base ? r.id : r));
  const inlineSubqueryOf = (records: InstanceType<typeof ActiveRecord.Relation>): ArelNode => {
    let relation = this.model.unscoped().merge(records);
    if (Array.isArray(pk) || relation.selectValues.length > 0) {
      relation = relation.reselect(...[pk].flat().map((col) => relation.table.get(col)));
    }
    return (this.predicateBuilder.build(attribute as Arel.Attribute, relation) as Nodes.In)
      .right as ArelNode;
  };
  let inlineSubquery = inlineSubqueryOf(deferredRelations[0]);
  if (deferredRelations.length > 1 || literalIds.length > 0) {
    const { table } = this.model.unscoped();
    const key = Array.isArray(pk)
      ? new Nodes.Grouping(pk.map((col) => table.get(col)))
      : table.get(pk);
    const excluded: Nodes.Node[] = deferredRelations.map(
      (records) => new Nodes.In(key, inlineSubqueryOf(records)),
    );
    if (literalIds.length > 0) {
      const ids = this.model.unscoped().where(new Map([[pk, literalIds]]));
      excluded.push(ids.whereClause.ast);
    }
    inlineSubquery = inlineSubqueryOf(
      this.model.unscoped().where(new Nodes.Grouping(new Nodes.Or(excluded))),
    );
  }
  this.whereClause = this.whereClause.plus(
    new WhereClause([
      new DeferredIdsNotIn(attribute, inlineSubquery, [
        { ids: () => Promise.resolve(literalIds) },
        ...deferredRelations,
      ]),
    ]),
  );
  return this;
}

export function arel(this: QueryMethodsHost, aliases?: AliasTracker): any {
  return (this._arel ??= this.buildArel(aliases));
}

export function constructJoinDependency(
  this: QueryMethodsHost,
  associations: string | AssociationSpec[],
  joinType?: unknown,
): JoinDependency {
  return new ActiveRecord.Associations.JoinDependency(
    this.model,
    this.table,
    associations,
    joinType as typeof Nodes.InnerJoin | typeof Nodes.OuterJoin,
  );
}

// @internal

/** @internal */
function asyncBang<R extends QueryMethodsHost>(this: R): QueryMethodsHost {
  this._async = true;
  return this;
}

/** @internal */
export function async<R extends QueryMethodsHost>(this: R): QueryMethodsHost {
  return asyncBang.call(this.spawn());
}

/** @internal */
export function assertModifiableBang<R extends QueryMethodsHost>(this: R): void {
  if (this.isLoaded || this._arel) {
    throw new UnmodifiableRelation();
  }
}

/** @internal */
export function checkIfMethodHasArgumentsBang(
  this: QueryMethodsHost,
  methodName: string,
  args: unknown[],
  message?: string,
  block?: (args: unknown[]) => void,
): void {
  if (isBlank(args)) {
    throw new ArgumentError(
      message ?? `The method .${methodName.slice(1)}() must contain arguments.`,
    );
  } else {
    if (block) block(args);

    args.splice(0, args.length, ...flatten(args));
    args.splice(0, args.length, ...compactBlank(args));
  }
}

/** @internal */
export function flattenedArgs(args: unknown[]): unknown[] {
  return args.flatMap((e) =>
    isPlainObject(e) || e instanceof Map || Array.isArray(e) ? flattenedArgs(toA(e)) : e,
  );
}

const VALID_DIRECTIONS = new Set([":asc", ":desc", ":ASC", ":DESC", "asc", "desc", "ASC", "DESC"]);

/** @internal */
export function validateOrderArgs<R extends QueryMethodsHost>(this: R, args: unknown[]): void {
  for (const arg of args) {
    if (!isHash(arg)) continue;
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- arg may be a Hash, which eachPair dispatches on
    eachPair(arg as Record<string, unknown>, (_key, value) => {
      if (isHash(value)) {
        validateOrderArgs.call(this, [value]);
      } else if (!VALID_DIRECTIONS.has(value as string)) {
        throw new ArgumentError(
          `Direction "${value}" is invalid. Valid directions are: ${rbInspect(toA(VALID_DIRECTIONS))}`,
        );
      }
    });
  }
}

/** @internal */
export function processWithArgs(
  this: QueryMethodsHost,
  args: unknown[],
): Record<string, unknown>[] {
  return args.flatMap((arg) => {
    if (!isPlainObject(arg)) {
      throw new ArgumentError(
        `Unsupported argument type: ${rbObjAsString(arg)} ${rbObjClassname(arg)}`,
      );
    }
    return Object.entries(arg).map(([k, v]) => ({ [k]: v }));
  });
}

/** @internal */
export function buildCastValue(name: string, value: unknown): Attribute {
  return Attribute.withCastValue(name, value, defaultValue());
}

/** @internal */
export function buildNamedBoundSqlLiteral(
  this: QueryMethodsHost,
  statement: string,
  values: Record<string, unknown>,
): Nodes.BoundSqlLiteral {
  const boundValues = Object.fromEntries(
    Object.entries(values).map(([key, value]) => {
      if (value instanceof ActiveRecord.Relation) {
        return [key, Arel.sql(value.toSql())];
      } else if (rbObjRespondTo(value, "map") && !actsLike.call(value, "string")) {
        const values = (value as { map<R>(b: (v: unknown) => R): R[] }).map((v) =>
          rbObjRespondTo(v, "idForDatabase") ? (v as { idForDatabase: unknown }).idForDatabase : v,
        );
        return [key, values.length === 0 ? null : values];
      } else {
        if (rbObjRespondTo(value, "idForDatabase")) {
          value = (value as { idForDatabase: unknown }).idForDatabase;
        }
        return [key, value];
      }
    }),
  );

  try {
    return new Nodes.BoundSqlLiteral(`(${statement})`, null, boundValues);
  } catch (error) {
    if (error instanceof Arel.BindError) {
      throw new PreparedStatementInvalid(error.message, { cause: error });
    }
    throw error;
  }
}

/** @internal */
export function buildBoundSqlLiteral(
  this: QueryMethodsHost,
  statement: string,
  values: unknown[],
): Nodes.BoundSqlLiteral {
  const boundValues = values.map((value) => {
    if (value instanceof ActiveRecord.Relation) {
      return Arel.sql(value.toSql());
    } else if (rbObjRespondTo(value, "map") && !actsLike.call(value, "string")) {
      const values = (value as { map<R>(b: (v: unknown) => R): R[] }).map((v) =>
        rbObjRespondTo(v, "idForDatabase") ? (v as { idForDatabase: unknown }).idForDatabase : v,
      );
      return values.length === 0 ? null : values;
    } else {
      if (rbObjRespondTo(value, "idForDatabase")) {
        value = (value as { idForDatabase: unknown }).idForDatabase;
      }
      return value;
    }
  });

  try {
    return new Nodes.BoundSqlLiteral(`(${statement})`, boundValues, null);
  } catch (error) {
    if (error instanceof Arel.BindError) {
      throw new PreparedStatementInvalid(error.message, { cause: error });
    }
    throw error;
  }
}

/** @internal */
export function buildSubquery(
  this: QueryMethodsHost,
  subqueryAlias: string | Nodes.SqlLiteral,
  selectValue: unknown,
): SelectManager {
  const subquery = this.except("optimizerHints").arel().as(subqueryAlias);

  const arel = new SelectManager(subquery).project(selectValue as ArelNode);
  if (this.optimizerHintsValues.length > 0) arel.optimizerHints(...this.optimizerHintsValues);
  return arel;
}

/** @internal */
export function isDoesNotSupportReverse(order: string | Nodes.SqlLiteral): boolean {
  if (typeof order !== "string") order = String(order);
  return (
    (order.includes(",") &&
      order.split(",").find((section) => strCount(section, ["("]) !== strCount(section, [")"])) !==
        undefined) ||
    /\bnulls\s+(?:first|last)\b/i.test(order)
  );
}

/** @internal */
export function reverseSqlOrder<R extends QueryMethodsHost>(
  this: R,
  orderQuery: unknown[],
): unknown[] {
  if (orderQuery.length === 0) {
    if (_reverseOrderColumns.call(this).length !== 0) {
      return _reverseOrderColumns.call(this).map((column) => this.table.get(column).desc());
    }

    throw new IrreversibleOrderError(
      squish(`Relation has no order values, and ${rbObjAsString(this.model)} has no order columns to use as a default.
      Set at least one of \`implicit_order_column\`, or \`primary_key\` on the model when no
      \`order \`is specified on the relation.`),
    );
  }
  return orderQuery.flatMap((o) => {
    if (o instanceof Arel.Attribute) return [o.desc()];
    if (o instanceof Nodes.Ordering) return [(o as Nodes.Ascending | Nodes.Descending).reverse()];
    if (o instanceof Nodes.NodeExpression) return [o.desc()];
    if (typeof o === "string" || o instanceof Nodes.SqlLiteral) {
      if (isDoesNotSupportReverse(o)) {
        throw new IrreversibleOrderError(
          `Order ${rbInspect(String(o))} cannot be reversed automatically`,
        );
      }
      return String(o)
        .split(",")
        .map((s) => {
          s = s.trim();
          return (
            (/\sasc$/i.test(s) && s.replace(/\sasc$/i, " DESC")) ||
            (/\sdesc$/i.test(s) && s.replace(/\sdesc$/i, " ASC")) ||
            `${s} DESC`
          );
        });
    }
    return [o];
  });
}

/** @internal */
export function _reverseOrderColumns(this: QueryMethodsHost): string[] {
  const roc: unknown[] = [];
  if (this.model.implicitOrderColumn != null) roc.push(this.model.implicitOrderColumn);
  if (this.model.primaryKey != null) roc.push(this.model.primaryKey);
  return uniq(flatten(roc)).filter((c) => c != null) as string[];
}

/** @internal */
export function extractTableNameFrom(string: string): string | null {
  const match = (isSymbol(string) ? symbolToS(string) : toS(string)).match(/^\W?(\w+)\W?\./);
  return match && match[1];
}

function isRubySymbol(value: unknown): value is string {
  return typeof value === "string" && value.startsWith(":");
}

function symbolToName(s: string): string {
  const name = s.slice(1);
  if (name.trim() === "") {
    throw new ArgumentError("Order symbols must have a non-blank name");
  }
  return name;
}

/** @internal */
export function columnReferences(orderArgs: unknown[]): Nodes.SqlLiteral[] {
  return filterMap(
    orderArgs.flatMap((arg) => {
      if (typeof arg === "string") {
        return extractTableNameFrom(arg);
      } else if (isHash(arg)) {
        return (toA(arg) as [unknown, unknown][]).map(([key, value]) => {
          if (isHash(value)) {
            return isSymbol(key) ? symbolToS(key) : toS(key);
          } else {
            return typeof key === "string" ? extractTableNameFrom(key) : null;
          }
        });
      } else if (arg instanceof Arel.Attribute) {
        return arg.relation.name;
      } else if (arg instanceof Nodes.Ordering) {
        return arg.expr instanceof Arel.Attribute ? arg.expr.relation.name : null;
      } else {
        return null;
      }
    }),
    (ref) => (ref != null ? Arel.sql(ref as string, { retryable: true }) : null),
  );
}

/** @internal */
export function sanitizeOrderArguments<R extends QueryMethodsHost>(
  this: R,
  orderArgs: unknown[],
): unknown[] {
  orderArgs.splice(
    0,
    orderArgs.length,
    ...orderArgs.map((arg) => this.model.sanitizeSqlForOrder(arg as string | ArelNode)),
  );
  return orderArgs;
}

/** @internal */
export function preprocessOrderArgs<R extends QueryMethodsHost>(
  this: R,
  orderArgs: unknown[],
): void {
  this.model.disallowRawSqlBang(flattenedArgs(orderArgs), {
    permit: this.model.adapterClass().columnNameWithOrderMatcher(),
  });

  validateOrderArgs.call(this, orderArgs);

  const references = columnReferences(orderArgs);
  if (references.length !== 0) {
    this.referencesValues = unionReferences(this.referencesValues, references);
  }

  orderArgs.splice(
    0,
    orderArgs.length,
    ...flatten(
      orderArgs.map((arg) => {
        if (isSymbol(arg)) {
          return (orderColumn.call(this, symbolToS(arg)) as Nodes.SqlLiteral).asc();
        } else if (isHash(arg)) {
          return (toA(arg) as [unknown, unknown][]).map(([key, value]) => {
            if (isHash(value)) {
              return (toA(value) as [unknown, unknown][]).map(([field, dir]) =>
                rbFSend(
                  orderColumn.call(
                    this,
                    [
                      isSymbol(key) ? symbolToS(key) : toS(key),
                      isSymbol(field) ? symbolToS(field) : toS(field),
                    ].join("."),
                  ),
                  (dir as string).toLowerCase(),
                ),
              );
            } else {
              if (
                key instanceof Nodes.SqlLiteral ||
                key instanceof Nodes.Node ||
                key instanceof Arel.Attribute
              ) {
                return rbFSend(key, (value as string).toLowerCase());
              } else {
                return rbFSend(
                  orderColumn.call(this, isSymbol(key) ? symbolToS(key) : toS(key)),
                  (value as string).toLowerCase(),
                );
              }
            }
          });
        } else {
          return arg;
        }
      }),
    ),
  );
}

/** @internal */
export function buildOrder(this: QueryMethodsHost, arel: any): unknown {
  const orders = compactBlank((this.orderValues ?? []) as unknown[]);
  if (orders.length > 0) return arel.order?.(...orders);
}

/** @internal */
export function buildCaseForValuePosition(
  this: QueryMethodsHost,
  column: unknown,
  values: unknown[],
  options: { filter?: boolean } = {},
): Nodes.Ascending {
  const filter = options.filter !== false;
  const node = new Nodes.Case();
  values.forEach((value, i) => {
    node.when((column as Arel.Attribute).eq(value)).then(i + 1);
  });
  if (!filter) node.else(values.length + 1);
  return new Nodes.Ascending(node);
}

/** @internal */
export function resolveArelAttributes<R extends QueryMethodsHost>(
  this: R,
  attrs: unknown[],
): unknown[] {
  return attrs.flatMap((attr) => {
    if (attr != null && isModuleIncluded(attr.constructor, Predications)) {
      return [attr];
    } else if (isPlainObject(attr)) {
      return Object.entries(attr).flatMap(([table, columns]) => {
        table = String(table);
        return kernelArray(columns).map((column) =>
          this.predicateBuilder.resolveArelAttribute(table, String(column)),
        );
      });
    } else {
      attr = String(attr);
      const dot = (attr as string).indexOf(".");
      if (dot !== -1) {
        const table = (attr as string).slice(0, dot);
        const column = (attr as string).slice(dot + 1);
        return [this.predicateBuilder.resolveArelAttribute(table, column)];
      } else {
        return [attr];
      }
    }
  });
}

/** @internal */
function qualifyAttributeWithTableName<R extends QueryMethodsHost>(
  this: R,
  attr: unknown,
): unknown | Arel.Attribute {
  return String(attr).includes(".")
    ? attr
    : this.predicateBuilder.resolveArelAttribute(this.model.tableName!, String(attr));
}

/** @internal */
export const QueryMethodsPublicInstanceMethods = {
  includes,
  all,
  eagerLoad,
  preload,
  extractAssociated,
  references,
  with: withCte,
  withRecursive,
  joins,
  leftOuterJoins,
  leftJoins,
  arel,
  includesBang,
  eagerLoadBang,
  preloadBang,
  referencesBang,
  withBang,
  withRecursiveBang,
  select,
  reselect,
  reselectBang,
  _selectBang,
  group,
  groupBang,
  regroup,
  regroupBang,
  order,
  orderBang,
  inOrderOf,
  reorder,
  reorderBang,
  unscope,
  unscopeBang,
  tableNameQualifiedUnscopeValues,
  joinsBang,
  leftOuterJoinsBang,
  where,
  whereBang,
  rewhere,
  invertWhere,
  invertWhereBang,
  isStructurallyCompatible,
  and,
  andBang,
  or,
  orBang,
  having,
  havingBang,
  limit,
  limitBang,
  offset,
  offsetBang,
  lock,
  lockBang,
  none,
  noneBang,
  isNullRelation,
  readonly,
  readonlyBang,
  strictLoading,
  strictLoadingBang,
  createWith,
  createWithBang,
  from,
  fromBang,
  distinct,
  distinctBang,
  extending,
  extendingBang,
  optimizerHints,
  optimizerHintsBang,
  reverseOrder,
  reverseOrderBang,
  skipQueryCacheBang,
  skipPreloadingBang,
  annotate,
  annotateBang,
  uniqBang,
  excluding,
  without,
  excludingBang,
  constructJoinDependency,
} as const;

/** @internal */
export const QueryMethodsProtectedInstanceMethods = {
  buildSubquery,
  buildWhereClause,
  buildHavingClause: buildWhereClause,
  asyncBang,
  arelColumns,
} as const;

/** @internal */
export const QueryMethodsPrivateInstanceMethods = {
  async,
  buildNamedBoundSqlLiteral,
  buildBoundSqlLiteral,
  lookupTableKlassFromJoinDependencies,
  eachJoinDependencies,
  buildJoinDependencies,
  assertModifiableBang,
  buildArel,
  buildCastValue,
  buildFrom,
  selectNamedJoins,
  selectAssociationList,
  buildJoinBuckets,
  buildJoins,
  buildSelect,
  buildWith,
  buildWithValueFromHash,
  buildWithExpressionFromValue,
  buildWithJoinNode,
  arelColumnsFromHash,
  arelColumnWithTable,
  arelColumn,
  isTableNameMatches,
  reverseSqlOrder,
  _reverseOrderColumns,
  isDoesNotSupportReverse,
  buildOrder,
  validateOrderArgs,
  flattenedArgs,
  preprocessOrderArgs,
  sanitizeOrderArguments,
  columnReferences,
  extractTableNameFrom,
  orderColumn,
  buildCaseForValuePosition,
  resolveArelAttributes,
  checkIfMethodHasArgumentsBang,
  processSelectArgs,
  castValuesForInOrderOf,
  arelColumnAliasesFromHash,
  processWithArgs,
  structurallyIncompatibleValuesFor,
} as const;

export const QueryMethods = defineModule(
  QueryMethodsPublicInstanceMethods,
  QueryMethodsProtectedInstanceMethods,
  QueryMethodsPrivateInstanceMethods,
);

Object.defineProperty(QueryMethods, included, {
  value(): void {
    for (const name of ActiveRecord.Relation.VALUE_METHODS) {
      let methodName: string;
      let defaultValue: () => unknown;
      if ((ActiveRecord.Relation.MULTI_VALUE_METHODS as readonly string[]).includes(name)) {
        methodName = `${name}Values`;
        defaultValue = () => FROZEN_EMPTY_ARRAY;
      } else if ((ActiveRecord.Relation.SINGLE_VALUE_METHODS as readonly string[]).includes(name)) {
        methodName = `${name}Value`;
        defaultValue = name === "createWith" ? () => FROZEN_EMPTY_HASH : () => null;
      } else {
        methodName = `${name}Clause`;
        defaultValue = name === "from" ? () => FromClause.empty() : () => WhereClause.empty();
      }

      Object.defineProperty(ActiveRecord.Relation.prototype, methodName, {
        configurable: true,
        get(this: QueryMethodsHost): unknown {
          return Object.hasOwn(this._values, name) ? this._values[name] : defaultValue();
        },
        set(this: QueryMethodsHost, value: unknown) {
          assertModifiableBang.call(this);
          this._values[name] = value;
        },
      });
      rbClearMethodCache();
    }

    Object.defineProperty(ActiveRecord.Relation.prototype, "extensions", {
      configurable: true,
      get(this: QueryMethodsHost) {
        return this.extendingValues;
      },
    });
    rbClearMethodCache();
  },
});

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** @internal */
export function isTableNameMatches<R extends QueryMethodsHost>(this: R, from: unknown): boolean {
  const tableName = escapeRegex(this.table.name as string);
  const quotedTableName = escapeRegex(this.model.adapterClass().quoteTableName(this.table.name));
  return new RegExp(`(?:^|(?<!FROM)\\s)(?:\\b${tableName}\\b|${quotedTableName})(?!\\.)`, "i").test(
    rbObjAsString(from),
  );
}

/** @internal */
export function arelColumn(
  this: QueryMethodsHost,
  field: string | number | ArelNode | null,
  fallback?: (attr: string) => unknown,
): unknown {
  const modelClass: any = this.model;
  const isSymbol = isRubySymbol(field);
  if (isSymbol) field = symbolToName(field as string);

  field = (modelClass.attributeAliases[toS(field)] as string | undefined) || field;
  const name = toS(field);

  const fromClause = this.fromClause;
  const from = fromClause?.name || fromClause?.value;

  const dotMatch = name.match(/^(?<table>(?:\w+\.)?\w+)\.(?<column>\w+)$/);
  let columnWithTable: Arel.Attribute | Nodes.SqlLiteral | undefined;
  return deferUntilSchemaLoads(this.predicateBuilder.table, name, field, (field) => {
    if (
      Object.hasOwn(modelClass.columnsHash(), name) &&
      (!from || isTableNameMatches.call(this, from))
    ) {
      const table: any = this.table;
      return table.get(name);
    }
    if (dotMatch) {
      return (columnWithTable ??= arelColumnWithTable.call(
        this,
        dotMatch.groups!.table,
        dotMatch.groups!.column,
      ));
    }
    if (fallback) return fallback(name);
    if (Arel.arelNode(field)) return field;
    if (isSymbol)
      return Arel.sql(modelClass.adapterClass().quoteTableName(field), {
        retryable: true,
      });
    return Arel.sql(field as string);
  });
}

/** @internal */
export function arelColumns<R extends QueryMethodsHost>(this: R, columns: unknown[]): unknown[] {
  return columns.flatMap((field) => {
    if (typeof field === "string" || field instanceof Nodes.SqlLiteral) {
      return arelColumn.call(this, field);
    } else if (typeof field === "function") {
      return field();
    } else if (isPlainObject(field)) {
      return arelColumnsFromHash.call(this, field);
    } else {
      return field;
    }
  });
}

/** @internal */
export function arelColumnWithTable(
  this: QueryMethodsHost,
  tableName: string,
  columnName: string,
): Arel.Attribute | Nodes.SqlLiteral {
  this.referencesValues = unionReferences(this.referencesValues ?? [], [
    Arel.sql(tableName, { retryable: true }),
  ]);
  if (isRubySymbol(columnName) || !/\W/.test(columnName)) {
    return this.predicateBuilder.resolveArelAttribute(tableName, columnName, (name: string) =>
      lookupTableKlassFromJoinDependencies.call(this, name),
    );
  } else {
    return Arel.sql(`${this.model.adapterClass().quoteTableName(tableName)}.${columnName}`);
  }
}

/** @internal */
export function arelColumnsFromHash(
  this: QueryMethodsHost,
  fields: Record<string, unknown>,
): unknown[] {
  return Object.keys(fields).flatMap((key) => {
    const columns = fields[key];
    const tbl = isRubySymbol(key) ? symbolToName(key) : key;
    if (typeof columns === "string") {
      return [arelColumnWithTable.call(this, tbl, columns)];
    }
    if (Array.isArray(columns)) {
      return columns.map((col) => arelColumnWithTable.call(this, tbl, col));
    }
    throw new TypeError(`Expected Symbol, String or Array, got: ${rbObjClassname(columns)}`);
  });
}

/** @internal */
export function orderColumn<R extends QueryMethodsHost>(this: R, field: string): unknown {
  return arelColumn.call(this, field, (attrName: string) => {
    if (attrName === "count" && this.groupValues.length > 0) {
      return this.table.get(attrName);
    } else {
      return Arel.sql(this.model.adapterClass().quoteTableName(attrName), {
        retryable: true,
      });
    }
  });
}

/** @internal */
export function processSelectArgs<R extends QueryMethodsHost>(
  this: R,
  fields: SelectArg[],
): SelectArg[] {
  return fields.flatMap((field) => {
    if (isPlainObject(field)) return arelColumnAliasesFromHash.call(this, field) as SelectArg[];
    return [field];
  });
}

/** @internal */
export function castValuesForInOrderOf(
  this: QueryMethodsHost,
  values: unknown[],
  typeCaster: ValueType,
): unknown[] {
  const badValue = Symbol;

  values = values.map((value) => {
    let serialized: unknown;
    if (typeCaster.isSerializable(value)) serialized = typeCaster.serialize(value);

    if (value == null) {
      return null;
    } else if (serialized != null) {
      return serialized;
    } else {
      return badValue;
    }
  });

  return values.filter((value) => value !== badValue);
}

/** @internal */
export function arelColumnAliasesFromHash(
  this: QueryMethodsHost,
  fields: Record<string, unknown>,
): unknown[] {
  return Object.entries(fields).flatMap<unknown>(([key, columnsAliases]) => {
    const tableName = isSymbol(key) ? symbolToS(key) : key;
    if (isPlainObject(columnsAliases)) {
      return Object.entries(columnsAliases).map(([column, columnAlias]) =>
        arelColumnWithTable
          .call(this, tableName, column)
          .as(
            this.model
              .adapterClass()
              .quoteColumnName(isSymbol(columnAlias) ? symbolToS(columnAlias) : toS(columnAlias)),
          ),
      );
    } else if (Array.isArray(columnsAliases)) {
      return columnsAliases.map((column) => arelColumnWithTable.call(this, tableName, column));
    } else if (typeof columnsAliases === "string") {
      return (arelColumn.call(this, key) as Arel.Attribute | Nodes.SqlLiteral).as(
        this.model
          .adapterClass()
          .quoteColumnName(
            isSymbol(columnsAliases) ? symbolToS(columnsAliases) : toS(columnsAliases),
          ),
      );
    } else {
      return null;
    }
  });
}

/** @internal */
export function buildFrom<R extends QueryMethodsHost>(this: R): ArelNode | string {
  let opts: FromClause["value"] = this.fromClause.value;
  let name = this.fromClause.name;
  if (opts instanceof ActiveRecord.Relation) {
    if (opts.isEagerLoading) {
      opts = opts._applyEagerJoinDependency({
        limitedIds: this._fromLimitedIds?.[0] === opts ? this._fromLimitedIds[1] : undefined,
      });
    }
    name ??= "subquery";
    return opts.arel().as(isSymbol(name) ? symbolToS(name) : toS(name));
  } else {
    return opts;
  }
}

/** @internal */
export function buildSelect(this: QueryMethodsHost, arel: any): void {
  if (any(this.selectValues)) {
    arel.project(...arelColumns.call(this, this.selectValues));
  } else if (
    (any(this.model.ignoredColumns) ||
      this.model.enumerateColumnsInSelectStatements ||
      any(this.model.onlyColumns)) &&
    any(this.model.columnNames())
  ) {
    arel.project(...this.model.columnNames().map((field: string) => this.table.get(field)));
  } else {
    arel.project(this.table.get(Arel.star()));
  }
}

/** @internal */
export function buildWithExpressionFromValue(
  this: QueryMethodsHost,
  value: unknown,
  nested = false,
): unknown {
  if (value instanceof Nodes.SqlLiteral || value instanceof Nodes.BoundSqlLiteral)
    return new Nodes.Grouping(value);
  if (value !== null && typeof value === "object" && "arel" in value) {
    if (nested) {
      return (value as { arel(): SelectManager }).arel().ast;
    } else {
      return (value as { arel(): SelectManager }).arel();
    }
  }
  if (value instanceof SelectManager) return value;
  if (Array.isArray(value)) {
    if (value.length === 1) return buildWithExpressionFromValue.call(this, value[0], false);

    const parts = value.map((query) => buildWithExpressionFromValue.call(this, query, true));
    return parts
      .slice(1)
      .reduce(
        (result: unknown, value: unknown) =>
          new Nodes.UnionAll(result as Nodes.Node, value as Nodes.Node),
        parts[0],
      );
  }
  throw new ArgumentError(
    `Unsupported argument type: \`${String(value)}\` ${rubyClassNameOf(value)}`,
  );
}

/** @internal */
export function buildWithValueFromHash(
  this: QueryMethodsHost,
  hash: Record<string, unknown>,
): Nodes.TableAlias[] {
  return Object.entries(hash).map(
    ([name, value]) =>
      new Nodes.TableAlias(
        buildWithExpressionFromValue.call(this, value) as Nodes.Node,
        isSymbol(name) ? symbolToS(name) : name,
      ),
  );
}

/** @internal */
export function lookupTableKlassFromJoinDependencies(
  this: QueryMethodsHost,
  tableName: string,
): unknown {
  let found: unknown = null;
  eachJoinDependencies.call(this, undefined, (join: any) => {
    if (tableName === join.tableName) found = join.baseKlass;
  });
  return found;
}

/** @internal */
export function eachJoinDependencies(
  this: QueryMethodsHost,
  joinDependencies: JoinDependency[] = buildJoinDependencies.call(this),
  block: (join: any) => void,
): void {
  for (const joinDependency of joinDependencies) {
    joinDependency.each(block);
  }
}

/** @internal */
export function buildJoinDependencies<R extends QueryMethodsHost>(this: R): JoinDependency[] {
  let joins = union(this.joinsValues as AssociationSpec[], this.leftOuterJoinsValues);
  if (this.eagerLoadValues.length > 0) joins = union(joins, this.eagerLoadValues);
  if (this.includesValues.length > 0) joins = union(joins, this.includesValues);

  const joinDependencies: JoinDependency[] = [];
  joinDependencies.unshift(
    constructJoinDependency.call(
      this,
      selectNamedJoins.call(this, joins, joinDependencies) as AssociationSpec[],
      null,
    ),
  );
  return joinDependencies;
}

/** @internal */
export function buildArel(this: QueryMethodsHost, aliases?: AliasTracker): any {
  const table: any = this.table;
  const arel = new SelectManager(table);

  buildJoins.call(this, arel.joinSources(), aliases);

  const whereClause = whereUnlessNone(this._pendingNone, this.whereClause);
  if (!whereClause.isEmpty()) arel.where(whereClause.ast);
  if (!this.havingClause.isEmpty()) arel.having(this.havingClause.ast);

  if (this.limitValue !== null) arel.take(buildCastValue("LIMIT", this.limitValue));
  if (this.offsetValue !== null) arel.skip(buildCastValue("OFFSET", toI(this.offsetValue)));

  if (this.groupValues.length > 0)
    arel.group(...(arelColumns.call(this, this.groupValues) as (ArelNode | string)[]));

  buildOrder.call(this, arel);
  buildWith.call(this, arel);
  buildSelect.call(this, arel);

  if (this.optimizerHintsValues.length > 0) arel.optimizerHints?.(...this.optimizerHintsValues);
  if (this.annotateValues.length > 0) arel.comment(...this.annotateValues);
  arel.distinct(this.distinctValue);

  if (!this.fromClause.isEmpty()) arel.from(buildFrom.call(this));

  if (this.lockValue != null && this.lockValue !== false) arel.lock(this.lockValue);

  return arel;
}

/** @internal */
export function selectNamedJoins(
  this: QueryMethodsHost,
  joinNames: unknown[],
  stashedJoins: unknown[] | null = null,
  block?: (join: unknown) => void,
): unknown[] {
  const [cteJoins, associations] = partition(
    joinNames,
    (joinName) =>
      isRubySymbol(joinName) &&
      any(this.withValues, (cte) => joinName in cte || symbolToName(joinName) in cte),
  ) as [string[], unknown[]];

  for (const cteName of cteJoins) {
    block?.(new CTEJoin(cteName));
  }

  return selectAssociationList.call(this, associations, stashedJoins, block);
}

/** @internal */
export function selectAssociationList(
  this: QueryMethodsHost,
  associations: unknown[],
  stashedJoins: unknown[] | null = null,
  block?: (join: unknown) => void,
): AssociationSpec[] {
  const result: AssociationSpec[] = [];
  for (const association of associations) {
    if (Array.isArray(association) || isPlainObject(association) || isRubySymbol(association)) {
      result.push(association as AssociationSpec);
    } else if (association instanceof ActiveRecord.Associations.JoinDependency) {
      stashedJoins?.push(association);
    } else {
      block?.(association);
    }
  }
  return result;
}

/** @internal */
export function buildJoinBuckets(
  this: QueryMethodsHost,
): [Hash<string, unknown[]>, typeof Nodes.InnerJoin | typeof Nodes.OuterJoin] {
  const buckets = new Hash<string, unknown[]>((h, k) => {
    const v: unknown[] = [];
    h.set(k, v);
    return v;
  });

  let stashedLeftJoins: JoinDependency[] | undefined;
  if (this.leftOuterJoinsValues.length > 0) {
    stashedLeftJoins = [];
    const leftJoins = selectNamedJoins.call(
      this,
      this.leftOuterJoinsValues,
      stashedLeftJoins,
      (leftJoin) => {
        if (leftJoin instanceof CTEJoin) {
          buckets
            .get("join_node")!
            .push(buildWithJoinNode.call(this, leftJoin.name, Nodes.OuterJoin));
        } else {
          throw new ArgumentError("only Hash, Symbol and Array are allowed");
        }
      },
    );

    if (this.joinsValues.length === 0) {
      buckets.set("named_join", leftJoins);
      buckets.set("stashed_join", stashedLeftJoins);
      return [buckets, Nodes.OuterJoin];
    } else {
      stashedLeftJoins.unshift(
        constructJoinDependency.call(this, leftJoins as AssociationSpec[], Nodes.OuterJoin),
      );
    }
  }

  const joins = [...this.joinsValues];
  let stashedEagerLoad: JoinDependency | undefined;
  if (joins[joins.length - 1] instanceof ActiveRecord.Associations.JoinDependency) {
    if ((joins[joins.length - 1] as JoinDependency).baseKlass === this.model) {
      stashedEagerLoad = joins.pop() as JoinDependency;
    }
  }

  eachWithIndex(joins, (join, i) => {
    if (typeof join === "string" && !join.startsWith(":")) {
      joins[i] = new Nodes.StringJoin(Arel.sql(join.trim()));
    }
  });

  while (joins[0] instanceof Nodes.Join) {
    const joinNode = joins.shift() as Nodes.Join;
    if (!(joinNode instanceof Nodes.LeadingJoin) && (stashedEagerLoad || stashedLeftJoins)) {
      buckets.get("join_node")!.push(joinNode);
    } else {
      buckets.get("leading_join")!.push(joinNode);
    }
  }

  buckets.set(
    "named_join",
    selectNamedJoins.call(this, joins, buckets.get("stashed_join")!, (join) => {
      if (join instanceof Nodes.Join) {
        buckets.get("join_node")!.push(join);
      } else if (join instanceof CTEJoin) {
        buckets.get("join_node")!.push(buildWithJoinNode.call(this, join.name));
      } else {
        throw new RuntimeError(`unknown class: ${rbObjClassname(join)}`);
      }
    }),
  );

  if (stashedLeftJoins) buckets.get("stashed_join")!.push(...stashedLeftJoins);
  if (stashedEagerLoad) buckets.get("stashed_join")!.push(stashedEagerLoad);

  return [buckets, Nodes.InnerJoin];
}

/** @internal */
export function buildJoins(
  this: QueryMethodsHost,
  joinSources: any[],
  aliases?: AliasTracker,
): any[] {
  if (this.joinsValues.length === 0 && this.leftOuterJoinsValues.length === 0) return joinSources;

  const [buckets, joinType] = buildJoinBuckets.call(this);

  const namedJoins = buckets.get("named_join")! as AssociationSpec[];
  const stashedJoins = buckets.get("stashed_join")! as JoinDependency[];
  const leadingJoins = buckets.get("leading_join")! as Nodes.Join[];
  const joinNodes = buckets.get("join_node")! as Nodes.Join[];

  if (leadingJoins.length > 0) joinSources.push(...leadingJoins);

  if (!(namedJoins.length === 0 && stashedJoins.length === 0)) {
    const aliasTracker = this.aliasTracker([...leadingJoins, ...joinNodes], aliases?.aliases);
    const joinDependency = constructJoinDependency.call(this, namedJoins, joinType);
    joinSources.push(
      ...joinDependency.joinConstraints(stashedJoins, aliasTracker, this.referencesValues),
    );
  }

  if (joinNodes.length > 0) joinSources.push(...joinNodes);
  return joinSources;
}

/** @internal */
export function buildWith<R extends QueryMethodsHost>(
  this: R,
  arel: SelectManager,
): SelectManager | undefined {
  if (this.withValues.length === 0) return;

  const withStatements = this.withValues.map((withValue) =>
    buildWithValueFromHash.call(this, withValue),
  );

  return this._withIsRecursive
    ? arel.with(":recursive", withStatements)
    : arel.with(withStatements);
}

/** @internal */
export function buildWithJoinNode(
  this: QueryMethodsHost,
  name: string,
  kind: typeof Nodes.InnerJoin | typeof Nodes.OuterJoin = Nodes.InnerJoin,
): unknown {
  const withTable = new ArelTable(name);

  return (
    this.table
      .join(withTable, kind)
      .on(
        withTable
          .get(foreignKey(String(this.model.modelName)))
          .eq(this.table.get(this.model.primaryKey as string)),
      )
      .joinSources()[0] ?? null
  );
}
