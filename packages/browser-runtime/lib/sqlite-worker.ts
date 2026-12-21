import sqlite3InitModule, {
  type Database,
  type PreparedStatement,
  type SAHPoolUtil,
  type SqlValue,
} from "@sqlite.org/sqlite-wasm";
import { APPLICATION_ID, fetchImage, inflate, USER_VERSION } from "./app-image.ts";
import wasmUrl from "@sqlite.org/sqlite-wasm/sqlite3.wasm?url";

const FILE = "/browser.db";
const APPS_FILE = "/apps.db";
const SQLAR =
  "CREATE TABLE IF NOT EXISTS sqlar(name TEXT PRIMARY KEY, mode INT, mtime INT, sz INT, data BLOB)";
const META = "CREATE TABLE IF NOT EXISTS trails_meta(key TEXT PRIMARY KEY, value TEXT NOT NULL)";

export type Params = unknown[] | Record<string, unknown>;
export type Shape = "raw" | "object";
export type Legacy = {
  db?: Uint8Array;
  files?: Record<string, string>;
  meta: Record<string, string>;
};
export type App = {
  id: string;
  name: string;
  starter: string;
  forked_from: string | null;
  created_at: number;
};
export type Request =
  | {
      op: "open";
      app: string;
      starter: string | null;
      starters: Record<string, string>;
      legacy?: Legacy;
    }
  | { op: "apps"; starters?: Record<string, string> }
  | { op: "create"; id: string; name: string; starter: string; url: string }
  | { op: "rename"; id: string; name: string }
  | { op: "remove"; id: string }
  | { op: "fork"; id: string; name: string; codeOnly: boolean }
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
let current = "";
let starters: Record<string, string> = {};
let appsPool: SAHPoolUtil | null = null;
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

async function retried<T>(fn: () => Promise<T>, attempts = 12): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      if (attempt >= attempts - 1) throw e;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
}

function installPool(app: string, attempts?: number): Promise<SAHPoolUtil> {
  return retried(
    () =>
      sqlite3.installOpfsSAHPoolVfs({ name: `trails-app-${app}`, directory: `.trails-app-${app}` }),
    attempts,
  );
}

async function withApps<T>(fn: (apps: Database) => T): Promise<T> {
  const held = appsPool;
  appsPool = await retried(() =>
    held
      ? held.unpauseVfs()
      : sqlite3.installOpfsSAHPoolVfs({ name: "trails-apps", directory: ".trails-apps" }),
  );
  const apps = new appsPool.OpfsSAHPoolDb(APPS_FILE);
  try {
    if (!apps.selectValue("SELECT 1 FROM sqlite_master WHERE name = 'apps'")) {
      apps.exec(
        "CREATE TABLE apps(id TEXT PRIMARY KEY, name TEXT NOT NULL, starter TEXT NOT NULL, forked_from TEXT, created_at INTEGER NOT NULL)",
      );
      for (const [id, name] of Object.entries(starters)) {
        apps.exec({
          sql: "INSERT INTO apps VALUES (?, ?, ?, NULL, ?)",
          bind: [id, name, id, Date.now()],
        });
      }
    }
    return fn(apps);
  } finally {
    apps.close();
    appsPool.pauseVfs();
  }
}

function setMeta(image: Database, meta: Record<string, string>): void {
  for (const [key, value] of Object.entries(meta)) {
    image.exec({ sql: "INSERT OR REPLACE INTO trails_meta VALUES (?, ?)", bind: [key, value] });
  }
}

const select = (image: Database, sql: string) =>
  image.exec({ sql, rowMode: "array", returnValue: "resultRows" });

async function moveLegacy(target: SAHPoolUtil, { db: bytes, files, meta }: Legacy): Promise<void> {
  let rows: SqlValue[][] = [];
  let metaRows: SqlValue[][] = [];
  if (bytes) {
    if (target.getFileNames().includes(FILE)) {
      const old = new target.OpfsSAHPoolDb(FILE);
      try {
        rows = select(old, "SELECT * FROM sqlar");
        metaRows = select(old, "SELECT * FROM trails_meta");
      } catch {
        rows = [];
      } finally {
        old.close();
      }
    }
    await target.importDb(FILE, bytes);
  }
  const image = new target.OpfsSAHPoolDb(FILE);
  try {
    image.transaction(() => {
      image.exec(`${SQLAR}; ${META}`);
      for (const bind of rows)
        image.exec({ sql: "INSERT OR REPLACE INTO sqlar VALUES (?, ?, ?, ?, ?)", bind });
      for (const bind of metaRows)
        image.exec({ sql: "INSERT OR REPLACE INTO trails_meta VALUES (?, ?)", bind });
      if (files) {
        image.exec("DELETE FROM sqlar");
        const mtime = Math.floor(Date.now() / 1000);
        for (const [path, text] of Object.entries(files)) {
          const data = new TextEncoder().encode(text);
          image.exec({
            sql: "INSERT INTO sqlar VALUES (?, ?, ?, ?, ?)",
            bind: [path.slice(1), 0o100644, mtime, data.length, data],
          });
        }
      }
      setMeta(image, meta);
    });
    image.exec(`PRAGMA application_id = ${APPLICATION_ID}; PRAGMA user_version = ${USER_VERSION}`);
  } finally {
    image.close();
  }
}

async function sqlarHash(image: Database): Promise<string> {
  const parts: BlobPart[] = [];
  const encoder = new TextEncoder();
  for (const [name, sz, data] of select(image, "SELECT name, sz, data FROM sqlar ORDER BY name")) {
    let bytes =
      typeof data === "string"
        ? encoder.encode(data)
        : ((data as Uint8Array | null) ?? new Uint8Array());
    if (bytes.length !== Number(sz)) bytes = await inflate(bytes);
    parts.push(encoder.encode(String(name)), new Uint8Array([0]), bytes as BlobPart);
  }
  const digest = await crypto.subtle.digest("SHA-256", await new Blob(parts).arrayBuffer());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function create(id: string, name: string, starter: string, url: string): Promise<void> {
  const target = await installPool(id);
  try {
    const bytes = await fetchImage(url);
    if (bytes) await target.importDb(FILE, bytes);
    const image = new target.OpfsSAHPoolDb(FILE);
    try {
      setMeta(image, { name });
      await titleLayout(image, name);
    } finally {
      image.close();
    }
  } finally {
    target.pauseVfs();
  }
  await withApps((apps) =>
    apps.exec({
      sql: "INSERT INTO apps VALUES (?, ?, ?, NULL, ?)",
      bind: [id, name, starter, Date.now()],
    }),
  );
}

const LAYOUT = "app/views/layouts/application.html.tse";
const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

async function titleLayout(image: Database, name: string): Promise<void> {
  const [row] = image.exec({
    sql: "SELECT sz, data FROM sqlar WHERE name = ?",
    bind: [LAYOUT],
    rowMode: "array",
    returnValue: "resultRows",
  });
  if (!row) return;
  const [sz, data] = row as [number, Uint8Array | string | null];
  let bytes =
    typeof data === "string" ? new TextEncoder().encode(data) : (data ?? new Uint8Array());
  if (bytes.length !== Number(sz)) bytes = await inflate(bytes);
  const layout = new TextDecoder().decode(bytes);
  const titled = layout.replace(
    "<title>My app</title>",
    () => `<title>${escapeHtml(name)}</title>`,
  );
  if (titled === layout) return;
  const out = new TextEncoder().encode(titled);
  image.exec({
    sql: "UPDATE sqlar SET sz = ?, data = ? WHERE name = ?",
    bind: [out.length, out, LAYOUT],
  });
}

async function fork(id: string, name: string, codeOnly: boolean): Promise<void> {
  if (!db) throw new Error("another tab holds this app; fork it from that tab");
  const bytes = pool!.exportFile(FILE);
  const hash = await sqlarHash(db);
  const target = await installPool(id);
  try {
    await target.importDb(FILE, bytes);
    const image = new target.OpfsSAHPoolDb(FILE);
    try {
      setMeta(image, { name, forked_from: current, forked_hash: hash });
      if (codeOnly) setMeta(image, { seed_pending: "1" });
    } finally {
      image.close();
    }
  } finally {
    target.pauseVfs();
  }
  await withApps((apps) => {
    const starter = apps.selectValue("SELECT starter FROM apps WHERE id = ?", [current]) ?? current;
    apps.exec({
      sql: "INSERT INTO apps VALUES (?, ?, ?, ?, ?)",
      bind: [id, name, starter, current, Date.now()],
    });
  });
}

async function remove(id: string): Promise<void> {
  if (id === current && db) {
    channel?.close();
    channel = null;
    for (const stmt of statements.values()) stmt.finalize();
    statements.clear();
    db.close();
    db = null;
    await pool!.removeVfs();
  } else if (!db) {
    throw new Error("another tab holds this app; delete it from that tab");
  } else {
    await (await installPool(id)).removeVfs();
  }
  await withApps((apps) => apps.exec({ sql: "DELETE FROM apps WHERE id = ?", bind: [id] }));
}

async function open(
  app: string,
  starter: string | null,
  names: Record<string, string>,
  legacy?: Legacy,
): Promise<void> {
  starters = names;
  await withApps((apps) => {
    if (apps.selectValue("SELECT 1 FROM apps WHERE id = ?", [app])) return;
    if (!Object.hasOwn(starters, app) && !legacy) throw new Error(`there is no app named ${app}`);
    apps.exec({
      sql: "INSERT INTO apps VALUES (?, ?, ?, NULL, ?)",
      bind: [
        app,
        Object.hasOwn(starters, app) ? starters[app] : (legacy?.meta.name ?? app),
        app,
        Date.now(),
      ],
    });
  });
  current = app;
  pool = await installPool(app, 60);
  if (!pool.getFileNames().includes(FILE)) {
    const image = await fetchImage(starter);
    if (image) await pool.importDb(FILE, image);
  }
  if (legacy) {
    const fresh = !pool.getFileNames().includes(FILE);
    await moveLegacy(
      pool,
      fresh ? { ...legacy, meta: { ...legacy.meta, seed_pending: "1" } } : legacy,
    );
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
      return open(request.app, request.starter, request.starters, request.legacy);
    case "apps":
      if (request.starters) starters = request.starters;
      return withApps((apps) =>
        apps.exec({
          sql: "SELECT * FROM apps ORDER BY created_at",
          rowMode: "object",
          returnValue: "resultRows",
        }),
      );
    case "create":
      return create(request.id, request.name, request.starter, request.url);
    case "rename":
      if (request.id !== current) throw new Error("only the open app can be renamed");
      if (!db) throw new Error("another tab holds this app; rename it from that tab");
      setMeta(db, { name: request.name });
      await withApps((apps) =>
        apps.exec({
          sql: "UPDATE apps SET name = ? WHERE id = ?",
          bind: [request.name, request.id],
        }),
      );
      return null;
    case "remove":
      return remove(request.id);
    case "fork":
      return fork(request.id, request.name, request.codeOnly);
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
