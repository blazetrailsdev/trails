import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { SimpleDelegator } from "@blazetrails/ruby-compat/delegate";
import { include } from "@blazetrails/ruby-compat/include";
import { JSON } from "@blazetrails/ruby-compat/json";
import { env, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { Queue } from "@blazetrails/ruby-compat/queue";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { beforeEach, describe, expect, it } from "vitest";
import type { Adapter } from "../../lib/adapter.js";
import { OperationLogger } from "../../lib/adapters/operation-logger.js";
import type { Configuration as CloudConfiguration } from "../../lib/cloud/configuration.js";
import type { DSL as CloudDSL } from "../../lib/cloud/dsl.js";
import type { Telemetry } from "../../lib/cloud/telemetry.js";
import { Cloud } from "../../lib/cloud.js";
import type { Configuration } from "../../lib/configuration.js";
import type { DSL } from "../../lib/dsl.js";
import { FeatureEnabled } from "../../lib/expressions/feature-enabled.js";
import { Flipper as FlipperModule } from "../../lib/flipper.js";
import type { NamedConfiguration } from "../../lib/named-configuration.js";
import type { NamedProxy } from "../../lib/named-proxy.js";
import type { Poller } from "../../lib/poller.js";
import "../spec-helper.js";
import { stubRequest } from "../support/webmock.js";

const Flipper = FlipperModule as typeof FlipperModule & {
  crossApp: NamedProxy;
  internal: NamedProxy;
  people: NamedProxy;
  peopleCopy: NamedProxy;
  services: NamedProxy;
};
const { Memory } = Flipper.Adapters;

const adapterOf = (instance: DSL) => (instance.adapter as unknown as { adapter: Adapter }).adapter;

const cloudOf = (proxy: NamedProxy) => proxy.instance as CloudDSL;

const internalsOf = (cloudConfiguration: CloudConfiguration) =>
  cloudConfiguration as unknown as {
    _memory: unknown;
    _filled: Thread;
    poller(): Poller;
  };

describe("named Flipper instances", () => {
  beforeEach(() => {
    stubRequest("GET", /flippercloud\.io/, { body: "{}" });
  });

  async function withEnv(values: Record<string, string | null>, block: () => unknown) {
    const original = Object.keys(values).map((key) => [key, env[key] ?? null] as const);
    try {
      for (const [key, value] of Object.entries(values)) setEnv(key, value);
      return await block();
    } finally {
      for (const [key, value] of original) setEnv(key, value);
    }
  }

  function configureNamed(name = "cross_app", { adapter = new Memory() as Adapter } = {}): void {
    Flipper.configure((config) => {
      config.named(name, (named) => {
        named.adapter(() => adapter);
      });
    });
  }

  it("keeps the existing default configuration and instance API unchanged", () => {
    const { configuration, instance } = Object.getOwnPropertyDescriptors(FlipperModule);
    expect(Flipper.configure.length - 1).toEqual(0);
    expect(configuration.get!.length).toEqual(0);
    expect(configuration.set!.length).toEqual(1);
    expect(instance.get!.length).toEqual(0);
    expect(instance.set!.length).toEqual(1);

    const default_ = Flipper.new(new Memory());
    Flipper.configure((config) => config.default(() => default_));

    expect(Flipper.instance).toBe(default_);
  });

  it("does not change feature memoization for the default instance", () => {
    const default_ = Flipper.new(new Memory());
    const feature = default_.feature("chat");
    Flipper.configure((config) => config.default(() => default_));

    expect(Flipper.instance.feature("chat")).toBe(feature);

    Flipper.instance = null;

    expect(Flipper.instance.feature("chat")).toBe(feature);
  });

  it("configures a named child and exposes dynamic and direct access", () => {
    let namedConfiguration: NamedConfiguration | null = null;
    Flipper.configure((config) => {
      namedConfiguration = config.named("cross_app");
    });

    expect(namedConfiguration).toBeInstanceOf(Flipper.NamedConfiguration);
    expect(namedConfiguration!.name).toEqual("cross_app");
    expect(Flipper.named("cross_app")).toBe(Flipper.crossApp);
    expect(Flipper.crossApp.instance).toBeInstanceOf(Flipper.DSL);
  });

  it("exposes direct access when registered on the active configuration", () => {
    Flipper.configuration.named("cross_app");

    expect(Flipper.crossApp).toBe(Flipper.named("cross_app"));
  });

  it("isolates feature state from the default instance", async () => {
    configureNamed();

    await Flipper.enable("chat");

    expect(await Flipper.isEnabled("chat")).toBe(true);
    expect(await Flipper.crossApp.isEnabled("chat")).toBe(false);

    await Flipper.crossApp.enable("chat");

    expect(await Flipper.crossApp.isEnabled("chat")).toBe(true);
  });

  it("isolates group definitions from the default instance", async () => {
    configureNamed();
    const actor = new Flipper.Actor("User;1");
    Flipper.register("beta", () => false);
    Flipper.crossApp.register("beta", () => true);

    await Flipper.enableGroup("chat", "beta");
    await Flipper.crossApp.enableGroup("chat", "beta");

    expect(await Flipper.isEnabled("chat", actor)).toBe(false);
    expect(await Flipper.crossApp.isEnabled("chat", actor)).toBe(true);
    expect(Flipper.group("beta")).not.toBe(Flipper.crossApp.group("beta"));
  });

  it("shares named group definitions with every thread-local DSL", async () => {
    configureNamed();
    const actor = new Flipper.Actor("User;1");
    Flipper.crossApp.register("beta", () => true);
    await Flipper.crossApp.enableGroup("chat", "beta");

    expect(await new Thread(() => Flipper.crossApp.isEnabled("chat", actor)).value()).toBe(true);
  });

  it("keeps late default group registration visible to the existing default DSL", async () => {
    const actor = new Flipper.Actor("User;1");
    const default_ = Flipper.instance;
    Flipper.register("beta", () => true);
    await default_.enableGroup("chat", "beta");

    expect(await default_.isEnabled("chat", actor)).toBe(true);
  });

  it("resolves feature expressions within the named instance", async () => {
    configureNamed();
    await Flipper.enable("dependency");
    await Flipper.crossApp.enableExpression("chat", Flipper.featureEnabled("dependency"));

    expect(await Flipper.crossApp.isEnabled("chat")).toBe(false);

    await Flipper.crossApp.enable("dependency");

    expect(await Flipper.crossApp.isEnabled("chat")).toBe(true);
  });

  it("keeps circular expression tracking isolated by named instance", async () => {
    configureNamed();
    await Flipper.enable("dependency");
    await Flipper.crossApp.enableExpression("chat", Flipper.featureEnabled("dependency"));
    const evaluating = new Set(["dependency"]);
    Thread.current().set(FeatureEnabled.EVALUATING_KEY, evaluating);

    try {
      expect(await Flipper.crossApp.isEnabled("chat")).toBe(false);

      await Flipper.crossApp.enable("dependency");

      expect(await Flipper.crossApp.isEnabled("chat")).toBe(true);
    } finally {
      evaluating.clear();
    }
  });

  it("uses a separate DSL in each thread with a shared configured adapter", async () => {
    const adapter = new Memory();
    configureNamed("cross_app", { adapter });
    const mainInstance = Flipper.crossApp.instance;
    const otherInstance = new Thread(() => Flipper.crossApp.instance).value();

    expect(otherInstance).not.toBe(mainInstance);
    expect(adapterOf(otherInstance)).toBe(adapter);
    expect(adapterOf(mainInstance)).toBe(adapter);
  });

  it("invalidates cached DSLs in other threads when named configuration changes", async () => {
    configureNamed();
    const namedConfiguration = Flipper.configuration.namedConfiguration("cross_app")!;
    const ready = new Queue<DSL>();
    const continue_ = new Queue<boolean>();

    const thread = new Thread(async () => {
      const original = Flipper.crossApp.instance;
      ready.push(original);
      await continue_.pop();
      return [original, Flipper.crossApp.instance] as const;
    });

    await ready.pop();
    const replacement = Flipper.new(new Memory());
    namedConfiguration.default(() => replacement);
    continue_.push(true);
    const [original, current] = await thread.value();

    expect(current).not.toBe(original);
    expect(current).toBe(replacement);
  });

  it("does not publish a named instance until configuration finishes", async () => {
    const adapter = new Memory();
    const configuring = new Queue<boolean>();
    const continue_ = new Queue<boolean>();
    const thread = new Thread(async () => {
      await Flipper.configure(async (config) => {
        await config.named("cross_app", async (named) => {
          configuring.push(true);
          await continue_.pop();
          named.adapter(() => adapter);
        });
      });
    });

    try {
      await configuring.pop();
      expect(() => Flipper.named("cross_app")).toThrow(Flipper.NamedInstanceNotFound);

      continue_.push(true);
      await thread.value();

      expect(adapterOf(Flipper.crossApp.instance)).toBe(adapter);
    } finally {
      if (thread.isAlive()) continue_.push(true);
      await thread.join();
    }
  });

  it("releases a pending name when configuration is cancelled", async () => {
    const configuring = new Queue<boolean>();
    const continue_ = new Queue<boolean>();
    const thread = new Thread(async () => {
      await Flipper.configuration.named("cross_app", async () => {
        configuring.push(true);
        await continue_.pop();
      });
    });

    await configuring.pop();
    thread.kill();
    await thread.join();

    expect(() => Flipper.configuration.named("cross_app")).not.toThrow();
    expect(Flipper.crossApp).toBe(Flipper.named("cross_app"));
  });

  it("keeps retained proxies current when configuration is replaced", () => {
    configureNamed();
    const retained = Flipper.crossApp;
    const original = retained.instance;

    const replacementConfiguration = new Flipper.Configuration();
    const replacement = Flipper.new(new Memory());
    replacementConfiguration.named("cross_app").default(() => replacement);
    Flipper.configuration = replacementConfiguration;

    expect(Flipper.crossApp).toBe(retained);
    expect(retained.instance).toBe(replacement);
    expect(retained.instance).not.toBe(original);
  });

  it("removes generated accessors when configuration is cleared", () => {
    configureNamed();
    expect(Flipper).toRespondTo("crossApp");

    Flipper.configuration = null;

    expect(Flipper).not.toRespondTo("crossApp");
    expect(() => Flipper.named("cross_app")).toThrow(Flipper.NamedInstanceNotFound);
  });

  it("keeps accessors consistent when configuration raises after registration", () => {
    expect(() =>
      Flipper.configure((config) => {
        config.named("cross_app");
        throw new ArgumentError("configuration failed");
      }),
    ).toThrow("configuration failed");

    expect(Flipper.configuration.namedInstanceNames()).toContain("cross_app");
    expect(Flipper.crossApp).toBe(Flipper.named("cross_app"));
  });

  it("rolls back a named registration when its configuration block raises", () => {
    expect(() =>
      Flipper.configure((config) =>
        config.named("cross_app", () => {
          throw new ArgumentError("named configuration failed");
        }),
      ),
    ).toThrow("named configuration failed");

    expect(Flipper.configuration.namedInstanceNames()).not.toContain("cross_app");
    expect(Flipper).not.toRespondTo("crossApp");
  });

  it("rejects sharing a DSL between the default and a named instance", () => {
    const shared = Flipper.new(new Memory());
    Flipper.configure((config) => config.default(() => shared));
    void Flipper.instance;
    Flipper.configuration.named("cross_app", (named) => named.default(() => shared));

    expect(() => Flipper.crossApp.instance).toThrow(
      new Flipper.InvalidConfigurationValue(
        "A Flipper DSL cannot be shared by multiple Flipper instances",
      ),
    );
  });

  it("rejects sharing a delegated DSL between the default and a named instance", () => {
    const shared = new SimpleDelegator(Flipper.new(new Memory())) as unknown as DSL;
    Flipper.configure((config) => config.default(() => shared));
    void Flipper.instance;
    Flipper.configuration.named("cross_app", (named) => named.default(() => shared));

    expect(() => Flipper.crossApp.instance).toThrow(
      new Flipper.InvalidConfigurationValue(
        "A Flipper DSL cannot be shared by multiple Flipper instances",
      ),
    );
  });

  it("rejects sharing a DSL with the default after a named instance claims it", () => {
    const shared = Flipper.new(new Memory());
    Flipper.configuration.named("cross_app", (named) => named.default(() => shared));
    void Flipper.crossApp.instance;
    Flipper.configuration.default(() => shared);

    expect(() => Flipper.instance).toThrow(
      new Flipper.InvalidConfigurationValue(
        "A Flipper DSL cannot be shared by multiple Flipper instances",
      ),
    );
  });

  it("rejects sharing a DSL between named instances", () => {
    const shared = Flipper.new(new Memory());
    Flipper.configuration.named("people", (named) => named.default(() => shared));
    Flipper.configuration.named("services", (named) => named.default(() => shared));
    void Flipper.people.instance;

    expect(() => Flipper.services.instance).toThrow(
      new Flipper.InvalidConfigurationValue(
        "A Flipper DSL cannot be shared by multiple Flipper instances",
      ),
    );
  });

  it("does not clear feature memoization when the same named instance reuses its DSL", () => {
    const shared = Flipper.new(new Memory());
    Flipper.configuration.named("cross_app", (named) => named.default(() => shared));
    const feature = Flipper.crossApp.feature("chat");
    Flipper.resetNamedInstances();

    expect(Flipper.crossApp.feature("chat")).toBe(feature);
  });

  it("reopens a name that is configured again", async () => {
    const adapter = new Memory();
    const first = Flipper.configuration.named("cross_app");
    const second = Flipper.configuration.named("cross_app", (named) => {
      named.adapter(() => adapter);
    });

    expect(second).toBe(first);
    expect(Flipper.configuration.namedInstanceNames()).toEqual(["cross_app"]);
    await Flipper.crossApp.enable("chat");
    expect((await adapter.get(Flipper.crossApp.feature("chat"))).boolean).toEqual("true");
  });

  it("keeps both threads' settings when they register the same name at once", async () => {
    const firstInBlock = new Queue<boolean>();
    const release = new Queue<boolean>();
    const first = new Thread(async () => {
      await Flipper.configuration.named("cross_app", async (named) => {
        named.memoize = false;
        firstInBlock.push(true);
        if (named.envKey !== "cross") await release.pop();
      });
    });
    await firstInBlock.pop();
    const second = new Thread(() => {
      Flipper.configuration.named("cross_app", (named) => {
        named.envKey = "cross";
      });
    });
    expect(await second.join(2)).toBe(second);
    release.push(true);
    expect(await first.join(2)).toBe(first);

    const named = Flipper.configuration.namedConfiguration("cross_app")!;
    expect(named.memoize).toBe(false);
    expect(named.envKey).toEqual("cross");
  });

  it("does not make other registrations wait while a named block runs", async () => {
    await Flipper.configuration.named("outer", async () => {
      const inner = new Thread(() => Flipper.configuration.named("inner"));
      expect(await inner.join(2)).toBe(inner);
    });

    expect(Flipper.configuration.namedInstanceNames()).toInclude("outer", "inner");
  });

  it("resolves Flipper.<name> from the current configuration", () => {
    expect(Flipper).not.toRespondTo("crossApp");
    expect(() => Flipper.methodMissing("crossApp")).toThrow(
      expect.objectContaining({ name: "NoMethodError" }),
    );

    configureNamed();
    expect(Flipper).toRespondTo("crossApp");
    expect(Flipper.crossApp).toBe(Flipper.named("cross_app"));

    Flipper.configuration = new Flipper.Configuration();
    expect(Flipper).not.toRespondTo("crossApp");
    expect(() => Flipper.methodMissing("crossApp")).toThrow(
      expect.objectContaining({ name: "NoMethodError" }),
    );
  });

  it("does not treat calls with arguments as named instance access", () => {
    configureNamed();

    expect(() => Flipper.methodMissing("crossApp", "extra")).toThrow(
      expect.objectContaining({ name: "NoMethodError" }),
    );
    expect(() => Flipper.methodMissing("crossApp", () => "block")).toThrow(
      expect.objectContaining({ name: "NoMethodError" }),
    );
  });

  it("keeps the group methods available to classes that include Flipper", () => {
    class Host {}
    include(Host, Flipper.Groups);
    for (const name of ["register", "groups", "isGroupExists"]) {
      expect(new Host()).toRespondTo(name);
    }
  });

  it("rejects nested named instances", () => {
    const named = Flipper.configuration.named("cross_app");

    expect(() => named.named("nested")).toThrow(
      new Flipper.InvalidConfigurationValue("Named Flipper instances cannot be nested"),
    );
  });

  it("rejects invalid and conflicting names", () => {
    expect(() => Flipper.configuration.named("cross-app")).toThrow(
      new Flipper.InvalidNamedInstanceName(
        'Named instance "cross-app" must use lowercase snake case',
      ),
    );
    expect(() => Flipper.configuration.named("configuration")).toThrow(
      new Flipper.InvalidNamedInstanceName(
        "Named instance :configuration conflicts with an existing Flipper method",
      ),
    );
    expect(() => Flipper.configuration.named("display")).toThrow(
      new Flipper.InvalidNamedInstanceName(
        "Named instance :display conflicts with an existing Flipper method",
      ),
    );
  });

  it("does not break custom default configuration objects", () => {
    const default_ = Flipper.new(new Memory());
    const custom = { default: () => default_ } as unknown as Configuration;

    Flipper.configuration = custom;

    expect(Flipper.instance).toBe(default_);
    expect(() => Flipper.named("cross_app")).toThrow(Flipper.NamedInstanceNotFound);
  });

  it("works without Cloud and does not require Cloud configuration", () => {
    configureNamed();

    expect(Flipper.crossApp.instance.constructor).toBe(Flipper.DSL);
  });

  it("clears Cloud metadata when a custom default replaces Cloud", () => {
    const named = Flipper.configuration.named("cross_app");
    named.cloud({ token: "cloud-token", syncSecret: "cloud-secret", path: "_cross_app" });
    const replacement = Flipper.new(new Memory());

    named.default(() => replacement);

    expect(named.isCloud()).toBe(false);
    expect(named.cloudPath).toBeNull();
    expect(Flipper.crossApp.instance).toBe(replacement);
  });

  it("honors an instrumenter configured through named Cloud options", () => {
    const instrumenter = new Flipper.Instrumenters.Memory();
    Flipper.configure((config) => {
      config.named("cross_app", (named) => {
        named.cloud({ token: "cloud-token", syncSecret: "cloud-secret", instrumenter });
      });
    });

    const cloudInstrumenter = cloudOf(Flipper.crossApp).cloudConfiguration
      .instrumenter as InstanceType<typeof Telemetry.Instrumenter>;

    expect(cloudInstrumenter.instrumenter).toBe(instrumenter);
  });

  it("serves named Cloud reads from one Memory adapter every thread shares", async () => {
    const database = new Memory();
    await Flipper.new(database).enable("search");
    const logged: OperationLogger[] = [];
    Flipper.configure((config) => {
      config.named("cross_app", (named) => {
        named.adapter(() => {
          const store = new OperationLogger(database);
          logged.push(store);
          return store;
        });
        named.cloud({ token: "cloud-token", syncSecret: "cloud-secret" });
      });
    });

    const instances: CloudDSL[] = [];
    for (let i = 0; i < 2; i++) {
      const instance = new Thread(() => cloudOf(Flipper.crossApp)).value();
      await internalsOf(instance.cloudConfiguration)._filled.join();
      instances.push(instance);
    }
    expect(logged.reduce((sum, store) => sum + store.count("getAll"), 0)).toEqual(1);

    for (const store of logged) store.reset();
    for (const instance of instances) expect(await instance.isEnabled("search")).toBe(true);
    expect(logged.reduce((sum, store) => sum + store.operations.length, 0)).toEqual(0);

    const memories = instances.map((instance) => internalsOf(instance.cloudConfiguration)._memory);
    expect(new Set(memories).size).toEqual(1);
    expect(memories[0]).toBeInstanceOf(Cloud.SharedMemory);
    expect(instances[0].isPreload()).toBe(false);
    expect(await Flipper.isEnabled("search")).toBe(false);
  });

  it("gives each named Cloud instance its own Memory adapter", () => {
    Flipper.configure((config) => {
      config.named("cross_app", (named) => named.cloud({ token: "cross-app-token" }));
      config.named("internal", (named) => named.cloud({ token: "internal-token" }));
    });

    const crossApp = internalsOf(cloudOf(Flipper.crossApp).cloudConfiguration)._memory;
    const internal = internalsOf(cloudOf(Flipper.internal).cloudConfiguration)._memory;

    expect(crossApp).toBeInstanceOf(Cloud.SharedMemory);
    expect(crossApp).not.toBe(internal);
  });

  it("starts a new Memory adapter when the named adapter changes", async () => {
    const first = new Memory();
    await Flipper.new(first).enable("search");
    const named = Flipper.configuration.named("cross_app", (crossApp) => {
      crossApp.adapter(() => first);
      crossApp.cloud({ token: "cloud-token", syncSecret: "cloud-secret" });
    });
    expect(await Flipper.crossApp.isEnabled("search")).toBe(true);

    named.adapter(() => new Memory());

    expect(await Flipper.crossApp.isEnabled("search")).toBe(false);
  });

  it("reads the named adapter when FLIPPER_CLOUD_MEMORY_READS is false", async () => {
    await withEnv({ FLIPPER_CLOUD_MEMORY_READS: "false" }, async () => {
      const database = new Memory();
      await Flipper.new(database).enable("search");
      const store = new OperationLogger(database);
      Flipper.configure((config) => {
        config.named("cross_app", (named) => {
          named.adapter(() => store);
          named.cloud({ token: "cloud-token", syncSecret: "cloud-secret" });
        });
      });

      const instance = cloudOf(Flipper.crossApp);
      expect(instance.cloudConfiguration.isMemoryReads()).toBe(false);
      expect(instance.isPreload()).toBe(true);
      await instance.features();
      store.reset();
      expect(await instance.isEnabled("search")).toBe(true);
      expect(store.count("get")).toEqual(1);
    });
  });

  it("isolates Cloud workers when endpoint strings overlap", () => {
    stubRequest("GET", /^https:\/\/example\.test\/a(?:b)?\/features/, {
      body: JSON.generate({ features: {} }),
    });
    Flipper.configure((config) => {
      config.named("people", (named) => {
        named.cloud({ token: "bc", url: "https://example.test/a" });
      });
      config.named("cross_app", (named) => {
        named.cloud({ token: "c", url: "https://example.test/ab" });
      });
      config.named("people_copy", (named) => {
        named.cloud({ token: "bc", url: "https://example.test/a" });
      });
    });

    const people = cloudOf(Flipper.people).cloudConfiguration;
    const crossApp = cloudOf(Flipper.crossApp).cloudConfiguration;
    const peopleCopy = cloudOf(Flipper.peopleCopy).cloudConfiguration;

    expect(internalsOf(people).poller()).not.toBe(internalsOf(crossApp).poller());
    expect(people.telemetry).not.toBe(crossApp.telemetry);
    expect(internalsOf(people).poller()).toBe(internalsOf(peopleCopy).poller());
    expect(people.telemetry).toBe(peopleCopy.telemetry);
  });

  it("uses only name-scoped environment credentials for named Cloud", async () => {
    await withEnv(
      {
        FLIPPER_CLOUD_TOKEN: "default-token",
        FLIPPER_CLOUD_SYNC_SECRET: "default-secret",
        FLIPPER_CLOUD_CROSS_APP_TOKEN: "named-token",
        FLIPPER_CLOUD_CROSS_APP_SYNC_SECRET: "named-secret",
      },
      () => {
        Flipper.configure((config) => {
          config.named("cross_app", (named) => named.cloud());
        });

        const cloud = cloudOf(Flipper.crossApp).cloudConfiguration;

        expect(cloud.token).toEqual("named-token");
        expect(cloud.syncSecret).toEqual("named-secret");
      },
    );
  });

  it("never falls back to default Cloud credentials for a named instance", async () => {
    await withEnv(
      {
        FLIPPER_CLOUD_TOKEN: "default-token",
        FLIPPER_CLOUD_SYNC_SECRET: "default-secret",
        FLIPPER_CLOUD_CROSS_APP_TOKEN: null,
        FLIPPER_CLOUD_CROSS_APP_SYNC_SECRET: null,
      },
      async () => {
        Flipper.configure((config) => {
          config.named("cross_app", (named) => named.cloud());
        });

        await expect(() => void Flipper.crossApp.instance).toOutput(/CROSS_APP_TOKEN/, "stderr");
        expect(Flipper.crossApp.instance).not.toBeInstanceOf(Cloud.DSL);
      },
    );
  });

  it("uses the named adapter and warns once when the named Cloud token is missing", async () => {
    await withEnv(
      { FLIPPER_CLOUD_CROSS_APP_TOKEN: null, FLIPPER_CLOUD_CROSS_APP_SYNC_SECRET: null },
      async () => {
        const adapter = new Memory();
        Flipper.configure((config) => {
          config.named("cross_app", (named) => {
            named.adapter(() => adapter);
            named.cloud({ path: "_flipper/cross_app" });
          });
        });

        const named = Flipper.namedConfiguration("cross_app");
        expect(named.cloudWebhookPath()).toBeNull();

        await expect(async () => {
          await Flipper.crossApp.enable("search");
          await new Thread(() => Flipper.crossApp.isEnabled("search")).join();
        }).toOutput(/^[^\n]*CROSS_APP_TOKEN[^\n]*\n$/, "stderr");

        expect(Flipper.crossApp.instance).toBeInstanceOf(Flipper.DSL);
        expect((await adapter.get(Flipper.crossApp.get("search"))).boolean).toEqual("true");
        expect(await Flipper.isEnabled("search")).toBe(false);
      },
    );
  });

  it("prefers explicit named Cloud credentials over scoped environment credentials", async () => {
    await withEnv(
      {
        FLIPPER_CLOUD_CROSS_APP_TOKEN: "environment-token",
        FLIPPER_CLOUD_CROSS_APP_SYNC_SECRET: "environment-secret",
      },
      () => {
        Flipper.configure((config) => {
          config.named("cross_app", (named) => {
            named.cloud({ token: "explicit-token", syncSecret: "explicit-secret" });
          });
        });

        const cloud = cloudOf(Flipper.crossApp).cloudConfiguration;

        expect(cloud.token).toEqual("explicit-token");
        expect(cloud.syncSecret).toEqual("explicit-secret");
      },
    );
  });

  it("prefers named Rails-style credentials over scoped environment credentials", async () => {
    await withEnv(
      {
        FLIPPER_CLOUD_CROSS_APP_TOKEN: "environment-token",
        FLIPPER_CLOUD_CROSS_APP_SYNC_SECRET: "environment-secret",
      },
      () => {
        const named = Flipper.configuration.named("cross_app");
        named.cloud();

        const resolved = named.resolveCloudCredentials({
          token: "credentials-token",
          syncSecret: "credentials-secret",
        })!;

        expect(resolved.token).toEqual("credentials-token");
        expect(resolved.syncSecret).toEqual("credentials-secret");
      },
    );
  });

  it("preserves a false named Rails-style sync secret", async () => {
    await withEnv(
      {
        FLIPPER_CLOUD_CROSS_APP_TOKEN: "environment-token",
        FLIPPER_CLOUD_CROSS_APP_SYNC_SECRET: "environment-secret",
      },
      () => {
        const named = Flipper.configuration.named("cross_app");
        named.cloud();

        const resolved = named.resolveCloudCredentials({
          token: "credentials-token",
          syncSecret: false,
        })!;

        expect(resolved.syncSecret).toBe(false);
      },
    );
  });
});
