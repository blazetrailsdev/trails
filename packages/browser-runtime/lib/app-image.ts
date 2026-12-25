import type { VirtualFs } from "./vfs.ts";

export const APPLICATION_ID = 0x54524c53;
export const USER_VERSION = 1;
export const IMAGE_TABLES = ["sqlar", "trails_meta"];

const FETCH_ATTEMPTS = 5;
const KEPT_BY_SEED = [...IMAGE_TABLES, "schema_migrations", "ar_internal_metadata"];
const S_IFMT = 0o170000;
const S_IFDIR = 0o040000;

type Database = {
  getFirstAsync(sql: string, params?: unknown[]): Promise<unknown>;
  getAllAsync(sql: string, params?: unknown[]): Promise<unknown[]>;
  runAsync(sql: string, params?: unknown[]): Promise<unknown>;
  execAsync(sql: string): Promise<void>;
};

const decoder = new TextDecoder("utf-8", { fatal: true });
const encoder = new TextEncoder();
const quoted = (identifier: string) => `"${identifier.replaceAll('"', '""')}"`;

export function starterUrl(
  app: string,
  base: string,
  starters: Record<string, string>,
): string | null {
  return Object.hasOwn(starters, app) ? new URL(`images/${app}.sqlite`, base).href : null;
}

export async function starterOf(db: Database, starters: string[]): Promise<string> {
  const row = (await db.getFirstAsync("SELECT value FROM trails_meta WHERE key = 'name'")) as {
    value: string;
  } | null;
  return row !== null && starters.includes(row.value) ? row.value : starters[0];
}

export async function fetchImage(starter: string | null): Promise<Uint8Array | null> {
  if (starter === null) return null;
  for (let attempt = 1; ; attempt++) {
    let reason: unknown;
    try {
      const response = await fetch(starter);
      if (response.ok) return new Uint8Array(await response.arrayBuffer());
      reason = response.status;
    } catch (e) {
      if (attempt < FETCH_ATTEMPTS) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        continue;
      }
      reason = e instanceof Error ? e.message : e;
    }
    throw new Error(`could not fetch ${starter}: ${reason}`);
  }
}

async function pragma(db: Database, name: string): Promise<number> {
  const row = (await db.getFirstAsync(`PRAGMA ${name}`)) as Record<string, unknown>;
  return Number(row[name]);
}

export async function createImage(db: Database): Promise<void> {
  if (await db.getFirstAsync("SELECT 1 FROM sqlite_master")) return;
  await db.execAsync("BEGIN");
  try {
    await db.execAsync(`
      CREATE TABLE sqlar(name TEXT PRIMARY KEY, mode INT, mtime INT, sz INT, data BLOB);
      CREATE TABLE trails_meta(key TEXT PRIMARY KEY, value TEXT NOT NULL);
      INSERT INTO trails_meta VALUES ('seed_pending', '1');
      PRAGMA application_id = ${APPLICATION_ID};
      PRAGMA user_version = ${USER_VERSION};
    `);
    await db.execAsync("COMMIT");
  } catch (e) {
    await db.execAsync("ROLLBACK").catch(() => null);
    throw e;
  }
}

export async function checkImage(db: Database): Promise<void> {
  const applicationId = await pragma(db, "application_id");
  if (applicationId !== APPLICATION_ID) {
    throw new Error(
      `not a trails app image: application_id is 0x${applicationId.toString(16)}, not 0x${APPLICATION_ID.toString(16)}`,
    );
  }
  const userVersion = await pragma(db, "user_version");
  if (userVersion !== USER_VERSION) {
    throw new Error(`unknown app image version ${userVersion}; this runtime reads ${USER_VERSION}`);
  }
}

export async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function readImage(db: Database, vfs: VirtualFs): Promise<void> {
  const rows = (await db.getAllAsync("SELECT name, mode, sz, data FROM sqlar")) as {
    name: string;
    mode: number;
    sz: number;
    data: Uint8Array | string | null;
  }[];
  for (const { name, mode, sz, data } of rows) {
    const p = `/${name}`;
    if ((Number(mode) & S_IFMT) === S_IFDIR) {
      vfs.mkdirp(p);
      continue;
    }
    let bytes = typeof data === "string" ? encoder.encode(data) : (data ?? new Uint8Array());
    if (bytes.length !== Number(sz)) bytes = await inflate(bytes);
    vfs.write(p, text(bytes), false);
  }
}

function text(bytes: Uint8Array): string | Uint8Array {
  try {
    return decoder.decode(bytes);
  } catch {
    return bytes;
  }
}

export function persisted(p: string): boolean {
  return !/^\/(tmp|log)(\/|$)/.test(p);
}

export async function writeBack(db: Database, vfs: VirtualFs, p: string): Promise<void> {
  const entry = vfs.get(p);
  const name = p.slice(1);
  if (!entry) {
    await db.runAsync("DELETE FROM sqlar WHERE name = ? OR name LIKE ? ESCAPE '\\'", [
      name,
      `${name.replace(/[\\%_]/g, "\\$&")}/%`,
    ]);
  } else if (entry.kind === "file") {
    const data = typeof entry.data === "string" ? encoder.encode(entry.data) : entry.data;
    await db.runAsync("INSERT OR REPLACE INTO sqlar VALUES (?, ?, ?, ?, ?)", [
      name,
      0o100644,
      Math.floor(entry.mtime.getTime() / 1000),
      data.length,
      data,
    ]);
  }
}

export async function isSeedPending(db: Database): Promise<boolean> {
  return (await db.getFirstAsync("SELECT 1 FROM trails_meta WHERE key = 'seed_pending'")) != null;
}

export async function dropAppTables(db: Database): Promise<void> {
  const objects = (await db.getAllAsync(
    "SELECT type, name FROM sqlite_master WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\'",
  )) as { type: string; name: string }[];
  await db.execAsync("PRAGMA foreign_keys = OFF");
  try {
    for (const { type, name } of objects) {
      if (!IMAGE_TABLES.includes(name))
        await db.execAsync(`DROP ${type.toUpperCase()} ${quoted(name)}`);
    }
  } finally {
    await db.execAsync("PRAGMA foreign_keys = ON");
  }
}

export async function setSeedPending(db: Database): Promise<void> {
  await db.runAsync("INSERT OR REPLACE INTO trails_meta VALUES ('seed_pending', '1')");
}

export async function clearForSeed(db: Database): Promise<void> {
  const tables = (await db.getAllAsync(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\'",
  )) as { name: string }[];
  await db.execAsync("PRAGMA foreign_keys = OFF");
  try {
    for (const { name } of tables) {
      if (!KEPT_BY_SEED.includes(name)) await db.execAsync(`DELETE FROM ${quoted(name)}`);
    }
    if (await db.getFirstAsync("SELECT 1 FROM sqlite_master WHERE name = 'sqlite_sequence'")) {
      await db.execAsync("DELETE FROM sqlite_sequence");
    }
  } finally {
    await db.execAsync("PRAGMA foreign_keys = ON");
  }
}

export async function seedDone(db: Database): Promise<void> {
  await db.runAsync("DELETE FROM trails_meta WHERE key = 'seed_pending'");
}

const DATETIME = /^(datetime|timestamp)/i;
const TAIL = 2_000_000;
const microseconds = (col: string) =>
  `(CAST(strftime('%s', ${col}) AS INTEGER) * 1000000 + CAST(substr(substr(${col}, 21) || '000000', 1, 6) AS INTEGER))`;

export async function shiftDates(db: Database, now: Date): Promise<boolean> {
  const newest = (await db.getFirstAsync(
    "SELECT value FROM trails_meta WHERE key = 'newest' AND NOT EXISTS (SELECT 1 FROM trails_meta WHERE key = 'dates_shifted')",
  )) as { value: string } | null;
  if (newest === null) return false;
  const [table, column] = newest.value.split(".");
  const present = await db.getFirstAsync(`SELECT 1 FROM pragma_table_info(?) WHERE name = ?`, [
    table,
    column,
  ]);
  const latest = async (name: string, col: string) => {
    const row = (await db.getFirstAsync(
      `SELECT MAX(${microseconds(col)}) AS at FROM ${quoted(name)}`,
    )) as { at: number | null };
    return row.at === null ? null : Number(row.at);
  };
  const from = present ? await latest(table, quoted(column)) : null;
  await db.execAsync("BEGIN");
  try {
    if (from !== null) {
      const dates = (await db.getAllAsync(
        "SELECT t.name AS name, c.name AS col, c.type AS type FROM sqlite_master t, pragma_table_info(t.name) c WHERE t.type = 'table' AND t.name NOT LIKE 'sqlite\\_%' ESCAPE '\\'",
      )) as { name: string; col: string; type: string }[];
      const columns = new Map<string, string[]>();
      let last = from;
      for (const { name, col, type } of dates) {
        if (KEPT_BY_SEED.includes(name) || !DATETIME.test(type)) continue;
        columns.set(name, [...(columns.get(name) ?? []), quoted(col)]);
        last = Math.max(last, (await latest(name, quoted(col))) ?? 0);
      }
      const end = now.getTime() * 1000;
      const seconds = Math.floor((end - TAIL - from) / 1_000_000);
      const to = from + seconds * 1_000_000;
      const scale = last > from ? (end - to) / (last - from) : 0;
      for (const [name, cols] of columns) {
        const shifted = cols.map((col) => {
          const at = `min(${end}, CAST(round(${to} + (${microseconds(col)} - ${from}) * ${scale}) AS INTEGER))`;
          return `${col} = CASE
            WHEN ${microseconds(col)} > ${from} THEN strftime('%Y-%m-%d %H:%M:%S', ${at} / 1000000, 'unixepoch') || substr(printf('.%06d', ${at} % 1000000), 1, max(length(${col}) - 19, 0))
            WHEN ${col} IS NOT NULL THEN strftime('%Y-%m-%d %H:%M:%S', ${col}, '${seconds >= 0 ? "+" : ""}${seconds} seconds') || substr(${col}, 20) END`;
        });
        await db.execAsync(`UPDATE ${quoted(name)} SET ${shifted.join(", ")}`);
      }
    }
    await db.execAsync("INSERT OR REPLACE INTO trails_meta VALUES ('dates_shifted', '1')");
    await db.execAsync("COMMIT");
  } catch (e) {
    await db.execAsync("ROLLBACK").catch(() => null);
    throw e;
  }
  return true;
}

export async function pendingSignIn(
  db: Database,
  noCookies: boolean,
): Promise<[string, string] | null> {
  const row = (await db.getFirstAsync(
    "SELECT value FROM trails_meta WHERE key = 'sign_in' AND (? OR NOT EXISTS (SELECT 1 FROM trails_meta WHERE key = 'signed_in'))",
    [noCookies ? 1 : 0],
  )) as { value: string } | null;
  return row === null ? null : (JSON.parse(row.value) as [string, string]);
}

export async function guestSignIns(db: Database): Promise<[string, string][]> {
  const row = (await db.getFirstAsync(
    "SELECT value FROM trails_meta WHERE key = 'guest_sign_ins'",
  )) as { value: string } | null;
  return row === null ? [] : (JSON.parse(row.value) as [string, string][]);
}

export async function signedIn(db: Database): Promise<void> {
  await db.runAsync("INSERT OR REPLACE INTO trails_meta VALUES ('signed_in', '1')");
}

export async function freshen(db: Database): Promise<void> {
  await db.runAsync("DELETE FROM trails_meta WHERE key IN ('dates_shifted', 'signed_in')");
}
