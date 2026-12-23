import { describe, it, expect, beforeEach, afterEach, vi, type Mock } from "vitest";
import { mkdtemp, mkdir, writeFile } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import { run } from "../lib/cli.js";
import { Base, MigrationContext } from "@blazetrails/activerecord";
import { DatabaseTasks } from "@blazetrails/activerecord/tasks/database-tasks.js";

const FAKE_CONFIG = `
const config = {
  development: { adapter: "sqlite3", database: "dev.sqlite3", pool: 1 },
  test: { adapter: "sqlite3", database: "test.sqlite3", pool: 1 },
};
export default config;
`;

async function makeFakeProject(config = FAKE_CONFIG): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "ar-db-version-"));
  await mkdir(join(dir, "config"), { recursive: true });
  await writeFile(join(dir, "config", "database.ts"), config, "utf8");
  return dir;
}

describe("DbVersionTest", () => {
  let out: string[];
  let err: string[];
  let currentVersionSpy: Mock<MigrationContext["currentVersion"]>;
  let withTemporaryPoolFn: Mock<typeof DatabaseTasks.withTemporaryPool>;
  let priorTrailsEnv: string | undefined;

  beforeEach(() => {
    out = [];
    err = [];
    priorTrailsEnv = process.env["TRAILS_ENV"];
    vi.spyOn(console, "log").mockImplementation((m) => void out.push(String(m)));
    vi.spyOn(process.stdout, "write").mockImplementation((m) => (out.push(String(m)), true));
    vi.spyOn(console, "error").mockImplementation((m) => void err.push(String(m)));
    currentVersionSpy = vi
      .fn<MigrationContext["currentVersion"]>()
      .mockResolvedValue(20260101000001);
    vi.spyOn(MigrationContext.prototype, "currentVersion").mockImplementation(currentVersionSpy);
    withTemporaryPoolFn = vi
      .fn<typeof DatabaseTasks.withTemporaryPool>()
      .mockImplementation(async (_config: unknown, fn: (p: never) => unknown) => fn({} as never));
    vi.spyOn(DatabaseTasks, "withTemporaryPool").mockImplementation(withTemporaryPoolFn);
    vi.spyOn(MigrationContext.prototype, "migrations", "get").mockReturnValue([]);
    vi.stubEnv("TRAILS_ENV", "development");
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    if (priorTrailsEnv === undefined) delete process.env["TRAILS_ENV"];
    else process.env["TRAILS_ENV"] = priorTrailsEnv;
    DatabaseTasks.databaseConfiguration = null;
    Base.configurations({});
    (DatabaseTasks as unknown as { _root: null })._root = null;
  });

  it("prints Current version for the active env", async () => {
    const dir = await makeFakeProject();
    const code = await run(["db:version"], dir);
    expect(code).toBe(0);
    expect(out.join("\n")).toContain("Current version: 20260101000001");
  });

  it("prints Current version: 0 when no migrations applied", async () => {
    currentVersionSpy.mockResolvedValue(0);
    const dir = await makeFakeProject();
    const code = await run(["db:version"], dir);
    expect(code).toBe(0);
    expect(out.join("\n")).toContain("Current version: 0");
  });

  it("establishes a temporary pool before querying", async () => {
    const dir = await makeFakeProject();
    await run(["db:version"], dir);
    expect(withTemporaryPoolFn).toHaveBeenCalledOnce();
  });

  it("--all iterates all configured databases with db-prefixed header", async () => {
    const dir = await makeFakeProject(FAKE_CONFIG);
    const code = await run(["db:version", "--all"], dir);
    expect(code).toBe(0);
    expect(withTemporaryPoolFn).toHaveBeenCalledTimes(2);
    expect(currentVersionSpy).toHaveBeenCalledTimes(2);
    const combined = out.join("\n");
    expect(combined).toContain("dev.sqlite3");
    expect(combined).toContain("test.sqlite3");
  });

  it("--all skips replica and database_tasks: false configs", async () => {
    const dir = await makeFakeProject(`
const config = {
  development: {
    primary: { adapter: "sqlite3", database: "dev.sqlite3", pool: 1 },
    replica: { adapter: "sqlite3", database: "dev_replica.sqlite3", pool: 1, replica: true },
  },
  test: {
    primary: { adapter: "sqlite3", database: "test.sqlite3", pool: 1 },
    animals: {
      adapter: "sqlite3",
      database: "test_animals.sqlite3",
      pool: 1,
      databaseTasks: false,
    },
  },
};
export default config;
`);
    const code = await run(["db:version", "--all"], dir);
    expect(code).toBe(0);
    const combined = out.join("\n");
    expect(combined).toContain("dev.sqlite3");
    expect(combined).toContain("test.sqlite3");
    expect(combined).not.toContain("dev_replica.sqlite3");
    expect(combined).not.toContain("test_animals.sqlite3");
    expect(withTemporaryPoolFn).toHaveBeenCalledTimes(2);
  });

  it("exits 1 when currentVersion throws", async () => {
    currentVersionSpy.mockRejectedValueOnce(new Error("connection refused"));
    const dir = await makeFakeProject();
    const code = await run(["db:version"], dir);
    expect(code).toBe(1);
    expect(err.join("\n")).toContain("db:version failed");
  });

  it("exits 1 when config/database.ts is missing", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ar-db-version-noconfig-"));
    const code = await run(["db:version"], dir);
    expect(code).toBe(1);
    expect(err.join("\n")).toContain("failed to load config/database.ts");
  });

  it("--env overrides TRAILS_ENV for the invocation", async () => {
    const dir = await makeFakeProject();
    delete process.env["TRAILS_ENV"];
    vi.stubEnv("TRAILS_ENV", "development");
    await run(["db:version", "--env", "test"], dir);
    expect(process.env["TRAILS_ENV"]).toBe("test");
  });

  it("--help prints usage", async () => {
    const code = await run(["db:version", "--help"], await makeFakeProject());
    expect(code).toBe(0);
    expect(out.join("\n")).toContain("db:version");
  });
});
