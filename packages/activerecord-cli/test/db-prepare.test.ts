import { describe, it, expect, beforeEach, afterEach, vi, type Mock } from "vitest";
import { mkdtemp, mkdir, writeFile } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import { run } from "../lib/cli.js";
import { Base } from "@blazetrails/activerecord";
import { DatabaseTasks } from "@blazetrails/activerecord/tasks/database-tasks.js";

const FAKE_CONFIG = `
const config = {
  development: { adapter: "sqlite3", database: ":memory:", pool: 1 },
  test: { adapter: "sqlite3", database: ":memory:", pool: 1 },
};
export default config;
`;

async function makeFakeProject(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "ar-db-prepare-"));
  await mkdir(join(dir, "config"), { recursive: true });
  await writeFile(join(dir, "config", "database.ts"), FAKE_CONFIG, "utf8");
  return dir;
}

describe("DbPrepareTest", () => {
  let out: string[];
  let err: string[];
  let createSpy: Mock<typeof DatabaseTasks.create>;
  let dropSpy: Mock<typeof DatabaseTasks.drop>;
  let loadSchemaSpy: Mock<typeof DatabaseTasks.loadSchemaCurrent>;
  let loadSeedSpy: Mock<typeof DatabaseTasks.loadSeed>;
  let prepareAllSpy: Mock<typeof DatabaseTasks.prepareAll>;
  let migrateSpy: Mock<typeof DatabaseTasks.migrate>;

  beforeEach(() => {
    out = [];
    err = [];
    vi.spyOn(console, "log").mockImplementation((m) => void out.push(String(m)));
    vi.spyOn(process.stdout, "write").mockImplementation((m) => (out.push(String(m)), true));
    vi.spyOn(console, "error").mockImplementation((m) => void err.push(String(m)));

    createSpy = vi.fn<typeof DatabaseTasks.create>().mockResolvedValue(undefined);
    dropSpy = vi.fn<typeof DatabaseTasks.drop>().mockResolvedValue(undefined);
    loadSchemaSpy = vi.fn<typeof DatabaseTasks.loadSchemaCurrent>().mockResolvedValue(undefined);
    loadSeedSpy = vi.fn<typeof DatabaseTasks.loadSeed>().mockResolvedValue(undefined);
    prepareAllSpy = vi.fn<typeof DatabaseTasks.prepareAll>().mockResolvedValue(undefined);
    migrateSpy = vi.fn<typeof DatabaseTasks.migrate>().mockResolvedValue(undefined);

    vi.spyOn(DatabaseTasks, "create").mockImplementation(createSpy);
    vi.spyOn(DatabaseTasks, "drop").mockImplementation(dropSpy);
    vi.spyOn(DatabaseTasks, "loadSchemaCurrent").mockImplementation(loadSchemaSpy);
    vi.spyOn(DatabaseTasks, "loadSeed").mockImplementation(loadSeedSpy);
    vi.spyOn(DatabaseTasks, "prepareAll").mockImplementation(prepareAllSpy);
    vi.spyOn(DatabaseTasks, "migrate").mockImplementation(migrateSpy);
    vi.spyOn(DatabaseTasks, "checkProtectedEnvironmentsBang").mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    DatabaseTasks.databaseConfiguration = null;
    Base.configurations({});
    DatabaseTasks.seedLoader = null;
    (DatabaseTasks as unknown as { _root: null })._root = null;
  });

  it("db:setup calls create, loadSchemaCurrent, loadSeed in order", async () => {
    const dir = await makeFakeProject();
    vi.stubEnv("TRAILS_ENV", "development");
    const callOrder: string[] = [];
    createSpy.mockImplementation(() => {
      callOrder.push("create");
      return Promise.resolve();
    });
    loadSchemaSpy.mockImplementation(() => {
      callOrder.push("loadSchema");
      return Promise.resolve();
    });
    loadSeedSpy.mockImplementation(() => {
      callOrder.push("loadSeed");
      return Promise.resolve();
    });

    const code = await run(["db:setup"], dir);
    expect(code).toBe(0);
    expect(callOrder).toEqual(["create", "loadSchema", "loadSeed"]);
  });

  it("db:setup exits 1 when config/database.ts is missing", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ar-db-setup-noconfig-"));
    const code = await run(["db:setup"], dir);
    expect(code).toBe(1);
    expect(err.join("\n")).toContain("failed to load config/database.ts");
  });

  it("db:setup exits 1 when create fails", async () => {
    const dir = await makeFakeProject();
    vi.stubEnv("TRAILS_ENV", "development");
    createSpy.mockRejectedValue(new Error("create boom"));
    const code = await run(["db:setup"], dir);
    expect(code).toBe(1);
    expect(loadSchemaSpy).not.toHaveBeenCalled();
  });

  it("db:setup exits 1 when loadSchemaCurrent fails", async () => {
    const dir = await makeFakeProject();
    vi.stubEnv("TRAILS_ENV", "development");
    loadSchemaSpy.mockRejectedValue(new Error("schema boom"));
    const code = await run(["db:setup"], dir);
    expect(code).toBe(1);
    expect(err.join("\n")).toContain("schema load failed");
  });

  it("db:reset calls drop then create/loadSchema/loadSeed", async () => {
    const dir = await makeFakeProject();
    vi.stubEnv("TRAILS_ENV", "development");
    const callOrder: string[] = [];
    dropSpy.mockImplementation(() => {
      callOrder.push("drop");
      return Promise.resolve();
    });
    createSpy.mockImplementation(() => {
      callOrder.push("create");
      return Promise.resolve();
    });
    loadSchemaSpy.mockImplementation(() => {
      callOrder.push("loadSchema");
      return Promise.resolve();
    });
    loadSeedSpy.mockImplementation(() => {
      callOrder.push("loadSeed");
      return Promise.resolve();
    });

    const code = await run(["db:reset"], dir);
    expect(code).toBe(0);
    expect(callOrder[0]).toBe("drop");
    expect(callOrder).toContain("create");
    expect(callOrder).toContain("loadSchema");
    expect(callOrder).toContain("loadSeed");
  });

  it("db:reset exits 1 when drop fails", async () => {
    const dir = await makeFakeProject();
    vi.stubEnv("TRAILS_ENV", "development");
    dropSpy.mockRejectedValue(new Error("drop boom"));
    const code = await run(["db:reset"], dir);
    expect(code).toBe(1);
    expect(createSpy).not.toHaveBeenCalled();
  });

  it("db:reset exits 1 when config/database.ts is missing", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ar-db-reset-noconfig-"));
    const code = await run(["db:reset"], dir);
    expect(code).toBe(1);
  });

  it("db:prepare calls DatabaseTasks.prepareAll", async () => {
    const dir = await makeFakeProject();
    vi.stubEnv("TRAILS_ENV", "development");
    const code = await run(["db:prepare"], dir);
    expect(code).toBe(0);
    expect(prepareAllSpy).toHaveBeenCalledOnce();
  });

  it("db:prepare exits 1 when prepareAll throws", async () => {
    const dir = await makeFakeProject();
    vi.stubEnv("TRAILS_ENV", "development");
    prepareAllSpy.mockRejectedValue(new Error("prepare boom"));
    const code = await run(["db:prepare"], dir);
    expect(code).toBe(1);
    expect(err.join("\n")).toContain("db:prepare failed");
  });

  it("db:prepare exits 1 when config/database.ts is missing", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ar-db-prepare-noconfig-"));
    const code = await run(["db:prepare"], dir);
    expect(code).toBe(1);
    expect(err.join("\n")).toContain("failed to load config/database.ts");
  });

  it("db:setup --help prints help text", async () => {
    const code = await run(["db:setup", "--help"], ".");
    expect(code).toBe(0);
    expect(out.join("\n")).toContain("db:setup");
  });

  it("db:reset --help prints help text", async () => {
    const code = await run(["db:reset", "--help"], ".");
    expect(code).toBe(0);
    expect(out.join("\n")).toContain("db:reset");
  });

  it("db:prepare --help prints help text", async () => {
    const code = await run(["db:prepare", "--help"], ".");
    expect(code).toBe(0);
    expect(out.join("\n")).toContain("db:prepare");
  });
});
