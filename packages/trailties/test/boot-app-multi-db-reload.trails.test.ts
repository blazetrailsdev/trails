import { constantize, onLoad, resetLoadHooks } from "@blazetrails/activesupport";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { afterEach, describe, expect, it } from "vitest";
import { Base } from "@blazetrails/activerecord";
import { env, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { Trails, _resetTrailsEnv } from "../lib/trails.js";

describe("a booted multi-database app that reloads", () => {
  const saved: Record<string, string | undefined> = {};
  const keys = ["TRAILS_ENV", "DATABASE_URL", "BOOT_MULTI_DB_PRIMARY", "BOOT_MULTI_DB_ANIMALS"];

  async function createTable(database: string, sql: string): Promise<void> {
    await Base.establishConnection({ adapter: "sqlite3", database });
    await Base.withConnection((conn) => conn.execute(sql));
    await Base.removeConnection();
  }

  async function boot(): Promise<void> {
    const dir = Dir.mktmpdir("boot-multi-db-");
    const primary = `${dir}/primary.sqlite3`;
    const animals = `${dir}/animals.sqlite3`;
    await createTable(primary, "CREATE TABLE posts (id INTEGER PRIMARY KEY, title VARCHAR)");
    await createTable(animals, "CREATE TABLE dogs (id INTEGER PRIMARY KEY, name VARCHAR)");

    for (const key of keys) saved[key] = env[key];
    setEnv("TRAILS_ENV", "development");
    setEnv("DATABASE_URL", undefined);
    setEnv("BOOT_MULTI_DB_PRIMARY", primary);
    setEnv("BOOT_MULTI_DB_ANIMALS", animals);
    _resetTrailsEnv();

    await import("./fixtures/boot-app-multi-db/config/application.js");
    Trails.application!.config.setRoot(
      new URL("./fixtures/boot-app-multi-db", import.meta.url).pathname,
    );
    await Trails.initializeBang();
  }

  afterEach(async () => {
    resetLoadHooks();
    await Base.connectionHandler.clearAllConnectionsBang("all");
    for (const key of keys) setEnv(key, saved[key]);
    _resetTrailsEnv();
    Trails.application = null;
    Trails.appClass = null;
  });

  it("keeps an abstract class on its own database after a reload", async () => {
    onLoad("before_initialize", (app: { config: { enableReloading: boolean } }) => {
      app.config.enableReloading = true;
    });
    await boot();
    const app = Trails.application!;
    expect(app.config.isReloadingEnabled()).toBe(true);
    const database = () =>
      (constantize("Dog") as typeof Base).connectionPool().dbConfig.database as string;
    app.reloader.toPrepare(async () => {
      const Prepared = constantize("ApplicationRecord") as typeof Base;
      await Prepared.establishConnection(":animals");
    });
    await app.reloader.prepareBang();

    const before = constantize("Dog");
    const animals = database();
    expect(animals).toBe(env.BOOT_MULTI_DB_ANIMALS);
    await app.reloader.reloadBang();

    expect(constantize("Dog")).not.toBe(before);
    expect(database()).toBe(animals);
    expect(await (constantize("Dog") as typeof Base).count()).toBe(0);
    const Prepared = constantize("ApplicationRecord") as typeof Base;
    expect(Prepared.connectionPool().dbConfig.database).toBe(animals);
  });
});
