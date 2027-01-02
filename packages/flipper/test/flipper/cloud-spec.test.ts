import { STDOUT } from "@blazetrails/ruby-compat/io";
import { Net } from "@blazetrails/ruby-compat/net/protocol";
import { env as ENV, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { Queue } from "@blazetrails/ruby-compat/queue";
import { Set } from "@blazetrails/ruby-compat/set";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Adapter } from "../../lib/adapter.js";
import { DualWrite } from "../../lib/adapters/dual-write.js";
import { Client, type ClientOptions } from "../../lib/adapters/http/client.js";
import { Http } from "../../lib/adapters/http.js";
import { OperationLogger } from "../../lib/adapters/operation-logger.js";
import { Poll } from "../../lib/adapters/poll.js";
import type { DSL } from "../../lib/cloud/dsl.js";
import type { Instrumenter } from "../../lib/cloud/telemetry/instrumenter.js";
import { Cloud } from "../../lib/cloud.js";
import { Flipper } from "../../lib/flipper.js";
import { stubRequest } from "../support/webmock.js";

vi.mock("../../lib/adapters/http/client.js", { spy: true });

const CLIENT_URL = "https://www.flippercloud.io/adapter";

const wrapped = (adapter: Adapter) => (adapter as unknown as { adapter: Adapter }).adapter;

const internalsOf = (instance: DSL) =>
  instance.cloudConfiguration as unknown as { _memory: unknown; _filled: Thread };

const defaults = () => ({
  actors: new Set(),
  boolean: null,
  groups: new Set(),
  expression: null,
  percentage_of_actors: null,
  percentage_of_time: null,
});

describe("Flipper::Cloud", () => {
  const originalToken = ENV["FLIPPER_CLOUD_TOKEN"] ?? null;

  beforeEach(() => {
    stubRequest("GET", /flippercloud\.io/, { body: "{}" });
  });

  afterEach(() => {
    vi.mocked(Client).mockReset();
    setEnv("FLIPPER_CLOUD_TOKEN", originalToken);
  });

  describe("initialize with token", () => {
    const token = "asdf";
    let instance: DSL;

    beforeEach(() => {
      instance = Cloud.new({ token });
    });

    it("returns Flipper::DSL instance", () => {
      expect(instance).toBeExactInstanceOf(Cloud.DSL);
    });

    it("preloads, because reads go to the local adapter", () => {
      expect(instance.isPreload()).toBe(true);
    });

    it("can read the cloud configuration", () => {
      expect(instance.cloudConfiguration).toBeExactInstanceOf(Cloud.Configuration);
    });

    it("configures the correct adapter", () => {
      const memoizedAdapter = instance.adapter;
      const dualWriteAdapter = wrapped(memoizedAdapter) as DualWrite;
      expect(dualWriteAdapter).toBeExactInstanceOf(DualWrite);
      const pollAdapter = dualWriteAdapter.local;
      expect(pollAdapter).toBeExactInstanceOf(Poll);

      const httpAdapter = dualWriteAdapter.remote as Http;
      const client = httpAdapter.client;
      expect(client.uri.scheme).toEqual("https");
      expect(client.uri.host).toEqual("www.flippercloud.io");
      expect(client.uri.path).toEqual("/adapter");
      expect(client.headers["flipper-cloud-token"]).toEqual(token);
      const instrumenter = instance.instrumenter as Instrumenter;
      expect(instrumenter).toBeInstanceOf(Cloud.Telemetry.Instrumenter);
      expect(instrumenter.instrumenter).toBe(Flipper.Instrumenters.Noop);
    });
  });

  describe("initialize with token and options", () => {
    it("sets correct url", () => {
      stubRequest("ANY", /fakeflipper.com/, { status: 200 });
      const instance = Cloud.new({ token: "asdf", url: "https://www.fakeflipper.com/sadpanda" });
      const memoized = instance.adapter;
      const dualWrite = wrapped(memoized) as DualWrite;
      const remote = dualWrite.remote as Http;
      const uri = remote.client.uri;
      expect(uri.scheme).toEqual("https");
      expect(uri.host).toEqual("www.fakeflipper.com");
      expect(uri.path).toEqual("/sadpanda");
    });
  });

  it("can initialize with no token explicitly provided", () => {
    setEnv("FLIPPER_CLOUD_TOKEN", "asdf");
    expect(Cloud.new()).toBeExactInstanceOf(Cloud.DSL);
  });

  it("can set instrumenter", () => {
    const instrumenter = new Flipper.Instrumenters.Memory();
    const instance = Cloud.new({ token: "asdf", instrumenter });
    expect(instance.instrumenter).toBeInstanceOf(Cloud.Telemetry.Instrumenter);
    expect((instance.instrumenter as Instrumenter).instrumenter).toBe(instrumenter);
  });

  it("allows wrapping adapter with another adapter like the instrumenter", () => {
    const instance = Cloud.new({ token: "asdf" }, (config) => {
      config.adapter((adapter) => new Flipper.Adapters.Instrumented(adapter));
    });
    expect(wrapped(instance.adapter)).toBeExactInstanceOf(Flipper.Adapters.Instrumented);
  });

  it("can set debug_output", () => {
    const instance = new Client({ token: "asdf", url: CLIENT_URL } as ClientOptions);
    const receiveNew = vi.mocked(Client).mockImplementation(function () {
      return instance;
    });
    receiveNew.mockClear();
    Cloud.new({ token: "asdf", debugOutput: STDOUT });
    expect(receiveNew).toHaveBeenCalled();
    for (const [options] of receiveNew.mock.calls) {
      expect(options).toEqual(expect.objectContaining({ debugOutput: STDOUT }));
    }
  });

  it("can set read_timeout", () => {
    const instance = new Client({ token: "asdf", url: CLIENT_URL } as ClientOptions);
    const receiveNew = vi.mocked(Client).mockImplementation(function () {
      return instance;
    });
    receiveNew.mockClear();
    Cloud.new({ token: "asdf", readTimeout: 1 });
    expect(receiveNew).toHaveBeenCalled();
    for (const [options] of receiveNew.mock.calls) {
      expect(options).toEqual(expect.objectContaining({ readTimeout: 1 }));
    }
  });

  it("can set open_timeout", () => {
    const instance = new Client({ token: "asdf", url: CLIENT_URL } as ClientOptions);
    const receiveNew = vi.mocked(Client).mockImplementation(function () {
      return instance;
    });
    receiveNew.mockClear();
    Cloud.new({ token: "asdf", openTimeout: 1 });
    expect(receiveNew).toHaveBeenCalled();
    for (const [options] of receiveNew.mock.calls) {
      expect(options).toEqual(expect.objectContaining({ openTimeout: 1 }));
    }
  });

  it("can set write_timeout", () => {
    const instance = new Client({ token: "asdf", url: CLIENT_URL } as ClientOptions);
    const receiveNew = vi.mocked(Client).mockImplementation(function () {
      return instance;
    });
    receiveNew.mockClear();
    Cloud.new({ token: "asdf", openTimeout: 1 });
    expect(receiveNew).toHaveBeenCalled();
    for (const [options] of receiveNew.mock.calls) {
      expect(options).toEqual(expect.objectContaining({ openTimeout: 1 }));
    }
  });

  it("can import", async () => {
    stubRequest("POST", /www\.flippercloud\.io\/adapter\/features.*/, {
      with: { headers: { "flipper-cloud-token": "asdf" } },
      body: "{}",
    });

    const flipper = Flipper.new(new Flipper.Adapters.Memory());

    await flipper.enable("test");
    await flipper.enable("search");
    await flipper.enableActor("stats", new Flipper.Actor("jnunemaker"));
    await flipper.enablePercentageOfTime("logging", 5);

    const cloudFlipper = Cloud.new({ token: "asdf" });

    const getAll = {
      logging: { ...defaults(), percentage_of_time: "5" },
      search: { ...defaults(), boolean: "true" },
      stats: { ...defaults(), actors: new Set(["jnunemaker"]) },
      test: { ...defaults(), boolean: "true" },
    };

    expect(await flipper.adapter.getAll()).toEqualRuby(getAll);
    await cloudFlipper.import(flipper);
    expect(await flipper.adapter.getAll()).toEqualRuby(getAll);
    expect(await cloudFlipper.adapter.getAll()).toEqualRuby(getAll);
  });

  it("raises error for failure while importing", async () => {
    stubRequest("POST", /www\.flippercloud\.io\/adapter\/features.*/, {
      with: { headers: { "flipper-cloud-token": "asdf" } },
      status: 500,
      body: "{}",
    });

    const flipper = Flipper.new(new Flipper.Adapters.Memory());

    await flipper.enable("test");
    await flipper.enable("search");
    await flipper.enableActor("stats", new Flipper.Actor("jnunemaker"));
    await flipper.enablePercentageOfTime("logging", 5);

    const cloudFlipper = Cloud.new({ token: "asdf" });

    const getAll = {
      logging: { ...defaults(), percentage_of_time: "5" },
      search: { ...defaults(), boolean: "true" },
      stats: { ...defaults(), actors: new Set(["jnunemaker"]) },
      test: { ...defaults(), boolean: "true" },
    };

    expect(await flipper.adapter.getAll()).toEqualRuby(getAll);
    await expect(cloudFlipper.import(flipper)).rejects.toThrow(Http.Error);
    expect(await flipper.adapter.getAll()).toEqualRuby(getAll);
  });

  it("raises error for timeout while importing", async () => {
    stubRequest("POST", /www\.flippercloud\.io\/adapter\/features.*/, {
      with: { headers: { "flipper-cloud-token": "asdf" } },
      raise: new Net.OpenTimeout("execution expired"),
    });

    const flipper = Flipper.new(new Flipper.Adapters.Memory());

    await flipper.enable("test");
    await flipper.enable("search");
    await flipper.enableActor("stats", new Flipper.Actor("jnunemaker"));
    await flipper.enablePercentageOfTime("logging", 5);

    const cloudFlipper = Cloud.new({ token: "asdf" });

    const getAll = {
      logging: { ...defaults(), percentage_of_time: "5" },
      search: { ...defaults(), boolean: "true" },
      stats: { ...defaults(), actors: new Set(["jnunemaker"]) },
      test: { ...defaults(), boolean: "true" },
    };

    expect(await flipper.adapter.getAll()).toEqualRuby(getAll);
    await expect(cloudFlipper.import(flipper)).rejects.toThrow(Net.OpenTimeout);
    expect(await flipper.adapter.getAll()).toEqualRuby(getAll);
  });

  describe(".set_default", () => {
    beforeEach(() => {
      setEnv("FLIPPER_CLOUD_TOKEN", "asdf");
    });

    afterEach(() => {
      Flipper.instance = null;
      Flipper.configuration = null;
    });

    it("serves every thread from one Memory filled once from the local adapter", async () => {
      const start = vi.spyOn(Flipper.Poller.prototype, "start").mockResolvedValue();
      const recopyInterval = vi.spyOn(Cloud.SharedMemory, "RECOPY_INTERVAL", "get");
      recopyInterval.mockReturnValue(3600 as 1);

      try {
        const database = new Flipper.Adapters.Memory();
        await Flipper.new(database).enable("search");
        const stores = new Queue<OperationLogger>();
        Flipper.configure((config) => {
          config.adapter(() => {
            const store = new OperationLogger(database);
            stores.push(store);
            return store;
          });
        });
        Cloud.setDefault();

        const instances: DSL[] = [];
        for (let i = 0; i < 2; i++) {
          const instance = new Thread(() => Flipper.instance as DSL).value();
          await internalsOf(instance)._filled.join();
          instances.push(instance);
        }
        const logged = Array.from({ length: stores.length }, () => stores.pop(true));
        expect(logged.reduce((sum, store) => sum + store.count("getAll"), 0)).toEqual(1);

        for (const store of logged) store.reset();
        for (const instance of instances) expect(await instance.isEnabled("search")).toBe(true);
        expect(logged.reduce((sum, store) => sum + store.operations.length, 0)).toEqual(0);

        const memories = instances.map((instance) => internalsOf(instance)._memory);
        expect(new Set(memories).size).toEqual(1);
        expect(memories[0]).toBeInstanceOf(Cloud.SharedMemory);
      } finally {
        recopyInterval.mockRestore();
        start.mockRestore();
      }
    });

    it("reads the local adapter when FLIPPER_CLOUD_MEMORY_READS is false", async () => {
      try {
        const database = new Flipper.Adapters.Memory();
        await Flipper.new(database).enable("search");
        const store = new OperationLogger(database);
        Flipper.configure((config) => config.adapter(() => store));
        setEnv("FLIPPER_CLOUD_MEMORY_READS", "false");
        Cloud.setDefault();

        const instance = Flipper.instance as DSL;
        expect(instance.cloudConfiguration.isMemoryReads()).toBe(false);
        expect(instance.isPreload()).toBe(true);
        store.reset();
        expect(await instance.isEnabled("search")).toBe(true);
        expect(store.count("get")).toEqual(1);
      } finally {
        setEnv("FLIPPER_CLOUD_MEMORY_READS", null);
      }
    });

    it("reads FLIPPER_CLOUD_MEMORY_READS when the instance is built, not at set_default", () => {
      const original = ENV["FLIPPER_CLOUD_MEMORY_READS"] ?? null;
      try {
        setEnv("FLIPPER_CLOUD_MEMORY_READS", "true");
        Cloud.setDefault();
        setEnv("FLIPPER_CLOUD_MEMORY_READS", "false");

        expect((Flipper.instance as DSL).cloudConfiguration.isMemoryReads()).toBe(false);
      } finally {
        setEnv("FLIPPER_CLOUD_MEMORY_READS", original);
      }
    });

    it("passes more options from the block to each instance", () => {
      const instrumenter = new Flipper.Instrumenters.Memory();
      Cloud.setDefault(() => ({ instrumenter }));

      expect((Flipper.instance.instrumenter as Instrumenter).instrumenter).toBe(instrumenter);
    });
  });
});
