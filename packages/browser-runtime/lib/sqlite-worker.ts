import sqlite3InitModule, {
  type Database,
  type PreparedStatement,
  type SAHPoolUtil,
  type SqlValue,
} from "@sqlite.org/sqlite-wasm";
import wasmUrl from "@sqlite.org/sqlite-wasm/sqlite3.wasm?url";

const FILE = "/browser.db";

export type Params = unknown[] | Record<string, unknown>;
export type Shape = "raw" | "object";
export type Request =
  | { op: "open"; app: string; starter: string | null }
  | { op: "exec"; sql: string }
  | { op: "run"; sql: string; params?: Params; shape: Shape }
  | { op: "prepare"; sql: string }
  | { op: "execute"; stmt: number; params?: Params; shape: Shape }
  | { op: "columns"; stmt: number }
  | { op: "finalize"; stmt: number }
  | { op: "tables" }
  | { op: "rows"; table: string; limit: number }
  | { op: "export" };

let queue: Promise<unknown> = (
  sqlite3InitModule as (options: {
    locateFile: () => string;
  }) => ReturnType<typeof sqlite3InitModule>
)({ locateFile: () => wasmUrl }).then((module) => {
  sqlite3 = module;
});
let sqlite3!: Awaited<ReturnType<typeof sqlite3InitModule>>;
let pool: SAHPoolUtil | null = null;
let db: Database | null = null;
const statements = new Map<number, PreparedStatement>();
let nextStatement = 0;

const channelName = (app: string) => `trails-sqlite:${app}`;
const quoted = (identifier: string) => `"${identifier.replaceAll('"', '""')}"`;

function toSql(value: unknown): SqlValue {
  if (typeof value === "boolean") return value ? 1 : 0;
  if (value === undefined) return null;
  return value as SqlValue;
}

function convert(params: Params): SqlValue[] | Record<string, SqlValue> {
  if (Array.isArray(params)) return params.map(toSql);
  return Object.fromEntries(Object.entries(params).map(([k, v]) => [k, toSql(v)]));
}

function hasParams(bound: SqlValue[] | Record<string, SqlValue>): boolean {
  return Array.isArray(bound) ? bound.length > 0 : Object.keys(bound).length > 0;
}

function execute(stmt: PreparedStatement, params: Params | undefined, shape: Shape) {
  const database = db!;
  const before = database.changes(true);
  stmt.reset(true);
  const bound = convert(params ?? []);
  if (hasParams(bound)) stmt.bind(bound);
  const rows: unknown[] = [];
  while (stmt.step()) rows.push(shape === "raw" ? stmt.get([]) : stmt.get({}));
  stmt.reset();
  const changes = database.changes(true) === before ? 0 : database.changes();
  const lastInsertRowId = Number(database.selectValue("SELECT last_insert_rowid()"));
  return { rows, changes, lastInsertRowId };
}

async function installPool(app: string): Promise<SAHPoolUtil> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await sqlite3.installOpfsSAHPoolVfs({
        name: `trails-app-${app}`,
        directory: `.trails-app-${app}`,
      });
    } catch (e) {
      if (attempt >= 11) throw e;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
}

async function open(app: string, starter: string | null): Promise<void> {
  pool = await installPool(app);
  if (!pool.getFileNames().includes(FILE)) {
    if (starter === null) throw new Error(`the app ${app} has no image`);
    const response = await fetch(starter);
    if (!response.ok) throw new Error(`could not fetch ${starter}: ${response.status}`);
    await pool.importDb(FILE, new Uint8Array(await response.arrayBuffer()));
  }
  db = new pool.OpfsSAHPoolDb(FILE);
  channel = new BroadcastChannel(channelName(app));
  channel.onmessage = (event: MessageEvent) => {
    if (event.data?.type !== "ask") return;
    asked = true;
    answer();
  };
}

let channel: BroadcastChannel | null = null;
let asked = false;

function answer(): void {
  if (!asked || !sqlite3.capi.sqlite3_get_autocommit(db!)) return;
  asked = false;
  try {
    channel!.postMessage({ type: "bytes", bytes: pool!.exportFile(FILE) });
  } catch (e) {
    console.error("The SQLite worker could not answer another tab:", e);
  }
}

async function perform(request: Request): Promise<unknown> {
  switch (request.op) {
    case "open":
      return open(request.app, request.starter);
    case "exec":
      db!.exec(request.sql);
      return null;
    case "run": {
      const stmt = db!.prepare(request.sql);
      try {
        return execute(stmt, request.params, request.shape);
      } finally {
        stmt.finalize();
      }
    }
    case "prepare":
      statements.set(++nextStatement, db!.prepare(request.sql));
      return nextStatement;
    case "execute":
      return execute(statements.get(request.stmt)!, request.params, request.shape);
    case "columns": {
      const stmt = statements.get(request.stmt)!;
      return stmt.columnCount ? stmt.getColumnNames() : [];
    }
    case "finalize":
      statements.get(request.stmt)?.finalize();
      statements.delete(request.stmt);
      return null;
    case "tables": {
      const names = db!.selectValues(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
      ) as string[];
      return names.map((name) => ({
        name,
        count: Number(db!.selectValue(`SELECT COUNT(*) FROM ${quoted(name)}`)),
      }));
    }
    case "rows": {
      const columns: string[] = [];
      const values = db!.exec({
        sql: `SELECT * FROM ${quoted(request.table)} LIMIT ${Math.trunc(request.limit)}`,
        rowMode: "array",
        returnValue: "resultRows",
        columnNames: columns,
      });
      return { columns, values };
    }
    case "export":
      return pool!.exportFile(FILE);
  }
}

addEventListener("message", (event: MessageEvent<{ id: number; request: Request }>) => {
  const { id, request } = event.data;
  const run = queue.then(() => perform(request));
  queue = run.then(answer, () => answer());
  run.then(
    (value) => postMessage({ id, value }),
    (e: unknown) =>
      postMessage({
        id,
        error: e instanceof Error ? e.message : String(e),
        code: (e as { resultCode?: number } | null)?.resultCode,
      }),
  );
});
