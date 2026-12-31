import { File } from "@blazetrails/ruby-compat/file";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Base, ConnectionNotEstablished, SchemaReflection } from "@blazetrails/activerecord";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { env, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { Trails, _resetTrailsEnv } from "../lib/trails.js";

describe("a booted app against an unhealthy database", () => {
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

  it("warns and still boots when warming the schema cache raises", async () => {
    const dir = Dir.mktmpdir("boot-app-");
    savedEnv = env.TRAILS_ENV;
    savedUrl = env.DATABASE_URL;
    setEnv("TRAILS_ENV", "development");
    setEnv("DATABASE_URL", `sqlite3:${dir}/development.sqlite3`);
    await File.writeAsync(`${dir}/development.sqlite3`, "");
    _resetTrailsEnv();
    vi.spyOn(SchemaReflection.prototype, "loadAllBang").mockRejectedValue(
      new ConnectionNotEstablished("down"),
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await import("./fixtures/boot-app/config/application.js");
    Trails.application!.config.setRoot(new URL("./fixtures/boot-app", import.meta.url).pathname);
    await Trails.initializeBang();

    expect(warn).toHaveBeenCalledWith(
      "Failed to load the schema cache because of ConnectionNotEstablished: down",
    );

    const warm = async () => Trails.application!.reloader.prepareBang();
    vi.mocked(SchemaReflection.prototype.loadAllBang).mockRejectedValue(new ArgumentError("bug"));
    await expect(warm()).rejects.toThrow("bug");

    warn.mockClear();
    vi.spyOn(Base.connectionPool().dbConfig.adapterClass(), "databaseExists").mockRejectedValue(
      new ArgumentError("No database file specified. Missing argument: database"),
    );
    await warm();
    expect(warn).toHaveBeenCalledWith(
      "Failed to load the schema cache because of ArgumentError: No database file specified. Missing argument: database",
    );
    await Trails.application!.executor.wrap(async () => {});
    await Trails.application!.executor.wrap(async () => {});
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
