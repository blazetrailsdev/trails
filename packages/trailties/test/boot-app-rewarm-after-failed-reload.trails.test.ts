import { afterEach, describe, expect, it, vi } from "vitest";
import { Base, ConnectionNotEstablished, SchemaReflection } from "@blazetrails/activerecord";
import { getFs, getPath } from "@blazetrails/ruby-compat/fs-adapter";
import { getOsAsync } from "@blazetrails/ruby-compat/os-adapter";
import { env, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { Trails, _resetTrailsEnv } from "../lib/trails.js";

describe("a booted app whose reload warm failed", () => {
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

  it("re-warms on the next run when the warm on reload fails", async () => {
    const dir = await getFs().mkdtemp!(`${(await getOsAsync()).tmpdir()}${getPath().sep}boot-app-`);
    savedEnv = env.TRAILS_ENV;
    savedUrl = env.DATABASE_URL;
    setEnv("TRAILS_ENV", "development");
    setEnv("DATABASE_URL", `sqlite3:${dir}/development.sqlite3`);
    await getFs().writeFile!(`${dir}/development.sqlite3`, "");
    _resetTrailsEnv();
    const loadAll = vi.spyOn(SchemaReflection.prototype, "loadAllBang");
    vi.spyOn(console, "warn").mockImplementation(() => {});

    await import("./fixtures/boot-app/config/application.js");
    Trails.application!.config.setRoot(new URL("./fixtures/boot-app", import.meta.url).pathname);
    await Trails.initializeBang();
    expect(loadAll).toHaveBeenCalledTimes(1);

    loadAll.mockRejectedValueOnce(new ConnectionNotEstablished("down"));
    await Trails.application!.reloader.prepareBang();
    expect(loadAll).toHaveBeenCalledTimes(2);

    await Trails.application!.executor.wrap(() => undefined);
    expect(loadAll).toHaveBeenCalledTimes(3);
    await expect(loadAll.mock.results[2].value).resolves.toBeDefined();
  });
});
