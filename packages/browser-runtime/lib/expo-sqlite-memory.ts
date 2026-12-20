import sqlite3InitModule, {
  type Database,
  type PreparedStatement,
  type SqlValue,
} from "@sqlite.org/sqlite-wasm";
import wasmUrl from "@sqlite.org/sqlite-wasm/sqlite3.wasm?url";

const sqlite3 = await (
  sqlite3InitModule as (options: {
    locateFile: () => string;
  }) => ReturnType<typeof sqlite3InitModule>
)({ locateFile: () => wasmUrl });

const databases = new Map<string, Database>();

const key = (name: string) => name.replace(/^.*\//, "");

function deserialized(bytes: Uint8Array): Database {
  const db = new sqlite3.oo1.DB(":memory:");
  const { capi, wasm } = sqlite3;
  const image = bytes.slice();
  if (image[18] === 2 && image[19] === 2) image[18] = image[19] = 1;
  const data = wasm.allocFromTypedArray(image);
  db.checkRc(
    capi.sqlite3_deserialize(
      db.pointer!,
      "main",
      data,
      image.byteLength,
      image.byteLength,
      capi.SQLITE_DESERIALIZE_FREEONCLOSE | capi.SQLITE_DESERIALIZE_RESIZEABLE,
    ),
  );
  return db;
}

export function seedDatabase(name: string, bytes: Uint8Array | null): void {
  databases.get(key(name))?.close();
  databases.set(key(name), bytes ? deserialized(bytes) : new sqlite3.oo1.DB(":memory:"));
}

const quoted = (identifier: string) => `"${identifier.replaceAll('"', '""')}"`;

export function tables(name: string): { name: string; count: number }[] {
  const db = databases.get(key(name));
  if (!db) return [];
  const names = db.selectValues(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
  ) as string[];
  return names.map((table) => ({
    name: table,
    count: Number(db.selectValue(`SELECT COUNT(*) FROM ${quoted(table)}`)),
  }));
}

export function rows(
  name: string,
  table: string,
  limit: number,
): { columns: string[]; values: unknown[][] } {
  const db = databases.get(key(name));
  if (!db) return { columns: [], values: [] };
  const columns: string[] = [];
  const values = db.exec({
    sql: `SELECT * FROM ${quoted(table)} LIMIT ${Math.trunc(limit)}`,
    rowMode: "array",
    returnValue: "resultRows",
    columnNames: columns,
  });
  return { columns, values };
}

export function exportDatabase(name: string): Uint8Array | null {
  const db = databases.get(key(name));
  return db ? sqlite3.capi.sqlite3_js_db_export(db.pointer!) : null;
}

type Params = unknown[] | Record<string, unknown>;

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

function result<T>(rows: T[], changes: number, lastInsertRowId: number) {
  return {
    changes,
    lastInsertRowId,
    async getFirstAsync() {
      return rows[0] ?? null;
    },
    async getAllAsync() {
      return rows;
    },
    async *[Symbol.asyncIterator]() {
      yield* rows;
    },
  };
}

export async function openDatabaseAsync(name: string) {
  let db = databases.get(key(name));
  if (!db) databases.set(key(name), (db = new sqlite3.oo1.DB(":memory:")));
  const database = db;

  function run<T>(sql: string, params: Params | undefined, shape: "raw" | "object") {
    const stmt = database.prepare(sql);
    try {
      return execute<T>(stmt, params, shape);
    } finally {
      stmt.finalize();
    }
  }

  function execute<T>(
    stmt: PreparedStatement,
    params: Params | undefined,
    shape: "raw" | "object",
  ) {
    const before = database.changes(true);
    stmt.reset(true);
    const bound = convert(params ?? []);
    if (hasParams(bound)) stmt.bind(bound);
    const rows: T[] = [];
    while (stmt.step()) rows.push((shape === "raw" ? stmt.get([]) : stmt.get({})) as T);
    stmt.reset();
    const changes = database.changes(true) === before ? 0 : Number(database.changes());
    const lastInsertRowId = Number(database.selectValue("SELECT last_insert_rowid()"));
    return result(rows, changes, lastInsertRowId);
  }

  return {
    async prepareAsync(sql: string) {
      const stmt = database.prepare(sql);
      return {
        async executeAsync(params?: Params) {
          return execute(stmt, params, "object");
        },
        async executeForRawResultAsync(params?: Params) {
          return execute(stmt, params, "raw");
        },
        async getColumnNamesAsync() {
          return stmt.columnCount ? stmt.getColumnNames() : [];
        },
        async finalizeAsync() {
          stmt.finalize();
        },
      };
    },
    async execAsync(sql: string) {
      database.exec(sql);
    },
    async runAsync(sql: string, params?: Params) {
      const { changes, lastInsertRowId } = run(sql, params, "object");
      return { changes, lastInsertRowId };
    },
    async getAllAsync(sql: string, params?: Params) {
      return run(sql, params, "object").getAllAsync();
    },
    async getFirstAsync(sql: string, params?: Params) {
      return run(sql, params, "object").getFirstAsync();
    },
    async closeAsync() {},
  };
}

export default { openDatabaseAsync };
