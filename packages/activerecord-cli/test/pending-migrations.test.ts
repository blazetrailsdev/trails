import { describe, it, expect, beforeEach, afterEach, vi, type Mock } from "vitest";
import { mkdtemp, mkdir, writeFile } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import { run } from "../lib/cli.js";
import {
  Base,
  Migration,
  Migrator,
  MigrationContext,
  MigrationProxy,
} from "@blazetrails/activerecord";
import { DatabaseTasks } from "@blazetrails/activerecord/tasks/database-tasks.js";
import { checkPendingMigrations } from "../lib/pending-migrations.js";

const FAKE_CONFIG = `
const config = {
  development: { adapter: "sqlite3", database: ":memory:", pool: 1 },
  test: { adapter: "sqlite3", database: ":memory:", pool: 1 },
};
export default config;
`;

async function makeFakeProject(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "ar-pending-"));
  await mkdir(join(dir, "config"), { recursive: true });
  await writeFile(join(dir, "config", "database.ts"), FAKE_CONFIG, "utf8");
  return dir;
}

const PROXY_A = new MigrationProxy("CreateUsers", 20240101000001, "", "");
PROXY_A.migration = async () => new (class extends Migration.Current {})();
const PROXY_B = new MigrationProxy("AddIndex", 20240101000002, "", "");
PROXY_B.migration = async () => new (class extends Migration.Current {})();

describe("PendingMigrationsTest", () => {
  let err: string[];
  let out: string[];
  let withTemporaryPoolForEachSpy: Mock<typeof DatabaseTasks.withTemporaryPoolForEach>;

  beforeEach(() => {
    out = [];
    err = [];
    vi.spyOn(console, "log").mockImplementation((m) => void out.push(String(m)));
    vi.spyOn(console, "error").mockImplementation((m) => void err.push(String(m)));
    vi.spyOn(MigrationContext.prototype, "migrations", "get").mockReturnValue([]);
    withTemporaryPoolForEachSpy = vi.fn<typeof DatabaseTasks.withTemporaryPoolForEach>();
    vi.spyOn(DatabaseTasks, "withTemporaryPoolForEach").mockImplementation(
      withTemporaryPoolForEachSpy,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    DatabaseTasks.databaseConfiguration = null;
    Base.configurations({});
    (DatabaseTasks as unknown as { _root: null })._root = null;
  });

  it("db:abort_if_pending_migrations exits 0 when no pending migrations", async () => {
    withTemporaryPoolForEachSpy.mockImplementation(
      async (_opts: unknown, fn: (pool: never) => Promise<unknown>) => {
        await fn({ migrationContext: new MigrationContext([], null!, null!) } as never);
      },
    );
    vi.spyOn(Migrator.prototype, "pendingMigrations").mockResolvedValue([]);
    expect(await run(["db:abort_if_pending_migrations"], await makeFakeProject())).toBe(0);
    expect(err).toHaveLength(0);
  });

  it("db:abort_if_pending_migrations exits 1 and lists pending versions", async () => {
    withTemporaryPoolForEachSpy.mockImplementation(
      async (_opts: unknown, fn: (pool: never) => Promise<unknown>) => {
        await fn({ migrationContext: new MigrationContext([], null!, null!) } as never);
      },
    );
    vi.spyOn(Migrator.prototype, "pendingMigrations").mockResolvedValue([PROXY_A, PROXY_B]);
    const code = await run(["db:abort_if_pending_migrations"], await makeFakeProject());
    expect(code).toBe(1);
    const output = err.join("\n");
    expect(output).toContain("20240101000001");
    expect(output).toContain("20240101000002");
    expect(output).toContain("ar db:migrate");
  });

  it("db:abort_if_pending_migrations exits 1 with a single pending migration", async () => {
    withTemporaryPoolForEachSpy.mockImplementation(
      async (_opts: unknown, fn: (pool: never) => Promise<unknown>) => {
        await fn({ migrationContext: new MigrationContext([], null!, null!) } as never);
      },
    );
    vi.spyOn(Migrator.prototype, "pendingMigrations").mockResolvedValue([PROXY_A]);
    const code = await run(["db:abort_if_pending_migrations"], await makeFakeProject());
    expect(code).toBe(1);
    const output = err.join("\n");
    expect(output).toContain("1 pending migration:");
    expect(output).toContain("20240101000001");
  });

  it("db:abort_if_pending_migrations exits 1 on missing config", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ar-noconfig-"));
    expect(await run(["db:abort_if_pending_migrations"], dir)).toBe(1);
    expect(err.join("\n")).toContain("config/database.ts");
  });

  it("checkPendingMigrations resolves pending list from cwd", async () => {
    withTemporaryPoolForEachSpy.mockImplementation(
      async (_opts: unknown, fn: (pool: never) => Promise<unknown>) => {
        await fn({ migrationContext: new MigrationContext([], null!, null!) } as never);
      },
    );
    vi.spyOn(Migrator.prototype, "pendingMigrations").mockResolvedValue([PROXY_A]);
    const dir = await makeFakeProject();
    const pending = await checkPendingMigrations(dir);
    expect(pending).toHaveLength(1);
    expect(pending[0].version).toBe(20240101000001);
  });

  it("checkPendingMigrations returns empty array when no pending migrations", async () => {
    withTemporaryPoolForEachSpy.mockImplementation(
      async (_opts: unknown, fn: (pool: never) => Promise<unknown>) => {
        await fn({ migrationContext: new MigrationContext([], null!, null!) } as never);
      },
    );
    vi.spyOn(Migrator.prototype, "pendingMigrations").mockResolvedValue([]);
    const dir = await makeFakeProject();
    const pending = await checkPendingMigrations(dir);
    expect(pending).toHaveLength(0);
  });
});
