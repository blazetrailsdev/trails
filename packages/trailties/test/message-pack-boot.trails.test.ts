import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import { Initializable, type Collection } from "../lib/initializable.js";
import { Autoloaders } from "../lib/autoloaders.js";
import {
  Executor,
  Reloader,
  resetLoadHooks,
  runLoadHooks,
  TopLevel,
} from "@blazetrails/activesupport";
import { MessageVerifier } from "@blazetrails/activesupport/message-verifier";
import { Codec } from "@blazetrails/activesupport/messages/codec";
import { SerializerWithFallback } from "@blazetrails/activesupport/messages/serializer-with-fallback";
import { LoadError } from "@blazetrails/ruby-compat/load-error";
import { verbose } from "@blazetrails/ruby-compat/verbose";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Configuration } from "../lib/application/configuration.js";
import {
  Bootstrap,
  type BootstrapConfig,
  type BootstrapHost,
} from "../lib/application/bootstrap.js";
import { Trails } from "../lib/trails.js";
import { runTrailtieInitializers } from "./support/trailtie-initializers.js";
import { Trailtie as ActionDispatchTrailtie } from "../lib/trailties/action-dispatch.js";
import { Trailtie as ActiveSupportTrailtie } from "../lib/trailties/active-support.js";

const baseConfig = (): BootstrapConfig => ({
  root: null,
  activeSupport: {},
  middleware: new Configuration(new Pathname("/app")).middleware,
  logLevel: "debug",
  logFormatter: null,
  defaultLogFile: async () => ({ write() {} }),
  paths: () => ({ get: () => ({ first: () => "log/test.log" }) }),
});

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging, @typescript-eslint/no-empty-object-type
interface TestApp extends Included<typeof Initializable> {}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
class TestApp implements BootstrapHost {
  get initializers(): Collection {
    return Bootstrap.initializersFor(this);
  }

  config: BootstrapConfig = { ...baseConfig() };
  autoloaders = new Autoloaders();
}
include(TestApp, Initializable);

const MESSAGE_PACK = "active_support/message_pack";

describe("active_support/message_pack is awaited at boot", () => {
  const ActiveSupport = TopLevel.ActiveSupport!;
  const load = ActiveSupport.loadPath[MESSAGE_PACK];
  const defaultSerializer = Codec.defaultSerializer;
  let seated: typeof ActiveSupport.MessagePack;
  const seatingLoad = async () => {
    const loaded = await load();
    if (seated !== undefined) ActiveSupport.MessagePack = seated;
    return loaded;
  };
  let verboseAtLoad: unknown[];
  let savedActiveSupport: unknown;
  let savedActionDispatch: unknown;

  beforeEach(() => {
    ActiveSupportTrailtie.config.set("timeZone", "UTC");
    resetLoadHooks();
    Trails.cache = null;
    verboseAtLoad = [];
    seated ??= ActiveSupport.MessagePack;
    ActiveSupport.MessagePack = undefined;
    savedActiveSupport = ActiveSupportTrailtie.config.get("activeSupport");
    savedActionDispatch = ActionDispatchTrailtie.config.get("actionDispatch");
    ActiveSupport.loadPath[MESSAGE_PACK] = async () => {
      verboseAtLoad.push(verbose());
      throw new LoadError("cannot load such file -- msgpack");
    };
  });

  afterEach(() => {
    seated ??= ActiveSupport.MessagePack;
    resetLoadHooks();
    Trails.cache = null;
    ActiveSupport.loadPath[MESSAGE_PACK] = load;
    Codec.defaultSerializer = defaultSerializer;
    ActiveSupportTrailtie.config.set("activeSupport", savedActiveSupport);
    ActionDispatchTrailtie.config.set("actionDispatch", savedActionDispatch);
  });

  const app = () => ({
    config: new Configuration(new Pathname("/app")),
    deprecators: new Map(),
    executor: class extends Executor {},
    reloader: class extends Reloader {},
  });

  it("boots with the peer absent, attempting the load with warnings silenced", async () => {
    expect(ActiveSupport.MessagePack).toBeUndefined();
    await new TestApp().runInitializers("all");
    expect(verboseAtLoad).toEqual([null]);
    expect(verbose()).not.toBeNull();
    expect(() => SerializerWithFallback.get("message_pack")).toThrow(LoadError);
  });

  it("raises LoadError with warnings on when the cache store names message_pack and the peer is absent", async () => {
    const testApp = new TestApp();
    testApp.config = {
      ...baseConfig(),
      cacheStore: [":memory_store", { serializer: ":message_pack" }],
    };
    await expect(testApp.runInitializers("all")).rejects.toThrow(LoadError);
    expect(verboseAtLoad[0]).toBeNull();
    expect(verboseAtLoad[1]).not.toBeNull();
  });

  it("raises LoadError when the message serializer names message_pack and the peer is absent", async () => {
    ActiveSupportTrailtie.config.set("activeSupport", { messageSerializer: ":message_pack" });
    const railtieApp = app();
    await runTrailtieInitializers(ActiveSupportTrailtie, railtieApp);
    await expect(runLoadHooks("after_initialize", railtieApp)).rejects.toThrow(LoadError);
  });

  it("raises LoadError when the cookies serializer names message_pack and the peer is absent", async () => {
    ActionDispatchTrailtie.config.set("actionDispatch", {
      ...(savedActionDispatch as object),
      cookiesSerializer: ":message_pack",
    });
    const railtieApp = app();
    await runTrailtieInitializers(ActionDispatchTrailtie, railtieApp);
    await expect(runLoadHooks("after_initialize", railtieApp)).rejects.toThrow(LoadError);
  });

  it("leaves the load alone for a json message serializer and cookies serializer", async () => {
    ActiveSupportTrailtie.config.set("activeSupport", { messageSerializer: ":json" });
    ActionDispatchTrailtie.config.set("actionDispatch", {
      ...(savedActionDispatch as object),
      cookiesSerializer: ":json",
    });
    await runTrailtieInitializers(ActiveSupportTrailtie, app());
    await runTrailtieInitializers(ActionDispatchTrailtie, app());
    expect(verboseAtLoad).toEqual([]);
  });

  it("seats ActiveSupport::MessagePack so a message_pack cache store builds and its payloads are detected", async () => {
    ActiveSupport.loadPath[MESSAGE_PACK] = seatingLoad;
    const testApp = new TestApp();
    testApp.config = {
      ...baseConfig(),
      cacheStore: [":memory_store", { serializer: ":message_pack" }],
    };
    await testApp.runInitializers("all");
    expect(ActiveSupport.MessagePack).toBeDefined();
    const dumped = SerializerWithFallback.get("message_pack").dump({ a: 1 });
    expect(SerializerWithFallback.get("json").load(dumped)).toEqual({ a: 1 });

    const verifier = new MessageVerifier("secret", { serializer: "message_pack" });
    expect(verifier.verify(verifier.generate({ a: 1 }))).toEqual({ a: 1 });

    ActiveSupportTrailtie.config.set("activeSupport", { messageSerializer: ":message_pack" });
    await runTrailtieInitializers(ActiveSupportTrailtie, app());
    await new TestApp().runInitializers("all");
    expect(TopLevel.ActiveSupport!.MessagePack).toBeDefined();
  });

  it("sets Codec.default_serializer from config.active_support.message_serializer after initialize", async () => {
    ActiveSupport.loadPath[MESSAGE_PACK] = seatingLoad;
    ActiveSupportTrailtie.config.set("activeSupport", { messageSerializer: ":message_pack" });
    const railtieApp = app();
    await runTrailtieInitializers(ActiveSupportTrailtie, railtieApp);
    expect(Codec.defaultSerializer).toBe(defaultSerializer);
    await runLoadHooks("after_initialize", railtieApp);
    expect(Codec.defaultSerializer).toBe("message_pack");
  });

  it("loads message_pack after initialize for a serializer set in config/initializers", async () => {
    ActiveSupport.loadPath[MESSAGE_PACK] = seatingLoad;
    ActiveSupportTrailtie.config.set("activeSupport", {});
    const railtieApp = app();
    await runTrailtieInitializers(ActiveSupportTrailtie, railtieApp);
    ActiveSupportTrailtie.config.set("activeSupport", { messageSerializer: ":message_pack" });
    expect(ActiveSupport.MessagePack).toBeUndefined();
    await runLoadHooks("after_initialize", railtieApp);
    expect(ActiveSupport.MessagePack).toBeDefined();
  });

  it("passes a serializer object and a bare format name to Codec.default_serializer untouched", async () => {
    const serializer = { dump: JSON.stringify, load: JSON.parse };
    for (const messageSerializer of [serializer, "json"]) {
      resetLoadHooks();
      ActiveSupportTrailtie.config.set("activeSupport", { messageSerializer });
      ActionDispatchTrailtie.config.set("actionDispatch", {
        ...(savedActionDispatch as object),
        cookiesSerializer: serializer,
      });
      const railtieApp = app();
      await runTrailtieInitializers(ActiveSupportTrailtie, railtieApp);
      await runTrailtieInitializers(ActionDispatchTrailtie, railtieApp);
      await runLoadHooks("after_initialize", railtieApp);
      expect(Codec.defaultSerializer).toBe(messageSerializer);
    }
    expect(verboseAtLoad).toEqual([]);
  });
});
