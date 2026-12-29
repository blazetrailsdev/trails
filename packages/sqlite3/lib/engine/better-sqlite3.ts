import { bindValue } from "./bind-value.js";
import BetterSqlite3 from "better-sqlite3";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { SQLite3 } from "../namespaces.js";
import "../constants.js";
import type {
  BusyHandler,
  EngineErrors,
  SyncEngineDatabase,
  SyncEngineOpenV2,
} from "../database.js";
import type { EngineStatement } from "../statement.js";
import type { SqliteBindValue } from "../driver.js";
import { closedStatement, statementTail } from "./statement-tail.js";
import { drive, lockKind, withBusyHandler, type LockKind } from "./busy-handler.js";
import { bindParameterTokens } from "./bind-parameter-index.js";
import { columnIntegers, columnText } from "./column-text.js";
import { aggregateOptions, databaseListFilename, libversionNumber } from "./aggregator.js";

const MISSING_DIRECTORY = "Cannot open database because the directory does not exist";

/**
 * @internal
 * @noRailsEquivalent CONVERGEABLE sqlite3-engine-module-surface-ruling
 */
export const errors: EngineErrors = {
  errcode(error) {
    const { code, message } = (error ?? {}) as Record<string, unknown>;
    if (typeof code === "string" && code.startsWith("SQLITE_")) {
      const { ErrorCode } = SQLite3.Constants;
      return ErrorCode[code.split("_")[1] as keyof typeof ErrorCode] ?? null;
    }
    if (error instanceof TypeError && message === MISSING_DIRECTORY) {
      return SQLite3.Constants.ErrorCode.CANTOPEN;
    }
    return null;
  },
  errmsg(error) {
    const { message } = error as { message: string };
    if (error instanceof TypeError && message === MISSING_DIRECTORY) {
      return "unable to open database file";
    }
    return message;
  },
};

/** @internal */
function open(file: string, mode: number): BetterSqlite3.Database {
  const { Open } = SQLite3.Constants;
  if ((mode & Open.SHAREDCACHE) !== 0) {
    throw new RuntimeError("SQLITE_OPEN_SHAREDCACHE is not supported by the better-sqlite3 driver");
  }
  if (((1 << (mode & 7)) & 0x46) === 0) {
    throw Object.assign(new Error("bad parameter or other API misuse"), {
      code: "SQLITE_MISUSE",
    });
  }
  const opts: BetterSqlite3.Options = {
    readonly: (mode & Open.READONLY) !== 0,
    fileMustExist: (mode & Open.CREATE) === 0,
    timeout: 0,
  };
  if (opts.readonly && file === ":memory:") {
    const seed = new BetterSqlite3(":memory:");
    try {
      return new BetterSqlite3(seed.serialize(), opts);
    } finally {
      seed.close();
    }
  }
  return new BetterSqlite3(file, opts);
}

/** @internal */
interface Prepared {
  stmt: BetterSqlite3.Statement;
  reader: boolean;
  lock: LockKind;
  schema: boolean;
  pooled: boolean;
  bindNames: Set<string>;
  names: (string | null)[];
  numbered: Map<number, string>;
  columns: BetterSqlite3.ColumnDefinition[] | null;
  generation: number;
}

/** @internal */
interface Pool {
  entries: Map<string, Prepared>;
  generation: number;
  version: number | null;
  attached: boolean;
  versionStmt: BetterSqlite3.Statement | null;
}

/** @internal */
function poolClear(pool: Pool): void {
  pool.entries.clear();
  pool.generation += 1;
  pool.version = null;
}

/** @internal */
function poolCurrent(raw: BetterSqlite3.Database, pool: Pool): boolean {
  let version: number;
  try {
    pool.versionStmt ??= raw.prepare("PRAGMA schema_version").pluck(true);
    version = pool.versionStmt.get() as number;
    if (pool.version === version) return !pool.attached;
    poolClear(pool);
    raw.prepare("SELECT 1 FROM sqlite_master").get();
    pool.attached = (raw.pragma("database_list") as { name: string }[]).some(
      ({ name }) => name !== "main" && name !== "temp",
    );
  } catch {
    return false;
  }
  pool.version = version;
  return false;
}

/** @internal */
function poolTake(raw: BetterSqlite3.Database, pool: Pool, sql: string): Prepared | undefined {
  const entry = pool.entries.get(sql);
  if (entry === undefined) return undefined;
  if (entry.reader && entry.lock !== "write" && !poolCurrent(raw, pool)) return undefined;
  pool.entries.delete(sql);
  return entry;
}

const POOL_LIMIT = 256;

const KEEPS_SCHEMA =
  /^\s*(?:select|with|values|insert|update|delete|replace|begin|commit|end|savepoint|release)\b/i;

/** @internal */
function prepared(raw: BetterSqlite3.Database, sql: string, generation: number): Prepared {
  const stmt = raw.prepare(sql);
  const reader = stmt.reader;
  if (reader) stmt.raw(true).safeIntegers(true);
  const bindNames = new Set<string>();
  const names: (string | null)[] = [];
  const numbered = new Map<number, string>();
  for (const [, token, index] of bindParameterTokens(sql)) {
    while (names.length < index) names.push(null);
    bindNames.add(token.startsWith("?") ? token : token.slice(1));
    if (token.startsWith("?")) {
      if (token !== "?") numbered.set(index, token.slice(1));
    } else names[index - 1] = token;
  }
  const lock = lockKind(sql, reader);
  const schema = !KEEPS_SCHEMA.test(sql);
  return {
    stmt,
    reader,
    lock,
    schema,
    pooled: !schema && !(reader && lock === "write" && sql.includes("*")),
    bindNames,
    names,
    numbered,
    columns: null,
    generation,
  };
}

/**
 * @internal
 * @perf 4.3us — PERMANENT
 */
function prepareStatement(
  raw: BetterSqlite3.Database,
  sql: string,
  pool: Pool,
  finalize: () => void,
  locked: <T>(run: () => T, lock: LockKind) => T,
): EngineStatement {
  const entry = poolTake(raw, pool, sql) ?? prepared(raw, sql, pool.generation);
  const { stmt, reader, lock, bindNames, names, numbered } = entry;
  const plain = names.length === 0 || (numbered.size === 0 && names.every((n) => n === null));
  const positional: SqliteBindValue[] = [];
  const named: Record<string, SqliteBindValue> = {};
  let rows: unknown[][] | null = null;
  let cursor = 0;
  let done = false;
  let closed = false;
  const columns = (): BetterSqlite3.ColumnDefinition[] => (entry.columns ??= stmt.columns());
  const bound = <T>(call: (args: unknown[]) => T): T => {
    const args: unknown[] = [];
    const params: Record<string, unknown> = {};
    if (plain && positional.length === names.length) {
      for (let i = 0; i < positional.length; i++) args.push(positional[i] ?? null);
    } else {
      for (const name of names) if (name !== null) params[name.slice(1)] = null;
      Object.assign(params, named);
      Array.from(positional, (v, i) => {
        if (names[i] != null) params[names[i].slice(1)] = v ?? null;
        else if (numbered.has(i + 1)) params[numbered.get(i + 1)!] = v ?? null;
        else args.push(v ?? null);
      });
    }
    for (;;) {
      try {
        return call(Object.keys(params).length !== 0 ? [...args, params] : args);
      } catch (e) {
        const missing =
          e instanceof RangeError && /^Missing named parameter "(\d+)"/.exec(e.message);
        if (missing) params[missing[1]] = null;
        else if (e instanceof RangeError && e.message.startsWith("Too few parameter values")) {
          args.push(null);
        } else throw e;
      }
    }
  };
  const start = (): unknown[] | null => {
    if (done) return null;
    if (!reader) {
      bound((args) => stmt.run(...args));
      done = true;
      if (entry.schema) poolClear(pool);
      return null;
    }
    rows = bound((args) => stmt.all(...args)) as unknown[][];
    cursor = 0;
    if (entry.schema) poolClear(pool);
    return next();
  };
  const next = (): unknown[] | null => {
    if (cursor < rows!.length) return columnIntegers(rows![cursor++]);
    rows = null;
    done = true;
    return null;
  };
  return {
    close: () => {
      if (closed) return;
      rows = null;
      closed = true;
      if (entry.pooled && entry.generation === pool.generation && !pool.entries.has(sql)) {
        if (pool.entries.size >= POOL_LIMIT) {
          pool.entries.delete(pool.entries.keys().next().value!);
        }
        pool.entries.set(sql, entry);
      }
      finalize();
    },
    isClosed: () => closed,
    bindParam(key, value) {
      if (typeof key === "number") {
        positional[key - 1] = bindValue(value);
        return;
      }
      const name = key.replace(/^[:@$]/, "");
      if (!bindNames.has(name)) {
        throw new SQLite3.Exception("no such bind parameter");
      }
      named[name] = bindValue(value);
    },
    resetBang() {
      rows = null;
      done = false;
    },
    step: () => (rows !== null ? next() : locked(start, lock)),
    isDone: () => done,
    bindParameterCount: () => names.length,
    bindParameterName: (index) => names[index - 1] ?? null,
    columnCount: () => (reader ? columns().length : 0),
    columnName: (index) => (reader ? (columns()[index]?.name ?? null) : null),
    columnDecltype: (index) => (reader ? (columns()[index]?.type ?? null) : null),
  };
}

export const engine: SyncEngineOpenV2 = Object.assign((file: string, mode: number) => {
  const raw = open(file, mode);
  let handler: BusyHandler | null = null;
  let zombie = false;
  let liveStatements = 0;
  let held: LockKind = null;
  const pool: Pool = {
    entries: new Map(),
    generation: 0,
    version: null,
    attached: false,
    versionStmt: null,
  };
  const locked = <T>(run: () => T, lock: LockKind): T => {
    if (!raw.inTransaction) held = null;
    const result = run();
    if (!raw.inTransaction) held = null;
    else if (lock === "write" || held === null) held = lock ?? held;
    return result;
  };
  const finalize = () => {
    liveStatements -= 1;
    if (zombie && liveStatements === 0) raw.close();
  };
  let changesStmt: ReturnType<typeof raw.prepare> | null = null;
  let totalChangesStmt: ReturnType<typeof raw.prepare> | null = null;
  const db: SyncEngineDatabase = {
    ...errors,
    isDeadlock: () => raw.inTransaction && held === "read",
    isClosed: () => zombie || !raw.open,
    isDiscarded: () => false,
    close: () => {
      if (liveStatements === 0) raw.close();
      else zombie = true;
    },
    changes: () => (changesStmt ??= raw.prepare("SELECT changes()").pluck(true)).get() as number,
    totalChanges: () =>
      (totalChangesStmt ??= raw.prepare("SELECT total_changes()").pluck(true)).get() as number,
    disableQuirkMode: () => {},
    loadExtensionInternal: (file) => void raw.loadExtension(file),
    enableLoadExtension: () => {},
    libversion: () =>
      libversionNumber((raw.prepare("select sqlite_version() v").get() as { v: string }).v),
    dbFilename: (dbName) =>
      databaseListFilename(
        raw.prepare("PRAGMA database_list").all() as { name: string; file: string }[],
        dbName,
      ),
    defineFunctionWithFlags: (name, flags, block) =>
      void raw.function(
        name,
        { varargs: true, deterministic: (flags & SQLite3.Constants.TextRep.DETERMINISTIC) !== 0 },
        (...args: unknown[]) => block(...args) ?? null,
      ),
    defineAggregator2: (aggregator, name) => void raw.aggregate(name, aggregateOptions(aggregator)),

    busyHandler: (block) => {
      handler = block;
    },
    execBatch(sql, resultsAsHash) {
      poolClear(pool);
      return drive(
        (function* () {
          const results: unknown[] = [];
          let rest = sql.trim();
          while (rest !== "") {
            const [tail, empty] = statementTail(rest);
            const head = rest.slice(0, tail);
            rest = rest.slice(tail).trim();
            if (empty) continue;
            const stmt = (yield withBusyHandler(
              db,
              () => handler,
              () => raw.prepare(head),
            )) as BetterSqlite3.Statement;
            if (!stmt.reader) {
              yield withBusyHandler(
                db,
                () => handler,
                () => locked(() => stmt.run(), lockKind(head, false)),
              );
            } else {
              stmt.safeIntegers(true).raw(true);
              const names = stmt.columns().map((c) => c.name);
              for (const row of (yield withBusyHandler(
                db,
                () => handler,
                () => locked(() => stmt.all() as unknown[][], lockKind(head, true)),
              )) as unknown[][]) {
                const vals = row.map(columnText);
                results.push(
                  resultsAsHash
                    ? Object.fromEntries(names.map((name, i) => [name, vals[i]]))
                    : vals,
                );
              }
            }
          }
          return results;
        })(),
      );
    },
    prepare(sql) {
      const [tail, empty] = statementTail(sql);
      if (empty) return [closedStatement, sql.slice(tail)];
      const stmt = prepareStatement(raw, sql.slice(0, tail), pool, finalize, locked);
      liveStatements += 1;
      return [stmt, sql.slice(tail)];
    },
  };
  return db;
}, errors);
