import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Base } from "@blazetrails/activerecord";
import { SQLite3 } from "@blazetrails/sqlite3";
import { engine } from "@blazetrails/sqlite3/engine/better-sqlite3";
import { Dir, getFs } from "@blazetrails/ruby-compat";
import {
  checkImage,
  clearForSeed,
  createImage,
  dropAppTables,
  fetchImage,
  persisted,
  isSeedPending,
  readImage,
  seedDone,
  setSeedPending,
  shiftDates,
  freshen,
  writeBack,
} from "@blazetrails/browser-runtime/app-image.ts";
import { appsClient, openSqlite } from "@blazetrails/browser-runtime/expo-sqlite-opfs.ts";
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

describe("fetchImage", () => {
  const url = "http://localhost/images/blog.sqlite";
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const stubFetch = (...answers: (Response | Error)[]) => {
    const fetched = vi.fn(async () => {
      const answer = answers.length > 1 ? answers.shift()! : answers[0];
      if (answer instanceof Error) throw answer;
      return answer;
    });
    vi.stubGlobal("fetch", fetched);
    return fetched;
  };

  it("downloads again when the browser drops the request", async () => {
    const dropped = new TypeError("NetworkError when attempting to fetch resource.");
    const fetched = stubFetch(dropped, dropped, new Response(new Uint8Array([1, 2, 3])));
    const image = fetchImage(url);
    await vi.runAllTimersAsync();
    expect(await image).toEqual(new Uint8Array([1, 2, 3]));
    expect(fetched).toHaveBeenCalledTimes(3);
  });

  it("names the image and the reason when every download is dropped", async () => {
    const fetched = stubFetch(new TypeError("Failed to fetch"));
    const failed = expect(fetchImage(url)).rejects.toThrow(
      `could not fetch ${url}: Failed to fetch`,
    );
    await vi.runAllTimersAsync();
    await failed;
    expect(fetched).toHaveBeenCalledTimes(5);
  });

  it("does not ask again when the server answers with an error", async () => {
    const fetched = stubFetch(new Response(null, { status: 404 }));
    await expect(fetchImage(url)).rejects.toThrow(`could not fetch ${url}: 404`);
    expect(fetched).toHaveBeenCalledTimes(1);
  });

  it("stops openSqlite, which does not fall back to a database it cannot save", async () => {
    const fetched = stubFetch(new Response(null, { status: 503 }));
    const terminate = vi.fn();
    class FailingWorker {
      onmessage: ((event: { data: unknown }) => void) | null = null;
      terminate = terminate;
      postMessage({ id, request }: { id: number; request: { starter: string } }) {
        void fetchImage(request.starter).catch((e: Error) =>
          this.onmessage!({ data: { id, error: e.message } }),
        );
      }
    }
    vi.stubGlobal("Worker", FailingWorker);
    vi.stubGlobal("navigator", { storage: { getDirectory: async () => ({}) } });
    await expect(openSqlite("blog", url, true, null, { blog: "Blog" })).rejects.toThrow(
      `could not fetch ${url}: 503`,
    );
    expect(terminate).toHaveBeenCalledTimes(1);
    expect(fetched).toHaveBeenCalledTimes(1);
  });

  function stubDroppedScripts(drops: number, message?: string) {
    const workers: unknown[] = [];
    class DroppedWorker {
      onmessage: ((event: { data: unknown }) => void) | null = null;
      onerror: ((event: Event) => void) | null = null;
      terminate = vi.fn();
      attempt = workers.push(this);
      postMessage({ id }: { id: number }) {
        queueMicrotask(() =>
          this.attempt <= drops
            ? this.onerror!(Object.assign(new Event("error"), { message }))
            : this.onmessage!({ data: { id } }),
        );
      }
    }
    vi.stubGlobal("Worker", DroppedWorker);
    vi.stubGlobal("navigator", { storage: { getDirectory: async () => ({}) } });
    vi.stubGlobal("addEventListener", vi.fn());
    return workers;
  }

  it("starts the SQLite worker again when the browser drops its script", async () => {
    const workers = stubDroppedScripts(2);
    const opened = openSqlite("blog", url, true, null, { blog: "Blog" });
    await vi.runAllTimersAsync();
    expect((await opened).storage).toBe("opfs");
    expect(workers.length).toBe(3);
  });

  it.each([
    [undefined, "the SQLite worker did not load"],
    ["NetworkError", "the SQLite worker did not load: NetworkError"],
  ])(
    "stops openSqlite when the worker's script stays dropped, message %s",
    async (message, text) => {
      stubFetch(new Response(new Uint8Array([1, 2, 3])));
      const workers = stubDroppedScripts(3, message);
      const opened = expect(openSqlite("blog", url, true, null, { blog: "Blog" })).rejects.toThrow(
        text,
      );
      await vi.runAllTimersAsync();
      await opened;
      expect(workers.length).toBe(3);
    },
  );

  it("runs on the starter database when another tab holds the app's and does not answer", async () => {
    vi.doMock("@blazetrails/browser-runtime/expo-sqlite-memory.ts", () => ({
      seedDatabase: vi.fn(),
    }));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    stubFetch(new Response(new Uint8Array([1, 2, 3])));
    let started = 0;
    class RefusedWorker {
      onmessage: ((event: { data: unknown }) => void) | null = null;
      terminate = vi.fn();
      attempt = ++started;
      postMessage({ id }: { id: number }) {
        const error = "Access Handles cannot be created if there is another open Access Handle";
        queueMicrotask(() => this.onmessage!({ data: { id, error } }));
      }
    }
    vi.stubGlobal("Worker", RefusedWorker);
    vi.stubGlobal("navigator", { storage: { getDirectory: async () => ({}) } });
    try {
      const opened = openSqlite("blog", url, true, null, { blog: "Blog" });
      await vi.runAllTimersAsync();
      expect((await opened).storage).toBe("starter");
      expect(started).toBe(1);
    } finally {
      warn.mockRestore();
      vi.doUnmock("@blazetrails/browser-runtime/expo-sqlite-memory.ts");
    }
  });

  function stubDroppedImports(drops: number) {
    const workers: { terminate: ReturnType<typeof vi.fn> }[] = [];
    class DroppedImportWorker {
      onmessage: ((event: { data: unknown }) => void) | null = null;
      terminate = vi.fn(() => (this.onmessage = null));
      attempt = workers.push(this);
      postMessage({ id }: { id: number }) {
        const error =
          this.attempt <= drops
            ? "error loading dynamically imported module: http://localhost/lib/sqlite-worker.ts"
            : undefined;
        setTimeout(() => this.onmessage?.({ data: { id, error } }));
      }
    }
    vi.stubGlobal("Worker", DroppedImportWorker);
    vi.stubGlobal("navigator", { storage: { getDirectory: async () => ({}) } });
    vi.stubGlobal("addEventListener", vi.fn());
    return workers;
  }

  it("starts the SQLite worker again when the browser drops a module it imports", async () => {
    const workers = stubDroppedImports(2);
    const opened = openSqlite("blog", url, true, null, { blog: "Blog" });
    await vi.runAllTimersAsync();
    expect((await opened).storage).toBe("opfs");
    expect(workers.length).toBe(3);
  });

  it("stops openSqlite when the browser keeps dropping a module the worker imports", async () => {
    const workers = stubDroppedImports(3);
    const opened = expect(openSqlite("blog", url, true, null, { blog: "Blog" })).rejects.toThrow(
      "error loading dynamically imported module",
    );
    await vi.runAllTimersAsync();
    await opened;
    expect(workers.length).toBe(3);
  });

  it("starts the apps worker again, once for all the requests that the drop failed", async () => {
    const workers = stubDroppedImports(1);
    const ask = appsClient({ blog: "Blog" });
    const asked = Promise.all([ask({ op: "apps" }), ask({ op: "remove", id: "blog" })]);
    await vi.runAllTimersAsync();
    await asked;
    expect(workers.length).toBe(2);
    expect(workers[0].terminate).toHaveBeenCalled();
    expect(workers[1].terminate).not.toHaveBeenCalled();
  });
});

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

  it("shifts every seeded timestamp by one amount so the newest message is now, once per seeding", async () => {
    const image = expoShim(db);
    await db.executeBatch(`
      CREATE TABLE messages(id INTEGER PRIMARY KEY, created_at datetime(6), updated_at datetime(6));
      CREATE TABLE boosts(id INTEGER PRIMARY KEY, created_at datetime(6), note TEXT);
      INSERT INTO messages VALUES (1, '2026-01-01 10:00:00.000000', '2026-01-01 10:00:00.000000');
      INSERT INTO messages VALUES (2, '2026-01-02 12:30:00.123456', '2026-01-02 12:31:00');
      INSERT INTO boosts VALUES (1, '2026-01-02 12:32:00.000000', 'x');
    `);
    const now = new Date("2026-12-19T08:00:00Z");
    expect(await shiftDates(image, now)).toBe(false);
    await db.execute("INSERT INTO trails_meta VALUES ('newest', 'messages.created_at')");
    expect(await shiftDates(image, now)).toBe(true);
    const rows = (await image.getAllAsync(
      "SELECT created_at, updated_at FROM messages ORDER BY id",
    )) as { created_at: string; updated_at: string }[];
    expect(rows.map((r) => [r.created_at, r.updated_at])).toEqual([
      ["2026-12-18 05:29:57.000000", "2026-12-18 05:29:57.000000"],
      ["2026-12-19 07:59:57.123456", "2026-12-19 07:59:58"],
    ]);
    expect(
      await image.getAllAsync("SELECT id FROM messages WHERE created_at < ?", [
        "2026-12-19 07:59:57.123456",
      ]),
    ).toEqual([{ id: 1 }]);
    expect(await image.getFirstAsync("SELECT created_at, note FROM boosts")).toEqual({
      created_at: "2026-12-19 08:00:00.000000",
      note: "x",
    });
    expect(await shiftDates(image, new Date("2027-01-01T00:00:00Z"))).toBe(false);
    await freshen(image);
    expect(await shiftDates(image, new Date("2026-12-20T08:00:00Z"))).toBe(true);
    expect(await image.getFirstAsync("SELECT MAX(created_at) AS at FROM messages")).toEqual({
      at: "2026-12-20 07:59:57.123456",
    });
    await freshen(image);
    await db.execute("DELETE FROM messages");
    expect(await shiftDates(image, now)).toBe(true);
    expect(await shiftDates(image, now)).toBe(false);
    await freshen(image);
    await db.execute("UPDATE trails_meta SET value = 'chats.created_at' WHERE key = 'newest'");
    expect(await shiftDates(image, now)).toBe(true);
    expect(await image.getFirstAsync("SELECT created_at FROM boosts")).toEqual({
      created_at: "2026-12-20 08:00:00.000000",
    });
  });

  it("keeps the order of dates later than the newest message, and puts none in the future", async () => {
    const image = expoShim(db);
    await db.executeBatch(`
      CREATE TABLE messages(id INTEGER PRIMARY KEY, created_at datetime(6));
      CREATE TABLE rooms(id INTEGER PRIMARY KEY, updated_at datetime(6), read_at datetime);
      INSERT INTO messages VALUES (1, '2026-01-02 12:30:00.123456');
      INSERT INTO rooms VALUES (1, '2026-01-02 12:30:00.124000', '2026-01-02 12:33:00');
      INSERT INTO rooms VALUES (2, '2026-01-02 12:30:00.134000', '2026-01-02 12:36:00');
      INSERT INTO rooms VALUES (3, '2026-01-02 12:36:59.990000', NULL);
      INSERT INTO rooms VALUES (4, '2026-01-02 12:37:00.000000', NULL);
      INSERT INTO trails_meta VALUES ('newest', 'messages.created_at');
    `);
    await shiftDates(image, new Date("2026-12-19T08:00:00.500Z"));
    const message = await image.getFirstAsync("SELECT created_at FROM messages");
    const rooms = (await image.getAllAsync(
      "SELECT updated_at, read_at FROM rooms ORDER BY id",
    )) as { updated_at: string; read_at: string | null }[];
    const dates = [message.created_at as string, ...rooms.map((r) => r.updated_at)];
    expect(new Set(dates).size).toBe(5);
    expect(dates).toEqual([...dates].sort());
    expect(dates.at(-1)).toBe("2026-12-19 08:00:00.500000");
    expect(rooms.map((r) => r.read_at)).toEqual([
      "2026-12-19 07:59:59",
      "2026-12-19 08:00:00",
      null,
      null,
    ]);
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
