import { describe, it, expect, vi, beforeEach, afterAll, afterEach } from "vitest";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { randomUUID } from "node:crypto";
import { SQLiteDatabaseTasks } from "../../../lib/tasks/sqlite-database-tasks.js";
import { DatabaseTasks } from "../../../lib/tasks/database-tasks.js";
import { HashConfig } from "../../../lib/database-configurations/hash-config.js";
import { DatabaseAlreadyExists, NoDatabaseError } from "../../../lib/errors.js";
import { SchemaDumper } from "../../../lib/schema-dumper.js";
import { Base } from "../../../lib/base.js";
import { fixtures } from "../../support/use-fixtures.js";

function tmpDbPath(): string {
  return path.join(os.tmpdir(), `trails-sqlite-test-${process.pid}-${randomUUID()}.sqlite3`);
}

function withRestoredConnection(): void {
  let previous: Awaited<ReturnType<typeof Base.removeConnection>>;
  beforeEach(async () => {
    previous = await Base.removeConnection();
    if (previous) await Base.establishConnection(previous.configurationHash);
  });
  afterEach(async () => {
    await Base.removeConnection();
    if (previous) await Base.establishConnection(previous.configurationHash);
  });
}

describe("SQLiteDatabaseTasks", () => {
  const created: string[] = [];

  afterAll(() => {
    const leaked = fs
      .readdirSync(".")
      .filter((file) => file.startsWith(`trails-relative-${process.pid}-`));
    expect(leaked).toEqual([]);
  });

  fixtures({}, { useTransactionalTests: false });
  withRestoredConnection();

  afterEach(() => {
    for (const file of created) {
      try {
        fs.unlinkSync(file);
      } catch {}
    }
    created.length = 0;
  });

  it("create guards and connects against the same relative database", async () => {
    const name = `trails-relative-${process.pid}-${randomUUID()}.sqlite3`;
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "trails-tasks-root-"));
    const cwdRelative = path.resolve(name);
    const rootJoined = path.join(root, name);
    created.push(cwdRelative, rootJoined);

    const config = new HashConfig("development", "primary", {
      adapter: "sqlite3",
      database: name,
    });
    await new SQLiteDatabaseTasks(config, root).create();

    expect(fs.existsSync(cwdRelative)).toBe(true);
    expect(fs.existsSync(rootJoined)).toBe(false);

    await expect(new SQLiteDatabaseTasks(config, root).create()).rejects.toBeInstanceOf(
      DatabaseAlreadyExists,
    );
    fs.rmSync(root, { recursive: true, force: true });
  });

  it("test_registers_with_database_tasks", () => {
    expect(DatabaseTasks["classForAdapter"]("sqlite3")).toBeDefined();
  });

  it("test_structure_dump_and_load_round_trip_via_adapter", async () => {
    const dbPath = tmpDbPath();
    const dumpPath = path.join(os.tmpdir(), `trails-sqlite-dump-${randomUUID()}.sql`);
    const loadDbPath = tmpDbPath();
    created.push(dbPath, dumpPath, loadDbPath);

    const sourceConfig = new HashConfig("development", "primary", {
      adapter: "sqlite3",
      database: dbPath,
      timeout: 5000,
    });

    const { SQLite3Adapter } = await import("../../../lib/connection-adapters/sqlite3-adapter.js");
    const seedAdapter = new SQLite3Adapter({ database: dbPath, timeout: 5000 });
    try {
      await seedAdapter.execute(
        "CREATE TABLE widgets (id INTEGER PRIMARY KEY, name TEXT NOT NULL, updated_at TEXT)",
      );
      await seedAdapter.execute("CREATE INDEX index_widgets_on_name ON widgets(name)");
      await seedAdapter.execute(
        "CREATE TRIGGER touch_widgets AFTER UPDATE ON widgets " +
          "BEGIN " +
          "UPDATE widgets SET updated_at = datetime('now') WHERE id = NEW.id; " +
          "END",
      );
      await (seedAdapter as unknown as { disconnectBang(): Promise<void> }).disconnectBang();

      await DatabaseTasks.withTemporaryConnection(sourceConfig, async () => {
        await new SQLiteDatabaseTasks(sourceConfig, "/rails/root").structureDump(dumpPath, null);
      });

      const dumped = fs.readFileSync(dumpPath, "utf8");
      expect(dumped).toMatch(/CREATE TABLE widgets/);
      expect(dumped).toMatch(/index_widgets_on_name/);
      expect(dumped).toMatch(/CREATE TRIGGER touch_widgets/);

      const targetConfig = new HashConfig("development", "primary", {
        adapter: "sqlite3",
        database: loadDbPath,
        timeout: 5000,
      });
      fs.writeFileSync(loadDbPath, "");
      await DatabaseTasks.withTemporaryConnection(targetConfig, async () => {
        await new SQLiteDatabaseTasks(targetConfig, "/rails/root").structureLoad(dumpPath, null);
      });

      const loadedAdapter = new SQLite3Adapter({ database: loadDbPath, timeout: 5000 });
      try {
        const tables = (await loadedAdapter.execute(
          "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name",
        )) as Array<{ name: string }>;
        expect(tables.map((r) => r.name)).toContain("widgets");
        const idx = (await loadedAdapter.execute(
          "SELECT name FROM sqlite_master WHERE type='index' AND name='index_widgets_on_name'",
        )) as unknown[];
        expect(idx.length).toBe(1);
        const trigger = (await loadedAdapter.execute(
          "SELECT name FROM sqlite_master WHERE type='trigger' AND name='touch_widgets'",
        )) as unknown[];
        expect(trigger.length).toBe(1);
      } finally {
        await (loadedAdapter as unknown as { disconnectBang(): Promise<void> }).disconnectBang();
      }
    } finally {
      const cleanupAdapter = new SQLite3Adapter({ database: dbPath, timeout: 5000 });
      await cleanupAdapter.execute("DROP TABLE IF EXISTS widgets");
      await (cleanupAdapter as unknown as { disconnectBang(): Promise<void> }).disconnectBang();
    }
  });
});

describe("SQLiteDatabaseTasks in-memory URI variants", () => {
  withRestoredConnection();

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const assertNoFsWrites = () => {
    const mkdirSpy = vi.spyOn(FileUtils, "mkdirP").mockImplementation(() => []);
    const writeSpy = vi.spyOn(File, "write").mockImplementation(() => 0);
    const unlinkSpy = vi.spyOn(File, "delete").mockImplementation(() => 0);
    return { mkdirSpy, writeSpy, unlinkSpy };
  };

  it("creates a canonical :memory: database by connecting, writing no file", async () => {
    const { mkdirSpy, writeSpy } = assertNoFsWrites();
    const config = new HashConfig("development", "primary", {
      adapter: "sqlite3",
      database: ":memory:",
    });
    const connection = await new SQLiteDatabaseTasks(config, "/rails/root").create();
    const { connectionHandler } = Base;
    const pool = connectionHandler.retrieveConnectionPool("ActiveRecord::Base")!;
    expect(await pool.withConnection((conn) => conn)).toBe(connection);
    expect(mkdirSpy).not.toHaveBeenCalled();
    expect(writeSpy).not.toHaveBeenCalled();
  });

  it("raises NoDatabaseError dropping an in-memory database, as FileUtils.rm does", async () => {
    for (const database of [
      ":memory:",
      "file::memory:?cache=shared",
      "file:memdb1?mode=memory&cache=shared",
    ]) {
      const config = new HashConfig("development", "primary", {
        adapter: "sqlite3",
        database,
      });
      await expect(new SQLiteDatabaseTasks(config, "/rails/root").drop()).rejects.toThrow(
        NoDatabaseError,
      );
    }
  });
});

describe("SQLiteDatabaseTasks in-memory structure dump", () => {
  const created: string[] = [];
  const configuration = new HashConfig("development", "primary", {
    adapter: "sqlite3",
    database: ":memory:",
  });

  let previous: Awaited<ReturnType<typeof Base.removeConnection>>;

  const pool = () => {
    const { connectionHandler } = Base;
    return connectionHandler.retrieveConnectionPool("ActiveRecord::Base")!;
  };

  beforeEach(async () => {
    previous = await Base.removeConnection();
    await Base.establishConnection({ adapter: "sqlite3", database: ":memory:" });
  });

  afterEach(async () => {
    SchemaDumper.ignoreTables = [];
    await Base.removeConnection();
    if (previous) await Base.establishConnection(previous.configurationHash);
    for (const file of created) {
      try {
        fs.unlinkSync(file);
      } catch {}
    }
    created.length = 0;
  });

  const sqlFile = (contents = ""): string => {
    const file = path.join(os.tmpdir(), `trails-mem-dump-${randomUUID()}.sql`);
    created.push(file);
    if (contents) fs.writeFileSync(file, contents);
    return file;
  };

  it("leaves the live in-memory connection untouched, as Rails' child process does", async () => {
    await new SQLiteDatabaseTasks(configuration, "/rails/root").structureLoad(
      sqlFile("CREATE TABLE widgets (id INTEGER PRIMARY KEY);\n"),
      null,
    );

    const tables = (await pool().withConnection((conn) =>
      conn.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='widgets'"),
    )) as Array<{ name: string }>;
    expect(tables).toHaveLength(0);
  });
});
