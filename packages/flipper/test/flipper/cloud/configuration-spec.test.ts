import { STDOUT } from "@blazetrails/ruby-compat/io";
import { JSON } from "@blazetrails/ruby-compat/json";
import { env as ENV, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DualWrite } from "../../../lib/adapters/dual-write.js";
import { Instrumented } from "../../../lib/adapters/instrumented.js";
import { Configuration, type ConfigurationOptions } from "../../../lib/cloud/configuration.js";
import { Telemetry } from "../../../lib/cloud/telemetry.js";
import type { Instrumenter } from "../../../lib/feature.js";
import { stubRequest } from "../../support/webmock.js";

const mustUseHttps = expect.objectContaining({
  name: "ArgumentError",
  message: expect.stringMatching(/must use https/),
});

describe("Flipper::Cloud::Configuration", () => {
  const requiredOptions = { token: "asdf" };
  let savedEnv: Record<string, string | undefined>;

  const reject = (options: ConfigurationOptions, key: keyof ConfigurationOptions) =>
    Object.fromEntries(Object.entries(options).filter(([k]) => k !== key)) as ConfigurationOptions;

  beforeEach(() => {
    savedEnv = { ...ENV };
  });

  afterEach(() => {
    for (const key of Object.keys({ ...savedEnv, ...ENV })) {
      if (key.startsWith("FLIPPER_CLOUD_")) setEnv(key, savedEnv[key] ?? null);
    }
  });

  it("can set token", () => {
    const instance = new Configuration(requiredOptions);
    expect(instance.token).toEqual(requiredOptions.token);
  });

  it("can set token from ENV var", () => {
    setEnv("FLIPPER_CLOUD_TOKEN", "from_env");
    const instance = new Configuration(reject(requiredOptions, "token"));
    expect(instance.token).toEqual("from_env");
  });

  it("can set instrumenter", () => {
    const instrumenter = {} as Instrumenter;
    const instance = new Configuration({ ...requiredOptions, instrumenter });
    expect(instance.instrumenter).toBeInstanceOf(Telemetry.Instrumenter);
    expect(
      (instance.instrumenter as InstanceType<typeof Telemetry.Instrumenter>).instrumenter,
    ).toBe(instrumenter);
  });

  it("can set read_timeout", () => {
    const instance = new Configuration({ ...requiredOptions, readTimeout: 5 });
    expect(instance.readTimeout).toEqual(5);
  });

  it("can set read_timeout from ENV var", () => {
    setEnv("FLIPPER_CLOUD_READ_TIMEOUT", "9");
    const instance = new Configuration(reject(requiredOptions, "readTimeout"));
    expect(instance.readTimeout).toEqual(9);
  });

  it("can set open_timeout", () => {
    const instance = new Configuration({ ...requiredOptions, openTimeout: 5 });
    expect(instance.openTimeout).toEqual(5);
  });

  it("can set open_timeout from ENV var", () => {
    setEnv("FLIPPER_CLOUD_OPEN_TIMEOUT", "9");
    const instance = new Configuration(reject(requiredOptions, "openTimeout"));
    expect(instance.openTimeout).toEqual(9);
  });

  it("can set write_timeout", () => {
    const instance = new Configuration({ ...requiredOptions, writeTimeout: 5 });
    expect(instance.writeTimeout).toEqual(5);
  });

  it("can set write_timeout from ENV var", () => {
    setEnv("FLIPPER_CLOUD_WRITE_TIMEOUT", "9");
    const instance = new Configuration(reject(requiredOptions, "writeTimeout"));
    expect(instance.writeTimeout).toEqual(9);
  });

  it("can set sync_interval", () => {
    const instance = new Configuration({ ...requiredOptions, syncInterval: 15 });
    expect(instance.syncInterval).toEqual(15);
  });

  it("can set sync_interval from ENV var", () => {
    setEnv("FLIPPER_CLOUD_SYNC_INTERVAL", "15");
    const instance = new Configuration(reject(requiredOptions, "syncInterval"));
    expect(instance.syncInterval).toEqual(15);
  });

  describe("default sync_interval", () => {
    beforeEach(() => {
      setEnv("FLIPPER_CLOUD_SYNC_INTERVAL", null);
      setEnv("FLIPPER_CLOUD_SYNC_SECRET", null);
    });

    it("is 10 seconds when syncing by poll", () => {
      const instance = new Configuration(requiredOptions);
      expect(instance.syncInterval).toEqual(10);
    });

    it("is 5 minutes when syncing by webhook", () => {
      const instance = new Configuration({ ...requiredOptions, syncSecret: "secret" });
      expect(instance.syncInterval).toEqual(300);
    });

    it("follows sync_secret set after initialize", () => {
      const instance = new Configuration(requiredOptions);
      instance.syncSecret = "secret";
      expect(instance.syncInterval).toEqual(300);
    });

    it("is overridden by the sync_interval option when syncing by webhook", () => {
      const instance = new Configuration({
        ...requiredOptions,
        syncSecret: "secret",
        syncInterval: 30,
      });
      expect(instance.syncInterval).toEqual(30);
    });

    it("is overridden by the ENV var when syncing by webhook", () => {
      setEnv("FLIPPER_CLOUD_SYNC_INTERVAL", "30");
      const instance = new Configuration({ ...requiredOptions, syncSecret: "secret" });
      expect(instance.syncInterval).toEqual(30);
    });

    it("is passed to the poller when syncing by webhook", () => {
      stubRequest("GET", /flippercloud\.io/, { body: "{}" });
      const instance = new Configuration({ ...requiredOptions, syncSecret: "secret" });
      expect(instance["poller"]().interval).toEqual(300);
    });
  });

  it("passes sync_interval into sync adapter", () => {
    stubRequest("GET", /flippercloud\.io/, { body: "{}" });

    const instance = new Configuration({ ...requiredOptions, syncInterval: 20 });
    const poller = instance["poller"]();
    expect(poller.interval).toEqual(20);
  });

  it("can set debug_output", () => {
    const instance = new Configuration({ ...requiredOptions, debugOutput: STDOUT });
    expect(instance.debugOutput).toEqual(STDOUT);
  });

  it("defaults debug_output to STDOUT if FLIPPER_CLOUD_DEBUG_OUTPUT_STDOUT set to true", () => {
    setEnv("FLIPPER_CLOUD_DEBUG_OUTPUT_STDOUT", "true");
    const instance = new Configuration(requiredOptions);
    expect(instance.debugOutput).toEqual(STDOUT);
  });

  it("defaults adapter block", () => {
    stubRequest("GET", /flippercloud\.io/, { body: "{}" });

    const instance = new Configuration(requiredOptions);
    expect(instance.adapter()).toBeInstanceOf(DualWrite);
  });

  it("can override adapter block", () => {
    stubRequest("GET", /flippercloud\.io/, { body: "{}" });

    const instance = new Configuration(requiredOptions);
    instance.adapter((adapter) => new Instrumented(adapter));
    expect(instance.adapter()).toBeInstanceOf(Instrumented);
  });

  it("defaults url", () => {
    const instance = new Configuration(reject(requiredOptions, "url"));
    expect(instance.url).toEqual("https://www.flippercloud.io/adapter");
  });

  it("can override url using options", () => {
    const options = { ...requiredOptions, url: "https://localhost:5000/adapter" };
    let instance = new Configuration(options);
    expect(instance.url).toEqual("https://localhost:5000/adapter");

    instance = new Configuration(requiredOptions);
    instance.url = "https://localhost:5000/adapter";
    expect(instance.url).toEqual("https://localhost:5000/adapter");
  });

  it("requires https url", () => {
    const invalidUrls = [
      "http://localhost:5000/adapter",
      "https://",
      "https:localhost:5000/adapter",
      "https://local host:5000/adapter",
    ];

    for (const url of invalidUrls) {
      const options = { ...requiredOptions, url };
      expect(() => new Configuration(options)).toThrow(mustUseHttps);
    }

    const instance = new Configuration(requiredOptions);
    expect(() => {
      instance.url = "http://localhost:5000/adapter";
    }).toThrow(mustUseHttps);
  });

  it("keeps the validated url immutable", () => {
    const options = { ...requiredOptions, url: "https://localhost:5000/adapter" };
    const instance = new Configuration(options);

    options.url = "http://localhost:5000/adapter";

    expect(instance.url).toEqual("https://localhost:5000/adapter");
    expect(Object.isFrozen(instance.url)).toBeTruthy();
    expect(() => {
      (instance.url as unknown as string[])[0] = "http://localhost:5000/adapter";
    }).toThrow(TypeError);
    expect(instance["httpAdapter"]().client.uri.scheme).toEqual("https");
  });

  it("can override URL using ENV var", () => {
    setEnv("FLIPPER_CLOUD_URL", "https://example.com");
    const instance = new Configuration(reject(requiredOptions, "url"));
    expect(instance.url).toEqual("https://example.com");
  });

  it("defaults sync_method to :poll", () => {
    const instance = new Configuration(requiredOptions);

    expect(instance.syncMethod()).toEqual("poll");
  });

  it("sets sync_method to :webhook if sync_secret provided", () => {
    stubRequest("GET", /flippercloud\.io/, { body: "{}" });

    const instance = new Configuration({ ...requiredOptions, syncSecret: "secret" });

    expect(instance.syncMethod()).toEqual("webhook");
    expect(instance.adapter()).toBeInstanceOf(DualWrite);
  });

  it("sets sync_method to :poll if sync_secret is empty", () => {
    const instance = new Configuration({ ...requiredOptions, syncSecret: "" });

    expect(instance.syncMethod()).toEqual("poll");
  });

  it("does not treat a whitespace sync_secret as empty", () => {
    const instance = new Configuration({ ...requiredOptions, syncSecret: " " });

    expect(instance.syncSecret).toEqual(" ");
    expect(instance.syncMethod()).toEqual("webhook");
  });

  it("sets sync_method to :webhook if FLIPPER_CLOUD_SYNC_SECRET set", () => {
    stubRequest("GET", /flippercloud\.io/, { body: "{}" });

    setEnv("FLIPPER_CLOUD_SYNC_SECRET", "abc");
    const instance = new Configuration(requiredOptions);

    expect(instance.syncMethod()).toEqual("webhook");
    expect(instance.adapter()).toBeInstanceOf(DualWrite);
  });

  it("sets sync_method to :poll if FLIPPER_CLOUD_SYNC_SECRET is empty", () => {
    setEnv("FLIPPER_CLOUD_SYNC_SECRET", "");
    const instance = new Configuration(requiredOptions);

    expect(instance.syncMethod()).toEqual("poll");
  });

  it("can set sync_secret", () => {
    const instance = new Configuration({ ...requiredOptions, syncSecret: "from_config" });
    expect(instance.syncSecret).toEqual("from_config");
  });

  it("can override sync_secret using ENV var", () => {
    setEnv("FLIPPER_CLOUD_SYNC_SECRET", "from_env");
    const instance = new Configuration(reject(requiredOptions, "syncSecret"));
    expect(instance.syncSecret).toEqual("from_env");
  });

  it("can sync with cloud", async () => {
    const gates = (boolean: boolean) => [
      { key: "boolean", name: "boolean", value: boolean },
      { key: "groups", name: "group", value: [] },
      { key: "actors", name: "actor", value: [] },
      { key: "percentage_of_actors", name: "percentage_of_actors", value: 0 },
      { key: "percentage_of_time", name: "percentage_of_time", value: 0 },
    ];
    const body = JSON.generate({
      features: [
        { key: "search", state: "on", gates: gates(true) },
        { key: "history", state: "off", gates: gates(false) },
      ],
    });
    const stub = stubRequest(
      "GET",
      "https://www.flippercloud.io/adapter/features?exclude_gate_names=true",
      { with: { headers: { "flipper-cloud-token": "asdf" } }, body },
    );
    const instance = new Configuration(requiredOptions);
    await instance.sync();

    expect(stub).toHaveBeenCalledTimes(1);

    const localAdapter = instance.localAdapter;
    const all = (await localAdapter.getAll()) as Record<string, Record<string, unknown>>;
    expect(Object.keys(all)).toEqual(["search", "history"]);
    expect(all["search"].boolean).toEqual("true");
    expect(all["history"].boolean).toEqual(null);
  });
});
