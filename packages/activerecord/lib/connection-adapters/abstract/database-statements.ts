/**
 * Database statements — query execution interface.
 *
 * Mirrors: ActiveRecord::ConnectionAdapters::DatabaseStatements
 *
 * @boundary-file: typeCast accepts caller-supplied bind values; the
 *   defensive `instanceof Date` branch catches legacy values flowing through
 *   custom types and rejects them with a clear error (per PR 6).
 */

import type { Column } from "../column.js";
import type { AbstractAdapter } from "../abstract-adapter.js";
import {
  sql as arelSql,
  arelNode,
  Nodes,
  Visitors,
  Collectors,
  Table,
  InsertManager,
} from "@blazetrails/arel";
import { YAML } from "@blazetrails/ruby-compat/yaml";
import { RangeError as ActiveModelRangeError } from "@blazetrails/activemodel";
import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import { aryReject } from "@blazetrails/ruby-compat/array";
import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { rbInspect, rtest, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Hash } from "@blazetrails/ruby-compat/hash";
import {
  TransactionIsolationError,
  NotImplementedError,
  RangeError as ARRangeError,
  AsynchronousQueryInsideTransactionError,
  Rollback,
  ConnectionNotEstablished,
  ConnectionFailed,
} from "../../errors.js";
import { ActiveRecord } from "../../namespaces.js";

import type { Quoting } from "./quoting.js";
import type { ConnectionPool, NullPool } from "./connection-pool.js";
import { NullTransaction, Transaction, TransactionManager } from "./transaction.js";
import { isPlainObject, wrap } from "@blazetrails/activesupport";
import { Result } from "../../result.js";
import {
  FutureResult,
  Complete as FutureResultComplete,
  type FutureResultPool,
  type FutureResultConnection,
} from "../../future-result.js";
import { queryTransformers } from "../../active-record.js";

export function toSql(
  this: DatabaseStatementsHost | void,
  arelOrSqlString: unknown,
  binds: unknown[] = [],
): string {
  const [sql] = toSqlAndBinds.call(this, arelOrSqlString, binds);
  return sql;
}

/** @internal */
export function toSqlAndBinds(
  this: DatabaseStatementsHost | void,
  arelOrSqlString: unknown,
  binds: unknown[] = [],
  preparable: boolean | null = null,
  allowRetry = false,
): [string, unknown[], boolean | null, boolean] {
  if (rbObjRespondTo(arelOrSqlString, "ast")) {
    arelOrSqlString = (arelOrSqlString as any).ast;
  }

  if (
    arelNode(arelOrSqlString) &&
    typeof arelOrSqlString !== "string" &&
    !(arelOrSqlString instanceof Nodes.SqlLiteral)
  ) {
    if (binds.length > 0) {
      throw new RuntimeError(
        "Passing bind parameters with an arel AST is forbidden. " +
          "The values must be stored on the AST directly",
      );
    }

    const host = this as DatabaseStatementsHost | undefined;
    const visitor = host?.visitor as Visitors.ToSql;

    const collector = host!.collector!() as unknown as Collectors.Composite;
    collector.retryable = true;

    let sql: string;
    if (host!.preparedStatements) {
      collector.preparable = true;
      [sql, binds] = visitor.compile(arelOrSqlString, collector) as unknown as [string, unknown[]];

      if (binds.length > host!.bindParamsLength!()) {
        return host!.unpreparedStatement!(() => toSqlAndBinds.call(host, arelOrSqlString)) as [
          string,
          unknown[],
          boolean | null,
          boolean,
        ];
      }
      preparable = collector.preparable ?? null;
    } else {
      sql = visitor.compile(arelOrSqlString, collector) as unknown as string;
    }
    allowRetry = collector.retryable;
    return [sql, binds, preparable, allowRetry];
  }

  if (arelOrSqlString instanceof Nodes.SqlLiteral) {
    return [arelOrSqlString.toString(), binds, preparable, allowRetry];
  }

  return [arelOrSqlString as string, binds, preparable, allowRetry];
}

export type ExplainOption = string;

export interface DatabaseStatementsHost {
  visitor?: AbstractAdapter["visitor"];
  bindParamsLength?: AbstractAdapter["bindParamsLength"];
  withRawConnection?: AbstractAdapter["withRawConnection"];
  /** @internal */
  performQuery?: typeof performQuery;
  /** @internal */
  handleWarnings?(rawResult: unknown, sql: string): void | Promise<void>;
  /** @internal */
  _transactionManager?: TransactionManager;
  readonly transactionManager?: TransactionManager;
  preparedStatements?: boolean;
  unpreparedStatement?<T>(fn: () => Promise<T> | T): Promise<T> | T;
  /** @internal */
  collector?(): Collectors.Composite | Collectors.SubstituteBinds;
  /** @internal */
  typeCastedBinds(binds: unknown[] | null | undefined): unknown[] | undefined;
  /** @internal */
  log?<T>(
    sql: string,
    name: string | null | undefined,
    binds: unknown[],
    typeCastedBinds: unknown[],
    async: boolean,
    allowRetry: boolean,
    block: (payload: Record<string, unknown>) => Promise<T>,
  ): Promise<T>;
  execute(sql: string, name?: string | null, kwargs?: { allowRetry?: boolean }): Promise<unknown>;
  selectAll?(
    sql: string,
    name?: string | null,
    binds?: unknown[],
    opts?: { allowRetry?: boolean; preparable?: boolean | null; async?: boolean },
  ): Promise<Result>;
  /** @internal */
  internalExecute(
    sql: string,
    name?: string | null,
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
  internalExecQuery?(
    sql: string,
    name?: string | null,
    binds?: unknown[],
    opts?: {
      prepare?: boolean;
      async?: boolean;
      allowRetry?: boolean;
      materializeTransactions?: boolean;
    },
  ): Promise<Result>;
  /** @internal */
  dirtyCurrentTransaction(): void;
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
  castResult(rawResult: unknown): Result;
  /** @internal */
  affectedRows(rawResult: unknown): number;
  /** @internal */
  lastInsertedId?(result: Result): unknown;
  isWriteQuery(sql: string | null): boolean;
  currentTransaction(): Transaction | NullTransaction;
  openTransactions(): number;
  transactionIsolationLevels(): Readonly<Record<string, string>>;
  withinNewTransaction<T>(
    options: { isolation?: string | null; joinable?: boolean },
    block: (tx?: unknown) => Promise<T> | T,
  ): Promise<T>;
  disableReferentialIntegrity<T>(fn: () => Promise<T>): Promise<T | void>;
  /** @internal */
  executeBatch(
    statements: string[],
    name?: string | null,
    kwargs?: { allowRetry?: boolean; materializeTransactions?: boolean },
  ): Promise<void>;
  /** @internal */
  buildTruncateStatement?(tableName: string): string;
  /** @internal */
  buildTruncateStatements(tableNames: string[]): string[];
  beginDbTransaction?(): Promise<void>;
  beginIsolatedDbTransaction?(isolation: string): Promise<void>;
  commitDbTransaction?(): Promise<void>;
  rollbackDbTransaction?(): Promise<void>;
  execRollbackDbTransaction?(): Promise<void>;
  execRestartDbTransaction?(): Promise<void>;
  resetIsolationLevel?(): void | Promise<void>;
  emptyInsertStatementValue?(pk?: string | null): string;
  transaction<T>(fn: (tx?: unknown) => Promise<T> | T, opts?: unknown): Promise<T | undefined>;
  pool: ConnectionPool | NullPool;
  /** @internal */
  ensureWritesAreAllowed(sql: string | null): void;
  /** @internal */
  supportsInsertReturning?(): boolean;
  /** @internal */
  quoteColumnName?(col: string): string;
  /** @internal */
  schemaCache?: {
    getCachedPrimaryKeys(tableName: string): string | string[] | null | undefined;
  };
  /** @internal */
  preprocessQuery?(sql: string | null): string | null;
  /** @internal */
  isAsyncEnabled?(): boolean;
  /** @internal */
  rawExecQuery?(...args: unknown[]): Promise<Result>;
  supportsConcurrentConnections?(): boolean;
}

export function cacheableQuery(
  this: DatabaseStatementsHost | void,
  klass: {
    query(sql: string, options: { retryable: boolean }): unknown;
    partialQuery(parts: unknown, options: { retryable: boolean }): unknown;
    partialQueryCollector(): unknown;
  },
  arel: unknown,
): [unknown, unknown[]] {
  const host = this as DatabaseStatementsHost;
  const visitor = host.visitor as Visitors.ToSql;

  const ast = (arel as { ast: Nodes.Node }).ast;

  let query: unknown;
  let binds: unknown[];
  if (host.preparedStatements) {
    const collector = host.collector!() as Collectors.Composite;
    collector.retryable = true;
    const [sql, compiledBinds] = visitor.compile(ast, collector) as unknown as [string, unknown[]];
    binds = compiledBinds;
    query = klass.query(sql, { retryable: collector.retryable! });
  } else {
    const collector = klass.partialQueryCollector() as Collectors.Composite;
    collector.retryable = true;
    const [parts, compiledBinds] = visitor.compile(ast, collector) as unknown as [
      unknown,
      unknown[],
    ];
    binds = compiledBinds;
    query = klass.partialQuery(parts, { retryable: collector.retryable! });
  }
  return [query, binds];
}

export async function queryValue(
  this: DatabaseStatementsHost & { query: typeof query },
  sql: string,
  name?: string | null,
  binds?: unknown[],
  options?: { prepare?: boolean; allowRetry?: boolean; materializeTransactions?: boolean },
): Promise<unknown> {
  return singleValueFromRows(await this.query(sql, name, binds, options));
}

export function queryValues(
  this: DatabaseStatementsHost & { query: typeof query },
  sql: string,
  name?: string | null,
  binds?: unknown[],
  options?: { prepare?: boolean; allowRetry?: boolean; materializeTransactions?: boolean },
): Promise<unknown[]> {
  return this.query(sql, name, binds, options).then((rows) => rows.map((row) => row[0]));
}

export async function query(
  this: DatabaseStatementsHost,
  sql: string,
  name?: string | null,
  binds?: unknown[],
  options?: { prepare?: boolean; allowRetry?: boolean; materializeTransactions?: boolean },
): Promise<unknown[][]> {
  const run = (this.internalExecQuery ?? internalExecQuery).bind(this);
  const result = await run(sql, name, binds, options);
  return result.rows;
}

export function execute(
  this: DatabaseStatementsHost,
  sql: string,
  name: string | null = null,
  { allowRetry = false }: { allowRetry?: boolean } = {},
): Promise<unknown> {
  return (this.internalExecute ?? internalExecute).call(this, sql, name, [], { allowRetry });
}

export function execInsertAll(
  this: DatabaseStatementsHost & {
    internalExecQuery(sql: string, name?: string | null): Promise<Result>;
  },
  sql: string,
  name: string,
): Promise<Result> {
  return this.internalExecQuery(sql, name);
}

export function explain(
  _arel: unknown,
  _binds: unknown[] = [],
  _options: ExplainOption[] = [],
): Promise<string> {
  // @nie disposition=port-real rails=activerecord/lib/active_record/connection_adapters/abstract/database_statements.rb:180
  throw new NotImplementedError();
}

export async function insert(
  this: DatabaseStatementsHost & AbstractAdapter,
  arel: unknown,
  name: string | null = null,
  pk?: string | null,
  idValue?: unknown,
  sequenceName?: string | null,
  binds: unknown[] = [],
  opts?: { returning?: string[] | null },
): Promise<unknown> {
  let sql: string;
  [sql, binds] = toSqlAndBinds.call(this, arel, binds);
  const value = await this.execInsert(sql, name, binds, pk, sequenceName, opts?.returning ?? null);
  if (opts?.returning != null) return this.returningColumnValues!(value);

  return rtest(idValue) ? idValue : this.lastInsertedId!(value);
}

/** @missingRailsName buildTruncateStatement — PERMANENT */
export async function truncate(
  this: DatabaseStatementsHost &
    Required<Pick<DatabaseStatementsHost, "execute">> &
    Pick<Quoting, "quoteTableName">,
  tableName: string,
  name: string | null = null,
): Promise<unknown> {
  return this.execute(
    (this.buildTruncateStatement ?? buildTruncateStatement).call(this, tableName),
    name,
  );
}

export async function truncateTables(
  this: DatabaseStatementsHost & Pick<Quoting, "quoteTableName">,
  ...tableNames: string[]
): Promise<void> {
  const excluded = [this.pool.schemaMigration.tableName, this.pool.internalMetadata.tableName];
  tableNames = tableNames.filter((t) => !excluded.includes(t));

  if (tableNames.length === 0) return;

  await this.disableReferentialIntegrity(async () => {
    const statements = this.buildTruncateStatements(tableNames);
    await this.executeBatch(statements, "Truncate Tables");
  });
}

/** @inventedArm rbGetKwargs — PERMANENT */
export async function transaction<T>(
  this: DatabaseStatementsHost,
  block: (tx?: unknown) => Promise<T> | T,
  options: { requiresNew?: boolean; isolation?: string; joinable?: boolean } = {},
): Promise<T | undefined> {
  rbGetKwargs(options, ["requiresNew", "isolation", "joinable"]);
  const { requiresNew, joinable = true } = options;
  let isolation: string | null | undefined = options.isolation;

  try {
    if (
      isolation &&
      !requiresNew &&
      this.openTransactions() === 1 &&
      !this.currentTransaction().joinable
    ) {
      const iso = isolation.startsWith(":") ? isolation : `:${isolation}`;

      if (!Object.hasOwn(this.transactionIsolationLevels(), iso)) {
        throw new TransactionIsolationError(`invalid transaction isolation level: ${iso}`);
      }

      this.currentTransaction().isolation = iso;
      isolation = null;
    }

    if (!requiresNew && this.currentTransaction().joinable) {
      if (isolation && this.currentTransaction().isolation !== isolation) {
        throw new TransactionIsolationError("cannot set isolation when joining a transaction");
      }
      return await block(this.currentTransaction().userTransaction);
    } else {
      return await this.withinNewTransaction({ isolation, joinable }, block);
    }
  } catch (e) {
    if (e instanceof Rollback) {
      return undefined;
    } else {
      throw e;
    }
  }
}

export async function withinNewTransaction<T>(
  this: DatabaseStatementsHost,
  options: { isolation?: string | null; joinable?: boolean },
  block: (tx?: unknown) => Promise<T> | T,
): Promise<T> {
  return this.transactionManager!.withinNewTransaction(options, block);
}

export function openTransactions(this: DatabaseStatementsHost): number {
  return this.transactionManager!.openTransactions;
}

export function currentTransaction(this: DatabaseStatementsHost): Transaction | NullTransaction {
  return this.transactionManager!.currentTransaction;
}

export async function beginTransaction(
  this: DatabaseStatementsHost,
  options: { isolation?: string | null; joinable?: boolean; _lazy?: boolean } = {},
): Promise<Transaction> {
  return await this.transactionManager!.beginTransaction(options);
}

export async function commitTransaction(this: DatabaseStatementsHost): Promise<void> {
  return this.transactionManager!.commitTransaction();
}

export async function rollbackTransaction(
  this: DatabaseStatementsHost,
  transaction?: Transaction,
): Promise<void> {
  return this.transactionManager!.rollbackTransaction(transaction);
}

export async function materializeTransactions(this: DatabaseStatementsHost): Promise<void> {
  return this.transactionManager!.materializeTransactions();
}

export async function disableLazyTransactionsBang(this: DatabaseStatementsHost): Promise<void> {
  return this.transactionManager!.disableLazyTransactionsBang();
}

export function enableLazyTransactionsBang(this: DatabaseStatementsHost): void {
  this.transactionManager!.enableLazyTransactionsBang();
}

export function dirtyCurrentTransaction(this: DatabaseStatementsHost): void {
  this.transactionManager!.dirtyCurrentTransaction();
}

export function markTransactionWritten(this: DatabaseStatementsHost): void {
  const transaction = this.currentTransaction();
  if (transaction.open) {
    (transaction as Transaction).written ||= true;
  }
}

export function isTransactionOpen(this: DatabaseStatementsHost): boolean {
  return this.currentTransaction().open;
}

export function resetTransaction(this: DatabaseStatementsHost): void;
export function resetTransaction(
  this: DatabaseStatementsHost,
  options: { restore?: boolean },
  callback: () => Promise<unknown>,
): Promise<unknown>;
export function resetTransaction(
  this: DatabaseStatementsHost,
  options?: { restore?: boolean },
  callback?: () => Promise<unknown>,
): void | Promise<unknown> {
  const oldState =
    options?.restore && this._transactionManager?.isRestorable() ? this._transactionManager : null;

  this._transactionManager = new TransactionManager(
    this as unknown as ConstructorParameters<typeof TransactionManager>[0],
  );

  if (callback) {
    return (async () => {
      const result = await callback();

      if (oldState) {
        this._transactionManager = oldState;
        await this._transactionManager.restoreTransactions();
      }

      return result;
    })();
  }
}

export function addTransactionRecord(
  this: DatabaseStatementsHost,
  record: Parameters<Transaction["addRecord"]>[0],
  ensureFinalize = true,
): void {
  this.currentTransaction().addRecord(record, ensureFinalize);
}

export async function beginDbTransaction(): Promise<void> {}

const TRANSACTION_ISOLATION_LEVELS: Readonly<Record<string, string>> = Object.freeze({
  ":read_uncommitted": "READ UNCOMMITTED",
  ":read_committed": "READ COMMITTED",
  ":repeatable_read": "REPEATABLE READ",
  ":serializable": "SERIALIZABLE",
});

export async function beginDeferredTransaction(
  this: DatabaseStatementsHost,
  isolationLevel: string | null = null,
): Promise<void> {
  if (isolationLevel != null) {
    await this.beginIsolatedDbTransaction!(isolationLevel);
  } else {
    await this.beginDbTransaction!();
  }
}

export function transactionIsolationLevels(): Readonly<Record<string, string>> {
  return TRANSACTION_ISOLATION_LEVELS;
}

export async function beginIsolatedDbTransaction(
  this: DatabaseStatementsHost | void,
  _isolation: string,
): Promise<void> {
  throw new TransactionIsolationError("adapter does not support setting transaction isolation");
}

export function resetIsolationLevel(): void {}

export async function commitDbTransaction(): Promise<void> {}

export async function rollbackDbTransaction(this: DatabaseStatementsHost): Promise<void> {
  try {
    await this.execRollbackDbTransaction!();
  } catch (e) {
    if (e instanceof ConnectionNotEstablished || e instanceof ConnectionFailed) return;
    throw e;
  }
}

export async function execRollbackDbTransaction(): Promise<void> {}

export async function restartDbTransaction(this: DatabaseStatementsHost): Promise<void> {
  await this.execRestartDbTransaction!();
}

export async function execRestartDbTransaction(): Promise<void> {}

export async function rollbackToSavepoint(
  this: DatabaseStatementsHost & { execRollbackToSavepoint(name: string | null): Promise<void> },
  name: string | null = null,
): Promise<void> {
  await this.execRollbackToSavepoint(name);
}

export function defaultSequenceName(_table: string, _column: string): string | null {
  return null;
}

export async function resetSequenceBang(
  _table: string,
  _column: string,
  _sequence?: string | null,
): Promise<void> {}

export async function insertFixture(
  this: BuildFixtureHost & Required<Pick<DatabaseStatementsHost, "execute">>,
  fixture: Record<string, unknown>,
  tableName: string,
): Promise<unknown> {
  return this.execute(
    await buildFixtureSql.call(this, wrap<Record<string, unknown>>(fixture), tableName),
    "Fixture Insert",
  );
}

export async function insertFixturesSet(
  this: BuildFixtureHost,
  fixtureSet: Record<string, Record<string, unknown>[]>,
  tablesToDelete: string[] = [],
): Promise<void> {
  const fixtureInserts = await buildFixtureStatements.call(this, fixtureSet);
  const tableDeletes = tablesToDelete.map((table) => `DELETE FROM ${this.quoteTableName(table)}`);
  const statements = [...tableDeletes, ...fixtureInserts];

  await this.transaction(
    async () => {
      await this.disableReferentialIntegrity(async () => {
        await this.executeBatch(statements, "Fixtures Load");
      });
    },
    { requiresNew: true },
  );
}

export function emptyInsertStatementValue(_primaryKey?: string | null): string {
  return "DEFAULT VALUES";
}

export function withYamlFallback(value: unknown): unknown {
  if (isPlainObject(value) || value instanceof Hash || Array.isArray(value)) {
    return YAML.dump(value);
  } else {
    return value;
  }
}

export function highPrecisionCurrentTimestamp(): Nodes.SqlLiteral {
  return arelSql("CURRENT_TIMESTAMP");
}

export async function rawExecQuery(
  this: DatabaseStatementsHost,
  sql: string,
  name: string | null = null,
  binds?: unknown[],
  opts?: {
    prepare?: boolean;
    async?: boolean;
    allowRetry?: boolean;
    materializeTransactions?: boolean;
    batch?: boolean;
  },
): Promise<Result> {
  return this.castResult(
    await this.rawExecute(
      sql,
      name,
      binds,
      opts?.prepare ?? false,
      opts?.async ?? false,
      opts?.allowRetry ?? false,
      opts?.materializeTransactions ?? true,
      opts?.batch ?? false,
    ),
  );
}

export async function internalExecQuery(
  this: DatabaseStatementsHost,
  sql: string,
  name: string | null = "SQL",
  binds?: unknown[],
  options?: {
    prepare?: boolean;
    async?: boolean;
    allowRetry?: boolean;
    materializeTransactions?: boolean;
  },
): Promise<Result> {
  return this.castResult(await this.internalExecute(sql, name, binds, options));
}

export function defaultInsertValue(_column: unknown): Nodes.SqlLiteral {
  return DEFAULT_INSERT_VALUE;
}

/** @internal */
/** @internal */
export async function rawExecute(
  this: DatabaseStatementsHost,
  sql: string,
  name: string | null = null,
  binds?: unknown[],
  prepare = false,
  async = false,
  allowRetry = false,
  materializeTransactions = true,
  batch = false,
): Promise<unknown> {
  const typeCastedBinds = this.typeCastedBinds(binds ?? []) ?? [];
  return this.log!(
    sql,
    name,
    binds ?? [],
    typeCastedBinds,
    async,
    allowRetry,
    (notificationPayload) =>
      this.withRawConnection!({ allowRetry, materializeTransactions }, async (conn: unknown) => {
        let result: unknown;
        try {
          result = await this.performQuery!(conn, sql, binds ?? [], typeCastedBinds, {
            prepare,
            notificationPayload,
            batch,
          });
        } catch (error) {
          try {
            await this.handleWarnings!(result, sql);
          } catch {}
          throw error;
        }
        await this.handleWarnings!(result, sql);

        return result;
      }),
  );
}

/** @internal */
export function performQuery(
  this: DatabaseStatementsHost,
  _rawConnection: unknown,
  _sql: string | null,
  _binds: unknown[],
  _typeCastedBinds: unknown[],
  _options: {
    prepare: boolean;
    notificationPayload?: unknown;
    batch?: boolean;
  },
): never {
  // @nie disposition=keep-as-strategy-hook rails=activerecord/lib/active_record/connection_adapters/abstract/database_statements.rb:561
  throw new NotImplementedError();
}

/** @internal */
export function handleWarnings(
  this: DatabaseStatementsHost,
  _rawResult: unknown,
  _sql: string,
): void | Promise<void> {}

interface DatabaseStatementsDefaultsHost {
  pool: ConnectionPool | NullPool;
  databaseVersion: unknown;
  supportsInsertReturning(): boolean;
  primaryKey(tableName: string): Promise<string | string[] | null>;
  typeCastedBinds(binds: unknown[] | null | undefined): unknown[] | undefined;
  execute(
    sql: string,
    name?: string | null,
    kwargs?: { allowRetry?: boolean },
  ): Promise<Record<string, unknown>[]>;
  selectAll(
    arel: unknown,
    name?: string | null,
    binds?: unknown[],
    opts?: { allowRetry?: boolean; preparable?: boolean | null; async?: boolean },
  ): Promise<Result> | FutureResult | FutureResultComplete;
  selectRows(
    arel: unknown,
    name?: string | null,
    binds?: unknown[],
    opts?: { async?: boolean },
  ): Promise<unknown[][]>;
  execQuery(
    sql: string,
    name?: string | null,
    binds?: unknown[],
    options?: { prepare?: boolean },
  ): Promise<Result>;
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
  internalExecute(
    sql: string,
    name?: string | null,
    binds?: unknown[],
    options?: {
      prepare?: boolean;
      async?: boolean;
      allowRetry?: boolean;
      materializeTransactions?: boolean;
    },
  ): Promise<unknown>;
  /** @internal */
  affectedRows(rawResult: unknown): number;
  /** @internal */
  sqlForInsert(
    sql: string,
    pk: string | string[] | false | null | undefined,
    binds: unknown[],
    returning: string[] | null | undefined,
  ): [string, unknown[]];
}

/** @internal */
export function castResult(rawResult: any): never {
  // @nie disposition=keep-as-strategy-hook rails=activerecord/lib/active_record/connection_adapters/abstract/database_statements.rb:566
  throw new NotImplementedError();
}

export const create = insert;

export const DatabaseStatements = {
  resetTransaction,
  selectAll(
    this: DatabaseStatementsDefaultsHost,
    arel: unknown,
    name: string | null = null,
    binds?: unknown[],
    opts?: { allowRetry?: boolean; preparable?: boolean | null; async?: boolean },
  ): Promise<Result> | FutureResult | FutureResultComplete {
    arel = arelFromRelation(arel);
    const [sql, compiledBinds, compiledPreparable, compiledAllowRetry] = toSqlAndBinds.call(
      this as unknown as DatabaseStatementsHost,
      arel,
      binds ?? [],
      opts?.preparable ?? null,
      opts?.allowRetry ?? false,
    );
    binds = compiledBinds;
    const prepare = !!(
      (this as { preparedStatements?: boolean }).preparedStatements && compiledPreparable
    );
    const async = opts?.async ?? false;
    try {
      const result = select.call(this as unknown as DatabaseStatementsHost, sql, name, binds, {
        prepare,
        async: async && FutureResult.SelectAll,
        allowRetry: compiledAllowRetry,
      });
      if (result instanceof FutureResult || result instanceof FutureResultComplete) return result;
      return result.catch((e) => {
        if (e instanceof ActiveModelRangeError || e instanceof ARRangeError)
          return Result.empty({ async });
        throw e;
      });
    } catch (e) {
      if (e instanceof ActiveModelRangeError || e instanceof ARRangeError)
        return Promise.resolve(Result.empty({ async }));
      throw e;
    }
  },

  selectOne(
    this: DatabaseStatementsDefaultsHost,
    arel: unknown,
    name: string | null = null,
    binds?: unknown[],
    { async = false }: { async?: boolean } = {},
  ): Promise<Record<string, unknown> | undefined> {
    return this.selectAll(arel, name, binds, { async }).then((result) => result.first());
  },

  selectValue(
    this: DatabaseStatementsDefaultsHost,
    arel: unknown,
    name: string | null = null,
    binds?: unknown[],
    { async = false }: { async?: boolean } = {},
  ): Promise<unknown> {
    return this.selectRows(arel, name, binds, { async }).then((rows) => singleValueFromRows(rows));
  },

  selectValues(
    this: DatabaseStatementsDefaultsHost,
    arel: unknown,
    name: string | null = null,
    binds?: unknown[],
  ): Promise<unknown[]> {
    return this.selectRows(arel, name, binds).then((rows) => rows.map((row) => row[0]));
  },

  selectRows(
    this: DatabaseStatementsDefaultsHost,
    arel: unknown,
    name: string | null = null,
    binds?: unknown[],
    { async = false }: { async?: boolean } = {},
  ): Promise<unknown[][]> {
    return this.selectAll(arel, name, binds, { async }).then((result) => result.rows);
  },

  async execQuery(
    this: DatabaseStatementsDefaultsHost,
    sql: string,
    name: string | null = "SQL",
    binds: unknown[] = [],
    { prepare = false }: { prepare?: boolean } = {},
  ): Promise<Result> {
    return this.internalExecQuery(sql, name, binds, { prepare });
  },

  /**
   * @inventedArm if — PERMANENT
   * @inventedArm databaseVersion — PERMANENT
   * @inventedArm supportsInsertReturning — PERMANENT
   * @inventedArm primaryKey — PERMANENT
   */
  async execInsert(
    this: DatabaseStatementsDefaultsHost,
    sql: string,
    name: string | null = null,
    binds: unknown[] = [],
    pk?: string | string[] | false | null,
    _sequenceName?: string | null,
    returning?: string[] | null,
  ): Promise<Result> {
    await this.databaseVersion;
    if (this.supportsInsertReturning() && pk == null) {
      const tableRef = extractTableRefFromInsertSql.call(this as never, sql);
      if (tableRef) pk = await this.primaryKey(tableRef);
    }
    [sql, binds] = this.sqlForInsert(sql, pk, binds, returning);
    return this.internalExecQuery(sql, name, binds);
  },

  async execDelete(
    this: DatabaseStatementsDefaultsHost,
    sql: string,
    name: string | null = null,
    binds: unknown[] = [],
  ): Promise<number> {
    return this.affectedRows(await this.internalExecute(sql, name, binds));
  },

  async execUpdate(
    this: DatabaseStatementsDefaultsHost,
    sql: string,
    name: string | null = null,
    binds: unknown[] = [],
  ): Promise<number> {
    return this.affectedRows(await this.internalExecute(sql, name, binds));
  },

  isWriteQuery(_sql: string | null): boolean {
    // @nie disposition=keep-as-strategy-hook rails=activerecord/lib/active_record/connection_adapters/abstract/database_statements.rb:118
    throw new NotImplementedError();
  },

  emptyInsertStatementValue,

  cacheableQuery,

  insert,

  create,

  async update(
    this: DatabaseStatementsHost & AbstractAdapter,
    arel: unknown,
    name: string | null = null,
    binds: unknown[] = [],
  ): Promise<number> {
    let sql: string;
    [sql, binds] = toSqlAndBinds.call(this, arel, binds);
    return this.execUpdate(sql, name, binds);
  },

  async delete(
    this: DatabaseStatementsHost & AbstractAdapter,
    arel: unknown,
    name: string | null = null,
    binds: unknown[] = [],
  ): Promise<number> {
    let sql: string;
    [sql, binds] = toSqlAndBinds.call(this, arel, binds);
    return this.execDelete(sql, name, binds);
  },

  rawExecute,
  internalExecute,
  executeBatch,

  toSql,
  toSqlAndBinds,
  queryValue,
  queryValues,
  query,
  execute,
  execInsertAll,
  explain,
  truncate,
  truncateTables,
  get transactionManager(): TransactionManager {
    return (this as unknown as DatabaseStatementsHost)._transactionManager!;
  },
  withinNewTransaction,
  openTransactions,
  currentTransaction,
  beginTransaction,
  commitTransaction,
  rollbackTransaction,
  materializeTransactions,
  disableLazyTransactionsBang,
  enableLazyTransactionsBang,
  dirtyCurrentTransaction,
  isTransactionOpen,
  markTransactionWritten,
  addTransactionRecord,
  beginDbTransaction,
  beginDeferredTransaction,
  transactionIsolationLevels,
  beginIsolatedDbTransaction,
  resetIsolationLevel,
  commitDbTransaction,
  rollbackDbTransaction,
  execRollbackDbTransaction,
  restartDbTransaction,
  execRestartDbTransaction,
  rollbackToSavepoint,
  defaultSequenceName,
  resetSequenceBang,
  insertFixture,
  insertFixturesSet,
  sanitizeLimit,
  withYamlFallback,
  highPrecisionCurrentTimestamp,
  rawExecQuery,
  internalExecQuery,
  performQuery,
  handleWarnings,
  castResult,
  affectedRows,
  preprocessQuery,
  defaultInsertValue,
  buildFixtureSql,
  buildFixtureStatements,
  buildTruncateStatement,
  buildTruncateStatements,
  combineMultiStatements,
  select,
  sqlForInsert,
  lastInsertedId,
  returningColumnValues,
  singleValueFromRows,
  arelFromRelation,
  extractTableRefFromInsertSql,
};

/** @internal */
export function affectedRows(rawResult: any): never {
  // @nie disposition=keep-as-strategy-hook rails=activerecord/lib/active_record/connection_adapters/abstract/database_statements.rb:570
  throw new NotImplementedError();
}

/** @internal */
export function preprocessQuery(this: DatabaseStatementsHost, sql: string | null): string | null {
  if (this.isWriteQuery(sql)) {
    this.ensureWritesAreAllowed(sql);
    markTransactionWritten.call(this);
  }

  for (const transformer of queryTransformers()) {
    sql = transformer.call(sql as string, this);
  }

  return sql;
}

/** @internal */
export function internalExecute(
  this: DatabaseStatementsHost,
  sql: string,
  name: string | null = "SQL",
  binds: unknown[] = [],
  {
    prepare = false,
    async = false,
    allowRetry = false,
    materializeTransactions = true,
  }: {
    prepare?: boolean;
    async?: boolean;
    allowRetry?: boolean;
    materializeTransactions?: boolean;
  } = {},
  block?: (result: unknown) => unknown,
): Promise<unknown> {
  const processed = preprocessQuery.call(this, sql);
  return this.rawExecute(
    processed!,
    name,
    binds,
    prepare,
    async,
    allowRetry,
    materializeTransactions,
  );
}

/** @internal */
export async function executeBatch(
  this: DatabaseStatementsHost,
  statements: string[],
  name: string | null = null,
  {
    allowRetry = false,
    materializeTransactions = true,
  }: { allowRetry?: boolean; materializeTransactions?: boolean } = {},
): Promise<void> {
  for (const statement of statements) {
    await this.rawExecute(statement, name, [], false, false, allowRetry, materializeTransactions);
  }
}

/**
 * @internal
 * @inventedArm if — PERMANENT
 * @inventedArm verifyBang — PERMANENT
 */
export async function buildFixtureSql(
  this: BuildFixtureHost,
  fixtures: Record<string, unknown>[],
  tableName: string,
): Promise<string> {
  if (this.typeMap == null) await this.verifyBang?.();
  const columns = await aryReject(
    Object.entries(await this.schemaCache.columnsHash(tableName)),
    async ([, column]) =>
      (await this.supportsVirtualColumns()) && (column as { isVirtual(): boolean }).isVirtual(),
  );
  const columnNames = columns.map(([name]) => name);

  const valuesList = fixtures.map((fixture) => {
    const unknownColumns = Object.keys(fixture).filter((name) => !columnNames.includes(name));
    if (unknownColumns.length > 0) {
      throw new ActiveRecord.Fixture.FixtureError(
        `table "${tableName}" has no columns named ${unknownColumns.map((name) => rbInspect(name)).join(", ")}.`,
      );
    }

    return columns.map(([name, column]) => {
      if (name in fixture) {
        return withYamlFallback(column.fetchCastType(this).serialize(fixture[name]));
      }
      return this.defaultInsertValue(column);
    });
  });

  const table = new Table(tableName);
  const manager = new InsertManager(table);

  if (valuesList.length === 1) {
    const values = valuesList.shift() as unknown[];
    const newValues: unknown[] = [];
    columnNames.forEach((column, i) => {
      if (values[i] !== DEFAULT_INSERT_VALUE) {
        newValues.push(values[i]);
        manager.columns.push(table.get(column));
      }
    });
    valuesList.push(newValues);
  } else {
    columnNames.forEach((column) => manager.columns.push(table.get(column)));
  }

  manager.values = manager.createValuesList(valuesList);

  return this.visitor.compile(manager.ast);
}

/** @internal */
export async function buildFixtureStatements(
  this: BuildFixtureHost,
  fixtureSet: Record<string, Record<string, unknown>[]>,
): Promise<string[]> {
  const statements: string[] = [];
  for (const [tableName, fixtures] of Object.entries(fixtureSet)) {
    if (fixtures.length === 0) continue;
    const sql = await buildFixtureSql.call(this, fixtures, tableName);
    if (sql != null) statements.push(sql);
  }
  return statements;
}

/** @internal */
export function buildTruncateStatement(
  this: Pick<Quoting, "quoteTableName">,
  tableName: string,
): string {
  return `TRUNCATE TABLE ${this.quoteTableName(tableName)}`;
}

const DEFAULT_INSERT_VALUE = arelSql("DEFAULT");

/** @internal */
export function buildTruncateStatements(
  this: Pick<Quoting, "quoteTableName"> & {
    buildTruncateStatement?(tableName: string): string;
  },
  tableNames: string[],
): string[] {
  return tableNames.map((t) =>
    (this.buildTruncateStatement ?? buildTruncateStatement).call(this, t),
  );
}

/** @internal */
type BuildFixtureHost = Omit<DatabaseStatementsHost, "schemaCache"> &
  Pick<Quoting, "quote" | "quoteTableName" | "quoteColumnName" | "quoteString"> & {
    schemaCache: {
      columnsHash(tableName: string): Promise<
        Record<
          string,
          Pick<Column, "isVirtual"> & {
            fetchCastType(connection: unknown): { serialize(value: unknown): unknown };
          }
        >
      >;
    };
    supportsVirtualColumns(): Promise<boolean>;
    defaultInsertValue(column: unknown): unknown;
    visitor: Visitors.ToSql;
    typeMap?: unknown;
    verifyBang?(): Promise<void>;
  };

/** @internal */
export function combineMultiStatements(totalSql: string[]): string {
  return totalSql.join(";\n");
}

/** @internal */
export function select(
  this: DatabaseStatementsHost,
  sql: string,
  name?: string | null,
  binds: unknown[] = [],
  options?: { prepare?: boolean; async?: unknown; allowRetry?: boolean },
): Promise<Result> | FutureResult | FutureResultComplete {
  const async = options?.async;
  if (async != null && async !== false && this.isAsyncEnabled?.()) {
    if (this.currentTransaction().joinable) {
      throw new AsynchronousQueryInsideTransactionError(
        "Asynchronous queries are not allowed inside transactions",
      );
    }

    sql = this.preprocessQuery!(sql) as string;
    const futureResult = new (async as FutureResultClass)(
      this.pool as unknown as FutureResultPool,
      [sql, name, binds],
      { prepare: options?.prepare },
    );
    if (this.supportsConcurrentConnections?.() && !this.currentTransaction().joinable) {
      futureResult.scheduleBang(ActiveRecord.Base.asynchronousQueriesSession());
      return futureResult;
    } else {
      return futureResult.executeBang(this as FutureResultConnection).then(() => futureResult);
    }
  } else {
    const run = (this.internalExecQuery ?? internalExecQuery).bind(this);
    const result = run(sql, name, binds, {
      prepare: options?.prepare,
      allowRetry: options?.allowRetry,
    });
    if (async != null && async !== false) {
      return result.then((result) => FutureResult.wrap(result));
    } else {
      return result;
    }
  }
}

/**
 * @internal
 * @missingRailsCall primary_key — PERMANENT
 */
export function sqlForInsert(
  this: DatabaseStatementsHost,
  sql: string,
  pk: string | string[] | false | null | undefined,
  binds: unknown[],
  returning: string[] | null | undefined,
): [string, unknown[]] {
  if (this.supportsInsertReturning!()) {
    if (pk == null) {
      const tableRef = extractTableRefFromInsertSql.call(this, sql);
      if (tableRef) pk = this.schemaCache!.getCachedPrimaryKeys(tableRef);
    }

    const returningColumns = returning || wrap(pk as string | string[] | null);

    const returningColumnsStatement = returningColumns
      .map((c) => this.quoteColumnName!(c))
      .join(", ");
    if (returningColumns.some(rtest)) sql = `${sql} RETURNING ${returningColumnsStatement}`;
  }

  return [sql, binds];
}

/** @internal */
export function lastInsertedId(result: Result): unknown {
  return singleValueFromRows(result.rows);
}

/** @internal */
export function returningColumnValues(this: DatabaseStatementsHost, result: Result): unknown[] {
  return [this.lastInsertedId!(result)];
}

/** @internal */
function singleValueFromRows(rows: unknown[][]): unknown {
  const row = rows[0];
  return row == null ? null : (row[0] ?? null);
}

type FutureResultClass = new (
  pool: FutureResultPool,
  args: unknown[],
  kwargs: Record<string, unknown>,
) => FutureResult;

/** @internal */
export function arelFromRelation(relation: unknown): unknown {
  if (relation != null && typeof (relation as any).arel === "function") {
    return (relation as any).arel();
  }
  return relation;
}

/** @internal */
export function extractTableRefFromInsertSql(
  this: DatabaseStatementsHost,
  sql: string,
): string | null {
  const match = sql.match(/into\s("[-A-Za-z0-9_."[\]\s]+"|[A-Za-z0-9_.[\]"]+)\s*/im);
  if (!match) return null;
  return match[1].replace(/"/g, "").trim();
}

export function sanitizeLimit(limit: unknown): number | bigint | Nodes.SqlLiteral {
  if (
    (typeof limit === "number" && Number.isInteger(limit)) ||
    typeof limit === "bigint" ||
    limit instanceof Nodes.SqlLiteral
  ) {
    return limit;
  }
  return kernelInteger(limit);
}
