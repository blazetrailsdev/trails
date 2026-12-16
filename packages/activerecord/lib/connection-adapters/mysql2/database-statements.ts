import "../../constants.mysql2-database-statements.generated.js";
import { Result } from "../../result.js";
import { combineMultiStatements, type MaxAllowedPacketHost } from "../mysql/database-statements.js";
import { lastInsertedId as abstractLastInsertedId } from "../abstract/database-statements.js";
import { anybits } from "@blazetrails/ruby-compat/numeric";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbObjIvarGet, rbObjIvarSet } from "@blazetrails/ruby-compat/object";
import type { StatementPool } from "../statement-pool.js";
import {
  Mysql2,
  type Client as Mysql2Client,
  type Mysql2Result,
  type Statement as Mysql2Statement,
} from "@blazetrails/mysql2";
import { defaultTimezone } from "../../active-record.js";
import type { Mysql2Adapter } from "../mysql2-adapter.js";
import { ExplainRegistry } from "../../explain-registry.js";

export interface DatabaseStatementsHost {
  execQuery(sql: string, name?: string | null, binds?: unknown[]): Promise<Result>;
  internalExecQuery(sql: string, name?: string | null, binds?: unknown[]): Promise<Result>;
  preparedStatements?: boolean;
}

/** @internal */
interface PerformQueryHost {
  /** @internal */
  _affectedRowsBeforeWarnings: number | null;
  _statements: StatementPool<Mysql2Statement>;
  isMultiStatementsEnabled(): boolean;
  active(): Promise<boolean>;
  verifiedBang(): void;
}

/** @internal */
interface LastInsertedIdHost {
  _rawConnection: Mysql2Client | null;
  supportsInsertReturning(): boolean;
}

/** @internal */
interface MultiStatementsHost {
  _config?: { flags?: string[] | number };
}

/** @internal */
interface SelectAllHost {
  preparedStatements?: boolean;
  unpreparedStatement<T>(fn: () => Promise<T> | T): Promise<T> | T;
}

export function selectAll(this: SelectAllHost, ...args: unknown[]): unknown {
  if (ExplainRegistry.isCollect() && this.preparedStatements) {
    return this.unpreparedStatement(() => rbCallSuper(this, selectAll, ...args));
  } else {
    return rbCallSuper(this, selectAll, ...args);
  }
}

export const DatabaseStatements = { selectAll };

/** @internal */
interface ExecuteBatchHost extends MaxAllowedPacketHost {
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
export async function executeBatch(
  this: ExecuteBatchHost,
  statements: string[],
  name: string | null = null,
  {
    allowRetry = false,
    materializeTransactions = true,
  }: { allowRetry?: boolean; materializeTransactions?: boolean } = {},
): Promise<void> {
  for (const statement of await combineMultiStatements.call(this, statements)) {
    await this.rawExecute(
      statement,
      name,
      [],
      false,
      false,
      allowRetry,
      materializeTransactions,
      true,
    );
  }
}

/** @internal */
export function lastInsertedId(this: LastInsertedIdHost, result: Result): unknown {
  if (this.supportsInsertReturning()) {
    return abstractLastInsertedId(result);
  }
  return this._rawConnection?.lastId;
}

/** @internal */
export function isMultiStatementsEnabled(this: MultiStatementsHost): boolean {
  const flags = this._config?.flags;

  if (Array.isArray(flags)) {
    return flags.includes("MULTI_STATEMENTS");
  } else {
    return anybits(flags as number, Mysql2.Client.MULTI_STATEMENTS);
  }
}

/** @internal */
export async function performQuery(
  this: PerformQueryHost,
  rawConnection: Mysql2Client,
  sql: string,
  binds: unknown[] | null,
  typeCastedBinds: unknown[],
  {
    prepare,
    notificationPayload,
    batch = false,
  }: {
    prepare: boolean;
    notificationPayload: Record<string, unknown>;
    batch?: boolean;
  },
): Promise<Mysql2Result | null> {
  let resetMultiStatement: true | undefined;
  try {
    if (batch && !this.isMultiStatementsEnabled()) {
      await rawConnection.setServerOption(Mysql2.Client.OPTION_MULTI_STATEMENTS_ON);
      resetMultiStatement = true;
    }

    rawConnection.queryOptions.databaseTimezone = defaultTimezone();

    let result: Mysql2Result | null = null;
    if (binds == null || binds.length === 0) {
      result = await rawConnection.query(sql);
      this._affectedRowsBeforeWarnings = result?.size ?? rawConnection.affectedRows;
    } else if (prepare) {
      let retryCount = 1;
      for (;;) {
        try {
          const stmt =
            this._statements.get(sql) ??
            (await this._statements.set(sql, await rawConnection.prepare(sql)));
          result = await stmt.execute(...typeCastedBinds);
          this._affectedRowsBeforeWarnings = stmt.affectedRows;
          break;
        } catch (error) {
          if (!(error instanceof Mysql2.Error)) throw error;
          await this._statements.delete(sql);
          if (
            error.errorNumber === (this.constructor as typeof Mysql2Adapter).ER_UNKNOWN_STMT_HANDLER
          ) {
            if (retryCount > 0) {
              retryCount -= 1;
              continue;
            }
          }
          throw error;
        }
      }
    } else {
      const stmt = await rawConnection.prepare(sql);
      try {
        result = await stmt.execute(...typeCastedBinds);
        this._affectedRowsBeforeWarnings = stmt.affectedRows;
        if (result != null) {
          rbObjIvarSet(result, "@_ar_stmt_to_close", stmt);
        } else {
          stmt.close();
        }
      } catch (e) {
        if (!(e instanceof Mysql2.Error)) throw e;
        stmt.close();
        throw e;
      }
    }

    notificationPayload["affected_rows"] = this._affectedRowsBeforeWarnings;
    notificationPayload["row_count"] = result?.size ?? 0;

    rawConnection.abandonResultsBang();

    this.verifiedBang();
    return result;
  } finally {
    if (resetMultiStatement && (await this.active())) {
      await rawConnection.setServerOption(Mysql2.Client.OPTION_MULTI_STATEMENTS_OFF);
    }
  }
}

/** @internal */
export function castResult(
  this: { _affectedRowsBeforeWarnings: number | null },
  rawResult: Mysql2Result<unknown[]> | null,
): Result {
  if (rawResult == null) return Result.empty({ affectedRows: this._affectedRowsBeforeWarnings });

  const fields = rawResult.fields;

  let result: Result;
  if (fields.length === 0) {
    result = Result.empty({ affectedRows: this._affectedRowsBeforeWarnings });
  } else {
    result = new Result(fields, rawResult.toA());
  }

  freeRawResult(rawResult);

  return result;
}

/** @internal */
export function affectedRows(
  this: { _affectedRowsBeforeWarnings: number | null },
  rawResult: Mysql2Result | null,
): number | null {
  if (rawResult != null) freeRawResult(rawResult);

  return this._affectedRowsBeforeWarnings;
}

/** @internal */
export function freeRawResult(rawResult: Mysql2Result): void {
  rawResult.free();
  const stmt = rbObjIvarGet(rawResult, "@_ar_stmt_to_close") as Mysql2Statement | null;
  if (stmt != null) stmt.close();
}
