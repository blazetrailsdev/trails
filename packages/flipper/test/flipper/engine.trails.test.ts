import { Dependencies, Logger, Notifications } from "@blazetrails/activesupport";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { Base } from "@blazetrails/activerecord";
import { Time } from "@blazetrails/date";
import { Session } from "@blazetrails/rack-test";
import { env, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { Application, Trails } from "@blazetrails/trailties";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Memoizable } from "../../lib/adapters/memoizable.js";
import { Cloud } from "../../lib/cloud.js";
import { Engine } from "../../lib/engine.js";
import { Flipper } from "../../lib/flipper.js";
import { ActiveRecord } from "../../lib/model/active-record.js";
import { TestHelp } from "../../lib/test-help.js";
import "../spec-helper.js";
import { stubRequest } from "../support/webmock.js";

const { ActorLimit, Strict } = Flipper.Adapters;

describe("Flipper::Engine", () => {
  let saved: Record<string, string | undefined>;
  let trailsEnv: string;
  let paths: [typeof Dependencies.autoloadPaths, typeof Dependencies.autoloadOncePaths];

  beforeEach(() => {
    saved = { ...env };
    trailsEnv = Trails.env.toString();
    Trails.env = "production";
    Trails.application = null;
    paths = [[...Dependencies.autoloadPaths], [...Dependencies.autoloadOncePaths]];
  });

  afterEach(() => {
    for (const key of Object.keys(env)) {
      if (key.startsWith("FLIPPER_") && !(key in saved)) setEnv(key, null);
    }
    Trails.env = trailsEnv;
    Trails.application = null;
    [Dependencies.autoloadPaths, Dependencies.autoloadOncePaths] = paths;
  });

  function newApplication(initializer?: (app: Application) => unknown): Application {
    class App extends Application {}
    Application.register(App, import.meta.dirname);
    const app = App.instance();
    app.config.eagerLoad = false;
    app.config.logger = new Logger(null);
    app.config.secretKeyBase = "secret";
    if (initializer) App.initializer("spec", { before: "load_config_initializers" }, initializer);
    return app;
  }

  const settings = (app: Application) => app.config.flipper.toH();

  const middlewareOf = (app: Application, klass: unknown) =>
    (
      app.middleware as unknown as { middlewares: { klass: unknown; args: unknown[] }[] }
    ).middlewares.filter((middleware) => middleware.klass === klass);

  it("reads its settings from the environment variables, and sets the defaults", async () => {
    expect(settings(newApplication())).toEqual({
      envKey: "flipper",
      memoize: true,
      preload: true,
      instrumenter: Notifications,
      log: true,
      cloudPath: "_flipper",
      strict: false,
      actorLimit: 100,
      testHelp: false,
    });

    setEnv("FLIPPER_ENV_KEY", "flopper");
    setEnv("FLIPPER_MEMOIZE", "false");
    setEnv("FLIPPER_PRELOAD", "FALSE");
    setEnv("FLIPPER_LOG", "no");
    setEnv("FLIPPER_STRICT", "warn");
    setEnv("FLIPPER_ACTOR_LIMIT", "5");
    setEnv("FLIPPER_TEST_HELP", "true");
    setEnv("FLIPPER_INSTRUMENTER", "Flipper::Instrumenters::Noop");
    expect(settings(newApplication())).toEqual({
      envKey: "flopper",
      memoize: false,
      preload: false,
      instrumenter: Flipper.Instrumenters.Noop,
      log: false,
      cloudPath: "_flipper",
      strict: "warn",
      actorLimit: 5,
      testHelp: true,
    });
  });

  it.each([
    ["true", "raise"],
    ["false", false],
    ["noop", "noop"],
  ])("reads FLIPPER_STRICT=%s as %s", (value, expected) => {
    setEnv("FLIPPER_STRICT", value);
    expect(Engine.defaultStrictValue()).toBe(expected);
  });

  it("is strict only in development by default", () => {
    expect(Engine.defaultStrictValue()).toBe(false);
    Trails.env = "development";
    expect(Engine.defaultStrictValue()).toBe("warn");
    Trails.env = "test";
    expect(Engine.defaultStrictValue()).toBe(false);
  });

  it("wraps the adapter, memoizes requests and names each instance's middleware", async () => {
    const app = newApplication(() => {
      app.config.flipper.strict = "raise";
      app.config.flipper.actorLimit = 7;
      Flipper.configure((config) => {
        config.named("cross_app", (named) => {
          named.preload = ["chat"];
        });
      });
    });
    await app.initializeBang();

    expect(Flipper.instance.instrumenter).toBe(Notifications);
    const strict = (Flipper.adapter as Memoizable).adapter as InstanceType<typeof Strict>;
    expect(strict).toBeInstanceOf(Strict);
    expect(strict.handler).toBe("raise");
    const limit = strict.adapter as InstanceType<typeof ActorLimit>;
    expect(limit).toBeInstanceOf(ActorLimit);
    expect(limit.limit).toBe(7);

    const memoizers = middlewareOf(app, Flipper.Middleware.Memoizer);
    expect(memoizers.map((middleware) => middleware.args)).toEqual([
      [{ envKey: "flipper", preload: true, if: null }],
      [{ envKey: "flipper_cross_app", preload: ["chat"], if: null }],
    ]);
    const [setup] = middlewareOf(app, Flipper.Middleware.SetupEnv);
    expect(setup.args[0]).toBe(Flipper.named("cross_app"));
    expect(Flipper.named("cross_app").adapterStack()).toContain("actor_limit");
  });

  it("rejects two instances with one Rack key", async () => {
    const app = newApplication(() => {
      Flipper.configuration.named("cross_app", (named) => {
        named.envKey = "flipper";
      });
    });
    await expect(app.initializeBang()).rejects.toThrow(
      new Flipper.InvalidConfigurationValue("Flipper Rack environment keys must be unique"),
    );
  });

  it("rejects two instances with one webhook path", async () => {
    const app = newApplication(() => {
      for (const [name, path] of [
        ["people", "/_shared/"],
        ["services", "_shared/webhooks"],
      ]) {
        Flipper.configuration
          .named(name)
          .cloud({ token: `${name}-token`, syncSecret: "secret", path });
      }
    });
    await expect(app.initializeBang()).rejects.toThrow(
      new Flipper.InvalidConfigurationValue("Flipper Cloud webhook paths must be unique"),
    );
  });

  describe("with Cloud", () => {
    beforeEach(() => {
      stubRequest("GET", /flippercloud\.io/, { body: '{"features": []}' });
    });

    const webhook = async (app: Application, path: string, secret: string) => {
      const timestamp = Time.now();
      const verifier = new Cloud.MessageVerifier({ secret });
      const header = verifier.header(verifier.generate("{}", timestamp), timestamp);
      const session = new Session(app.routes());
      const { status } = await session.post(path, "{}", { HTTP_FLIPPER_CLOUD_SIGNATURE: header });
      return status;
    };

    it.each([
      ["a token and a sync secret", "token", "secret", 200],
      ["a token", "token", null, 404],
      ["a token and an empty sync secret", "token", "", 404],
      ["a sync secret", null, "secret", 404],
    ])("with %s, answers a signed webhook: %s %s %i", async (_, token, secret, status) => {
      setEnv("FLIPPER_CLOUD_TOKEN", token);
      setEnv("FLIPPER_CLOUD_SYNC_SECRET", secret);
      const app = newApplication();
      await app.initializeBang();
      expect(Flipper.instance instanceof Cloud.DSL).toBe(token != null);
      expect(await webhook(app, "/_flipper", "secret")).toBe(status);
    });

    it("mounts a named instance's webhook, the longest path first", async () => {
      const app = newApplication(() => {
        Flipper.configure((config) => {
          for (const [name, path] of [
            ["cross_app", "_cloud"],
            ["people", "_cloud/people"],
          ]) {
            config.named(name, (named) => named.cloud({ token: name, syncSecret: name, path }));
          }
        });
      });
      await app.initializeBang();
      expect(await webhook(app, "/_cloud", "cross_app")).toBe(200);
      expect(await webhook(app, "/_cloud/people", "people")).toBe(200);
      expect(await webhook(app, "/_cloud/people", "cross_app")).toBe(400);
    });
  });

  it("gives Active Record models flipperId and flipperProperties", async () => {
    await newApplication().initializeBang();
    expect(Base.prototype.flipperId).toBe(ActiveRecord.flipperId);
    expect(Base.prototype.flipperProperties).toBe(ActiveRecord.flipperProperties);
  });

  it("gives each named instance a test adapter when testHelp is on", async () => {
    const real = new Flipper.Adapters.Memory();
    const app = newApplication(() => {
      app.config.flipper.testHelp = true;
      Flipper.configuration.named("cross_app").adapter(() => real);
    });
    await app.initializeBang();

    await Flipper.named("cross_app").enable("chat");
    expect([...(await real.features())]).toEqual([]);
    await TestHelp.flipperReset();
    expect(await Flipper.named("cross_app").isEnabled("chat")).toBe(false);
  });
});

it("resets the features before each ActiveSupport::TestCase test", async () => {
  TestHelp.flipperConfigure();
  const seen: boolean[] = [];
  class FlagTest extends TestCase {
    async testOne(): Promise<void> {
      seen.push(await Flipper.isEnabled("search"));
      await Flipper.enable("search");
      seen.push(await Flipper.isEnabled("search"));
    }
  }
  for (let i = 0; i < 2; i++) {
    const test = new FlagTest("testOne");
    await test.beforeSetup();
    await test.testOne();
  }
  expect(seen).toEqual([false, true, false, true]);
});

it("resets when the features cannot be read", async () => {
  class Rejecting extends Flipper.Adapters.Memory {
    override async features(): Promise<never> {
      throw new TypeError("fetch failed");
    }
  }
  Flipper.instance = Flipper.new(new Rejecting());
  await TestHelp.flipperReset();
  expect(Flipper.instance.adapter).not.toBeInstanceOf(Rejecting);
});
