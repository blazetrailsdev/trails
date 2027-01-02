import { MemoryStore } from "@blazetrails/activesupport";
import { include } from "@blazetrails/ruby-compat/include";
import { JSON } from "@blazetrails/ruby-compat/json";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";
import { Process } from "@blazetrails/ruby-compat/process";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Adapter, type AdapterClassMethods } from "../../../lib/adapter.js";
import { ActiveSupportCacheStore } from "../../../lib/adapters/active-support-cache-store.js";
import type { DualWrite } from "../../../lib/adapters/dual-write.js";
import type { Memoizable } from "../../../lib/adapters/memoizable.js";
import { OperationLogger } from "../../../lib/adapters/operation-logger.js";
import type { Poll } from "../../../lib/adapters/poll.js";
import { Configuration } from "../../../lib/cloud/configuration.js";
import { DSL } from "../../../lib/cloud/dsl.js";
import type { MemoryAdapter } from "../../../lib/cloud/memory-adapter.js";
import { SharedMemory } from "../../../lib/cloud/shared-memory.js";
import { Flipper } from "../../../lib/flipper.js";
import { stubRequest } from "../../support/webmock.js";

const { Memory, Strict } = Flipper.Adapters;
type Memory = InstanceType<typeof Memory>;
type Poller = InstanceType<typeof Flipper.Poller>;
type FlipperConfiguration = InstanceType<typeof Flipper.Configuration>;

interface ProcessOptions {
  syncSecret?: string | null;
  memory?: SharedMemory | null;
  poller?: Poller | null;
}

const databaseDown = () => new RuntimeError("database down");

const pollOf = (cloud: DSL) => ((cloud.adapter as Memoizable).adapter as DualWrite).local as Poll;

describe("Flipper::Cloud memory reads", () => {
  let database: Memory;
  let remote: Memory;
  let instrumenter: InstanceType<typeof Flipper.Instrumenters.Memory>;
  let now: number;

  const version = (number: number) => new Flipper.SyncVersion("scope", number);

  function freezeClock(): void {
    const clockGettime = Process.clockGettime.bind(Process);
    vi.spyOn(Process, "clockGettime").mockImplementation((clockId, unit) =>
      clockId === Process.CLOCK_MONOTONIC ? now : clockGettime(clockId, unit),
    );
  }

  async function cloudHas(number: number, enabled: boolean): Promise<void> {
    for (const key of await remote.features())
      await remote.remove(new Flipper.Feature(key, remote));
    if (enabled) await Flipper.new(remote).enable("search");
    await Flipper.new(remote).add("search");
    await remote.setSyncVersion(version(number));
  }

  async function startProcess(
    options: ProcessOptions = {},
    block?: (config: FlipperConfiguration) => unknown,
  ): Promise<[cloud: DSL, poller: Poller, memory: SharedMemory]> {
    const { syncSecret = null, memory = new SharedMemory() } = options;
    const flipperConfiguration = new Flipper.Configuration();
    flipperConfiguration.adapter(() => new OperationLogger(database));
    block?.(flipperConfiguration);

    const configuration = new Configuration({
      token: "asdf",
      syncSecret,
      instrumenter,
      telemetryEnabled: false,
      memory,
      adapterBuilder: flipperConfiguration,
    });
    const poller =
      options.poller ?? new Flipper.Poller({ remoteAdapter: remote, shutdownAutomatically: false });
    vi.spyOn(poller, "start").mockResolvedValue();
    vi.spyOn(configuration as unknown as { poller(): Poller }, "poller").mockReturnValue(poller);
    const cloud = new DSL(configuration);
    await pollOf(cloud)["_initialSync"].join();
    return [cloud, poller, memory!];
  }

  const isSearchStored = async () => (await database.getAll())["search"].boolean;

  beforeEach(async () => {
    database = new Memory();
    remote = new Memory();
    instrumenter = new Flipper.Instrumenters.Memory();
    now = 100;
    await Flipper.new(database).add("search");
    await cloudHas(1, false);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("reads from memory without querying the local adapter", async () => {
    const [cloud, poller] = await startProcess();
    await cloudHas(2, true);
    await poller.sync();
    expect(await cloud.isEnabled("search")).toBe(true);

    const store = (pollOf(cloud).adapter as MemoryAdapter).remote as OperationLogger;
    expect(store).toBeInstanceOf(OperationLogger);
    store.reset();
    for (let i = 0; i < 10; i++) await cloud.isEnabled("search");
    await cloud.preloadAll();
    expect(store.operations).toBeEmpty();
  });

  it("skips preloading in the memoizer middleware", async () => {
    const [cloud, poller, memory] = await startProcess();
    await cloudHas(2, true);
    await poller.sync();
    expect(cloud.isPreload()).toBe(false);

    const getAll = vi.spyOn(memory, "getAll");
    const app = async () =>
      [200, {}, [String(await cloud.isEnabled("search"))]] as [number, object, string[]];
    const [, , body] = await new Flipper.Middleware.Memoizer(app as never, { preload: true }).call({
      flipper: cloud,
    });
    expect(body).toEqual(["true"]);
    expect(getAll).not.toHaveBeenCalled();
  });

  it("syncs Cloud's flags into the local adapter and memory", async () => {
    const [cloud, poller] = await startProcess();
    await cloudHas(2, true);
    await poller.sync();

    expect(await cloud.isEnabled("search")).toBe(true);
    expect(await isSearchStored()).toEqual("true");
    expect(await database.syncVersion()).toEqualRuby(version(2));
  });

  it("writes explicit changes to Cloud, the local adapter and memory", async () => {
    const [cloud] = await startProcess();
    stubRequest("POST", "https://www.flippercloud.io/adapter/features", { body: "{}" });
    const stub = stubRequest(
      "POST",
      "https://www.flippercloud.io/adapter/features/search/boolean",
      { body: "{}" },
    );

    await cloud.enable("search");

    expect(stub).toHaveBeenCalledTimes(1);
    expect(await isSearchStored()).toEqual("true");
    expect(await cloud.isEnabled("search")).toBe(true);
  });

  it("never writes a stale poll over newer flags another process synced", async () => {
    const [behind, behindPoller] = await startProcess();
    const [ahead, aheadPoller] = await startProcess();

    await cloudHas(3, true);
    await aheadPoller.sync();
    expect(await ahead.isEnabled("search")).toBe(true);

    await cloudHas(2, false);
    await behindPoller.sync();

    expect(await behind.isEnabled("search")).toBe(true);
    expect(await isSearchStored()).toEqual("true");
    expect(await database.syncVersion()).toEqualRuby(version(3));
    expect(instrumenter.eventsByName("synchronizer_stale.flipper").length).toEqual(1);
  });

  async function startThreads(): Promise<[threads: DSL[], poller: Poller]> {
    const [cloud, poller, memory] = await startProcess();
    const threads = [cloud];
    for (let i = 0; i < 2; i++) threads.push((await startProcess({ memory, poller }))[0]);
    return [threads, poller];
  }

  it("skips a poll that changed nothing once one thread synced it", async () => {
    const [threads, poller] = await startThreads();
    const getAll = vi.spyOn(database, "getAll");

    await cloudHas(2, true);
    await poller.sync();
    for (const thread of threads) expect(await thread.isEnabled("search")).toBe(true);

    await poller.sync();
    for (const thread of threads) expect(await thread.isEnabled("search")).toBe(true);
    expect(getAll).toHaveBeenCalledTimes(1);
  });

  it("checks the local adapter's version once per poll, not once per thread", async () => {
    const [threads, poller] = await startThreads();
    await cloudHas(2, true);
    await poller.sync();
    for (const thread of threads) expect(await thread.isEnabled("search")).toBe(true);

    const syncVersion = vi.spyOn(database, "syncVersion");
    await poller.sync();
    for (const thread of threads) expect(await thread.isEnabled("search")).toBe(true);
    expect(syncVersion).toHaveBeenCalledTimes(1);
  });

  it("lets another thread check the stored version when one thread's check fails", async () => {
    const [cloud, poller, memory] = await startProcess();
    const [other] = await startProcess({ memory, poller });
    await cloudHas(2, false);
    await poller.sync();
    expect(await cloud.isEnabled("search")).toBe(false);
    expect(await other.isEnabled("search")).toBe(false);

    await database.setSyncVersion(version(3));
    await Flipper.new(database).enable("search");
    vi.spyOn(database, "syncVersion").mockRejectedValueOnce(new RuntimeError("database is down"));

    await poller.sync();
    expect(await cloud.isEnabled("search")).toBe(false);
    expect(await other.isEnabled("search")).toBe(true);
  });

  it("takes newer stored flags when its own poll has not changed", async () => {
    const [behind, behindPoller] = await startProcess();
    const [ahead, aheadPoller] = await startProcess();
    await cloudHas(2, false);
    await behindPoller.sync();
    expect(await behind.isEnabled("search")).toBe(false);

    await cloudHas(3, true);
    await aheadPoller.sync();
    expect(await ahead.isEnabled("search")).toBe(true);

    await cloudHas(2, false);
    await behindPoller.sync();
    expect(await behind.isEnabled("search")).toBe(true);
  });

  it("copies newer stored flags again after catching another process's sync", async () => {
    freezeClock();
    const [behind, behindPoller] = await startProcess();
    await database.setSyncVersion(version(5));
    await Flipper.new(database).enable("search");

    await behindPoller.sync();
    expect(await behind.isEnabled("search")).toBe(true);
    expect(await behind.isEnabled("analytics")).toBe(false);

    await Flipper.new(database).enable("analytics");
    now = 101;
    expect(await behind.isEnabled("analytics")).toBe(true);
  });

  describe("when the local adapter is down", () => {
    it("serves new flags from memory and writes them once it is back", async () => {
      const [cloud, poller] = await startProcess();
      const enable = vi.spyOn(database, "enable").mockRejectedValue(databaseDown());
      const getAll = vi.spyOn(database, "getAll").mockRejectedValue(databaseDown());
      await cloudHas(2, true);
      await poller.sync();

      expect(await cloud.isEnabled("search")).toBe(true);
      expect(instrumenter.eventsByName("synchronizer_exception.flipper").length).toEqual(1);

      enable.mockRestore();
      getAll.mockRestore();
      await poller.sync();
      expect(await cloud.isEnabled("search")).toBe(true);
      expect(await isSearchStored()).toEqual("true");
    });

    it("recovers a sync that failed partway", async () => {
      await Flipper.new(database).add("analytics");
      const [cloud, poller, memory] = await startProcess();
      await cloudHas(2, true);
      await Flipper.new(remote).enable("analytics");
      const original = database.enable.bind(database);
      const enable = vi.spyOn(database, "enable").mockImplementation(async (feature, ...args) => {
        if (feature.key === "search") throw databaseDown();
        return await original(feature, ...args);
      });
      await poller.sync();

      expect(await cloud.isEnabled("search")).toBe(true);
      expect(await cloud.isEnabled("analytics")).toBe(true);
      expect(await isSearchStored()).toBeNull();

      enable.mockRestore();
      await poller.sync();
      await cloud.isEnabled("search");
      expect(await database.getAll()).toEqualRuby(await memory.getAll());
    });

    it("fills memory from Cloud when it is down at boot", async () => {
      vi.spyOn(database, "getAll").mockRejectedValue(databaseDown());
      vi.spyOn(database, "features").mockRejectedValue(databaseDown());
      await cloudHas(2, true);

      const [cloud] = await startProcess();
      expect(await cloud.isEnabled("search")).toBe(true);
    });
  });

  it("fills memory once from the local adapter", async () => {
    await Flipper.new(database).enable("search");
    const [cloud] = await startProcess();

    expect(await cloud.isEnabled("search")).toBe(true);
  });

  it("keeps adapters added with use around memory", async () => {
    const [cloud, poller] = await startProcess({}, (config) => config.use(Strict, "raise"));
    await poller.sync();

    expect(await cloud.isEnabled("search")).toBe(false);
    await expect(cloud.isEnabled("typo")).rejects.toThrow(Strict.NotFound);
  });

  it("sends syncs through adapters added with use", async () => {
    const cache = new MemoryStore();
    const [cloud, poller] = await startProcess({}, (config) =>
      config.use(ActiveSupportCacheStore, cache, 60),
    );
    await poller.sync();
    expect(await cloud.isEnabled("search")).toBe(false);

    await cloudHas(2, true);
    await poller.sync();
    expect(await cloud.isEnabled("search")).toBe(true);
  });

  it("takes newer stored flags from storage, not a cache in front of it", async () => {
    const cache = new MemoryStore();
    const [behind, behindPoller] = await startProcess({}, (config) =>
      config.use(ActiveSupportCacheStore, cache, 60),
    );
    const [ahead, aheadPoller] = await startProcess();
    await behindPoller.sync();
    await pollOf(behind).adapter.getAll();

    await cloudHas(3, true);
    await aheadPoller.sync();
    expect(await ahead.isEnabled("search")).toBe(true);

    await cloudHas(2, false);
    await behindPoller.sync();
    expect(await behind.isEnabled("search")).toBe(true);
  });

  describe("webhook mode", () => {
    const syncSecret = "secret";

    function stubCloud(number: number, enabled: boolean) {
      const body = JSON.generate({
        features: [{ key: "search", gates: [{ key: "boolean", value: enabled }] }],
      });
      return stubRequest(
        "GET",
        /^https:\/\/www\.flippercloud\.io\/adapter\/features\?exclude_gate_names=true&_cb=\d+$/,
        { body, headers: { "flipper-sync-version": `${number}` } },
      );
    }

    async function pollCloud(
      cloud: DSL,
      poller: Poller,
      number: number,
      enabled: boolean,
    ): Promise<void> {
      const scope = cloud.cloudConfiguration["httpAdapter"]()["_syncVersionScope"];
      await cloudHas(number, enabled);
      await remote.setSyncVersion(new Flipper.SyncVersion(scope, number));
      await poller.sync();
    }

    it("syncs the local adapter and memory with one request", async () => {
      const [cloud] = await startProcess({ syncSecret });
      const stub = stubCloud(5, true);

      expect(await cloud.sync({ cacheBust: true })).toBeNull();

      expect(stub).toHaveBeenCalledTimes(1);
      expect(await cloud.isEnabled("search")).toBe(true);
      expect(await isSearchStored()).toEqual("true");
      expect((await database.syncVersion())!.number).toEqual(5);
    });

    it("updates memory and raises when the local adapter is down", async () => {
      const [cloud] = await startProcess({ syncSecret });
      stubCloud(5, true);
      vi.spyOn(database, "enable").mockRejectedValue(databaseDown());

      await expect(cloud.sync({ cacheBust: true })).rejects.toThrow("database down");
      expect(await cloud.isEnabled("search")).toBe(true);
    });

    it("syncs again on the next poll after a sync it was told to do fails partway", async () => {
      const [cloud, poller] = await startProcess({ syncSecret });
      await pollCloud(cloud, poller, 5, true);
      expect(await cloud.isEnabled("search")).toBe(true);
      expect(await isSearchStored()).toEqual("true");

      await Flipper.new(database).disable("search");
      stubCloud(5, true);
      const enable = vi.spyOn(database, "enable").mockRejectedValue(databaseDown());
      await expect(cloud.sync({ cacheBust: true })).rejects.toThrow("database down");
      enable.mockRestore();

      await poller.sync();
      await cloud.isEnabled("search");
      expect(await isSearchStored()).toEqual("true");
    });

    it("reloads memory from the local adapter so other processes see a webhook", async () => {
      freezeClock();
      const [receiver] = await startProcess({ syncSecret });
      const [other] = await startProcess({ syncSecret });
      expect(await other.isEnabled("search")).toBe(false);

      stubCloud(5, true);
      await receiver.sync({ cacheBust: true });
      expect(await receiver.isEnabled("search")).toBe(true);
      expect(await other.isEnabled("search")).toBe(false);

      now = 110;
      expect(await other.isEnabled("search")).toBe(true);
    });

    it("copies the local adapter again after a reload during another process's sync", async () => {
      freezeClock();
      const [other] = await startProcess({ syncSecret });
      expect(await other.isEnabled("search")).toBe(false);

      await database.setSyncVersion(version(5));
      await Flipper.new(database).enable("search");
      now = 110;
      expect(await other.isEnabled("search")).toBe(true);
      expect(await other.isEnabled("analytics")).toBe(false);

      await Flipper.new(database).enable("analytics");
      now = 120;
      expect(await other.isEnabled("analytics")).toBe(true);
    });

    it("copies the local adapter again after a poll found it ahead mid-sync", async () => {
      freezeClock();
      const [other, poller] = await startProcess({ syncSecret });
      await database.setSyncVersion(version(5));
      await Flipper.new(database).enable("search");

      await poller.sync();
      expect(await other.isEnabled("search")).toBe(true);
      expect(await other.isEnabled("analytics")).toBe(false);

      await Flipper.new(database).enable("analytics");
      now = 110;
      expect(await other.isEnabled("analytics")).toBe(true);
    });

    /* eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `include`; the class/interface merge surfaces the mixin. */
    interface VersionlessClass extends Adapter {}

    class VersionlessClass {
      declare static defaultConfig: AdapterClassMethods["defaultConfig"];

      static {
        include(this, Adapter);

        for (const name of [
          "features",
          "get",
          "getMulti",
          "getAll",
          "add",
          "remove",
          "clear",
          "enable",
          "disable",
        ] as const) {
          rbModDefineMethod(this, name, function (this: VersionlessClass, ...args: unknown[]) {
            return (this.adapter[name] as (...args: unknown[]) => unknown)(...args);
          });
        }
      }

      readonly adapter: Adapter;

      constructor(adapter: Adapter) {
        this.adapter = adapter;
      }

      async syncVersion(): Promise<null> {
        return null;
      }

      async setSyncVersion(): Promise<void> {}
    }

    async function pollThenWebhook(cloud: DSL, poller: Poller): Promise<void> {
      await pollCloud(cloud, poller, 1, false);
      expect(await cloud.isEnabled("search")).toBe(false);

      stubCloud(2, true);
      await cloud.sync({ cacheBust: true });
      expect(await cloud.isEnabled("search")).toBe(true);
    }

    it("keeps a webhook's flags when another thread reads after an older poll", async () => {
      const local = new VersionlessClass(database);
      const useLocal = (config: FlipperConfiguration) => config.adapter(() => local);
      const [cloud, poller, memory] = await startProcess({ syncSecret }, useLocal);
      await pollThenWebhook(cloud, poller);

      const [thread] = await startProcess({ syncSecret, memory, poller }, useLocal);
      expect(await thread.isEnabled("search")).toBe(true);
      expect(await isSearchStored()).toEqual("true");
    });

    it("keeps a webhook's flags when another instance reads after an older poll without memory reads", async () => {
      const local = new VersionlessClass(database);
      const useLocal = (config: FlipperConfiguration) => config.adapter(() => local);
      const [cloud, poller] = await startProcess({ syncSecret, memory: null }, useLocal);
      await pollThenWebhook(cloud, poller);

      const [instance] = await startProcess({ syncSecret, memory: null, poller }, useLocal);
      expect(await instance.isEnabled("search")).toBe(true);
      expect(await isSearchStored()).toEqual("true");
    });

    it("syncs a poll's flags and version together while a webhook imports into the poller", async () => {
      const [cloud, poller, memory] = await startProcess({ syncSecret });
      const [thread] = await startProcess({ syncSecret, memory, poller });
      await pollCloud(cloud, poller, 1, false);

      stubCloud(2, true);
      let webhooked = false;
      const webhook = async () => {
        if (webhooked) return;
        webhooked = true;
        await cloud.sync({ cacheBust: true });
      };
      const original = poller.adapter.getAll.bind(poller.adapter);
      vi.spyOn(poller.adapter, "getAll").mockImplementation(async (kwargs) => {
        const result = await original(kwargs);
        await webhook();
        return result;
      });
      await thread.isEnabled("search");
      await webhook();

      expect(await thread.isEnabled("search")).toBe(true);
      expect(await isSearchStored()).toEqual("true");
    });

    it("keeps flags when reloading from a Memory local adapter", async () => {
      freezeClock();
      const [cloud, poller] = await startProcess({ syncSecret }, (config) =>
        config.adapter(() => new Memory()),
      );
      await cloudHas(2, true);
      await poller.sync();
      expect(await cloud.isEnabled("search")).toBe(true);

      now = 110;
      expect(await cloud.isEnabled("search")).toBe(true);
    });
  });
});
