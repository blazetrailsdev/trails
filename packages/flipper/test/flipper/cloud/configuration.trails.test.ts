import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { JSON } from "@blazetrails/ruby-compat/json";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { Logger } from "@blazetrails/ruby-compat/logger";
import { setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { Process } from "@blazetrails/ruby-compat/process";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DualWrite } from "../../../lib/adapters/dual-write.js";
import { Instrumented } from "../../../lib/adapters/instrumented.js";
import { Configuration, type ConfigurationOptions } from "../../../lib/cloud/configuration.js";
import { SharedMemory } from "../../../lib/cloud/shared-memory.js";
import { Telemetry } from "../../../lib/cloud/telemetry.js";
import { DSL } from "../../../lib/dsl.js";
import { Flipper } from "../../../lib/flipper.js";
import { captureOutput } from "../../support/spec-helpers.js";
import { type StubbedResponse, stubRequest } from "../../support/webmock.js";

const { Memory } = Flipper.Adapters;
type Memory = InstanceType<typeof Memory>;

const FEATURES = "https://www.flippercloud.io/adapter/features?exclude_gate_names=true";

const features = (...keys: string[]) =>
  JSON.generate({
    features: keys.map((key) => ({ key, gates: [{ key: "boolean", value: true }] })),
  });

const response = (version: number, ...keys: string[]): StubbedResponse => ({
  body: features(...keys),
  headers: { "flipper-sync-version": `${version}` },
});

describe("Flipper::Cloud::Configuration", () => {
  afterEach(async () => {
    await Flipper.Poller.reset();
    await Telemetry.reset();
    vi.restoreAllMocks();
    setEnv("FLIPPER_CLOUD_READ_TIMEOUT", null);
    setEnv("FLIPPER_CLOUD_SYNC_SECRET", null);
  });

  it("reads each option, then its environment variable, then its default", () => {
    setEnv("FLIPPER_CLOUD_READ_TIMEOUT", "9");
    const instance = new Configuration({ token: "asdf", openTimeout: "7" });
    expect(instance.readTimeout).toBe(9);
    expect(instance.openTimeout).toBe(7);
    expect(instance.writeTimeout).toBe(5);
    expect(instance.url).toBe("https://www.flippercloud.io/adapter");
    expect(instance.telemetryEnabled).toBe(true);
    expect(instance.loggingEnabled).toBe(false);
  });

  it("raises without a token", () => {
    for (const token of [undefined, null, ""]) {
      expect(() => new Configuration(token === undefined ? {} : { token })).toThrow(
        new ArgumentError(
          "Flipper::Cloud token is missing. Please set FLIPPER_CLOUD_TOKEN or provide token (e.g. Flipper::Cloud.new(token: value)).",
        ),
      );
    }
  });

  it("raises for a url that is not https, or that does not parse", () => {
    for (const url of ["http://localhost:5000/adapter", "https://", "https://local host:5000"]) {
      expect(() => new Configuration({ token: "asdf", url })).toThrow(
        new ArgumentError(
          `Flipper::Cloud url must use https but was "${url}". https is required so your token is never sent in cleartext.`,
        ),
      );
    }
  });

  it("raises a timer option to its minimum with a warning", async () => {
    let instance!: Configuration;
    const output = await captureOutput(() => {
      instance = new Configuration({ token: "asdf", syncInterval: 5, readTimeout: 0.05 });
    });
    expect(output).toBe(
      "Flipper::Cloud#read_timeout must be at least 0.1 seconds but was 0.05. Using 0.1 seconds.\n" +
        "Flipper::Cloud#sync_interval must be at least 10 seconds but was 5.0. Using 10 seconds.\n",
    );
    expect(instance.syncInterval).toBe(10);
    expect(instance.readTimeout).toBe(0.1);
  });

  it("follows a sync secret set later", () => {
    const instance = new Configuration({ token: "asdf" });
    expect([instance.syncMethod(), instance.syncInterval]).toEqual(["poll", 10]);
    instance.syncSecret = "secret";
    expect([instance.syncMethod(), instance.syncInterval]).toEqual(["webhook", 300]);
  });

  it("logs only when logging is enabled", () => {
    const io = new StringIO();
    const instance = new Configuration({ token: "asdf", logger: new Logger(io) });
    instance.log("action=quiet");
    instance.loggingEnabled = true;
    instance.log("action=loud", { level: "error" });
    expect(io.string()).toMatch(/^E, .* ERROR -- : name=flipper_cloud action=loud\n$/);
  });

  it("syncs the poller and the local adapter, and sends the token", async () => {
    const stub = stubRequest("GET", FEATURES, response(3, "search"));
    const instance = new Configuration({ token: "asdf" });
    expect(await instance.sync()).toBeNull();

    expect(stub).toHaveBeenCalledWith(
      expect.objectContaining({ "flipper-cloud-token": "asdf", "accept-encoding": "gzip" }),
    );
    expect(await Flipper.new(instance.localAdapter).isEnabled("search")).toBe(true);
    expect((await instance.localAdapter.syncVersion())!.number).toBe(3);
    expect([...(await instance["poller"]().adapter.features())]).toEqual(["search"]);
  });

  it("wraps its adapter in the configured block", () => {
    stubRequest("GET", FEATURES, response(1));
    const instance = new Configuration({ token: "asdf" });
    expect(instance.adapter()).toBeInstanceOf(DualWrite);
    instance.adapter((adapter) => new Instrumented(adapter));
    expect(instance.adapter()).toBeInstanceOf(Instrumented);
  });

  describe("with memory reads", () => {
    let store: Memory;
    let memory: SharedMemory;
    let cloud: Configuration;

    beforeEach(() => {
      store = new Memory();
      memory = new SharedMemory();
    });

    function configure(options: ConfigurationOptions = {}): void {
      Flipper.configure((config) => {
        config.adapter(() => store);
        config.default(() => {
          cloud = new Configuration({ token: "asdf", memory, adapterBuilder: config, ...options });
          return Flipper.new(cloud.adapter(), { instrumenter: cloud.instrumenter });
        });
      });
    }

    it("keeps Flipper.instance synchronous, and the first check sees Cloud's flags", async () => {
      stubRequest("GET", FEATURES, response(1, "search"));
      configure();

      expect(Flipper.instance).toBeInstanceOf(DSL);
      expect(await Flipper.isEnabled("search")).toBe(true);
      expect(cloud.isMemoryReads()).toBe(true);
      expect([...(await store.features())]).toEqual(["search"]);
      expect([...(await memory.features())]).toEqual(["search"]);
    });

    it("fills memory from the local adapter before the first check, and then does not wait for Cloud", async () => {
      const stub = stubRequest("GET", FEATURES, { status: 500 });
      await Flipper.new(store).enable("search");
      configure();

      expect(await Flipper.isEnabled("search")).toBe(true);
      expect(stub).not.toHaveBeenCalled();
      const getAll = vi.spyOn(store, "getAll");
      const get = vi.spyOn(store, "get");
      expect(await Flipper.isEnabled("search")).toBe(true);
      expect([getAll.mock.calls.length, get.mock.calls.length]).toEqual([0, 0]);
    });

    it("reads memory filled by Cloud while the local adapter is down", async () => {
      stubRequest("GET", FEATURES, response(1, "search"));
      for (const method of ["getAll", "features", "syncVersion", "add", "enable"] as const) {
        vi.spyOn(store, method).mockRejectedValue(new RuntimeError("down"));
      }
      configure();

      expect(await Flipper.isEnabled("search")).toBe(true);
    });

    it.each([0, 1])(
      "does not let a fill undo a later sync, after %i more adapters",
      async (more) => {
        stubRequest("GET", FEATURES, { body: features("search") });
        await Flipper.new(store).enable("stale");
        const importSource = memory.import.bind(memory);
        vi.spyOn(memory, "import").mockImplementationOnce(async (source, options) => {
          const stale = await (source as Memory).snapshot();
          await new Promise((resolve) => setTimeout(resolve, 50));
          return await importSource(stale, options);
        });
        configure();
        void Flipper.instance;
        const adapters = Array.from({ length: more }, () => cloud.adapter());
        await cloud.sync();
        await Flipper.features();
        for (const adapter of adapters) await adapter.features();
        await new Promise((resolve) => setTimeout(resolve, 100));

        expect([...(await memory.features())]).toEqual(["search"]);
        expect([...(await store.features())]).toEqual(["search"]);
      },
    );

    describe("when another adapter is built while the store is slow", () => {
      beforeEach(() => {
        const getAll = store.getAll.bind(store);
        vi.spyOn(store, "getAll")
          .mockImplementationOnce(getAll)
          .mockImplementationOnce(async () => {
            const result = await getAll();
            await new Promise((resolve) => setTimeout(resolve, 50));
            return result;
          });
      });

      const settle = () => new Promise((resolve) => setTimeout(resolve, 200));

      it("keeps the flags a read synced", async () => {
        stubRequest("GET", FEATURES, response(1, "search"));
        configure();
        void Flipper.instance;
        cloud.adapter();

        expect(await Flipper.isEnabled("search")).toBe(true);
        await settle();
        expect([...(await memory.features())]).toEqual(["search"]);
      });

      it("keeps a write when Cloud has never answered a poll", async () => {
        stubRequest("GET", FEATURES, { status: 500 });
        stubRequest("POST", "https://www.flippercloud.io/adapter/features", {});
        configure();
        void Flipper.instance;
        await Flipper.features();
        cloud.adapter();
        await new Promise((resolve) => setTimeout(resolve, 10));

        await Flipper.add("search");
        await settle();
        expect([...(await memory.features())]).toEqual(["search"]);
      });
    });

    it("writes to Cloud, then to the local adapter and memory", async () => {
      stubRequest("GET", FEATURES, response(1, "search"));
      configure();
      await Flipper.isEnabled("search");
      const add = vi.spyOn(cloud["_store"], "add");
      const post = stubRequest("POST", "https://www.flippercloud.io/adapter/features", {});
      await Flipper.add("analytics");

      expect(post).toHaveBeenCalledTimes(1);
      expect(add).toHaveBeenCalledTimes(1);
      expect([...(await memory.features())]).toEqual(["search", "analytics"]);
    });

    it("syncs a new poll into the local adapter and memory", async () => {
      stubRequest("GET", FEATURES, response(1, "search"), response(2, "search", "analytics"));
      configure();
      expect(await Flipper.isEnabled("analytics")).toBe(false);
      await cloud["poller"]().sync();

      expect(await Flipper.isEnabled("analytics")).toBe(true);
      expect((await store.syncVersion())!.number).toBe(2);
    });

    it("gives the store check back when it fails", async () => {
      stubRequest("GET", FEATURES, response(1, "search"));
      configure();
      await Flipper.isEnabled("search");
      const poller = cloud["poller"]();
      await poller.sync();
      const syncVersion = vi
        .spyOn(store, "syncVersion")
        .mockRejectedValueOnce(new RuntimeError("down"));
      await cloud["syncPoll"](poller.adapter, poller.syncedAt());
      await cloud["syncPoll"](poller.adapter, poller.syncedAt());
      await cloud["syncPoll"](poller.adapter, poller.syncedAt());
      expect(syncVersion).toHaveBeenCalledTimes(2);
    });
  });
});

describe("Flipper::Cloud::SharedMemory", () => {
  const version = (number: number) => new Flipper.SyncVersion("scope", number);

  it("records a synced version, unless another version's sync overlapped it or it raised", async () => {
    const memory = new SharedMemory();
    await memory.sync(version(1), () => {});
    expect(await memory.isSynced(version(1))).toBe(true);

    await memory.sync(version(2), async () => await memory.sync(version(3), () => {}));
    expect(await memory.isSynced(version(2))).toBe(false);
    expect(await memory.isSynced(version(3))).toBe(false);
    expect(await memory.isSynced(version(1))).toBe(true);

    const raised = memory.sync(version(1), () => {
      throw new RuntimeError("down");
    });
    await expect(raised).rejects.toThrow("down");
    expect(await memory.isSynced(version(1))).toBe(false);
  });

  it("copies the local adapter again until a second passes without a change", async () => {
    let now = 100;
    vi.spyOn(Process, "clockGettime").mockImplementation(() => now);
    const store = new Memory();
    await store.setSyncVersion(version(1));
    const memory = new SharedMemory();
    await memory.import(store, { recopy: true });
    const getAll = vi.spyOn(store, "getAll");

    now = 100.5;
    await memory.recopy(store);
    expect(getAll).not.toHaveBeenCalled();
    now = 101;
    await memory.recopy(store);
    await memory.recopy(store);
    expect(getAll).toHaveBeenCalledTimes(1);
    vi.restoreAllMocks();
  });
});
