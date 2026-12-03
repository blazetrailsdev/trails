import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Base } from "@blazetrails/activerecord";
import { SQLite3 } from "@blazetrails/sqlite3";
import { engine } from "@blazetrails/sqlite3/engine/better-sqlite3";
import { Dir, getFs } from "@blazetrails/ruby-compat";
import {
  checkImage,
  clearForSeed,
  createImage,
  dropAppTables,
  persisted,
  isSeedPending,
  readImage,
  seedDone,
  setSeedPending,
  writeBack,
} from "@blazetrails/browser-runtime/app-image.ts";
import { ImageDatabaseTasks } from "@blazetrails/browser-runtime/image-database-tasks.ts";
import { VirtualFs } from "@blazetrails/browser-runtime/vfs.ts";

function expoShim(db: InstanceType<typeof SQLite3.Database>) {
  const all = async (sql: string, params: unknown[] = []) =>
    (await db.execute(sql, params)) as Record<string, unknown>[];
  return {
    getAllAsync: all,
    getFirstAsync: async (sql: string, params?: unknown[]) => (await all(sql, params))[0] ?? null,
    runAsync: async (sql: string, params?: unknown[]) => all(sql, params),
    execAsync: async (sql: string) => {
      await db.executeBatch(sql);
    },
  };
}

async function deflate(text: string): Promise<Uint8Array> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

describe("app image", () => {
  let dir: string;
  let path: string;
  let db: InstanceType<typeof SQLite3.Database>;

  beforeEach(async () => {
    dir = await getFs().mkdtemp!(`${Dir.tmpdir()}/trails-app-image-`);
    path = `${dir}/app.sqlite`;
    db = new SQLite3.Database(path, { engine, resultsAsHash: true });
    await db.executeBatch(`
      CREATE TABLE sqlar(name TEXT PRIMARY KEY, mode INT, mtime INT, sz INT, data BLOB);
      CREATE TABLE trails_meta(key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE schema_migrations(version TEXT PRIMARY KEY);
      CREATE TABLE posts(id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT);
      INSERT INTO schema_migrations VALUES ('1');
      INSERT INTO posts(title) VALUES ('hello');
      PRAGMA application_id = 1414679635;
      PRAGMA user_version = 1;
    `);
  });

  afterEach(async () => {
    db.close();
    await getFs().rm!(dir, { recursive: true, force: true });
  });

  it("refuses a file that is not a trails image or has an unknown version", async () => {
    const image = expoShim(db);
    await expect(checkImage(image)).resolves.toBeUndefined();
    await db.execute("PRAGMA user_version = 2");
    await expect(checkImage(image)).rejects.toThrow(/unknown app image version 2/);
    await db.execute("PRAGMA application_id = 0");
    await expect(checkImage(image)).rejects.toThrow(/not a trails app image/);
  });

  it("fills the filesystem from sqlar, inflating compressed rows, and writes edits back", async () => {
    const image = expoShim(db);
    const text = "export const routes = 1;\n".repeat(20);
    await db.execute("INSERT INTO sqlar VALUES (?, ?, 0, ?, ?)", [
      "config/routes.ts",
      0o100644,
      text.length,
      await deflate(text),
    ]);
    await db.execute("INSERT INTO sqlar VALUES ('app', ?, 0, 0, NULL)", [0o040755]);
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0xff, 0xfe]);
    await db.execute("INSERT INTO sqlar VALUES ('app/assets/a.png', 33188, 0, 6, ?)", [png]);
    const vfs = new VirtualFs();
    await readImage(image, vfs);
    expect(vfs.readText("/config/routes.ts")).toBe(text);
    expect([...(vfs.read("/app/assets/a.png") as Uint8Array)]).toEqual([...png]);
    expect(persisted("/log/development.log")).toBe(false);
    expect(persisted("/tmp/cache")).toBe(false);
    expect(persisted("/app/models/post.ts")).toBe(true);
    expect(vfs.get("/app")?.kind).toBe("dir");

    vfs.write("/app/models/post.ts", "export class Post {}");
    await writeBack(image, vfs, "/app/models/post.ts");
    const [row] = (await db.execute(
      "SELECT sz, data FROM sqlar WHERE name = 'app/models/post.ts'",
    )) as { sz: number; data: Uint8Array }[];
    expect(new TextDecoder().decode(row.data)).toBe("export class Post {}");
    expect(row.sz).toBe(row.data.length);

    vfs.remove("/app", true);
    await writeBack(image, vfs, "/app");
    expect(await db.execute("SELECT name FROM sqlar ORDER BY name")).toEqual([
      { name: "config/routes.ts" },
    ]);
  });

  it("clears the app's rows for a pending seed and keeps the image and migrations", async () => {
    const image = expoShim(db);
    expect(await isSeedPending(image)).toBe(false);
    await setSeedPending(image);
    expect(await isSeedPending(image)).toBe(true);
    await db.execute("INSERT INTO sqlar VALUES ('a.ts', 33188, 0, 0, '')");
    await clearForSeed(image);
    expect(await db.execute("SELECT COUNT(*) AS n FROM posts")).toEqual([{ n: 0 }]);
    expect(await db.execute("SELECT COUNT(*) AS n FROM sqlite_sequence")).toEqual([{ n: 0 }]);
    expect(await db.execute("SELECT COUNT(*) AS n FROM sqlar")).toEqual([{ n: 1 }]);
    expect(await db.execute("SELECT COUNT(*) AS n FROM schema_migrations")).toEqual([{ n: 1 }]);
    await seedDone(image);
    expect(await isSeedPending(image)).toBe(false);
    await dropAppTables(image);
    expect(
      await db.execute("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name"),
    ).toEqual([{ name: "sqlar" }, { name: "sqlite_sequence" }, { name: "trails_meta" }]);
  });

  it("makes an empty database an image whose seed is pending, and leaves others alone", async () => {
    const empty = new SQLite3.Database(`${dir}/empty.sqlite`, { engine, resultsAsHash: true });
    try {
      await createImage(expoShim(empty));
      await expect(checkImage(expoShim(empty))).resolves.toBeUndefined();
      expect(await isSeedPending(expoShim(empty))).toBe(true);
    } finally {
      empty.close();
    }
    await db.execute("PRAGMA application_id = 0");
    await createImage(expoShim(db));
    await expect(checkImage(expoShim(db))).rejects.toThrow(/not a trails app image/);
  });

  it("drops the app's tables and keeps the image's", async () => {
    await db.execute("CREATE VIEW titles AS SELECT title FROM posts");
    db.close();
    await Base.establishConnection({ adapter: "sqlite3", database: path });
    try {
      await (await Base.connectionPool().leaseConnection()).disconnectBang();
      const tasks = new ImageDatabaseTasks(Base.connectionDbConfig(), dir);
      await tasks.drop();
      const connection = await Base.connectionPool().leaseConnection();
      expect((await connection.tables()).sort()).toEqual(["sqlar", "trails_meta"]);
      expect(await connection.views()).toEqual([]);
      expect(await getFs().stat!(path)).toBeTruthy();
    } finally {
      await Base.removeConnection();
      db = new SQLite3.Database(path, { engine });
    }
  });
});
