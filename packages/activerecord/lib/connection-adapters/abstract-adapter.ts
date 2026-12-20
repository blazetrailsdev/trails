import type { NativeDatabaseTypes } from "./abstract/native-database-types.js";
import type { SqlTypeMetadata } from "./sql-type-metadata.js";
import type { DatabaseConfig } from "../database-configurations/database-config.js";
import { LocalJumpError } from "@blazetrails/ruby-compat/local-jump-error";
import { rbInspect, rbModName, rbObjId, rtest } from "@blazetrails/ruby-compat/object";
import { rbRegSUnion, rbRegToS } from "@blazetrails/ruby-compat/regexp";
import { sprintf } from "@blazetrails/ruby-compat/kernel-format";
import type { ExplainOption } from "./abstract/database-statements.js";
import type { SchemaDumper } from "./abstract/schema-dumper.js";
import type { InsertBuilder } from "../insert-all.js";
import type * as Arel from "@blazetrails/arel";
import { type Nodes, type ArelNode, Visitors, Collectors } from "@blazetrails/arel";
import {
  ReadOnlyError,
  ActiveRecordError,
  StatementInvalid,
  ConnectionNotEstablished,
  ConnectionNotDefined,
  ConnectionFailed,
  NoDatabaseError,
  TransactionRollbackError,
  Deadlocked,
  LockWaitTimeout,
  NotImplementedError,
} from "../errors.js";
import {
  ActiveSupport,
  IsolatedExecutionState,
  kernelArray,
  presence,
  Monitor,
  Notifications,
  NullLock,
  ThreadMonitor,
} from "@blazetrails/activesupport";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Fiber } from "@blazetrails/ruby-compat/fiber";
import { File } from "@blazetrails/ruby-compat/file";
import { Process } from "@blazetrails/ruby-compat/process";
import { RbConfig } from "@blazetrails/ruby-compat/rb-config";
import { abort, env, exec } from "@blazetrails/ruby-compat/process-adapter";
import { block, fetch } from "@blazetrails/ruby-compat/hash";
import { clamp, cmp } from "@blazetrails/ruby-compat/comparable";
import { Concurrent } from "@blazetrails/ruby-compat/concurrent/map";
import { Exception, excSetupMessage } from "@blazetrails/ruby-compat/exception";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { isEmpty } from "@blazetrails/ruby-compat/ruby-empty";
import { isMatch } from "@blazetrails/ruby-compat/string/sub";
import {
  isNil,
  rbDeclareIvar,
  rbDefineInspectCustom,
  rbObjAsString as toS,
} from "@blazetrails/ruby-compat/object";
import { rbEnsure } from "@blazetrails/ruby-compat/ensure";
import { toF, toI } from "@blazetrails/ruby-compat/numeric";
import { kernelRand } from "@blazetrails/ruby-compat/kernel-rand";
import { Range } from "@blazetrails/ruby-compat/range";
import { Thread } from "@blazetrails/ruby-compat/thread";
import type { EventPayload } from "@blazetrails/activesupport";
import { ACTIVE_RECORD_INSTRUMENTER } from "../future-result.js";

/** @internal */
type AdapterInstrumenter = {
  instrument<T>(
    name: string,
    payload: EventPayload,
    block: (payload: EventPayload) => Promise<T>,
  ): Promise<T>;
};
import { ActiveRecord, ConnectionAdapters } from "../namespaces.js";
import { Result, type ColumnTypes } from "../result.js";
import { BoundSchemaReflection } from "./schema-cache.js";
import { NullPool, removeConnectionFromThreadCache } from "./abstract/connection-pool.js";
import type { ConnectionPool } from "./abstract/connection-pool.js";
import type { ConnectionDescriptor } from "./abstract/connection-handler.js";
import { type Transaction, type NullTransaction } from "./abstract/transaction.js";
import {
  Store,
  checkVersion as checkVersionMixin,
  type QueryCacheHost,
  QueryCache as QueryCacheMixin,
} from "./abstract/query-cache.js";
import {
  DatabaseStatements,
  type DatabaseStatementsHost,
  transaction as dbStatementsTransaction,
} from "./abstract/database-statements.js";
import {
  quote as abstractQuote,
  typeCast as abstractTypeCast,
  typeCastedBinds as abstractTypeCastedBinds,
  quoteString as abstractQuoteString,
  ClassMethods as QuotingClassMethods,
  quoteColumnName as abstractQuoteColumnName,
  quoteDefaultExpression as abstractQuoteDefaultExpression,
  quotedTrue as abstractQuotedTrue,
  quotedFalse as abstractQuotedFalse,
  unquotedTrue as abstractUnquotedTrue,
  unquotedFalse as abstractUnquotedFalse,
  quotedBinary as abstractQuotedBinary,
  quotedDate as abstractQuotedDate,
  quotedTime as abstractQuotedTime,
  castBoundValue as abstractCastBoundValue,
  sanitizeAsSqlComment as abstractSanitizeAsSqlComment,
  lookupCastType as abstractLookupCastType,
  Quoting as QuotingMixin,
} from "./abstract/quoting.js";
import type { Quoting, QuotedTimeValue } from "./abstract/quoting.js";
import {
  Callbacks,
  extend,
  include,
  type Extended,
  type Included,
} from "@blazetrails/activesupport";
import {
  SchemaStatements,
  type CommentOrChanges,
  type JoinTableOptions,
} from "./abstract/schema-statements.js";
import { Savepoints as SavepointsMixin } from "./abstract/savepoints.js";
import {
  maxIdentifierLength,
  tableNameLength,
  tableAliasLength,
  indexNameLength,
  bindParamsLength,
} from "./abstract/database-limits.js";
import type {
  AlterTable,
  TableDefinition,
  TableDefinitionOf,
  TableOf,
  Table,
  ForeignKeyDefinition,
  IndexDefinition,
  CreateIndexDefinition,
  AddForeignKeyOptions,
  ForeignKeyLookupOptions,
  RemoveForeignKeyOptions,
  AddIndexOptions,
  ColumnType,
  ColumnOptions,
  IdHashOptions,
  AddReferenceOptions,
  RemoveReferenceOptions,
  CheckConstraintDefinition,
} from "./abstract/schema-definitions.js";
import type { SchemaCreation } from "./abstract/schema-creation.js";
import type { StatementPool } from "./statement-pool.js";
import type { Column } from "./column.js";
import { TypeMap } from "../type/type-map.js";
import type { HashLookupTypeMap } from "../type/hash-lookup-type-map.js";
import {
  StringType,
  IntegerType,
  FloatType,
  BooleanType,
  BinaryType,
  DecimalType,
  ArgumentError,
  type ValueType,
  type BinaryData,
} from "@blazetrails/activemodel";
import { Text as TextType } from "../type/text.js";
import { Date as DateType } from "../type/date.js";
import { Time as TimeType } from "../type/time.js";
import { DateTime as DateTimeType } from "../type/date-time.js";
import { Json as JsonType } from "../type/json.js";
import { DecimalWithoutScale } from "../type/decimal-without-scale.js";
import {
  asyncQueryExecutor,
  defaultTimezone,
  disablePreparedStatements,
} from "../active-record.js";
import { dbWarningsIgnore } from "../active-record.js";

export type AdapterName = "sqlite3" | "postgresql" | "mysql2";

export type RawConnectionOf<A> = A extends { _rawConnection: infer R } ? R : unknown;

export class Version {
  private _version: number[];

  readonly fullVersionString: string | null;

  constructor(versionString: string, fullVersionString: string | null = null) {
    this._version = versionString.split(".").map((part) => parseInt(part, 10) || 0);
    this.fullVersionString = fullVersionString;
  }

  compare(versionString: string): number {
    return cmp(
      this._version,
      versionString.split(".").map((part) => toI(part)),
    ) as number;
  }

  toString(): string {
    return this._version.join(".");
  }
}

export interface AbstractAdapter<RawResult = unknown>
  extends
    Included<typeof Callbacks>,
    Required<Pick<DatabaseStatementsHost, "_transactionManager" | "transactionManager">>,
    Pick<QueryCacheHost, "_queryCache"> {
  /** @internal */
  _runCheckoutCallbacks(block?: () => unknown): unknown;
  /** @internal */
  _runCheckinCallbacks(block?: () => unknown): unknown;
  queryCache: Store | null;
  readonly queryCacheEnabled: boolean | undefined;
  cache<T>(fn: () => T | Promise<T>): T | Promise<T>;
  enableQueryCacheBang(): void;
  uncached<T>(fn: () => T | Promise<T>, options?: { dirties?: boolean }): T | Promise<T>;
  disableQueryCacheBang(): void;
  /** @internal */
  unsetQueryCacheBang(): void;
  clearQueryCache(): void;
  columnsForDistinct(columns: string | string[], orders: string[]): string | string[];
  createTable(
    tableName: string,
    options?:
      | {
          id?: false | ColumnType | IdHashOptions;
          primaryKey?: string | string[] | false;
          force?: boolean | "cascade";
          ifNotExists?: boolean;
          default?: unknown;
          options?: string;
          comment?: string;
          charset?: string;
          collation?: string;
          temporary?: boolean;
          as?: string | { toSql(): string };
          autoIncrement?: boolean;
          limit?: number;
          precision?: number;
        }
      | ((t: TableDefinitionOf<this>) => void | Promise<void>),
    fn?: (t: TableDefinitionOf<this>) => void | Promise<void>,
  ): Promise<unknown>;
  dropTable(
    ...args:
      | string[]
      | [...string[], { ifExists?: boolean; force?: boolean | "cascade" } | undefined]
      | [...string[], ((t: TableDefinition) => void) | undefined]
      | [
          ...string[],
          { ifExists?: boolean; force?: boolean | "cascade" } | undefined,
          ((t: TableDefinition) => void) | undefined,
        ]
  ): Promise<unknown>;
  renameTable(tableName: string, newName: string, options?: Record<string, unknown>): Promise<void>;
  /** @internal */
  fetchTypeMetadata(
    sqlType: string | null,
    ..._rest: unknown[]
  ): SqlTypeMetadata | Promise<SqlTypeMetadata>;
  addColumn(
    tableName: string,
    columnName: string,
    type: ColumnType,
    options?: ColumnOptions & { ifNotExists?: boolean },
  ): Promise<unknown>;
  renameColumn(tableName: string, columnName: string, newColumnName: string): Promise<void>;
  /** @internal */
  renameColumnSql(tableName: string, columnName: string, newColumnName: string): string;
  changeColumn(
    tableName: string,
    columnName: string,
    type: ColumnType,
    options?: ColumnOptions,
  ): Promise<void>;
  changeColumnDefault(
    tableName: string,
    columnName: string,
    defaultOrChanges: unknown,
  ): Promise<void>;
  changeColumnNull(
    tableName: string,
    columnName: string,
    null_: boolean,
    default_?: unknown,
  ): Promise<void>;
  addColumns(
    tableName: string,
    ...args: [...string[], { type: ColumnType } & ColumnOptions]
  ): Promise<void>;
  removeColumn(
    tableName: string,
    columnName: string,
    type?: ColumnType,
    options?: { ifExists?: boolean },
  ): Promise<void>;
  removeColumns(tableName: string, ...columns: string[]): Promise<void>;
  addIndex(
    tableName: string,
    columnName: string | string[],
    options?: AddIndexOptions,
  ): Promise<unknown>;
  addIndexOptions(
    tableName: string,
    columnName: string | string[],
    options?: {
      name?: string;
      ifNotExists?: boolean;
      internal?: boolean;
      unique?: boolean;
      where?: string;
      using?: string;
      type?: string;
      algorithm?: string;
      [key: string]: unknown;
    },
  ): Promise<[IndexDefinition, string | undefined, boolean]>;
  /** @internal */
  addColumnForAlter(
    tableName: string,
    columnName: string,
    type: ColumnType,
    options?: ColumnOptions,
  ): Promise<string | [string, () => Promise<void>]>;
  /** @internal */
  changeColumnDefaultForAlter(
    tableName: string,
    columnName: string,
    defaultOrChanges: unknown,
  ): Promise<string>;
  /**
   * drift-ok: concrete adapters may return `undefined` (MySQL short-circuits
   * `ifNotExists` when the index already exists), so the declared return type
   * widens the SchemaStatements base, which always returns a definition.
   * @internal
   */
  buildCreateIndexDefinition(
    tableName: string,
    columnName: string | string[],
    options?: {
      name?: string;
      unique?: boolean;
      where?: string;
      using?: string;
      type?: string;
      algorithm?: string;
      ifNotExists?: boolean;
      [key: string]: unknown;
    },
  ): Promise<CreateIndexDefinition | undefined>;
  /** @internal */
  indexAlgorithm(algorithm?: string): string | undefined;
  /** @internal */
  quotedColumnsForIndex(columnNames: string[], options?: Record<string, unknown>): Promise<string>;
  /** @internal */
  optionsForIndexColumns<T extends string | number>(
    options: T | Record<string, T> | undefined,
  ): (col: string) => T | undefined;
  /** @internal */
  addOptionsForIndexColumns(
    quotedColumns: Map<string, string>,
    options?: {
      order?: string | Record<string, string>;
      opclass?: string | Record<string, string>;
      length?: number | Record<string, number>;
    },
  ): Promise<Map<string, string>>;
  removeIndex(
    tableName: string,
    columnName?:
      | string
      | string[]
      | { column?: string | string[]; name?: string; ifExists?: boolean }
      | null,
    options?: { column?: string | string[]; name?: string; ifExists?: boolean },
  ): Promise<unknown>;
  renameIndex(tableName: string, oldName: string, newName: string): Promise<void>;
  enableIndex(tableName: string, indexName: string): Promise<unknown>;
  disableIndex(tableName: string, indexName: string): Promise<unknown>;
  indexName(
    tableName: string,
    options:
      | { column?: string | string[]; name?: string; _usesLegacyIndexName?: boolean }
      | string
      | string[],
  ): string;
  /** @internal */
  generateIndexName(tableName: string, column: string | string[]): string;
  /** @internal */
  indexNameOptions(columnNames: string | string[]): { column: string | string[] };
  indexExists(
    tableName: string,
    columnName: string | string[] | null | undefined,
    options?: {
      column?: string | string[];
      name?: string;
      unique?: boolean;
      valid?: boolean;
      include?: string | string[];
      nullsNotDistinct?: boolean;
      [key: string]: unknown;
    },
  ): Promise<boolean>;
  indexNameExists(
    tableName: string,
    indexName: string,
  ): Promise<IndexDefinition | boolean | undefined>;
  maxIdentifierLength(): number;
  tableNameLength(): number;
  tableAliasLength(): number;
  indexNameLength(): number;
  /** @internal */
  bindParamsLength(): number;
  /** @internal */
  indexNameForRemove(
    tableName: string,
    columnName: string | string[] | null | undefined,
    options: { name?: string | null; column?: string | string[] },
  ): Promise<string>;
  /** @internal */
  extractForeignKeyAction(specifier: string): "cascade" | "nullify" | "restrict" | undefined;
  tableExists(tableName: string): Promise<boolean | null>;
  typeToSql(type: ColumnType, options?: ColumnOptions): string;
  internalStringOptionsForPrimaryKey(): Record<string, unknown> | Promise<Record<string, unknown>>;
  columnExists(
    tableName: string,
    columnName: string,
    type?: string | null,
    options?: {
      limit?: unknown;
      precision?: unknown;
      scale?: unknown;
      default?: unknown;
      null?: unknown;
      collation?: unknown;
      comment?: unknown;
    },
  ): Promise<boolean>;
  tables(): Promise<string[]>;
  views(): Promise<string[]>;
  viewExists(viewName: string): Promise<boolean | null>;
  /** @internal */
  dataSourceSql(name?: string | null, options?: { type?: string }): string;
  columns(tableName: string): Promise<Column[]>;
  primaryKey(tableName: string): Promise<string | string[] | null>;
  tableOptions(tableName: string): Promise<Record<string, unknown> | null>;
  tableComment(tableName: string): Promise<string | null>;
  indexes(tableName: string): Promise<IndexDefinition[]>;
  foreignKeys(tableName: string): Promise<ForeignKeyDefinition[]>;
  foreignKeyColumnFor(tableName: string, columnName?: string): string;
  createSchemaDumper(options: Record<string, unknown>): Promise<SchemaDumper>;
  foreignKeyExists(
    fromTable: string,
    toTable?: string | null,
    options?: ForeignKeyLookupOptions,
  ): Promise<boolean>;
  addForeignKey(fromTable: string, toTable: string, options?: AddForeignKeyOptions): Promise<void>;
  /** @internal */
  foreignKeyForBang(
    fromTable: string,
    options: ForeignKeyLookupOptions,
  ): Promise<ForeignKeyDefinition>;
  /** @internal */
  foreignKeyOptions(
    fromTable: string,
    toTable: string,
    options?: Record<string, unknown>,
  ): Record<string, unknown>;
  useForeignKeys(): boolean;
  removeForeignKey(
    fromTable: string,
    toTable?: string | null,
    options?: RemoveForeignKeyOptions,
  ): Promise<void>;
  addReference(tableName: string, refName: string, options?: AddReferenceOptions): Promise<void>;
  addBelongsTo(tableName: string, refName: string, options?: AddReferenceOptions): Promise<void>;
  removeReference(
    tableName: string,
    refName: string,
    { foreignKey, polymorphic, ...options }?: RemoveReferenceOptions,
  ): Promise<void>;
  removeBelongsTo(
    tableName: string,
    refName: string,
    options?: RemoveReferenceOptions,
  ): Promise<void>;
  addTimestamps(tableName: string, options?: ColumnOptions): Promise<void>;
  removeTimestamps(tableName: string, _options?: ColumnOptions): Promise<void>;
  addCheckConstraint(
    tableName: string,
    expression: string,
    options?: { name?: string; validate?: boolean; ifNotExists?: boolean; [key: string]: unknown },
  ): Promise<void>;
  checkConstraints(tableName: string): Promise<CheckConstraintDefinition[]>;
  /** @internal */
  checkConstraintOptions(
    tableName: string,
    expression: string,
    options?: Record<string, unknown>,
  ): Record<string, unknown>;
  checkConstraintExists(
    tableName: string,
    options?: { name?: string; expression?: string | null; validate?: boolean },
  ): Promise<boolean>;
  /** @internal */
  checkConstraintForBang(
    tableName: string,
    { expression, ...options }: { name?: string; expression?: string | null; validate?: boolean },
  ): Promise<CheckConstraintDefinition>;
  removeCheckConstraint(
    tableName: string,
    expression?: string | null,
    options?: { name?: string; expression?: string; validate?: boolean; ifExists?: boolean },
  ): Promise<void>;
  removeConstraint(tableName: string, constraintName: string | undefined): Promise<void>;
  /** @internal */
  validColumnDefinitionOptions(): string[];
  updateTableDefinition(tableName: string, base?: unknown): Table;
  assumeMigratedUptoVersion(version: number | string): Promise<void>;
  createJoinTable(
    table1: string,
    table2: string,
    options?: JoinTableOptions | ((t: TableDefinitionOf<this>) => void),
    fn?: (t: TableDefinitionOf<this>) => void,
  ): Promise<void>;
  dropJoinTable(
    table1: string,
    table2: string,
    kwargs?: {
      tableName?: string;
      ifExists?: boolean;
      force?: boolean | "cascade";
      columnOptions?: Record<string, unknown>;
    },
  ): Promise<void>;
  /**
   * drift-ok: the mixin defaults `options`, and an interface cannot spell an
   * optional parameter before the required block.
   */
  changeTable(
    tableName: string,
    options: { bulk?: boolean } | undefined,
    block: (t: TableOf<this>) => void | Promise<void>,
    base?: unknown,
  ): Promise<void>;
  /** @internal */
  renameTableIndexes(
    tableName: string,
    newName: string,
    options?: Record<string, unknown>,
  ): Promise<void>;
  /** @internal */
  renameColumnIndexes(tableName: string, columnName: string, newColumnName: string): Promise<void>;
  /** @internal */
  stripTableNamePrefixAndSuffix(tableName: string): string;
  /** @internal */
  validateIndexLengthBang(tableName: string, newName: string, internal?: boolean): void;
  /** @internal */
  validateTableLengthBang(tableName: string): void;
  /** @internal */
  validateChangeColumnNullArgumentBang(value: unknown): void;
  /** @internal */
  extractNewDefaultValue(defaultOrChanges: unknown): unknown;
  /** @internal */
  extractNewCommentValue(defaultOrChanges: CommentOrChanges): string | null;
  tableAliasFor(tableName: string): string;
  tableAliasLength(): number;
  typeToSql(type: ColumnType, options?: ColumnOptions): string;
  dataSources(): Promise<string[]>;
  dataSourceExists(name: string): Promise<boolean | null>;
  resetTransaction(): void;
  resetTransaction(
    options: { restore?: boolean },
    callback: () => Promise<unknown>,
  ): Promise<unknown>;
  toSql(arel: unknown, binds?: unknown[]): string;
  /** @internal */
  toSqlAndBinds(arel: unknown, binds?: unknown[]): [string, unknown[]];
  selectAll(
    arel: string | unknown,
    name?: string | null,
    binds?: unknown[],
    opts?: { allowRetry?: boolean; preparable?: boolean | null; async?: boolean },
  ): Promise<Result>;
  selectOne(
    arel: unknown,
    name?: string | null,
    binds?: unknown[],
    opts?: { async?: boolean },
  ): Promise<Record<string, unknown> | undefined>;
  selectValue(
    arel: unknown,
    name?: string | null,
    binds?: unknown[],
    opts?: { async?: boolean },
  ): Promise<unknown>;
  selectValues(arel: unknown, name?: string | null, binds?: unknown[]): Promise<unknown[]>;
  selectRows(
    arel: unknown,
    name?: string | null,
    binds?: unknown[],
    opts?: { async?: boolean },
  ): Promise<unknown[][]>;
  queryValue(
    sql: string,
    name?: string | null,
    options?: { allowRetry?: boolean; materializeTransactions?: boolean },
  ): Promise<unknown>;
  queryValues(
    sql: string,
    name?: string | null,
    options?: { allowRetry?: boolean; materializeTransactions?: boolean },
  ): Promise<unknown[]>;
  query(
    sql: string,
    name?: string | null,
    options?: { allowRetry?: boolean; materializeTransactions?: boolean },
  ): Promise<unknown[][]>;
  execQuery(
    sql: string,
    name?: string | null,
    binds?: unknown[],
    options?: { prepare?: boolean },
  ): Promise<Result>;
  execInsertAll(sql: string, name: string): Promise<Result>;
  execInsert(
    sql: string,
    name?: string | null,
    binds?: unknown[],
    pk?: string | false | null,
    sequenceName?: string | null,
    returning?: string[] | null,
  ): Promise<Result>;
  rollbackDbTransaction(): Promise<void>;
  execDelete(sql: string, name?: string | null, binds?: unknown[]): Promise<number>;
  execUpdate(sql: string, name?: string | null, binds?: unknown[]): Promise<number>;
  isWriteQuery(sql: string | null): boolean;
  insertFixturesSet(
    fixtureSet: Record<string, Record<string, unknown>[]>,
    tablesToDelete?: string[],
  ): Promise<void>;
  emptyInsertStatementValue(pk?: string | null): string;
  defaultInsertValue(column: unknown): unknown;
  highPrecisionCurrentTimestamp(): Nodes.SqlLiteral;
  cacheableQuery(
    klass: {
      query(sql: string, options: { retryable: boolean }): unknown;
      partialQuery(parts: unknown, options: { retryable: boolean }): unknown;
      partialQueryCollector(): unknown;
    },
    arel: unknown,
  ): [unknown, unknown[]];
  insert(
    arel: unknown,
    name?: string | null,
    pk?: string | null,
    idValue?: unknown,
    sequenceName?: string | null,
    binds?: unknown[],
    opts?: { returning?: string[] | null },
  ): Promise<unknown>;
  create(
    arel: unknown,
    name?: string | null,
    pk?: string | null,
    idValue?: unknown,
    sequenceName?: string | null,
    binds?: unknown[],
    opts?: { returning?: string[] | null },
  ): Promise<unknown>;
  update(arel: unknown, name?: string | null, binds?: unknown[]): Promise<number>;
  delete(arel: unknown, name?: string | null, binds?: unknown[]): Promise<number>;
  truncate(tableName: string, name?: string | null): Promise<unknown>;
  truncateTables(...tableNames: string[]): Promise<void>;
  /** @internal */
  returningColumnValues?(result: Result): unknown[] | null;
  /** @internal */
  buildTruncateStatement(tableName: string): string;
  /** @internal */
  sqlForInsert(
    sql: string,
    pk: string | string[] | false | null | undefined,
    binds: unknown[],
    returning: string[] | null | undefined,
  ): [string, unknown[]];
  /** @internal */
  rawExecute(
    sql: string,
    name?: string | null,
    binds?: unknown[],
    prepare?: boolean,
    async?: boolean,
    allowRetry?: boolean,
    materializeTransactions?: boolean,
    batch?: boolean,
  ): Promise<unknown>;
  /** @internal */
  internalExecute(
    sql: string,
    name?: string,
    binds?: unknown[],
    opts?: {
      prepare?: boolean;
      async?: boolean;
      allowRetry?: boolean;
      materializeTransactions?: boolean;
    },
    block?: (result: unknown) => unknown,
  ): Promise<unknown>;
  /** @internal */
  internalExecQuery(
    sql: string,
    name?: string | null,
    binds?: unknown[],
    options?: {
      prepare?: boolean;
      async?: boolean;
      allowRetry?: boolean;
      materializeTransactions?: boolean;
    },
  ): Promise<Result>;
  /** @internal */
  castResult(rawResult: unknown): Result;
  /** @internal */
  executeBatch(
    statements: string[],
    name?: string | null,
    kwargs?: { allowRetry?: boolean; materializeTransactions?: boolean },
  ): Promise<void>;
  /** @internal */
  preprocessQuery(sql: string): string;

  execute(
    sql: string | null,
    name?: string | null,
    kwargs?: { allowRetry?: boolean },
  ): Promise<RawResult>;
  withinNewTransaction<T>(
    options: { isolation?: string | null; joinable?: boolean },
    block: (tx?: unknown) => Promise<T> | T,
  ): Promise<T>;
  openTransactions(): number;
  currentTransaction(): Transaction | NullTransaction;
  beginTransaction(options?: {
    isolation?: string | null;
    joinable?: boolean;
    _lazy?: boolean;
  }): Promise<void>;
  commitTransaction(): Promise<void>;
  rollbackTransaction(transaction?: Transaction): Promise<void>;
  materializeTransactions(): Promise<void>;
  disableLazyTransactionsBang(): Promise<void>;
  enableLazyTransactionsBang(): void;
  dirtyCurrentTransaction(): void;
  isTransactionOpen(): boolean;
  createSavepoint(name: string): Promise<void>;
  releaseSavepoint(name: string): Promise<void>;
  rollbackToSavepoint(name: string): Promise<void>;
  currentSavepointName(): string | null;
  changeTableComment?(tableName: string, commentOrChanges: CommentOrChanges): Promise<void>;
  /** @internal */
  createAlterTable?(name: string): AlterTable;

  explain(arel: unknown, binds?: unknown[], options?: ExplainOption[]): Promise<string>;

  /** @internal */
  dumpSchemaVersions?(): Promise<string | null>;

  /** @internal */
  createTableDefinition?(name: string, options?: Record<string, unknown>): TableDefinition;

  readonly schemaCreation?: SchemaCreation;
}

function isPlainConfigHash(value: unknown): value is Record<string, unknown> {
  if (value == null || typeof value !== "object") return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export class AbstractAdapter<RawResult = unknown> implements Quoting {
  static readonly ADAPTER_NAME: string = "Abstract";

  declare static defineCallbacks: Extended<typeof Callbacks.ClassMethods>["defineCallbacks"];
  declare static setCallback: Extended<typeof Callbacks.ClassMethods>["setCallback"];
  declare static resetCallbacks: Extended<typeof Callbacks.ClassMethods>["resetCallbacks"];
  declare static columnNameMatcher: Extended<typeof QuotingClassMethods>["columnNameMatcher"];
  declare static columnNameWithOrderMatcher: Extended<
    typeof QuotingClassMethods
  >["columnNameWithOrderMatcher"];
  declare static quoteColumnName: Extended<typeof QuotingClassMethods>["quoteColumnName"];
  declare static quoteTableName: Extended<typeof QuotingClassMethods>["quoteTableName"];

  static {
    include(this, Callbacks);
    extend(this, QuotingClassMethods);
    this.defineCallbacks("checkout", "checkin");
  }

  static readonly Version = Version;

  static readonly COMMENT_REGEX = /(?:--.*\n)|\/\*(?:[^*]|\*[^/])*\*\//;

  get visitor(): Visitors.ToSql {
    return this._visitor;
  }

  protected _visitor!: Visitors.ToSql;
  /** @internal */
  _rawConnection: unknown = null;
  private _owner: Thread | Fiber | null = null;
  pinned = false;
  private _allowPreconnect = false;
  private _connectedSince: number | null = null;
  private _poolJitter: number;
  private _preparedStatements: unknown = false;
  private _schemaCache: BoundSchemaReflection | null = null;
  private _idleSince = Process.clockGettime(Process.CLOCK_MONOTONIC);
  protected _lastActivity: number | null = null;
  protected _verified: boolean | null = false;
  protected _unconfiguredConnection: unknown = null;
  /** @internal */
  protected _connectionParameters: unknown = null;
  protected _rawConnectionDirty = false;
  protected _config: Record<string, unknown> = {};
  protected _defaultTimezone?: string;
  protected _advisoryLocksEnabled: unknown = true;
  pool: ConnectionPool | NullPool = new NullPool();
  logger: unknown = null;
  lock: ThreadMonitor | Monitor | NullLock = new Monitor();

  get owner(): Thread | Fiber | null {
    return this._owner;
  }

  /** @internal */
  _statements?: StatementPool | null;

  get allowPreconnect(): boolean {
    return this._allowPreconnect;
  }

  set allowPreconnect(value: boolean) {
    this._allowPreconnect = value;
  }

  isInUse(): Thread | Fiber | null {
    return this.owner;
  }

  static typeCastConfigToInteger(config: unknown): number | unknown {
    if (typeof config === "number") return config;
    if (typeof config === "string" && /^\d+$/.test(config)) return parseInt(config, 10);
    return config;
  }

  static typeCastConfigToBoolean(config: unknown): boolean | unknown {
    if (config === "false") return false;
    return config;
  }

  static validateDefaultTimezone(config: unknown): string | undefined {
    switch (config) {
      case null:
      case undefined:
        return undefined;
      case "utc":
      case "local":
        return config;
      default:
        throw new ArgumentError("default_timezone must be either 'utc' or 'local'");
    }
  }

  static buildReadQueryRegexp(...parts: string[]): RegExp {
    parts = parts.concat(AbstractAdapter.DEFAULT_READ_QUERY);
    const res = parts.map((part) => new RegExp(part, "i"));
    return new RegExp(
      `^(?:[(\\s]|${rbRegToS(AbstractAdapter.COMMENT_REGEX)})*${rbRegToS(rbRegSUnion(...res))}`,
    );
  }

  static findCmdAndExec(commands: string | string[], ...args: string[]): never {
    commands = kernelArray(commands);

    const dirsOnPath = toS(env["PATH"]).split(File.PATH_SEPARATOR);
    const ext = RbConfig.CONFIG["EXEEXT"];
    if (!isEmpty(ext)) {
      commands = commands.map((cmd) => `${cmd}${ext}`);
    }

    let fullPathCommand: string | null = null;
    const found = commands.find((cmd) =>
      dirsOnPath.find((path) => {
        fullPathCommand = File.join(path, cmd);
        let stat;
        try {
          stat = File.stat(fullPathCommand);
        } catch {
          return false;
        }
        return stat.isFile() && stat.isExecutable();
      }),
    );

    if (found != null) {
      exec(fullPathCommand!, ...args);
    } else {
      abort(
        `Couldn't find database client: ${commands.join(", ")}. Check your $PATH and try again.`,
      );
    }
  }

  static dbconsole(_config?: DatabaseConfig, _options: Record<string, unknown> = {}): unknown {
    // @nie disposition=keep-as-strategy-hook
    throw new NotImplementedError(
      `${rbModName(this)} should define \`dbconsole\` that accepts a db config and options to implement connecting to the db console`,
    );
  }

  /**
   * @inlinedFrom ActiveRecord::ConnectionAdapters::QueryCache#initialize rails/v8.1.4.1/activerecord/lib/active_record/connection_adapters/abstract/query_cache.rb:210-213
   * @inlinedFrom ActiveRecord::ConnectionAdapters::DatabaseStatements#initialize rails/v8.1.4.1/activerecord/lib/active_record/connection_adapters/abstract/database_statements.rb:6-9
   */
  constructor(
    configOrDeprecatedConnection: unknown,
    deprecatedLogger: unknown = null,
    deprecatedConnectionOptions: unknown = null,
    deprecatedConfig: unknown = null,
  ) {
    this.resetTransaction();
    this._queryCache = null;

    this._rawConnection = null;
    this._unconfiguredConnection = null;
    this._connectedSince = null;

    if (isPlainConfigHash(configOrDeprecatedConnection)) {
      this._config = { ...configOrDeprecatedConnection };
      this.logger = ActiveRecord.Base?.logger ?? null;

      if (
        rtest(deprecatedLogger) ||
        rtest(deprecatedConnectionOptions) ||
        rtest(deprecatedConfig)
      ) {
        throw new ArgumentError(
          "when initializing an Active Record adapter with a config hash, that should be the only argument",
        );
      }
    } else {
      this._unconfiguredConnection = configOrDeprecatedConnection ?? null;
      this._connectedSince = Process.clockGettime(Process.CLOCK_MONOTONIC);
      this.logger = rtest(deprecatedLogger)
        ? deprecatedLogger
        : (ActiveRecord.Base?.logger ?? null);
      if (rtest(deprecatedConfig)) {
        this._config = { ...((deprecatedConfig ?? {}) as Record<string, unknown>) };
        this._connectionParameters = deprecatedConnectionOptions;
      } else {
        this._config = { ...((deprecatedConnectionOptions ?? {}) as Record<string, unknown>) };
        this._connectionParameters = null;
      }
    }

    this.pool = new NullPool();
    this._allowPreconnect = false;
    this._visitor = this.arelVisitor();
    this._statements = this.buildStatementPool() as StatementPool | null;

    this.preparedStatements =
      !disablePreparedStatements() &&
      (this.constructor as typeof AbstractAdapter).typeCastConfigToBoolean(
        fetch(
          this._config,
          "preparedStatements",
          block(() => this.defaultPreparedStatements()),
        ),
      );

    this._advisoryLocksEnabled = (
      this.constructor as typeof AbstractAdapter
    ).typeCastConfigToBoolean(
      Object.hasOwn(this._config, "advisoryLocks") ? this._config.advisoryLocks : true,
    );

    this._defaultTimezone = (this.constructor as typeof AbstractAdapter).validateDefaultTimezone(
      this._config.defaultTimezone,
    );

    this._poolJitter = (kernelRand() as number) * this.maxJitter;
  }

  setLockThread(lockThread: unknown): void {
    this.lock =
      lockThread instanceof Thread
        ? new ThreadMonitor()
        : lockThread instanceof Fiber
          ? new Monitor()
          : NullLock;
  }

  ensureWritesAreAllowed(sql: string | null): void {
    if (this.isPreventingWrites()) {
      throw new ReadOnlyError("Write query attempted while in readonly mode: " + sql);
    }
  }

  static readonly MAX_JITTER = new Range(0.0, 1.0);

  get maxJitter(): number {
    return clamp.call(
      toF(this._config.poolJitter ?? 0.2) as never,
      AbstractAdapter.MAX_JITTER,
    ) as number;
  }

  isReplica(): boolean {
    return (this._config.replica as boolean | undefined) ?? false;
  }

  get connectionRetries(): number {
    return toI(this._config.connectionRetries ?? 1) as number;
  }

  get verifyTimeout(): number {
    return toI(this._config.verifyTimeout ?? 2) as number;
  }

  get retryDeadline(): number | null {
    const v = this._config.retryDeadline;
    return typeof v === "number" ? v : null;
  }

  get defaultTimezone(): string {
    return this._defaultTimezone ?? defaultTimezone();
  }

  isPreventingWrites(): boolean {
    if (this.isReplica()) return true;
    if (this.connectionDescriptor == null) return false;

    return this.connectionDescriptor.currentPreventingWrites();
  }

  get preparedStatements(): boolean {
    return (
      this._preparedStatements != null &&
      this._preparedStatements !== false &&
      !this.preparedStatementsDisabledCache.has(this)
    );
  }

  set preparedStatements(value: unknown) {
    this._preparedStatements = value;
  }

  get preparedStatementsDisabledCache(): Set<unknown> {
    return (
      IsolatedExecutionState.get<Set<unknown>>(
        "active_record_prepared_statements_disabled_cache",
      ) ??
      IsolatedExecutionState.set(
        "active_record_prepared_statements_disabled_cache",
        new Set<unknown>(),
      )
    );
  }

  isValidType(type: string | null | undefined): boolean {
    return (this.constructor as typeof AbstractAdapter).isValidType(type);
  }

  nativeDatabaseTypes(): NativeDatabaseTypes {
    return (this.constructor as typeof AbstractAdapter).nativeDatabaseTypes();
  }

  lease(): void {
    if (this.isInUse()) {
      let msg = "Cannot lease connection, ";
      if (this._owner === IsolatedExecutionState.context()) {
        msg += "it is already leased by the current thread.";
      } else {
        msg +=
          `it is already in use by a different thread: ${this._owner}. ` +
          `Current thread: ${IsolatedExecutionState.context()}.`;
      }
      throw new ActiveRecordError(msg);
    }

    this._owner = IsolatedExecutionState.context();
  }

  get connectionDescriptor(): ConnectionDescriptor | undefined {
    return this.pool.connectionDescriptor;
  }

  get role(): string {
    return this.pool.role;
  }

  get shard(): string | number {
    return this.pool.shard;
  }

  get schemaCache(): BoundSchemaReflection {
    return (
      this.pool.schemaCache ||
      (this._schemaCache ||= BoundSchemaReflection.forLoneConnection(
        this.pool.schemaReflection,
        this,
      ))
    );
  }

  poolJitter(duration: number): number {
    return duration * (1.0 - this._poolJitter);
  }

  expire(updateIdle = true): void {
    if (this.isInUse()) {
      if (this._owner !== IsolatedExecutionState.context()) {
        throw new ActiveRecordError(
          "Cannot expire connection, " +
            `it is owned by a different thread: ${this._owner}. ` +
            `Current thread: ${IsolatedExecutionState.context()}.`,
        );
      }

      const ran = this._runCheckinCallbacks(() => {
        if (updateIdle) this._idleSince = Process.clockGettime(Process.CLOCK_MONOTONIC);
        this._owner = null;
        this.enableLazyTransactionsBang();
        this.unsetQueryCacheBang();
      });
      if (ran instanceof Promise) {
        ran.catch((reason: Error) => {
          ActiveSupport.errorReporter.report(reason, { handled: true });
        });
        throw new RuntimeError("Async :checkin callback on a synchronous connection checkin");
      }
    } else {
      throw new ActiveRecordError("Cannot expire connection, it is not currently leased.");
    }
  }

  stealBang(): void {
    if (this.isInUse()) {
      if (this._owner !== IsolatedExecutionState.context()) {
        removeConnectionFromThreadCache(this.pool, this, this._owner);

        this._owner = IsolatedExecutionState.context();
      }
    } else {
      throw new ActiveRecordError("Cannot steal connection, it is not currently leased.");
    }
  }

  get secondsIdle(): number {
    if (this.isInUse()) return 0;
    return Process.clockGettime(Process.CLOCK_MONOTONIC) - this._idleSince;
  }

  get secondsSinceLastActivity(): number | null {
    if (!this._rawConnection || this._lastActivity == null) return null;
    return Process.clockGettime(Process.CLOCK_MONOTONIC) - this._lastActivity;
  }

  get connectionAge(): number | null {
    if (!this._rawConnection || this._connectedSince == null) return null;
    return Process.clockGettime(Process.CLOCK_MONOTONIC) - this._connectedSince;
  }

  forceRetirement(): void {
    if (this._connectedSince != null) this._connectedSince = -Infinity;
  }

  unpreparedStatement<T>(fn: () => Promise<T> | T): Promise<T> | T {
    let cache: Set<unknown> | undefined;
    return rbEnsure(
      () => {
        if (rtest(this._preparedStatements) && !this.preparedStatementsDisabledCache.has(this)) {
          cache = this.preparedStatementsDisabledCache.add(this);
        }
        return fn();
      },
      () => {
        cache?.delete(this);
      },
    );
  }

  get adapterName(): string {
    return (this.constructor as typeof AbstractAdapter).ADAPTER_NAME;
  }

  static async databaseExists(config: unknown): Promise<boolean> {
    const ctor = this as unknown as new (config: unknown) => AbstractAdapter;
    const adapter = new ctor(config);
    try {
      return await adapter.databaseExists();
    } finally {
      await adapter.disconnectBang();
    }
  }

  async databaseExists(): Promise<boolean> {
    try {
      await this.connectBang();
      return true;
    } catch (error) {
      if (error instanceof NoDatabaseError) return false;
      throw error;
    }
  }

  supportsDdlTransactions(): boolean {
    return false;
  }

  supportsBulkAlter(): boolean {
    return false;
  }

  supportsSavepoints(): boolean {
    return false;
  }

  isSavepointErrorsInvalidateTransactions(): boolean {
    return false;
  }

  async supportsRestartDbTransaction(): Promise<boolean> {
    return false;
  }

  supportsAdvisoryLocks(): boolean {
    return false;
  }

  isPrefetchPrimaryKey(_tableName?: string): boolean {
    return false;
  }

  async supportsPartitionedIndexes(): Promise<boolean> {
    return false;
  }

  async supportsIndexSortOrder(): Promise<boolean> {
    return false;
  }

  supportsPartialIndex(): boolean {
    return false;
  }

  async supportsIndexInclude(): Promise<boolean> {
    return false;
  }

  async supportsExpressionIndex(): Promise<boolean> {
    return false;
  }

  supportsExplain(): boolean {
    return false;
  }

  supportsTransactionIsolation(): boolean {
    return false;
  }

  supportsExtensions(): boolean {
    return false;
  }

  supportsIndexesInCreate(): boolean {
    return false;
  }

  supportsForeignKeys(): boolean {
    return false;
  }

  supportsValidateConstraints(): boolean {
    return false;
  }

  supportsDeferrableConstraints(): boolean {
    return false;
  }

  async supportsCheckConstraints(): Promise<boolean> {
    return false;
  }

  supportsExclusionConstraints(): boolean {
    return false;
  }

  supportsUniqueConstraints(): boolean {
    return false;
  }

  supportsViews(): boolean {
    return false;
  }

  supportsMaterializedViews(): boolean {
    return false;
  }

  supportsDatetimeWithPrecision(): boolean {
    return false;
  }

  async supportsJson(): Promise<boolean> {
    return false;
  }

  supportsComments(): boolean {
    return false;
  }

  supportsCommentsInCreate(): boolean {
    return false;
  }

  async supportsVirtualColumns(): Promise<boolean> {
    return false;
  }

  supportsForeignTables(): boolean {
    return false;
  }

  async supportsOptimizerHints(): Promise<boolean> {
    return false;
  }

  async supportsCommonTableExpressions(): Promise<boolean> {
    return false;
  }

  supportsLazyTransactions(): boolean {
    return false;
  }

  supportsInsertReturning(): boolean {
    return false;
  }

  async supportsInsertOnDuplicateSkip(): Promise<boolean> {
    return false;
  }

  async supportsInsertOnDuplicateUpdate(): Promise<boolean> {
    return false;
  }

  async supportsInsertConflictTarget(): Promise<boolean> {
    return false;
  }

  supportsConcurrentConnections(): boolean {
    return true;
  }

  async supportsNullsNotDistinct(): Promise<boolean> {
    return false;
  }

  supportsDisablingIndexes(): boolean {
    return false;
  }

  isReturnValueAfterInsert(column: Column): boolean {
    return column.isAutoPopulated();
  }

  isAsyncEnabled(): boolean {
    return (
      this.supportsConcurrentConnections() &&
      asyncQueryExecutor() != null &&
      this.pool?.asyncExecutor != null
    );
  }

  async disableExtension(_name: string): Promise<void> {}

  async enableExtension(_name: string): Promise<void> {}

  async createEnum(_name: string, _values: string[]): Promise<void> {}

  async dropEnum(_name: string): Promise<void> {}

  async renameEnum(_oldName: string, _newName: string): Promise<void> {}

  async addEnumValue(_enumName: string, _value: string): Promise<void> {}

  async renameEnumValue(..._args: unknown[]): Promise<void> {}

  async createVirtualTable(..._args: unknown[]): Promise<void> {}

  async dropVirtualTable(_name: string): Promise<void> {}

  createOrFindByLock(): string | boolean | Promise<string | boolean> {
    return true;
  }

  isAdvisoryLocksEnabled(): boolean {
    return (
      this.supportsAdvisoryLocks() &&
      this._advisoryLocksEnabled != null &&
      this._advisoryLocksEnabled !== false
    );
  }

  async getAdvisoryLock(_lockId: number | bigint | string): Promise<boolean> {
    return false;
  }

  async releaseAdvisoryLock(_lockId: number | bigint | string): Promise<boolean> {
    return false;
  }

  extensions(): string[] | Promise<string[]> {
    return [];
  }

  indexAlgorithms(): Record<string, string> {
    return {};
  }

  async disableReferentialIntegrity<T>(fn: () => Promise<T>): Promise<T | void> {
    return await fn();
  }

  async checkAllForeignKeysValidBang(): Promise<void> {}

  isConnected(): boolean {
    return this._rawConnection !== null;
  }

  async active(): Promise<boolean> {
    return this._rawConnection !== null;
  }

  async reconnectBang(opts: { restoreTransactions?: boolean } = {}): Promise<void> {
    let retriesAvailable = this.connectionRetries;
    const deadline =
      this.retryDeadline !== null
        ? Process.clockGettime(Process.CLOCK_MONOTONIC) + this.retryDeadline
        : null;

    return this.lock.synchronize(async () => {
      await this.attemptConfigureConnection(async () => {
        for (;;) {
          try {
            this._allowPreconnect = false;

            await this.reconnect();

            this.enableLazyTransactionsBang();
            this._rawConnectionDirty = false;
            this._lastActivity = this._connectedSince = Process.clockGettime(
              Process.CLOCK_MONOTONIC,
            );
            this._verified = true;
            this._allowPreconnect = true;

            await this.resetTransaction(
              { restore: opts.restoreTransactions ?? false },
              async () => {
                await this.clearCacheBang({ newConnection: true });
                await this.configureConnection();
              },
            );
            return;
          } catch (originalException) {
            const translatedException = await this.translateExceptionClass(
              originalException,
              undefined,
              undefined,
            );
            const retryDeadlineExceeded =
              deadline !== null && deadline < Process.clockGettime(Process.CLOCK_MONOTONIC);

            if (!retryDeadlineExceeded && retriesAvailable > 0) {
              retriesAvailable -= 1;
              if (this.isRetryableConnectionError(translatedException)) {
                await this.backoff(this.connectionRetries - retriesAvailable);
                continue;
              }
            }

            throw excSetupMessage(translatedException, originalException);
          }
        }
      });
    });
  }

  async disconnectBang(): Promise<void> {
    await this.lock.synchronize(async () => {
      await this.clearCacheBang({ newConnection: true });
      this.resetTransaction();
      this._rawConnectionDirty = false;
      this._connectedSince = null;
      this._lastActivity = null;
      this._verified = false;
    });
  }

  async discardBang(): Promise<void> {}

  async resetBang(): Promise<void> {
    await this.attemptConfigureConnection(async () => {
      await this.clearCacheBang({ newConnection: true });
      this.resetTransaction();
      await this.configureConnection();
    });
  }

  async throwAwayBang(): Promise<void> {
    await this.pool.remove(this);
    return this.disconnectBang();
  }

  clearCacheBang({
    newConnection = false,
  }: { newConnection?: boolean } = {}): void | Promise<void> {
    if (this._statements) {
      return this.lock.synchronize(() => {
        if (newConnection) {
          return this._statements!.reset();
        } else {
          return this._statements!.clear();
        }
      });
    }
  }

  requiresReloading(): boolean {
    return false;
  }

  async verifyBang(): Promise<void> {
    if (!(await this.active())) {
      await this.lock.synchronize(async () => {
        if (this._unconfiguredConnection) {
          await this.attemptConfigureConnection(async () => {
            this._rawConnection = this._unconfiguredConnection;
            this._unconfiguredConnection = null;
            await this.configureConnection();
            this._lastActivity = Process.clockGettime(Process.CLOCK_MONOTONIC);
            this._verified = true;
            this._allowPreconnect = true;
          });
          return;
        }

        await this.reconnectBang({ restoreTransactions: true });
      });
    }

    this._lastActivity = Process.clockGettime(Process.CLOCK_MONOTONIC);
    this._verified = true;
  }

  async connectBang(): Promise<this> {
    await this.verifyBang();
    return this;
  }

  cleanBang(): this | Promise<this> {
    const ran = this._runCheckoutCallbacks(() => {
      this._rawConnectionDirty = false;
      this._verified = null;
    });
    if (ran instanceof Promise) return ran.then(() => this);
    return this;
  }

  isVerified(): boolean | null {
    return this._verified;
  }

  async rawConnection<Self extends AbstractAdapter>(this: Self): Promise<RawConnectionOf<Self>> {
    return this.withRawConnection({}, async (conn) => {
      await this.disableLazyTransactionsBang();
      this._rawConnectionDirty = true;
      return conn as RawConnectionOf<Self>;
    });
  }

  defaultUniquenessComparison(attribute: Arel.Attribute, value: unknown): Nodes.Node {
    return attribute.eq(value);
  }

  caseSensitiveComparison(
    attribute: Arel.Attribute,
    value: unknown,
  ): Nodes.Node | Promise<Nodes.Node> {
    return attribute.eq(value);
  }

  async caseInsensitiveComparison(attribute: Arel.Attribute, value: unknown): Promise<Nodes.Node> {
    const column = await this.columnForAttribute(attribute);

    if (await this.canPerformCaseInsensitiveComparisonFor(column)) {
      return attribute.lower().eq(attribute.relation.lower(value));
    } else {
      return attribute.eq(value);
    }
  }

  /** @internal */
  canPerformCaseInsensitiveComparisonFor(_column: unknown): boolean | Promise<boolean> {
    return true;
  }

  close(): void | Promise<void> {
    this.pool.checkin(this);
  }

  isDefaultIndexType(_index: unknown): boolean {
    return true;
  }

  defaultIndexType(index: IndexDefinition): boolean {
    return index.using == null;
  }

  async buildInsertSql(insert: InsertBuilder): Promise<string> {
    if (insert.skipDuplicates() || insert.updateDuplicates()) {
      // @nie disposition=port-real rails=activerecord/lib/active_record/connection_adapters/abstract_adapter.rb:915
      throw new NotImplementedError(
        `${this.constructor.name} should define \`buildInsertSql\` to implement adapter-specific logic for handling duplicates during INSERT`,
      );
    }
    return `INSERT ${insert.into()} ${insert.valuesList()}`;
  }

  getDatabaseVersion(): Version | number | Promise<Version | number> {
    return new Version("0.0.0");
  }

  get databaseVersion(): Version | number | Promise<Version | number> {
    return this.pool.serverVersion(this) as Version | number | Promise<Version | number>;
  }

  async checkVersion(): Promise<void> {
    checkVersionMixin.call(this as any);
  }

  async schemaVersion(): Promise<number | undefined> {
    return (this.pool as ConnectionPool).migrationContext.currentVersion();
  }

  static registerClassWithPrecision(
    this: Pick<typeof AbstractAdapter, "extractPrecision">,
    mapping: TypeMap | HashLookupTypeMap,
    key: string | RegExp,
    klass: new (options?: { precision?: number }) => object,
    kwargs: Record<string, unknown> = {},
  ): void {
    (mapping as TypeMap).registerType(key, undefined, (...args: string[]) => {
      const precision = this.extractPrecision(args.at(-1)!);
      return Object.freeze(new klass({ precision, ...kwargs })) as ReturnType<TypeMap["lookup"]>;
    });
  }

  static extendedTypeMap(
    this: typeof AbstractAdapter<unknown>,
    options: { defaultTimezone?: string },
  ): TypeMap {
    const m = new TypeMap(this.TYPE_MAP);
    const timezone = options.defaultTimezone;
    this.registerClassWithPrecision(m, /^[^(]*time/i, TimeType, { timezone });
    this.registerClassWithPrecision(m, /^[^(]*datetime/i, DateTimeType, { timezone });
    m.aliasType(/^[^(]*timestamp/i, "datetime");
    return m;
  }

  declare static nativeDatabaseTypes: () => NativeDatabaseTypes;

  static isValidType(type: string | null | undefined): boolean {
    return !isNil(this.nativeDatabaseTypes()[type as string]);
  }

  /** @internal */
  static initializeTypeMap(this: typeof AbstractAdapter<unknown>, m: TypeMap): void {
    this.registerClassWithLimit(m, /boolean/i, BooleanType);
    this.registerClassWithLimit(m, /char/i, StringType);
    this.registerClassWithLimit(m, /binary/i, BinaryType);
    this.registerClassWithLimit(m, /text/i, TextType);
    this.registerClassWithPrecision(m, /date/i, DateType);
    this.registerClassWithPrecision(m, /time/i, TimeType);
    this.registerClassWithPrecision(m, /datetime/i, DateTimeType);
    this.registerClassWithLimit(m, /float/i, FloatType);
    this.registerClassWithLimit(m, /int/i, IntegerType);

    m.aliasType(/blob/i, "binary");
    m.aliasType(/clob/i, "text");
    m.aliasType(/timestamp/i, "datetime");
    m.aliasType(/numeric/i, "decimal");
    m.aliasType(/number/i, "decimal");
    m.aliasType(/double/i, "float");

    m.registerType(/^json/i, Object.freeze(new JsonType()) as JsonType);

    m.registerType(/decimal/i, undefined, (sqlType: string) => {
      const scale = this.extractScale(sqlType);
      const precision = this.extractPrecision(sqlType);
      if (scale === 0) {
        return Object.freeze(new DecimalWithoutScale({ precision })) as DecimalWithoutScale;
      }
      return Object.freeze(new DecimalType({ precision, scale })) as DecimalType;
    });
  }

  /** @internal */
  static registerClassWithLimit(
    this: Pick<typeof AbstractAdapter, "extractLimit">,
    mapping: TypeMap | HashLookupTypeMap,
    key: string | RegExp,
    klass: new (options?: { limit?: number }) => object,
  ): void {
    (mapping as TypeMap).registerType(key, undefined, (...args: string[]) => {
      const limit = this.extractLimit(args.at(-1)!);
      return Object.freeze(new klass({ limit })) as ReturnType<TypeMap["lookup"]>;
    });
  }

  /** @internal */
  static extractScale(sqlType: string): number | undefined {
    if (/\(\d+\)/.test(sqlType)) return 0;
    const match = /\(\d+,(\d+)\)/.exec(sqlType);
    return match ? Number.parseInt(match[1], 10) : undefined;
  }

  /** @internal */
  static extractPrecision(sqlType: string): number | undefined {
    const match = /\((\d+)(,\d+)?\)/.exec(sqlType);
    return match ? Number.parseInt(match[1], 10) : undefined;
  }

  /** @internal */
  static extractLimit(sqlType: string): number | undefined {
    const match = /\((.*)\)/.exec(sqlType);
    return match ? (toI(match[1]) as number) : undefined;
  }

  /** @internal */
  isReconnectCanRestoreState(): boolean {
    return this._transactionManager.isRestorable() && !this._rawConnectionDirty;
  }

  /**
   * @internal
   * @inventedArm checkInts — PERMANENT
   * @inventedArm if — PERMANENT
   */
  async withRawConnection<T>(
    options: { allowRetry?: boolean; materializeTransactions?: boolean } = {},
    block: (raw: unknown) => Promise<T> | T,
  ): Promise<T> {
    const allowRetry = options.allowRetry ?? false;
    const materializeTransactions = options.materializeTransactions ?? true;

    const run = async (): Promise<T> => {
      if (this._rawConnection === null && this.isReconnectCanRestoreState())
        await this.connectBang();
      if (materializeTransactions) await this.materializeTransactions();

      let retriesAvailable = allowRetry ? this.connectionRetries : 0;
      const deadline =
        this.retryDeadline != null &&
        Process.clockGettime(Process.CLOCK_MONOTONIC) + this.retryDeadline;
      let reconnectable = this.isReconnectCanRestoreState();

      let lastActivity: number | null;
      if (this._verified) {
      } else if (
        (lastActivity = this.secondsSinceLastActivity) != null &&
        lastActivity < this.verifyTimeout
      ) {
      } else if (reconnectable) {
        if (allowRetry) {
        } else {
          await this.verifyBang();
        }
      } else {
      }

      for (;;) {
        try {
          return await block(await this.rawConnectionForBlock());
        } catch (originalException) {
          if (
            (originalException instanceof Exception &&
              !(originalException instanceof StandardError)) ||
            !(originalException instanceof Error)
          ) {
            this._lastActivity = null;
            this._verified = false;
            throw originalException;
          }
          const translatedException = (await this.translateExceptionClass(
            originalException,
            null,
            null,
          )) as Error;
          this.invalidateTransaction(translatedException);
          const retryDeadlineExceeded =
            deadline !== false && deadline < Process.clockGettime(Process.CLOCK_MONOTONIC);
          if (!retryDeadlineExceeded && retriesAvailable > 0) {
            retriesAvailable -= 1;
            if (this.isRetryableQueryError(translatedException)) {
              await this.backoff(this.connectionRetries - retriesAvailable);
              continue;
            }
            if (reconnectable && this.isRetryableConnectionError(translatedException)) {
              await this.reconnectBang({ restoreTransactions: true });
              reconnectable = false;
              continue;
            }
          }
          if (!this.isRetryableQueryError(translatedException)) {
            this._lastActivity = null;
            this._verified = false;
          }
          throw excSetupMessage(translatedException, originalException);
        } finally {
          if (materializeTransactions) this.dirtyCurrentTransaction();
        }
      }
    };

    const result = await this.lock.synchronize(run);
    const ints = Thread.checkInts();
    if (ints) await ints;
    return result;
  }

  /** @internal */
  verifiedBang(): void {
    this._lastActivity = Process.clockGettime(Process.CLOCK_MONOTONIC);
    this._verified = true;
  }

  /** @internal */
  isRetryableConnectionError(exception: unknown): boolean {
    if (
      exception instanceof ConnectionNotEstablished &&
      !(exception instanceof ConnectionNotDefined)
    ) {
      return true;
    }
    return exception instanceof ConnectionFailed;
  }

  /** @internal */
  invalidateTransaction(exception: unknown): void {
    if (!(exception instanceof TransactionRollbackError)) return;
    if (!this.isSavepointErrorsInvalidateTransactions()) return;
    const tx = this.currentTransaction() as { invalidateBang?: () => void };
    tx.invalidateBang?.();
  }

  /** @internal */
  isRetryableQueryError(exception: unknown): boolean {
    const tx = this.currentTransaction() as { isInvalidated?: () => boolean };
    if (tx.isInvalidated?.()) return false;
    return exception instanceof Deadlocked || exception instanceof LockWaitTimeout;
  }

  /** @internal */
  backoff(counter: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, 0.1 * counter * 1000));
  }

  /** @internal */
  reconnect(): void | Promise<void> {
    // @nie disposition=keep-as-strategy-hook
    throw new NotImplementedError(
      `${rbModName(this.constructor)} should define \`reconnect\` to implement adapter-specific logic for reconnecting to the database`,
    );
  }

  /** @internal */
  anyRawConnection(): unknown {
    return this._rawConnection ?? this.validRawConnection();
  }

  /** @internal */
  validRawConnection(): unknown {
    return (
      (this._verified && this._rawConnection) ||
      this.withRawConnection({ allowRetry: false, materializeTransactions: false }, (conn) => conn)
    );
  }

  /** @internal */
  extendedTypeMapKey(): Record<string, unknown> | null {
    if (this._defaultTimezone != null) {
      return { defaultTimezone: this._defaultTimezone };
    }
    return null;
  }

  /** @internal */
  get typeMap(): unknown {
    const klass = this.constructor as typeof AbstractAdapter;
    const key = this.extendedTypeMapKey();
    if (key != null) {
      return klass.EXTENDED_TYPE_MAPS.computeIfAbsent(key, () => klass.extendedTypeMap(key));
    } else {
      return klass.TYPE_MAP;
    }
  }

  /** @internal */
  async translateExceptionClass(
    nativeError: unknown,
    sql: unknown,
    binds: unknown,
  ): Promise<unknown> {
    if (nativeError instanceof ActiveRecordError) return nativeError;

    const message = `${rbModName((nativeError as Error).constructor)}: ${(nativeError as Error).message}`;

    const activeRecordError = (await this.translateException(nativeError, {
      message,
      sql: sql as string,
      binds: binds as unknown[],
    })) as Error;
    activeRecordError.stack = (nativeError as Error).stack;
    return activeRecordError;
  }

  async log<T>(
    sql: string,
    name: string | null = "SQL",
    binds: unknown[] = [],
    typeCastedBinds: unknown[] = [],
    async = false,
    allowRetry = false,
    block: (payload: EventPayload) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.instrumenter.instrument(
        "sql.active_record",
        {
          sql,
          name,
          binds,
          type_casted_binds: typeCastedBinds,
          async,
          allow_retry: allowRetry,
          connection: this,
          transaction: presence(this.currentTransaction().userTransaction),
          affected_rows: 0,
          row_count: 0,
        },
        block,
      );
    } catch (ex) {
      if (ex instanceof StatementInvalid) {
        throw await ex.setQuery(sql, binds);
      }
      throw ex;
    }
  }

  /** @internal */
  get instrumenter(): AdapterInstrumenter {
    return (
      IsolatedExecutionState.get<AdapterInstrumenter>(ACTIVE_RECORD_INSTRUMENTER) ??
      IsolatedExecutionState.set(ACTIVE_RECORD_INSTRUMENTER, Notifications.instrumenter)
    );
  }

  /** @internal */
  translateException(
    exception: unknown,
    opts: { message: string; sql: string; binds: unknown[] },
  ): unknown {
    if (exception instanceof ActiveRecordError) return exception;
    return new StatementInvalid(opts.message, {
      sql: opts.sql,
      binds: opts.binds,
      connectionPool: this.pool,
    });
  }

  /** @internal */
  async columnFor(tableName: string, columnName: string): Promise<import("./column.js").Column> {
    columnName = toS(columnName);
    const column = (await this.columns(tableName)).find((c) => c.name === columnName);
    if (!column) throw new ActiveRecordError(`No such column: ${tableName}.${columnName}`);
    return column;
  }

  /** @internal */
  async columnForAttribute(attribute: {
    relation: { name: string | ArelNode };
    name: string | ArelNode | null;
  }): Promise<import("./column.js").Column | undefined> {
    const tableName = String(attribute.relation.name);
    const hash = await this.schemaCache.columnsHash(tableName);
    return hash[toS(attribute.name)];
  }

  /** @internal */
  collector(): Collectors.Composite | Collectors.SubstituteBinds {
    if (this.preparedStatements) {
      return new Collectors.Composite(new Collectors.SQLString(), new Collectors.Bind());
    }
    return new Collectors.SubstituteBinds(this, new Collectors.SQLString());
  }

  /** @internal */
  arelVisitor(): Visitors.ToSql {
    return new Visitors.ToSql(this);
  }

  /** @internal */
  buildStatementPool(..._args: unknown[]): unknown {
    return undefined;
  }

  /** @internal */
  buildResult(
    columns: string[],
    rows: unknown[][],
    columnTypes: readonly (ColumnTypes[string] | null | undefined)[] | null = null,
  ): Result {
    return new Result(columns, rows, columnTypes);
  }

  /** @internal */
  configureConnection(..._args: unknown[]): void | Promise<void> {
    return this.checkVersion();
  }

  /** @internal */
  async attemptConfigureConnection<T>(block: () => Promise<T>): Promise<T> {
    try {
      return await block();
    } catch (e) {
      await this.disconnectBang();
      throw e;
    }
  }

  /** @internal */
  defaultPreparedStatements(): boolean {
    return true;
  }

  /** @internal */
  isWarningIgnored(warning: {
    message: string;
    code?: string | number;
    [k: string]: unknown;
  }): boolean {
    return dbWarningsIgnore().some(
      (warningMatcher) =>
        isMatch(warning.message, warningMatcher) || isMatch(toS(warning.code), warningMatcher),
    );
  }

  quote(value: unknown): string {
    return abstractQuote.call(this, value);
  }

  typeCast(value: unknown): unknown {
    return abstractTypeCast.call(this, value);
  }

  /** @internal */
  typeCastedBinds(binds: unknown[] | null | undefined): unknown[] | undefined {
    return abstractTypeCastedBinds.call(this, binds);
  }

  quoteString(s: string): string {
    return abstractQuoteString(s);
  }

  private static readonly DEFAULT_READ_QUERY = [
    "begin",
    "commit",
    "explain",
    "release",
    "rollback",
    "savepoint",
    "select",
    "with",
  ];

  quoteTableName(tableName: unknown): string {
    return (this.constructor as typeof AbstractAdapter).quoteTableName(tableName);
  }

  quoteColumnName(columnName: unknown): string {
    return abstractQuoteColumnName.call(this, columnName);
  }

  quoteTableNameForAssignment(table: string, attr: string): string {
    return this.quoteTableName(`${table}.${attr}`);
  }

  quoteDefaultExpression(value: unknown, column: unknown): string {
    return abstractQuoteDefaultExpression.call(
      this,
      value,
      column as Parameters<typeof abstractQuoteDefaultExpression>[1],
    );
  }

  quotedTrue(): string {
    return abstractQuotedTrue();
  }

  quotedFalse(): string {
    return abstractQuotedFalse();
  }

  unquotedTrue(): boolean | number {
    return abstractUnquotedTrue();
  }

  unquotedFalse(): boolean | number {
    return abstractUnquotedFalse();
  }

  quotedDate(value: Parameters<typeof abstractQuotedDate>[0]): string {
    return abstractQuotedDate.call(this, value);
  }

  quotedTime(value: QuotedTimeValue): string {
    return abstractQuotedTime.call(this, value);
  }

  quotedBinary(value: BinaryData): string {
    return abstractQuotedBinary(value);
  }

  castBoundValue(value: unknown): unknown {
    return abstractCastBoundValue(value);
  }

  sanitizeAsSqlComment(value: unknown): string {
    return abstractSanitizeAsSqlComment(value);
  }

  inspect(): string {
    const nameField =
      this.pool.dbConfig.name == "primary" ? "" : ` name=${rbInspect(this.pool.dbConfig.name)}`;
    const shardField =
      this.shard == "default"
        ? ""
        : ` shard=${typeof this.shard === "number" ? rbInspect(this.shard) : `:${this.shard}`}`;

    return `#<${rbModName(this.constructor)}:${sprintf("%#016x", rbObjId(this) << 1)} env_name=${rbInspect(this.pool.dbConfig.envName)}${nameField} role=:${this.role}${shardField}>`;
  }

  async transaction<T>(
    fnOrOpts?:
      | ((tx?: unknown) => Promise<T> | T)
      | { requiresNew?: boolean; isolation?: string; joinable?: boolean },
    fnOrOpts2?:
      | ((tx?: unknown) => Promise<T> | T)
      | { requiresNew?: boolean; isolation?: string; joinable?: boolean },
  ): Promise<T | undefined> {
    let opts: { requiresNew?: boolean; isolation?: string; joinable?: boolean } = {};
    let block: (tx?: unknown) => Promise<T> | T;
    if (typeof fnOrOpts === "function") {
      block = fnOrOpts;
      if (fnOrOpts2 && typeof fnOrOpts2 !== "function") opts = fnOrOpts2;
    } else {
      opts = fnOrOpts ?? {};
      block = fnOrOpts2 as (tx?: unknown) => Promise<T> | T;
    }
    if (typeof block !== "function") {
      throw new LocalJumpError("no block given (yield)");
    }
    return dbStatementsTransaction.call(this as any, block, opts) as Promise<T | undefined>;
  }

  static get TYPE_MAP(): TypeMap {
    return (abstractTypeMap ??= (() => {
      const m = new TypeMap();
      AbstractAdapter.initializeTypeMap(m);
      return m;
    })());
  }

  static readonly EXTENDED_TYPE_MAPS: InstanceType<
    typeof Concurrent.Map<Record<string, unknown>, unknown>
  > = new Concurrent.Map();

  /** @internal */
  protected async rawConnectionForBlock(): Promise<unknown> {
    return this._rawConnection;
  }

  lookupCastType(sqlType: string | null): ValueType {
    return abstractLookupCastType.call(this as unknown as { typeMap: TypeMap }, sqlType);
  }
}

Object.defineProperty(AbstractAdapter, "name", {
  value: "ActiveRecord::ConnectionAdapters::AbstractAdapter",
});

let abstractTypeMap: TypeMap | undefined;

rbDeclareIvar(AbstractAdapter, "@raw_connection", "_rawConnection");
rbDeclareIvar(AbstractAdapter, "@idle_since", "_idleSince");
rbDeclareIvar(AbstractAdapter, "@connected_since", "_connectedSince");
rbDeclareIvar(AbstractAdapter, "@last_activity", "_lastActivity");
rbDeclareIvar(AbstractAdapter, "@pool_jitter", "_poolJitter");
rbDefineInspectCustom(AbstractAdapter);
include(AbstractAdapter, DatabaseStatements);
include(AbstractAdapter, SchemaStatements);
include(AbstractAdapter, QuotingMixin);
include(AbstractAdapter, QueryCacheMixin);
include(AbstractAdapter, SavepointsMixin);
include(AbstractAdapter, {
  maxIdentifierLength,
  tableNameLength,
  tableAliasLength,
  indexNameLength,
  bindParamsLength,
});

ConnectionAdapters.AbstractAdapter = AbstractAdapter;
