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
import { changeCounter } from "./change-counter.js";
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
  verb: string;
  bindNames: Set<string>;
  names: (string | null)[];
  numbered: Map<number, string>;
  columns: BetterSqlite3.ColumnDefinition[] | null;
  source: "main" | "text" | null;
  pooled: boolean;
  verified: boolean;
  generation: number;
}

/** @internal */
interface Pool {
  entries: Map<string, Prepared>;
  generation: number;
  version: number | null;
  current: boolean;
  versionStmt: BetterSqlite3.Statement | null;
  attached: boolean | null;
  open: boolean | null;
  totalChanges: number | null;
}

/** @perf 5x — PERMANENT */
const POOL_LIMIT = 256;

/** @perf 5x — PERMANENT */
const VERB = /^(?:\s|--[^\n]*(?:\n|$)|\/\*(?:[^*]|\*(?!\/))*\*\/)*([a-z]+)/i;

/** @perf 5x — PERMANENT */
const KEEPS_SCHEMA =
  /^(?:select|with|values|insert|update|delete|replace|begin|commit|end|savepoint|release)$/;

/** @perf 5x — PERMANENT */
const LITERAL_SELECT = /^\s*select\s+\d+(?:\s+as\s+\w+)?\s+from\b/i;

/** @perf 5x — PERMANENT */
const TABLE_VALUED = /^(?:pragma_|jsonb?_)/i;

/**
 * @internal
 * @perf 5x — PERMANENT
 */
function poolClear(pool: Pool): void {
  pool.entries.clear();
  pool.generation += 1;
  pool.version = null;
  pool.current = false;
  pool.attached = null;
}

/**
 * @internal
 * @perf 5x — PERMANENT
 */
function poolTake(pool: Pool, sql: string): Prepared | undefined {
  const entry = pool.entries.get(sql);
  if (entry === undefined) return undefined;
  pool.entries.delete(sql);
  if (entry.source === "main" && !pool.current) return undefined;
  entry.pooled = true;
  entry.verified = false;
  return entry;
}

/**
 * @internal
 * @perf 5x — PERMANENT
 */
function poolGive(pool: Pool, sql: string, entry: Prepared): void {
  if (!KEEPS_SCHEMA.test(entry.verb) || entry.generation !== pool.generation) return;
  if (entry.reader && (entry.columns === null || entry.source === null)) return;
  if (entry.source === "main" && !entry.verified) return;
  if (pool.entries.has(sql)) return;
  if (pool.entries.size >= POOL_LIMIT) pool.entries.delete(pool.entries.keys().next().value!);
  pool.entries.set(sql, entry);
}

/**
 * @internal
 * @perf 5x — PERMANENT
 */
function poolVerify(raw: BetterSqlite3.Database, pool: Pool, entry: Prepared): void {
  if (!KEEPS_SCHEMA.test(entry.verb)) {
    poolClear(pool);
    return;
  }
  if (entry.source !== "main") {
    if (!/^(?:begin|commit|end|savepoint|release)$/.test(entry.verb)) pool.current = false;
    return;
  }
  let version: number | null = null;
  try {
    pool.versionStmt ??= raw.prepare("PRAGMA schema_version").pluck(true);
    version = pool.versionStmt.get() as number;
  } catch {
    pool.current = false;
  }
  if (version !== null && version === pool.version && entry.generation === pool.generation) {
    if (!entry.pooled) {
      entry.columns = null;
      entry.pooled = true;
    }
    pool.current = true;
    entry.verified = true;
    return;
  }
  entry.columns = null;
  if (version === pool.version) return;
  const current = entry.generation === pool.generation;
  poolClear(pool);
  pool.version = version;
  if (current && !entry.pooled && version !== null) entry.generation = pool.generation;
}

/**
 * @internal
 * @perf 5x — PERMANENT
 */
function columnSource(
  raw: BetterSqlite3.Database,
  pool: Pool,
  sql: string,
  columns: BetterSqlite3.ColumnDefinition[],
): "main" | "text" | null {
  let main = 0;
  for (const { database, table } of columns) {
    if (database === null) continue;
    if (database !== "main" || TABLE_VALUED.test(table ?? "")) return null;
    main += 1;
  }
  if (main === columns.length) return "main";
  const star = sql.replace(/\/\*(?:[^*]|\*(?!\/))*\*\//g, "").replace(/\bcount\(\s*\*\s*\)/gi, "");
  if (star.includes("*")) return main !== 0 && !attached(raw, pool) ? "main" : null;
  const source = main !== 0 ? "main" : "text";
  if (!/\bfrom\b/i.test(sql) || LITERAL_SELECT.test(sql)) return source;
  const fixed = ({ name, database }: BetterSqlite3.ColumnDefinition) =>
    database !== null ||
    (/^\w+\(/.test(name) && !['"', "`", "["].some((quote) => sql.includes(quote + name)));
  if (columns.every(fixed)) return source;
  return main !== 0 && !attached(raw, pool) ? "main" : null;
}

/**
 * @internal
 * @perf 20us — PERMANENT
 */
function attached(raw: BetterSqlite3.Database, pool: Pool): boolean {
  if (pool.attached === null) {
    const list = raw.prepare("PRAGMA database_list").all() as { name: string }[];
    pool.attached = list.some(({ name }) => name !== "main" && name !== "temp");
  }
  return pool.attached;
}

/**
 * @internal
 * @perf 5x — PERMANENT
 */
function prepared(raw: BetterSqlite3.Database, pool: Pool, sql: string): Prepared {
  pool.current = false;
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
  return {
    stmt,
    reader,
    lock: lockKind(sql, reader),
    verb: (VERB.exec(sql)?.[1] ?? "").toLowerCase(),
    bindNames,
    names,
    numbered,
    columns: null,
    source: null,
    pooled: false,
    verified: false,
    generation: pool.generation,
  };
}

/**
 * @internal
 * @perf 5x — PERMANENT
 */
function prepareStatement(
  raw: BetterSqlite3.Database,
  sql: string,
  pool: Pool,
  finalize: () => void,
  locked: <T>(run: () => T, lock: LockKind, open?: boolean) => T,
): EngineStatement {
  const entry = poolTake(pool, sql) ?? prepared(raw, pool, sql);
  const { stmt, reader, lock, bindNames, names, numbered } = entry;
  const plain = names.length === 0 || (numbered.size === 0 && names.every((n) => n === null));
  const positional: SqliteBindValue[] = [];
  const named: Record<string, SqliteBindValue> = {};
  let rows: Iterator<unknown[]> | null = null;
  let done = false;
  let closed = false;
  const columns = (): BetterSqlite3.ColumnDefinition[] => {
    if (entry.columns === null) {
      entry.columns = stmt.columns();
      entry.source = columnSource(raw, pool, sql, entry.columns);
    }
    return entry.columns;
  };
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
  const stepped = <T>(run: () => T): T => {
    const open = pool.open ?? raw.inTransaction;
    let committed = false;
    try {
      const result = locked(run, lock, open);
      committed = /^(?:commit|end|release)$/.test(entry.verb);
      return result;
    } catch (e) {
      pool.open = null;
      pool.current = false;
      entry.generation = -1;
      throw e;
    } finally {
      if (open && !committed && !(pool.open ?? raw.inTransaction)) poolClear(pool);
    }
  };
  return {
    close: () => {
      if (closed) return;
      if (rows !== null && !done) {
        rows.return?.();
        pool.totalChanges = null;
      }
      closed = true;
      if (entry.verified || entry.source === "text") columns();
      poolGive(pool, sql, entry);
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
      if (rows !== null && !done) {
        rows.return?.();
        pool.totalChanges = null;
      }
      rows = null;
      done = false;
    },
    step: () =>
      stepped(() => {
        if (done) return null;
        if (!reader) {
          bound((args) => stmt.run(...args));
          done = true;
          poolVerify(raw, pool, entry);
          return null;
        }
        const r =
          rows !== null
            ? rows.next()
            : (() => {
                const started = bound((args) => stmt.iterate(...args)) as Iterator<unknown[]>;
                pool.current = false;
                if (!KEEPS_SCHEMA.test(entry.verb)) poolClear(pool);
                try {
                  const first = started.next();
                  if (entry.pooled) entry.columns = null;
                  rows = started;
                  return first;
                } catch (e) {
                  started.return?.();
                  throw e;
                }
              })();
        if (r.done) {
          done = true;
          columns();
          poolVerify(raw, pool, entry);
          return null;
        }
        return columnIntegers(r.value);
      }),
    all: () => {
      if (!reader || rows !== null || done) return null;
      return stepped(() => {
        const list = bound((args) => stmt.all(...args)) as unknown[][];
        done = true;
        columns();
        poolVerify(raw, pool, entry);
        for (let i = 0; i < list.length; i++) columnIntegers(list[i]);
        return list;
      });
    },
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
    current: false,
    versionStmt: null,
    attached: null,
    open: null,
    totalChanges: null,
  };
  /** @perf 400ns — PERMANENT */
  const locked = <T>(run: () => T, lock: LockKind, open = pool.open ?? raw.inTransaction): T => {
    pool.totalChanges = null;
    pool.open = null;
    if (!open) held = null;
    const result = run();
    if (!(pool.open = raw.inTransaction)) held = null;
    else if (lock === "write" || held === null) held = lock ?? held;
    return result;
  };
  const finalize = () => {
    liveStatements -= 1;
    if (zombie && liveStatements === 0) {
      raw.close();
      pool.totalChanges = null;
    }
  };
  const counter = (sql: string) =>
    changeCounter(errors, () => {
      const stmt = raw.prepare(sql).pluck(true);
      return () => stmt.get() as number;
    });
  const changes = counter("SELECT changes()");
  const totalChanges = counter("SELECT total_changes()");
  const db: SyncEngineDatabase = {
    ...errors,
    isDeadlock: () => raw.inTransaction && held === "read",
    isClosed: () => zombie || !raw.open,
    isDiscarded: () => false,
    close: () => {
      if (liveStatements === 0) {
        raw.close();
        pool.totalChanges = null;
      } else zombie = true;
    },
    changes,
    totalChanges: () => (pool.totalChanges ??= totalChanges()),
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
      const cleared = <T>(run: () => T, lock: LockKind): T => {
        try {
          return locked(run, lock);
        } finally {
          poolClear(pool);
        }
      };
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
              () => {
                pool.current = false;
                return raw.prepare(head);
              },
            )) as BetterSqlite3.Statement;
            if (!stmt.reader) {
              yield withBusyHandler(
                db,
                () => handler,
                () => cleared(() => stmt.run(), lockKind(head, false)),
              );
            } else {
              stmt.safeIntegers(true).raw(true);
              const names = stmt.columns().map((c) => c.name);
              for (const row of (yield withBusyHandler(
                db,
                () => handler,
                () => cleared(() => stmt.all() as unknown[][], lockKind(head, true)),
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
