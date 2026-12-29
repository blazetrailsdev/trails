import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { afterAll, beforeAll, describe, expect, it, vi, type MockInstance } from "vitest";
import { Base, SchemaReflection } from "@blazetrails/activerecord";
import { env, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { Trails, _resetTrailsEnv } from "../lib/trails.js";

describe("a booted app in the test env", () => {
  let savedEnv: string | undefined;
  let savedUrl: string | undefined;
  let database: string;
  let loadAllBang: MockInstance<SchemaReflection["loadAllBang"]>;

  beforeAll(async () => {
    database = `${Dir.mktmpdir("boot-app-")}/test.sqlite3`;
    savedEnv = env.TRAILS_ENV;
    savedUrl = env.DATABASE_URL;
    setEnv("TRAILS_ENV", "test");
    setEnv("DATABASE_URL", `sqlite3:${database}`);
    _resetTrailsEnv();
    loadAllBang = vi.spyOn(SchemaReflection.prototype, "loadAllBang");

    await import("./fixtures/boot-app/config/application.js");
    Trails.application!.config.setRoot(new URL("./fixtures/boot-app", import.meta.url).pathname);
    await Trails.initializeBang();
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await Base.connectionHandler.clearAllConnectionsBang("all");
    setEnv("TRAILS_ENV", savedEnv);
    setEnv("DATABASE_URL", savedUrl);
    _resetTrailsEnv();
    Trails.application = null;
    Trails.appClass = null;
  });

  it("leaves the schema cache cold for db:test:prepare", () => {
    expect(loadAllBang).not.toHaveBeenCalled();
  });

  it("warms the schema cache before app code runs, as when db:prepare loads the seeds", async () => {
    await File.writeAsync(database, "");
    const calls = await Trails.application!.reloader.wrap(() => loadAllBang.mock.calls.length);
    expect(calls).toBe(1);
    await Trails.application!.reloader.wrap(() => undefined);
    expect(loadAllBang).toHaveBeenCalledTimes(1);
  });
});
