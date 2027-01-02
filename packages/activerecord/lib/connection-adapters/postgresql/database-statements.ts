import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import { PG } from "@blazetrails/pg";
import type { Connection as PGConnection } from "@blazetrails/pg";
import { ArgumentError, type ValueType } from "@blazetrails/activemodel";
import { sql as arelSql, type Nodes } from "@blazetrails/arel";
import { PreparedStatementCacheExpired, type SQLWarning } from "../../errors.js";
import { Result } from "../../result.js";
import {
  DatabaseStatements,
  combineMultiStatements,
  extractTableRefFromInsertSql,
  transactionIsolationLevels,
  type ExplainOption,
} from "../abstract/database-statements.js";
import { ExplainPrettyPrinter } from "./explain-pretty-printer.js";
import { b } from "@blazetrails/ruby-compat/string/b";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { rbRegMatchP } from "@blazetrails/ruby-compat/regexp";
import type { ConnectionPool, NullPool } from "../abstract/connection-pool.js";
import type { StatementPool } from "../statement-pool.js";
import { AbstractAdapter } from "../abstract-adapter.js";
import { dbWarningsAction } from "../../active-record.js";

const READ_QUERY = AbstractAdapter.buildReadQueryRegexp(
  "close",
  "declare",
  "fetch",
  "move",
  "set",
  "show",
);

/** @internal */
interface CastResultHost {
  getOidType(oid: number, fmod: number, columnName: string, sqlType?: string): Promise<ValueType>;
  /** @internal */
  loadAdditionalTypes(oids?: number[]): Promise<void>;
  typeMap: { isKey(oid: number): boolean };
}

/** @internal */
interface ExplainHost {
  buildExplainClause(options?: ExplainOption[]): Promise<string>;
  toSql(arel: unknown, binds?: unknown[]): string;
  internalExecQuery(sql: string, name?: string | null, binds?: unknown[]): Promise<Result>;
}

export async function explain(
  this: ExplainHost,
  arel: string,
  binds: unknown[] = [],
  options: ExplainOption[] = [],
): Promise<string> {
  const sql = (await this.buildExplainClause(options)) + " " + this.toSql(arel, binds);
  const result = await this.internalExecQuery(sql, "EXPLAIN", binds);
  return new ExplainPrettyPrinter().pp(result);
}

/** @internal */
interface QueryHost {
  internalExecute(
    sql: string,
    name?: string | null,
    binds?: unknown[],
    options?: { allowRetry?: boolean; materializeTransactions?: boolean },
  ): Promise<unknown>;
  /** @internal */
  _typeMapForResults: PG.TypeMapByOid;
}

export async function query(
  this: QueryHost,
  sql: string,
  name: string | null = null,
  {
    allowRetry = true,
    materializeTransactions = true,
  }: { allowRetry?: boolean; materializeTransactions?: boolean } = {},
): Promise<unknown[][]> {
  const result = (await this.internalExecute(sql, name, [], {
    allowRetry,
    materializeTransactions,
  })) as PG.Result;
  return result.mapTypesBang(this._typeMapForResults).values();
}

export function isWriteQuery(sql: string | null): boolean {
  try {
    return !READ_QUERY.test(sql as string);
  } catch (error) {
    if (!(error instanceof ArgumentError)) throw error;
    return !rbRegMatchP(READ_QUERY, b(sql as string));
  }
}

/** @internal */
interface ExecInsertHost extends ThisParameterType<typeof DatabaseStatements.execInsert> {
  quote: LastInsertIdResultHost["quote"];
  isUseInsertReturning(): boolean;
  lock: { synchronize<T>(block: () => Promise<T>): Promise<T> };
  defaultSequenceName(tableRef: string, pk: string | null): Promise<string | null> | string | null;
  /** @internal */
  lastInsertIdResult(sequenceName: string): Promise<Result>;
}

export async function execInsert(
  this: ExecInsertHost,
  sql: string,
  name: string | null = null,
  binds: unknown[] = [],
  pk?: string | false | null,
  sequenceName?: string | null,
  returning?: string[] | null,
): Promise<Result> {
  if (this.isUseInsertReturning() || pk === false) {
    return DatabaseStatements.execInsert.call(this, sql, name, binds, pk, sequenceName, returning);
  }
  return this.lock.synchronize(async () => {
    const result = await this.internalExecQuery(sql, name, binds);
    if (!sequenceName) {
      const tableRef = extractTableRefFromInsertSql.call(this, sql);
      if (tableRef) {
        if (pk == null) pk = (await this.primaryKey(tableRef)) as string | null;
        pk = suppressCompositePrimaryKey(pk as string | string[] | null);
        sequenceName = await this.defaultSequenceName(tableRef, pk);
      }
      if (!sequenceName) return result;
    }
    return this.lastInsertIdResult(sequenceName);
  });
}

/** @internal */
interface TransactionHost {
  internalExecute(
    sql: string,
    name?: string | null,
    binds?: unknown[],
    options?: { allowRetry?: boolean; materializeTransactions?: boolean },
  ): Promise<unknown>;
  /** @internal */
  cancelAnyRunningQuery(): Promise<void>;
}

export async function beginDbTransaction(this: TransactionHost): Promise<unknown> {
  return this.internalExecute("BEGIN", "TRANSACTION", [], {
    allowRetry: true,
    materializeTransactions: false,
  });
}

export async function beginIsolatedDbTransaction(
  this: TransactionHost,
  isolation: string,
): Promise<void> {
  await this.internalExecute(
    `BEGIN ISOLATION LEVEL ${fetch<string>(transactionIsolationLevels(), isolation)}`,
    "TRANSACTION",
    [],
    { allowRetry: true, materializeTransactions: false },
  );
}

export async function commitDbTransaction(this: TransactionHost): Promise<unknown> {
  return this.internalExecute("COMMIT", "TRANSACTION", [], {
    allowRetry: false,
    materializeTransactions: true,
  });
}

export async function execRollbackDbTransaction(this: TransactionHost): Promise<void> {
  await this.cancelAnyRunningQuery();
  await this.internalExecute("ROLLBACK", "TRANSACTION", [], {
    allowRetry: false,
    materializeTransactions: true,
  });
}

export async function execRestartDbTransaction(this: TransactionHost): Promise<void> {
  await this.cancelAnyRunningQuery();
  await this.internalExecute("ROLLBACK AND CHAIN", "TRANSACTION", [], {
    allowRetry: false,
    materializeTransactions: true,
  });
}

export function highPrecisionCurrentTimestamp(): Nodes.SqlLiteral {
  return arelSql("CURRENT_TIMESTAMP");
}

export async function buildExplainClause(options: ExplainOption[] = []): Promise<string> {
  if (options.length === 0) return "EXPLAIN";
  return `EXPLAIN (${options
    .map((option) => (isSymbol(option) ? symbolToS(option) : option))
    .join(", ")
    .toUpperCase()})`;
}

/** @internal */
interface SetConstraintsHost {
  quoteTableName(name: unknown): string;
  execute(sql: string, name?: string | null): Promise<unknown>;
}

export async function setConstraints(
  this: SetConstraintsHost,
  deferred: "deferred" | "immediate",
  ...constraints: (string | undefined)[]
): Promise<void> {
  if (deferred !== "deferred" && deferred !== "immediate") {
    throw new ArgumentError("deferred must be :deferred or :immediate");
  }
  const list =
    constraints.length === 0 ? "ALL" : constraints.map((c) => this.quoteTableName(c)).join(", ");
  await this.execute(`SET CONSTRAINTS ${list} ${deferred.toUpperCase()}`);
}

/** @internal */
interface CancelAnyRunningQueryHost {
  /** @internal */
  _rawConnection: {
    transactionStatus(): number;
    cancel(): Promise<string | null>;
    block(): Promise<boolean>;
  } | null;
}

/**
 * @internal
 * @missingRailsCall new — PERMANENT
 */
export async function cancelAnyRunningQuery(this: CancelAnyRunningQueryHost): Promise<void> {
  try {
    if (
      this._rawConnection == null ||
      IDLE_TRANSACTION_STATUSES.includes(this._rawConnection.transactionStatus())
    ) {
      return;
    }

    await this._rawConnection.cancel();
    await this._rawConnection.block();
  } catch (error) {
    if (!(error instanceof PG.Error)) throw error;
  }
}

const IDLE_TRANSACTION_STATUSES = [PG.PQTRANS_IDLE, PG.PQTRANS_INTRANS, PG.PQTRANS_INERROR];

/** @internal */
export async function performQuery(
  this: PerformQueryHost,
  rawConnection: PGConnection,
  sql: string | null,
  binds: unknown[],
  typeCastedBinds: unknown[],
  {
    prepare,
    notificationPayload,
    batch: _batch = false,
  }: {
    prepare: boolean;
    notificationPayload: Record<string, unknown>;
    batch?: boolean;
  },
): Promise<PG.Result> {
  await this.updateTypemapForDefaultTimezone();
  let result: PG.Result;
  if (prepare) {
    for (;;) {
      try {
        const stmtKey = await this.prepareStatement(sql, binds, rawConnection);
        notificationPayload.statement_name = stmtKey;
        result = await rawConnection.execPrepared(stmtKey, typeCastedBinds);
        break;
      } catch (error) {
        if (!(error instanceof PG.FeatureNotSupported)) throw error;
        if (this.isCachedPlanFailure(error)) {
          if (this.isInTransaction()) {
            throw new PreparedStatementCacheExpired(error.message, { connectionPool: this.pool });
          } else {
            await this.lock.synchronize(async () => {
              await this._statements.delete(this.sqlKey(sql));
            });
            continue;
          }
        }
        throw error;
      }
    }
  } else if (binds == null || binds.length === 0) {
    result = await rawConnection.asyncExec(sql);
  } else {
    result = await rawConnection.execParams(sql, typeCastedBinds);
  }

  this.verifiedBang();
  notificationPayload.affected_rows = result.cmdTuples();
  notificationPayload.row_count = result.ntuples();
  return result;
}

/** @internal */
export interface PerformQueryHost extends HandleWarningsHost {
  updateTypemapForDefaultTimezone(): Promise<true | undefined>;
  prepareStatement(
    sql: string | null,
    binds: unknown[],
    rawConnection: PGConnection,
  ): Promise<string>;
  isCachedPlanFailure(pgerror: {
    result: { resultErrorField(fieldcode: number): string | null } | null;
  }): boolean;
  isInTransaction(): boolean;
  sqlKey(sql: string | null): string;
  /** @internal */
  _statements: StatementPool;
  lock: { synchronize<T>(block: () => Promise<T>): Promise<T> };
  pool: ConnectionPool | NullPool;
  verifiedBang(): void;
  /** @internal */
  handleWarnings(result: unknown, sql: string): Promise<void>;
}

/** @internal */
export async function castResult(this: CastResultHost, result: PG.Result): Promise<Result> {
  let arResult: Result;
  if (result.fields().length === 0) {
    arResult = Result.empty({ affectedRows: result.cmdTuples() });
  } else {
    const fields = result.fields();
    const types: ValueType[] = new Array(fields.length);
    for (let index = 0; index < fields.length; index++) {
      const ftype = result.ftype(index);
      const fmod = result.fmod(index);
      types[index] = await this.getOidType(ftype, fmod, fields[index]);
    }

    arResult = new Result(fields, result.values(), Object.freeze(types), {
      affectedRows: result.cmdTuples(),
    });
  }

  result.clear();
  return arResult;
}

/** @internal */
export function affectedRows(result: PG.Result): number {
  const affectedRows = result.cmdTuples();
  result.clear();
  return affectedRows;
}

/** @internal */
export async function executeBatch(
  this: ExecuteBatchHost,
  statements: string[],
  name: string | null = null,
  {
    allowRetry = false,
    materializeTransactions = true,
  }: { allowRetry?: boolean; materializeTransactions?: boolean } = {},
): Promise<void> {
  await this.rawExecute(
    combineMultiStatements(statements),
    name,
    [],
    false,
    false,
    allowRetry,
    materializeTransactions,
    true,
  );
}

/** @internal */
interface ExecuteBatchHost {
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
}

/** @internal */
export function buildTruncateStatements(
  this: BuildTruncateStatementsHost,
  tableNames: string[],
): string[] {
  return [
    `TRUNCATE TABLE ${tableNames.map((tableName) => this.quoteTableName(tableName)).join(", ")}`,
  ];
}

/** @internal */
interface BuildTruncateStatementsHost {
  quoteTableName(name: unknown): string;
}

/** @internal */
export async function lastInsertIdResult(
  this: LastInsertIdResultHost,
  sequenceName: string,
): Promise<Result> {
  return this.internalExecQuery(`SELECT currval(${this.quote(sequenceName)})`, "SQL");
}

/** @internal */
interface LastInsertIdResultHost {
  internalExecQuery(sql: string, name?: string | null, binds?: unknown[]): Promise<Result>;
  quote(value: unknown): string;
}

/** @internal */
export function returningColumnValues(result: Result): unknown[] | null {
  return result.rows[0] ?? null;
}

/** @internal */
export function suppressCompositePrimaryKey(pk: string | string[] | null): string | null {
  return Array.isArray(pk) ? null : pk;
}

/** @internal */
export async function handleWarnings(
  this: HandleWarningsHost,
  _result: unknown,
  sql: string,
): Promise<void> {
  const warnings = this._noticeReceiverSqlWarnings;
  this._noticeReceiverSqlWarnings = [];

  for (const warning of warnings) {
    if (this.isWarningIgnored(warning as unknown as { message: string })) continue;

    warning.sql = sql;
    await dbWarningsAction()!.call(this, warning);
  }
}

const ACTIONABLE_LEVELS = new Set(["WARNING", "ERROR", "FATAL", "PANIC"]);

/** @internal */
type SqlWarning = SQLWarning;

/** @internal */
interface HandleWarningsHost {
  /** @internal */
  _noticeReceiverSqlWarnings: SqlWarning[];
  /** @internal */
  isWarningIgnored(warning: { message: string; code?: string | number }): boolean;
}

/** @internal */
export function isWarningIgnored(this: IsWarningIgnoredHost | void, warning: SqlWarning): boolean {
  const belowThreshold = !ACTIONABLE_LEVELS.has(warning.level ?? "");
  return belowThreshold || (this?._abstractIsWarningIgnored?.(warning) ?? false);
}

/** @internal */
interface IsWarningIgnoredHost {
  _abstractIsWarningIgnored?(warning: SqlWarning): boolean;
}
