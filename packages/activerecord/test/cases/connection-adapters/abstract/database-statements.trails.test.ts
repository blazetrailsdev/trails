import type { Column } from "../../../../lib/connection-adapters/column.js";
import { describe, it, expect } from "vitest";
import { sql as arelSql, Visitors } from "@blazetrails/arel";
import { testConnection } from "@blazetrails/arel/test/support/connection.js";
import { ArgumentError } from "@blazetrails/activemodel";
import { Hash, hashAset } from "@blazetrails/ruby-compat/hash";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { Rollback, StatementInvalid } from "../../../../lib/errors.js";
import { FixtureError } from "../../../../lib/fixtures.js";
import { defaultInsertValue as sqliteDefaultInsertValue } from "../../../../lib/connection-adapters/sqlite3/database-statements.js";
import { defaultInsertValue as mysqlDefaultInsertValue } from "../../../../lib/connection-adapters/mysql/database-statements.js";
import {
  buildFixtureSql,
  insertFixture,
  buildFixtureStatements,
  buildTruncateStatement,
  buildTruncateStatements,
  combineMultiStatements,
  toSql,
  toSqlAndBinds,
  explain,
  transaction,
  transactionIsolationLevels,
  beginDbTransaction,
  beginDeferredTransaction,
  beginIsolatedDbTransaction,
  commitDbTransaction,
  execRollbackDbTransaction,
  execRestartDbTransaction,
  resetIsolationLevel,
  rollbackToSavepoint,
  defaultSequenceName,
  emptyInsertStatementValue,
  lastInsertedId,
  sanitizeLimit,
  withYamlFallback,
  highPrecisionCurrentTimestamp,
  markTransactionWritten,
  isTransactionOpen,
  performQuery,
  handleWarnings,
  preprocessQuery,
  select,
  sqlForInsert,
  arelFromRelation,
  extractTableRefFromInsertSql,
  defaultInsertValue,
  returningColumnValues,
  DatabaseStatements,
  castResult,
  affectedRows,
  internalExecute,
  rawExecute,
  type DatabaseStatementsHost,
} from "../../../../lib/connection-adapters/abstract/database-statements.js";
import {
  Transaction,
  TransactionManager,
} from "../../../../lib/connection-adapters/abstract/transaction.js";
import { Result } from "../../../../lib/result.js";
import type { QueryTransformer } from "../../../../lib/query-transformers.js";
import type { Quoting } from "../../../../lib/connection-adapters/abstract/quoting.js";
import { fixtures } from "../../../support/use-fixtures.js";
import { newSqlitePool } from "../../../support/pooled-sqlite-adapter.js";
import { queryTransformers } from "../../../../lib/active-record.js";
import { resultFromRowHashes } from "../../../support/result-from-row-hashes.js";

const pool = newSqlitePool();

const log: NonNullable<DatabaseStatementsHost["log"]> = async (
  _sql,
  _name,
  _binds,
  _typeCastedBinds,
  _isAsync,
  _allowRetry,
  block,
) => {
  try {
    return await block({ row_count: 0 });
  } catch (e) {
    if (e instanceof StatementInvalid) throw e.setQuery(_sql, _binds);
    throw e;
  }
};

const typeCastedBinds: DatabaseStatementsHost["typeCastedBinds"] = (binds) => binds ?? [];

const hostDefaults: Pick<
  DatabaseStatementsHost,
  | "execute"
  | "executeBatch"
  | "disableReferentialIntegrity"
  | "transaction"
  | "buildTruncateStatements"
  | "currentTransaction"
  | "withinNewTransaction"
  | "dirtyCurrentTransaction"
  | "castResult"
  | "affectedRows"
  | "isWriteQuery"
  | "internalExecute"
  | "rawExecute"
  | "openTransactions"
  | "transactionIsolationLevels"
  | "ensureWritesAreAllowed"
> = {
  currentTransaction: () => TransactionManager.NULL_TRANSACTION,
  openTransactions: () => 0,
  transactionIsolationLevels: DatabaseStatements.transactionIsolationLevels,
  ensureWritesAreAllowed: () => {},
  withinNewTransaction: async (_options, block) => block(),
  dirtyCurrentTransaction: () => {},
  castResult,
  affectedRows,
  isWriteQuery: DatabaseStatements.isWriteQuery,
  execute: async () => undefined,
  buildTruncateStatements,
  executeBatch: async () => undefined,
  disableReferentialIntegrity: async (fn) => {
    await fn();
  },
  transaction: async (fn) => fn(),
  internalExecute,
  rawExecute,
};

describe("DatabaseStatements", () => {
  fixtures({});
  describe("toSql", () => {
    it("returns string SQL unchanged", () => {
      expect(toSql("SELECT 1")).toBe("SELECT 1");
    });

    it("unwraps ast property", () => {
      const arel = { ast: arelSql("SELECT 1") };
      expect(toSql(arel)).toBe("SELECT 1");
    });
  });

  describe("toSqlAndBinds", () => {
    it("returns string SQL with binds and defaults", () => {
      const [sql, binds, preparable, allowRetry] = toSqlAndBinds("SELECT 1");
      expect(sql).toBe("SELECT 1");
      expect(binds).toEqual([]);
      expect(preparable).toBeNull();
      expect(allowRetry).toBe(false);
    });

    it("passes through provided binds", () => {
      const [, binds] = toSqlAndBinds("SELECT ?", [42]);
      expect(binds).toEqual([42]);
    });
  });

  describe("transaction", () => {
    it("wraps block in begin/commit on success", async () => {
      const calls: string[] = [];
      const host: DatabaseStatementsHost = {
        ...hostDefaults,
        log,
        pool,
        typeCastedBinds,
        async withinNewTransaction(_options, block) {
          calls.push("begin");
          try {
            const value = await block();
            calls.push("commit");
            return value;
          } catch (e) {
            calls.push("rollback");
            throw e;
          }
        },
      };

      const result = await transaction.call(host, async () => {
        calls.push("body");
        return 42;
      });
      expect(result).toBe(42);
      expect(calls).toEqual(["begin", "body", "commit"]);
    });

    it("catches Rollback errors and returns undefined", async () => {
      const host: DatabaseStatementsHost = {
        ...hostDefaults,
        log,
        pool,
        typeCastedBinds,
        beginDbTransaction: async () => {},
        commitDbTransaction: async () => {},
        rollbackDbTransaction: async () => {},
      };
      const result = await transaction.call(host, async () => {
        throw new Rollback();
      });
      expect(result).toBeUndefined();
    });
  });

  describe("explain", () => {
    it("raises not implemented", () => {
      expect(() => explain("SELECT 1")).toThrow();
    });
  });

  describe("transaction isolation", () => {
    it("transaction isolation levels", () => {
      const levels = transactionIsolationLevels();
      expect(levels[":read_uncommitted"]).toBe("READ UNCOMMITTED");
      expect(levels[":read_committed"]).toBe("READ COMMITTED");
      expect(levels[":repeatable_read"]).toBe("REPEATABLE READ");
      expect(levels[":serializable"]).toBe("SERIALIZABLE");
    });

    it("begin deferred transaction forwards the isolation level name verbatim", async () => {
      const seen: string[] = [];
      const host = {
        beginIsolatedDbTransaction: async (isolation: string) => {
          seen.push(isolation);
        },
      };
      await beginDeferredTransaction.call(host as never, ":read_committed");
      await beginDeferredTransaction.call(host as never, ":bogus");
      expect(seen).toEqual([":read_committed", ":bogus"]);
    });

    it("begin isolated db transaction raises by default", async () => {
      await expect(beginIsolatedDbTransaction.call(undefined, ":serializable")).rejects.toThrow(
        "adapter does not support setting transaction isolation",
      );
    });
  });

  describe("transaction lifecycle no-ops", () => {
    it("begin db transaction is a no-op", async () => {
      await expect(beginDbTransaction()).resolves.toBeUndefined();
    });

    it("commit db transaction is a no-op", async () => {
      await expect(commitDbTransaction()).resolves.toBeUndefined();
    });

    it("exec rollback db transaction is a no-op", async () => {
      await expect(execRollbackDbTransaction()).resolves.toBeUndefined();
    });

    it("exec restart db transaction is a no-op", async () => {
      await expect(execRestartDbTransaction()).resolves.toBeUndefined();
    });

    it("reset isolation level is a no-op", () => {
      expect(resetIsolationLevel()).toBeUndefined();
    });
  });

  describe("rollback to savepoint", () => {
    it("delegates to execRollbackToSavepoint on host", async () => {
      let savedName: string | undefined;
      const host = {
        execRollbackToSavepoint: async (name?: string) => {
          savedName = name;
        },
      } as unknown as DatabaseStatementsHost;
      await rollbackToSavepoint.call(host as never, "sp1");
      expect(savedName).toBe("sp1");
    });
  });

  describe("mark transaction written", () => {
    it("sets written on open transaction for write queries", () => {
      const txn = { open: true, written: false } as unknown as Transaction;
      const host: DatabaseStatementsHost = {
        ...hostDefaults,
        log,
        pool,
        typeCastedBinds,
        currentTransaction: () => txn,
        isWriteQuery: () => true,
      };
      markTransactionWritten.call(host);
      expect(txn.written).toBe(true);
    });

    it("does not set written on a closed transaction", () => {
      const txn = { open: false, written: false } as unknown as Transaction;
      const host: DatabaseStatementsHost = {
        ...hostDefaults,
        log,
        pool,
        typeCastedBinds,
        currentTransaction: () => txn,
      };
      markTransactionWritten.call(host);
      expect(txn.written).toBe(false);
    });
  });

  describe("is transaction open", () => {
    it("returns true when transaction is open", () => {
      const host: DatabaseStatementsHost = {
        ...hostDefaults,
        log,
        pool,
        typeCastedBinds,
        currentTransaction: () => ({ open: true }) as unknown as Transaction,
      };
      expect(isTransactionOpen.call(host)).toBe(true);
    });

    it("returns false when no transaction", () => {
      const host: DatabaseStatementsHost = {
        ...hostDefaults,
        log,
        pool,
        typeCastedBinds,
        currentTransaction: () => ({ open: false }) as unknown as Transaction,
      };
      expect(isTransactionOpen.call(host)).toBe(false);
    });
  });

  describe("internalExecQuery", () => {
    it("delegates to internalExecute when available", async () => {
      const { internalExecQuery } =
        await import("../../../../lib/connection-adapters/abstract/database-statements.js");
      const host = {
        log,
        typeCastedBinds,
        internalExecute: async () => ({ rows: [[1]] }),
        castResult: (raw: { rows: unknown[][] }) => new Result([], raw.rows),
      } as unknown as DatabaseStatementsHost;
      const result = await internalExecQuery.call(host, "SELECT 1", "SQL");
      expect((result as any).rows).toEqual([[1]]);
    });

    it("logs the query once and reports row_count off the yielded payload", async () => {
      const { rawExecute, rawExecQuery } =
        await import("../../../../lib/connection-adapters/abstract/database-statements.js");
      const payloads: { row_count: number }[] = [];
      const host = {
        typeCastedBinds,
        log: async (
          sql: string,
          name: string | null | undefined,
          binds: unknown[],
          _tcBinds: unknown[],
          _isAsync: boolean,
          _allowRetry: boolean,
          block: (payload: any) => Promise<unknown>,
        ) => {
          const payload = { sql, name, binds, row_count: 0 };
          payloads.push(payload);
          return block(payload);
        },
        withRawConnection: async (_opts: unknown, block: (conn: unknown) => Promise<unknown>) =>
          block(null),
        handleWarnings,
        performQuery: (
          _conn: unknown,
          _sql: string,
          _binds: unknown[],
          _tcBinds: unknown[],
          options: { notificationPayload?: { row_count: number } },
        ) => {
          options.notificationPayload!.row_count = 2;
          return { rows: [[1], [2]], columns: ["id"] };
        },
        castResult: (raw: any) => new Result(raw.columns, raw.rows),
      } as unknown as DatabaseStatementsHost;
      host.rawExecute = rawExecute.bind(host);

      const result = await rawExecQuery.call(host, "SELECT id FROM t", "SQL", []);
      expect(result.length).toBe(2);
      expect(payloads.length).toBe(1);
      expect(payloads[0].row_count).toBe(2);
    });

    it("forwards prepare and async on to raw_execute", async () => {
      const { rawExecute, rawExecQuery } =
        await import("../../../../lib/connection-adapters/abstract/database-statements.js");
      let loggedAsync: boolean | undefined;
      let preparedWith: boolean | undefined;
      const host = {
        typeCastedBinds,
        log: async (
          _sql: string,
          _name: string | null | undefined,
          _binds: unknown[],
          _tcBinds: unknown[],
          isAsync: boolean,
          _allowRetry: boolean,
          block: (payload: any) => Promise<unknown>,
        ) => {
          loggedAsync = isAsync;
          return block({ row_count: 0 });
        },
        withRawConnection: async (_opts: unknown, block: (conn: unknown) => Promise<unknown>) =>
          block(null),
        handleWarnings,
        performQuery: (
          _conn: unknown,
          _sql: string,
          _binds: unknown[],
          _tcBinds: unknown[],
          options: { prepare?: boolean },
        ) => {
          preparedWith = options.prepare;
          return { rows: [[1]], columns: ["id"] };
        },
        castResult: (raw: any) => new Result(raw.columns, raw.rows),
      } as unknown as DatabaseStatementsHost;
      host.rawExecute = rawExecute.bind(host);

      await rawExecQuery.call(host, "SELECT id FROM t", "SQL", [], {
        prepare: true,
        async: true,
      });
      expect(preparedWith).toBe(true);
      expect(loggedAsync).toBe(true);
    });

    it("attaches sql and binds to a translated StatementInvalid via set_query", async () => {
      const { internalExecQuery } =
        await import("../../../../lib/connection-adapters/abstract/database-statements.js");
      const host = {
        log,
        typeCastedBinds,
        internalExecute: async (sql: string, name: string | null, binds?: unknown[]) =>
          log(sql, name, binds ?? [], [], false, false, async () => {
            throw new StatementInvalid("duplicate key value violates unique constraint");
          }),
      } as unknown as DatabaseStatementsHost;
      const binds = [1, "x"];
      const err = await internalExecQuery
        .call(host, "INSERT INTO t (id, name) VALUES ($1, $2)", "SQL", binds)
        .then(
          () => null,
          (e) => e,
        );
      expect(err).toBeInstanceOf(StatementInvalid);
      expect(err.sql).toBe("INSERT INTO t (id, name) VALUES ($1, $2)");
      expect(err.binds).toEqual(binds);
    });

    it("does not overwrite sql and binds already set on a StatementInvalid", async () => {
      const { internalExecQuery } =
        await import("../../../../lib/connection-adapters/abstract/database-statements.js");
      const host = {
        log,
        typeCastedBinds,
        internalExecute: async (sql: string, name: string | null, binds?: unknown[]) =>
          log(sql, name, binds ?? [], [], false, false, async () => {
            throw new StatementInvalid("boom", { sql: "ORIGINAL", binds: [99] });
          }),
      } as unknown as DatabaseStatementsHost;
      const err = await internalExecQuery.call(host, "OUTER SQL", "SQL", [1]).then(
        () => null,
        (e) => e,
      );
      expect(err.sql).toBe("ORIGINAL");
      expect(err.binds).toEqual([99]);
    });
  });

  describe("insertFixturesSet", () => {
    it("executes deletes and inserts wrapped in transaction", async () => {
      const executed: string[] = [];
      let transactionUsed = false;
      const { insertFixturesSet } =
        await import("../../../../lib/connection-adapters/abstract/database-statements.js");
      const host = {
        ...hostDefaults,
        pool,
        typeCastedBinds,
        log,
        schemaCache: {
          columnsHash: async () => ({
            name: {
              name: "name",
              fetchCastType: (connection: { lookupCastType(sqlType: null): unknown }) =>
                connection.lookupCastType(null),
            },
          }),
        },
        lookupCastType: () => ({ serialize: (value: unknown) => value }),
        supportsVirtualColumns: async () => false,
        defaultInsertValue,
        get visitor() {
          return new Visitors.ToSql(this as unknown as Visitors.ArelConnection);
        },
        executeBatch: async (statements: string[]) => {
          executed.push(...statements);
        },
        transaction: async <T>(fn: (tx?: unknown) => Promise<T> | T) => {
          transactionUsed = true;
          await fn();
          return undefined;
        },
        quote: (v: unknown) => (typeof v === "string" ? `'${v}'` : String(v)),
        quoteTableName: (n: string) => `"${n}"`,
        quoteColumnName: (n: string) => `"${n}"`,
        quoteString: (v: string) => v.replace(/'/g, "''"),
      } as unknown as ThisParameterType<typeof insertFixturesSet>;

      await insertFixturesSet.call(
        host,
        {
          users: [{ name: "Alice" }],
        },
        ["old_table"],
      );

      expect(transactionUsed).toBe(true);
      expect(executed[0]).toMatch(/DELETE FROM/);
      expect(executed[1]).toMatch(/INSERT INTO/);
    });
  });

  describe("truncateTables", () => {
    it("truncates the filtered tables through disableReferentialIntegrity", async () => {
      const { truncateTables } =
        await import("../../../../lib/connection-adapters/abstract/database-statements.js");
      const executed: string[] = [];
      let wrapped = false;
      const host: DatabaseStatementsHost & Pick<Quoting, "quoteTableName"> = {
        ...hostDefaults,
        pool,
        typeCastedBinds,
        executeBatch: async (statements: string[]) => {
          executed.push(...statements);
        },
        disableReferentialIntegrity: async <T>(fn: () => Promise<T>) => {
          wrapped = true;
          return await fn();
        },
        quoteTableName: (n: string) => `"${n}"`,
      };

      await truncateTables.call(host, "users", "posts", "schema_migrations");

      expect(wrapped).toBe(true);
      expect(executed).toEqual(['TRUNCATE TABLE "users"', 'TRUNCATE TABLE "posts"']);
    });
  });

  describe("truncate / insertFixture quoter dispatch", () => {
    type QuoterHost = DatabaseStatementsHost &
      Required<Pick<DatabaseStatementsHost, "execute">> &
      Pick<Quoting, "quote" | "quoteTableName" | "quoteColumnName">;

    function makeHost(): {
      host: QuoterHost;
      executed: Array<{ sql: string; name?: string | null; receiver: unknown }>;
    } {
      const executed: Array<{ sql: string; name?: string | null; receiver: unknown }> = [];
      const host: QuoterHost = {
        ...hostDefaults,
        pool,
        typeCastedBinds,
        async execute(sql: string, name?: string | null) {
          executed.push({ sql, name, receiver: this });
        },
        quote: (v: unknown) => (typeof v === "string" ? `'${v}'` : String(v)),
        quoteTableName: (n: string) => `\`${n}\``,
        quoteColumnName: (n: string) => `\`${n}\``,
      };
      return { host, executed };
    }

    it("truncate dispatches quoteTableName via this and forwards name to execute", async () => {
      const { truncate } =
        await import("../../../../lib/connection-adapters/abstract/database-statements.js");
      const { host, executed } = makeHost();
      await truncate.call(host, "users", "Custom Truncate");
      expect(executed).toEqual([
        { sql: "TRUNCATE TABLE `users`", name: "Custom Truncate", receiver: host },
      ]);
    });
  });

  describe("utility methods", () => {
    it("default sequence name returns null", () => {
      expect(defaultSequenceName("users", "id")).toBeNull();
    });

    it("empty insert statement value", () => {
      expect(emptyInsertStatementValue()).toBe("DEFAULT VALUES");
    });

    it("sanitize limit with integer", () => {
      expect(sanitizeLimit(10)).toBe(10);
      expect(sanitizeLimit(3.9)).toBe(3);
      expect(sanitizeLimit(-3.9)).toBe(-3);
    });

    it("sanitize limit with string integer", () => {
      expect(sanitizeLimit("10")).toBe(10);
      expect(sanitizeLimit("012")).toBe(10);
      expect(sanitizeLimit("0x1f")).toBe(31);
      expect(sanitizeLimit("0b101")).toBe(5);
      expect(sanitizeLimit("0o17")).toBe(15);
      expect(sanitizeLimit("0d19")).toBe(19);
      expect(sanitizeLimit("1_000")).toBe(1000);
      expect(sanitizeLimit("0_1")).toBe(1);
      expect(sanitizeLimit(" 12 ")).toBe(12);
      expect(sanitizeLimit("-0x10")).toBe(-16);
    });

    it("sanitize limit with invalid value", () => {
      for (const bad of ["abc", "1__0", "1e3", "12.5", "08", "0b2", "0xg", "_1", "1_", "--5"]) {
        expect(() => sanitizeLimit(bad)).toThrow(ArgumentError);
      }
      expect(() => sanitizeLimit(null)).toThrow(TypeError);
      expect(() => sanitizeLimit(null)).toThrow("can't convert nil into Integer");
      expect(() => sanitizeLimit([1])).toThrow("can't convert Array into Integer");
      expect(() => sanitizeLimit(true)).toThrow("can't convert true into Integer");
      expect(() => sanitizeLimit(NaN)).toThrow(
        expect.objectContaining({ name: "FloatDomainError", message: "NaN" }),
      );
      expect(() => sanitizeLimit(Infinity)).toThrow(
        expect.objectContaining({ name: "FloatDomainError", message: "Infinity" }),
      );
    });

    it("with yaml fallback passes scalar through", () => {
      expect(withYamlFallback("hello")).toBe("hello");
      expect(withYamlFallback(42)).toBe(42);
      expect(withYamlFallback(null)).toBeNull();
    });

    it("with yaml fallback converts objects to YAML", () => {
      expect(withYamlFallback({ a: 1 })).toBe("---\na: 1\n");
      expect(withYamlFallback([1, 2])).toBe("---\n- 1\n- 2\n");
      const hash = new Hash();
      hashAset(hash, "a", 1);
      expect(withYamlFallback(hash)).toBe("---\na: 1\n");
    });

    it("with yaml fallback passes Temporal values through unchanged (not serialized to '{}')", () => {
      const instant = Temporal.Instant.from("2026-04-26T14:23:55Z");
      expect(withYamlFallback(instant)).toBe(instant);
      const pdt = Temporal.PlainDateTime.from("2026-04-26T14:23:55");
      expect(withYamlFallback(pdt)).toBe(pdt);
    });

    it("high precision current timestamp returns Arel SQL literal", () => {
      const result = highPrecisionCurrentTimestamp();
      expect(new Visitors.ToSql(testConnection).compile(result)).toBe("CURRENT_TIMESTAMP");
    });
  });
});

describe("performQuery", () => {
  it("raises NotImplementedError — subclasses must override", () => {
    expect(() =>
      performQuery.call({} as DatabaseStatementsHost, null, "SELECT 1", [], [], {
        prepare: false,
      }),
    ).toThrow(NotImplementedError);
  });
});

describe("preprocessQuery", () => {
  it("returns sql unchanged when no write guard or transaction", () => {
    const host: DatabaseStatementsHost = {
      ...hostDefaults,
      pool,
      typeCastedBinds,
      log,
      isWriteQuery: () => false,
    };
    expect(preprocessQuery.call(host, "SELECT 1")).toBe("SELECT 1");
  });

  it("calls ensureWritesAreAllowed on the host for a write query", () => {
    let checked: string | null | undefined;
    const host: DatabaseStatementsHost = {
      ...hostDefaults,
      log,
      pool,
      typeCastedBinds,
      isWriteQuery: () => true,
      ensureWritesAreAllowed(sql) {
        checked = sql;
      },
    };
    preprocessQuery.call(host, "DELETE FROM users");
    expect(checked).toBe("DELETE FROM users");
  });

  describe("queryTransformers loop", () => {
    function withTransformers(transformers: QueryTransformer[], fn: () => void): void {
      const saved = queryTransformers().slice();
      queryTransformers().length = 0;
      queryTransformers().push(...transformers);
      try {
        fn();
      } finally {
        queryTransformers().length = 0;
        queryTransformers().push(...saved);
      }
    }

    it("applies registered transformers in order, threading the connection", () => {
      const host: DatabaseStatementsHost = {
        ...hostDefaults,
        pool,
        typeCastedBinds,
        log,
        isWriteQuery: () => false,
      };
      const seen: unknown[] = [];
      withTransformers(
        [
          {
            ...hostDefaults,
            call(sql, connection) {
              seen.push(connection);
              return `${sql} /*a*/`;
            },
          },
          { call: (sql) => `${sql} /*b*/` },
        ],
        () => {
          expect(preprocessQuery.call(host, "SELECT 1")).toBe("SELECT 1 /*a*/ /*b*/");
        },
      );
      expect(seen).toEqual([host]);
    });

    it("still tags the outer sql when a transformer re-enters preprocessQuery", () => {
      const host: DatabaseStatementsHost = {
        ...hostDefaults,
        pool,
        typeCastedBinds,
        log,
        isWriteQuery: () => false,
      };
      let nested = "";
      let depth = 0;
      withTransformers(
        [
          {
            ...hostDefaults,
            call(sql) {
              if (depth === 0) {
                depth++;
                nested = preprocessQuery.call(host, "SELECT inner") as string;
              }
              return `${sql} /*outer*/`;
            },
          },
        ],
        () => {
          expect(preprocessQuery.call(host, "SELECT 1")).toBe("SELECT 1 /*outer*/");
        },
      );
      expect(nested).toBe("SELECT inner /*outer*/");
    });
  });
});

describe("select", () => {
  it("delegates to internalExecQuery and returns a Result", async () => {
    const host: DatabaseStatementsHost = {
      ...hostDefaults,
      log,
      pool,
      typeCastedBinds,
      async internalExecute(_sql, _name, _binds) {
        return [{ id: 1 }];
      },
      castResult: (raw) => resultFromRowHashes(raw as Record<string, unknown>[]),
    };
    const result = await select.call(host, "SELECT 1");
    expect(result).toBeInstanceOf(Result);
  });
});

describe("execInsert", () => {
  function makeInsertHost(supportsReturning: boolean) {
    const host: DatabaseStatementsHost = {
      ...hostDefaults,
      log,
      pool,
      typeCastedBinds,
      supportsInsertReturning: () => supportsReturning,
      quoteColumnName: (c) => `"${c}"`,
      schemaCache: { getCachedPrimaryKeys: () => null },
    };
    return host;
  }

  it("appends RETURNING via sqlForInsert when adapter supports it", async () => {
    const [sql] = sqlForInsert.call(
      makeInsertHost(true),
      "INSERT INTO t (x) VALUES (1)",
      "id",
      [],
      null,
    );
    expect(sql).toBe(`INSERT INTO t (x) VALUES (1) RETURNING "id"`);
  });

  it("passes sql unchanged when adapter does not support RETURNING", async () => {
    const [sql] = sqlForInsert.call(
      makeInsertHost(false),
      "INSERT INTO t (x) VALUES (1)",
      "id",
      [],
      null,
    );
    expect(sql).toBe("INSERT INTO t (x) VALUES (1)");
  });

  it("uses explicit returning list when provided", async () => {
    const [sql] = sqlForInsert.call(
      makeInsertHost(true),
      "INSERT INTO t (x) VALUES (1)",
      null,
      [],
      ["id", "created_at"],
    );
    expect(sql).toContain('RETURNING "id", "created_at"');
  });
});

describe("internal_exec_query is a virtual call", () => {
  function makeOverrideHost() {
    const seen: string[] = [];
    const host: DatabaseStatementsHost = {
      ...hostDefaults,
      pool,
      typeCastedBinds,
      supportsInsertReturning: () => false,
      quoteColumnName: (c) => `"${c}"`,
      async internalExecQuery(sql: string) {
        seen.push(sql);
        return new Result(["overridden"], [[1]]);
      },
      async internalExecute() {
        throw new Error("module-level internalExecQuery ran instead of the override");
      },
    };
    return { host, seen };
  }

  it("execQuery reaches the adapter override", async () => {
    const { host, seen } = makeOverrideHost();
    const result = await DatabaseStatements.execQuery.call(host as never, "SELECT 1");
    expect(result.columns).toEqual(["overridden"]);
    expect(seen).toEqual(["SELECT 1"]);
  });

  it("select reaches the adapter override", async () => {
    const { host, seen } = makeOverrideHost();
    const result = await select.call(host, "SELECT 2");
    expect(result.columns).toEqual(["overridden"]);
    expect(seen).toEqual(["SELECT 2"]);
  });
});

describe("sqlForInsert", () => {
  it("returns sql and binds unchanged when adapter does not support RETURNING", async () => {
    const host: DatabaseStatementsHost = {
      ...hostDefaults,
      pool,
      typeCastedBinds,
      log,
      supportsInsertReturning: () => false,
    };
    const [sql, binds] = sqlForInsert.call(host, "INSERT INTO t (x) VALUES (1)", "id", [], null);
    expect(sql).toBe("INSERT INTO t (x) VALUES (1)");
    expect(binds).toEqual([]);
  });

  it("appends RETURNING clause when pk is supplied and adapter supports it", async () => {
    const host: DatabaseStatementsHost = {
      ...hostDefaults,
      log,
      pool,
      typeCastedBinds,
      supportsInsertReturning: () => true,
      quoteColumnName: (c) => `"${c}"`,
    };
    const [sql] = sqlForInsert.call(host, "INSERT INTO t (x) VALUES (1)", "id", [], null);
    expect(sql).toBe(`INSERT INTO t (x) VALUES (1) RETURNING "id"`);
  });

  it("uses explicit returning list when provided", async () => {
    const host: DatabaseStatementsHost = {
      ...hostDefaults,
      log,
      pool,
      typeCastedBinds,
      supportsInsertReturning: () => true,
      quoteColumnName: (c) => `"${c}"`,
      schemaCache: { getCachedPrimaryKeys: () => null },
    };
    const [sql] = sqlForInsert.call(
      host,
      "INSERT INTO t (x) VALUES (1)",
      null,
      [],
      ["id", "created_at"],
    );
    expect(sql).toContain('RETURNING "id", "created_at"');
  });

  it("infers a composite primary key from the warm schema cache when pk is nil", () => {
    const host: DatabaseStatementsHost = {
      ...hostDefaults,
      log,
      pool,
      typeCastedBinds,
      supportsInsertReturning: () => true,
      quoteColumnName: (c) => `"${c}"`,
      schemaCache: { getCachedPrimaryKeys: (t) => (t === "t" ? ["shop_id", "id"] : null) },
    };
    const [sql] = sqlForInsert.call(host, "INSERT INTO t (x) VALUES (1)", null, [], null);
    expect(sql).toBe(`INSERT INTO t (x) VALUES (1) RETURNING "shop_id", "id"`);
  });

  it("does NOT append pk-derived RETURNING when pk is false (Rails opt-out)", async () => {
    const host: DatabaseStatementsHost = {
      ...hostDefaults,
      log,
      pool,
      typeCastedBinds,
      supportsInsertReturning: () => true,
      quoteColumnName: (c) => `"${c}"`,
      schemaCache: {
        getCachedPrimaryKeys: () => {
          throw new Error("getCachedPrimaryKeys() must not be called when pk=false");
        },
      },
    };
    const [sql] = sqlForInsert.call(host, "INSERT INTO t (x) VALUES (1)", false, [], null);
    expect(sql).toBe("INSERT INTO t (x) VALUES (1)");
  });

  it("still honours explicit returning list when pk=false", async () => {
    const host: DatabaseStatementsHost = {
      ...hostDefaults,
      log,
      pool,
      typeCastedBinds,
      supportsInsertReturning: () => true,
      quoteColumnName: (c) => `"${c}"`,
    };
    const [sql] = sqlForInsert.call(
      host,
      "INSERT INTO t (x) VALUES (1)",
      false,
      [],
      ["created_at"],
    );
    expect(sql).toBe(`INSERT INTO t (x) VALUES (1) RETURNING "created_at"`);
  });
});

describe("arelFromRelation", () => {
  it("returns non-relation values unchanged", () => {
    expect(arelFromRelation("some sql")).toBe("some sql");
    expect(arelFromRelation(null)).toBeNull();
  });

  it("calls .arel() on Relation-like objects", () => {
    const fakeAst = { type: "select" };
    const relation = { arel: () => fakeAst };
    expect(arelFromRelation(relation)).toBe(fakeAst);
  });
});

describe("extractTableRefFromInsertSql", () => {
  it("extracts unquoted table name", () => {
    const host = {} as DatabaseStatementsHost;
    expect(extractTableRefFromInsertSql.call(host, "INSERT INTO users (name) VALUES ('a')")).toBe(
      "users",
    );
  });

  it("extracts quoted table name", () => {
    const host = {} as DatabaseStatementsHost;
    expect(extractTableRefFromInsertSql.call(host, 'INSERT INTO "my_table" (x) VALUES (1)')).toBe(
      "my_table",
    );
  });

  it("returns null when no match", () => {
    const host = {} as DatabaseStatementsHost;
    expect(extractTableRefFromInsertSql.call(host, "SELECT 1")).toBeNull();
  });
});

describe("defaultInsertValue", () => {
  it("returns DEFAULT SQL literal", () => {
    const result = defaultInsertValue(null);
    expect(new Visitors.ToSql(testConnection).compile(result)).toBe("DEFAULT");
  });
});

describe("returningColumnValues", () => {
  it("returns [first value of first row] from result", async () => {
    const host: DatabaseStatementsHost = {
      ...hostDefaults,
      pool,
      typeCastedBinds,
      log,
      lastInsertedId,
    };
    const result = new Result(["id"], [[42]]);
    expect(await returningColumnValues.call(host, result)).toEqual([42]);
  });

  it("returns [null] for empty result", async () => {
    const host: DatabaseStatementsHost = {
      ...hostDefaults,
      pool,
      typeCastedBinds,
      log,
      lastInsertedId,
    };
    expect(await returningColumnValues.call(host, Result.empty())).toEqual([null]);
  });

  it("answers through the adapter's own lastInsertedId", async () => {
    const host: DatabaseStatementsHost = {
      ...hostDefaults,
      pool,
      typeCastedBinds,
      log,
      lastInsertedId: () => 7,
    };
    expect(await returningColumnValues.call(host, Result.empty())).toEqual([7]);
  });
});

describe("buildFixtureSql / buildFixtureStatements / buildTruncateStatement(s) / combineMultiStatements", () => {
  type FixtureColumn = {
    name: string;
    isVirtual?: () => boolean;
    isAutoIncrement?: () => boolean;
  } & Record<string, unknown>;

  type FixtureHost = Omit<DatabaseStatementsHost, "schemaCache"> &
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
      lookupCastType(sqlType: string | null): { serialize(value: unknown): unknown };
    };

  const USERS: Record<string, FixtureColumn> = {
    name: { name: "name" },
    age: { name: "age" },
  };

  function makeHost(
    quoter: { q?: (n: string) => string } = {},
    columns: Record<string, Record<string, FixtureColumn>> = {},
  ): FixtureHost {
    const q = quoter.q ?? ((n: string) => `"${n}"`);
    const tables: Record<string, Record<string, FixtureColumn>> = {
      users: USERS,
      posts: { title: { name: "title" } },
      orders: { id: { name: "id" } },
      t: { val: { name: "val" } },
      ...columns,
    };
    return {
      ...hostDefaults,
      pool,
      typeCastedBinds,
      log,
      schemaCache: {
        columnsHash: async (tableName: string) =>
          Object.fromEntries(
            Object.entries(tables[tableName] ?? {}).map(([name, column]) => [
              name,
              {
                isVirtual: () => false,
                fetchCastType: (connection: unknown) =>
                  (connection as FixtureHost).lookupCastType(null),
                ...column,
              },
            ]),
          ),
      },
      quote: (v: unknown) => (typeof v === "string" ? `'${v}'` : String(v)),
      quoteTableName: q,
      quoteColumnName: q,
      quoteString: (s: string) => s.replace(/'/g, "''"),
      lookupCastType: () => ({ serialize: (value: unknown) => value }),
      supportsVirtualColumns: async () => false,
      defaultInsertValue,
      get visitor() {
        return new Visitors.ToSql(this as unknown as Visitors.ArelConnection);
      },
    };
  }

  describe("buildTruncateStatement", () => {
    it("produces TRUNCATE TABLE with quoted name", () => {
      expect(buildTruncateStatement.call(makeHost(), "users")).toBe(`TRUNCATE TABLE "users"`);
    });

    it("uses adapter quoteTableName (backtick for MySQL)", () => {
      const host = makeHost({ q: (n) => `\`${n}\`` });
      expect(buildTruncateStatement.call(host, "orders")).toBe("TRUNCATE TABLE `orders`");
    });
  });

  describe("buildTruncateStatements", () => {
    it("maps each table name through buildTruncateStatement", () => {
      const result = buildTruncateStatements.call(makeHost(), ["users", "posts"]);
      expect(result).toEqual([`TRUNCATE TABLE "users"`, `TRUNCATE TABLE "posts"`]);
    });

    it("returns empty array for empty input", () => {
      expect(buildTruncateStatements.call(makeHost(), [])).toEqual([]);
    });
  });

  describe("combineMultiStatements", () => {
    it('joins statements with ";\\n"', () => {
      expect(combineMultiStatements(["SELECT 1", "SELECT 2"])).toBe("SELECT 1;\nSELECT 2");
    });

    it("returns single statement as-is (no trailing separator)", () => {
      expect(combineMultiStatements(["SELECT 1"])).toBe("SELECT 1");
    });

    it("returns empty string for empty array", () => {
      expect(combineMultiStatements([])).toBe("");
    });
  });

  describe("insertFixture", () => {
    it("wraps the fixture and executes buildFixtureSql's statement as Fixture Insert", async () => {
      const executed: { sql: string; name?: string | null }[] = [];
      const host = {
        ...makeHost(),
        async execute(sql: string, name?: string | null) {
          executed.push({ sql, name });
        },
      } as FixtureHost & { execute(sql: string, name?: string | null): Promise<void> };
      await insertFixture.call(host, { name: "Alice", age: 30 }, "users");
      expect(executed).toEqual([
        {
          sql: await buildFixtureSql.call(host, [{ name: "Alice", age: 30 }], "users"),
          name: "Fixture Insert",
        },
      ]);
    });
  });

  describe("buildFixtureSql", () => {
    it("single-row: includes only columns present in the fixture (no DEFAULT filler)", async () => {
      const sql = await buildFixtureSql.call(makeHost(), [{ name: "Alice", age: 30 }], "users");
      expect(sql).toContain('"name"');
      expect(sql).toContain('"age"');
      expect(sql).toContain("'Alice'");
      expect(sql).toContain("30");
      expect(sql).not.toContain("DEFAULT");
    });

    it("serializes a present value through the column cast type", async () => {
      const host: FixtureHost = {
        ...makeHost(),
        lookupCastType: () => ({ serialize: (value: unknown) => `cast:${value}` }),
      };
      const sql = await buildFixtureSql.call(host, [{ name: "Alice", age: 30 }], "users");
      expect(sql).toContain("'cast:Alice'");
      expect(sql).toContain("'cast:30'");
    });

    it("single-row: strips missing columns (DEFAULT-strip optimisation)", async () => {
      const sql = await buildFixtureSql.call(makeHost(), [{ name: "Alice" }], "users");
      expect(sql).toContain('"name"');
      expect(sql).not.toContain('"age"');
      expect(sql).not.toContain("DEFAULT");
    });

    it("multi-row: includes all schema columns, using DEFAULT for missing entries", async () => {
      const fixtures = [{ name: "Alice" }, { name: "Bob", age: 25 }];
      const sql = await buildFixtureSql.call(makeHost(), fixtures, "users");
      expect(sql).toContain('"name"');
      expect(sql).toContain('"age"');
      expect(sql).toContain("'Alice'");
      expect(sql).toContain("'Bob'");
      expect(sql).toContain("25");
      expect(sql).toContain("DEFAULT");
    });

    it("uses adapter quoteTableName / quoteColumnName for identifier quoting", async () => {
      const host = makeHost({ q: (n) => `\`${n}\`` });
      const sql = await buildFixtureSql.call(host, [{ id: 1 }], "orders");
      expect(sql).toContain("`orders`");
      expect(sql).toContain("`id`");
    });

    it("uses adapter quote() for value escaping", async () => {
      const host: FixtureHost = {
        ...makeHost(),
        quote: (v: unknown) => (typeof v === "string" ? `E'${v}'` : String(v)),
      };
      host.visitor = new Visitors.ToSql(host as unknown as Visitors.ArelConnection);
      const sql = await buildFixtureSql.call(host, [{ val: "x" }], "t");
      expect(sql).toContain("E'x'");
    });

    it("takes its columns from the schema cache, not from the fixture keys", async () => {
      const sql = await buildFixtureSql.call(
        makeHost(),
        [{ name: "Alice" }, { name: "Bob" }],
        "users",
      );
      expect(sql).toContain('"age"');
    });

    it("rejects virtual columns when the adapter supports them", async () => {
      const host = makeHost(
        {},
        { users: { ...USERS, upper: { name: "upper", isVirtual: () => true } } },
      );
      host.supportsVirtualColumns = async () => true;
      const sql = await buildFixtureSql.call(host, [{ name: "A" }, { name: "B" }], "users");
      expect(sql).not.toContain('"upper"');
    });

    it("keeps a virtual column when the adapter's async predicate resolves false", async () => {
      const host = makeHost(
        {},
        { users: { ...USERS, upper: { name: "upper", isVirtual: () => true } } },
      );
      host.supportsVirtualColumns = async () => false;
      const sql = await buildFixtureSql.call(host, [{ name: "A" }, { name: "B" }], "users");
      expect(sql).toContain('"upper"');
    });

    it("raises FixtureError naming the unknown columns", async () => {
      await expect(
        buildFixtureSql.call(makeHost(), [{ name: "Alice", nope: 1 }], "users"),
      ).rejects.toThrow(FixtureError);
      await expect(
        buildFixtureSql.call(makeHost(), [{ name: "Alice", nope: 1 }], "users"),
      ).rejects.toThrow(`table "users" has no columns named "nope".`);
    });

    it("calls default_insert_value for a column the fixture omits (sqlite3 default_function)", async () => {
      const host = makeHost(
        {},
        {
          users: {
            name: { name: "name" },
            created_at: { name: "created_at", defaultFunction: "CURRENT_TIMESTAMP" },
          },
        },
      );
      host.defaultInsertValue = sqliteDefaultInsertValue;
      const sql = await buildFixtureSql.call(host, [{ name: "A" }, { name: "B" }], "users");
      expect(sql).toContain("CURRENT_TIMESTAMP");
    });

    it("calls default_insert_value for a column the fixture omits (mysql auto_increment)", async () => {
      const host = makeHost(
        {},
        { users: { id: { name: "id", isAutoIncrement: () => true }, name: { name: "name" } } },
      );
      host.defaultInsertValue = mysqlDefaultInsertValue;
      const sql = await buildFixtureSql.call(host, [{ name: "A" }, { name: "B" }], "users");
      expect(sql).not.toContain("DEFAULT");
    });
  });

  describe("buildFixtureStatements", () => {
    it("returns one INSERT per non-empty table", async () => {
      const host = makeHost();
      const result = await buildFixtureStatements.call(host, {
        users: [{ name: "Alice" }],
        posts: [{ title: "Hi" }],
      });
      expect(result).toHaveLength(2);
      expect(result[0]).toContain('"users"');
      expect(result[1]).toContain('"posts"');
    });

    it("skips empty fixture arrays", async () => {
      const result = await buildFixtureStatements.call(makeHost(), {
        users: [{ name: "Alice" }],
        posts: [],
      });
      expect(result).toHaveLength(1);
      expect(result[0]).toContain('"users"');
    });

    it("returns empty array when all fixture sets are empty", async () => {
      expect(await buildFixtureStatements.call(makeHost(), { users: [] })).toEqual([]);
    });
  });
});
