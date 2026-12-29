import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Base, type ConnectionPool, SchemaReflection } from "@blazetrails/activerecord";
import { env, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { Task } from "@blazetrails/rake";
import { Trails, _resetTrailsEnv } from "../lib/trails.js";

describe("a db task with DATABASE_URL set", () => {
  const keys = ["TRAILS_ENV", "DATABASE_URL", "SECRET_KEY_BASE"];
  const saved = Object.fromEntries(keys.map((key) => [key, env[key]]));
  const dir = Dir.mktmpdir("boot-app-url-");

  afterEach(async () => {
    vi.restoreAllMocks();
    await Base.connectionHandler.clearAllConnectionsBang("all");
    for (const key of keys) setEnv(key, saved[key]);
    _resetTrailsEnv();
    Trails.application = null;
    Trails.appClass = null;
    FileUtils.rmRf(dir);
  });

  it("warms and migrates only the database the URL names", async () => {
    const url = `${dir}/url.sqlite3`;
    const file = `${dir}/file.sqlite3`;
    setEnv("TRAILS_ENV", "production");
    setEnv("DATABASE_URL", `sqlite3:${url}`);
    setEnv("SECRET_KEY_BASE", "x".repeat(128));
    _resetTrailsEnv();
    FileUtils.mkdirP([`${dir}/config`, `${dir}/db/migrate`]);
    const config = `{ adapter: "sqlite3", database: ${JSON.stringify(file)} }`;
    File.write(
      `${dir}/config/database.ts`,
      `export default { development: ${config}, test: ${config}, production: ${config} };\n`,
    );
    for (const path of ["config/environment.ts", "config.ts"]) File.write(`${dir}/${path}`, "");
    File.write(`${dir}/config/storage.ts`, "export default {};\n");
    File.write(url, "");
    File.write(file, "");
    const loadAll = vi.spyOn(SchemaReflection.prototype, "loadAllBang");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await import("./fixtures/boot-app/config/application.js");
    Trails.application!.config.setRoot(dir);
    await Trails.initializeBang();
    await Trails.application!.loadTasks();
    await (await Task.get("db:migrate")).invoke();

    const warmed = loadAll.mock.calls.map(([pool]) => (pool as ConnectionPool).dbConfig.database);
    expect(new Set(warmed)).toEqual(new Set([url]));
    const pools = Base.connectionHandler.connectionPoolList("all");
    expect(pools.map((pool) => pool.dbConfig.database)).toEqual([url]);
    expect(File.size(file)).toBe(0);
    expect(warn).not.toHaveBeenCalled();
  });
});
