import { afterEach, describe, expect, it, vi } from "vitest";
import { Base, SchemaReflection } from "@blazetrails/activerecord";
import { getFs, getPath } from "@blazetrails/ruby-compat/fs-adapter";
import { getOsAsync } from "@blazetrails/ruby-compat/os-adapter";
import { env, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { Trails, _resetTrailsEnv } from "../lib/trails.js";

describe("a booted app whose connection is re-established", () => {
  let savedEnv: string | undefined;
  let savedUrl: string | undefined;

  afterEach(async () => {
    vi.restoreAllMocks();
    await Base.connectionHandler.clearAllConnectionsBang("all");
    setEnv("TRAILS_ENV", savedEnv);
    setEnv("DATABASE_URL", savedUrl);
    _resetTrailsEnv();
    Trails.application = null;
    Trails.appClass = null;
  });

  it("warms the schema cache of a pool established after boot on the next run", async () => {
    const dir = await getFs().mkdtemp!(`${(await getOsAsync()).tmpdir()}${getPath().sep}boot-app-`);
    savedEnv = env.TRAILS_ENV;
    savedUrl = env.DATABASE_URL;
    setEnv("TRAILS_ENV", "development");
    setEnv("DATABASE_URL", `sqlite3:${dir}/development.sqlite3`);
    await getFs().writeFile!(`${dir}/development.sqlite3`, "");
    _resetTrailsEnv();
    const loadAll = vi.spyOn(SchemaReflection.prototype, "loadAllBang");

    await import("./fixtures/boot-app/config/application.js");
    Trails.application!.config.setRoot(new URL("./fixtures/boot-app", import.meta.url).pathname);
    await Trails.initializeBang();
    expect(loadAll).toHaveBeenCalledTimes(1);

    await Base.removeConnection();
    const pool = await Base.establishConnection();
    let loaded = false;
    loadAll.mockImplementationOnce(async function (this: SchemaReflection) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      loaded = true;
      return this;
    });
    const sawLoaded = await Promise.all([
      Trails.application!.executor.wrap(() => loaded),
      Trails.application!.executor.wrap(() => loaded),
    ]);
    expect(sawLoaded).toEqual([true, true]);
    expect(loadAll).toHaveBeenCalledTimes(2);
    expect(loadAll.mock.calls[1][0]).toBe(pool);

    await Trails.application!.executor.wrap(() => undefined);
    expect(loadAll).toHaveBeenCalledTimes(2);
  });
});
