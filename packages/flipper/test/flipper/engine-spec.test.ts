import type { Middleware } from "@blazetrails/actionpack";
import { Dependencies, Logger, Notifications } from "@blazetrails/activesupport";
import { CONTENT_TYPE, MockRequest, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { constSet } from "@blazetrails/ruby-compat/include";
import { rbInspect, rbProcCall, TopLevel } from "@blazetrails/ruby-compat/object";
import { env as ENV, setEnv, stdout } from "@blazetrails/ruby-compat/process-adapter";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { stringToSym } from "@blazetrails/ruby-compat/symbol";
import { Application, Trails } from "@blazetrails/trailties";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Adapter, GatesHash } from "../../lib/adapter.js";
import type { ActorLimit } from "../../lib/adapters/actor-limit.js";
import type { Strict } from "../../lib/adapters/strict.js";
import "../../lib/engine.js";
import type { FlipperOptions } from "../../lib/engine.js";
import { Flipper as FlipperModule } from "../../lib/flipper.js";
import type { NamedConfiguration } from "../../lib/named-configuration.js";
import type { NamedProxy } from "../../lib/named-proxy.js";
import { TestHelp } from "../../lib/test-help.js";
import { silence } from "../support/spec-helpers.js";

const Flipper = FlipperModule as typeof FlipperModule & { crossApp: NamedProxy };

type Endpoint = (env: RackEnv) => Promise<RackResponse>;

const wrapped = <T extends Adapter>(adapter: Adapter) =>
  (adapter as Adapter & { adapter: T }).adapter;

interface EngineContext {
  config: () => FlipperOptions;
  subject: () => Promise<Application>;
  initializer: (block: () => unknown) => void;
}

function configStrict({ config, subject, initializer }: EngineContext): void {
  const adapter = () => wrapped<Strict>(Flipper.adapter);

  it("can set strict=true from ENV", async () => {
    setEnv("FLIPPER_STRICT", "true");
    await subject();
    expect(config().strict).toEqual("raise");
    expect(adapter()).toBeInstanceOf(Flipper.Adapters.Strict);
  });

  it("can set strict=warn from ENV", async () => {
    setEnv("FLIPPER_STRICT", "warn");
    await subject();
    expect(config().strict).toEqual("warn");
    expect(adapter()).toBeInstanceOf(Flipper.Adapters.Strict);
    expect(adapter().handler).toBe("warn");
  });

  it("can set strict=false from ENV", async () => {
    setEnv("FLIPPER_STRICT", "false");
    await subject();
    expect(config().strict).toEqual(false);
    expect(adapter()).not.toBeInstanceOf(Flipper.Adapters.Strict);
  });

  for (const value of [true, "raise", "warn"]) {
    it(`can set strict=${value === true ? value : rbInspect(stringToSym(value as string))} in initializer`, async () => {
      initializer(() => config().update({ strict: value }));
      await subject();
      expect(adapter()).toBeInstanceOf(Flipper.Adapters.Strict);
      expect(adapter().handler).toBe(value);
    });
  }

  it("can set strict=false in initializer", async () => {
    initializer(() => config().update({ strict: false }));
    await subject();
    expect(config().strict).toEqual(false);
    expect(adapter()).not.toBeInstanceOf(Flipper.Adapters.Strict);
  });

  it("defaults to strict=:warn in TRAILS_ENV=development", async () => {
    Trails.env = "development";
    await subject();
    expect(config().strict).toEqual("warn");
    expect(adapter()).toBeInstanceOf(Flipper.Adapters.Strict);
  });

  for (const env of ["production", "test"]) {
    it(`defaults to strict=warn in TRAILS_ENV=${env}`, async () => {
      Trails.env = env;
      expect(Trails.env.toString()).toEqual(env);
      await subject();
      expect(config().strict).toEqual(false);
      expect(adapter()).not.toBeInstanceOf(Flipper.Adapters.Strict);
    });
  }

  it("defaults to strict=warn in TRAILS_ENV=development", async () => {
    Trails.env = "development";
    expect(Trails.env.toString()).toEqual("development");
    await subject();
    expect(config().strict).toEqual("warn");
    expect(adapter()).toBeInstanceOf(Flipper.Adapters.Strict);
    expect(adapter().handler).toBe("warn");
  });
}

describe("Flipper::Engine", () => {
  let _application: Application | null;
  let trailsEnv: string;
  let savedEnv: Record<string, string | undefined>;
  let autoloadPaths: typeof Dependencies.autoloadPaths;
  let autoloadOncePaths: typeof Dependencies.autoloadOncePaths;

  function application(): Application {
    if (_application) return _application;
    class App extends Application {}
    Application.register(App, import.meta.dirname);
    _application = App.instance();
    _application.config.loadDefaults(`${Trails.RAILS_VERSION.MAJOR}.${Trails.RAILS_VERSION.MINOR}`);
    _application.config.eagerLoad = false;
    _application.config.logger = new Logger(stdout);
    _application.config.secretKeyBase = "secret";
    return _application;
  }

  beforeEach(() => {
    _application = null;
    savedEnv = { ...ENV };
    trailsEnv = Trails.env.toString();
    Trails.env = "development";
    Trails.application = null;
    autoloadPaths = Dependencies.autoloadPaths;
    autoloadOncePaths = Dependencies.autoloadOncePaths;
    Dependencies.autoloadPaths = [...autoloadPaths];
    Dependencies.autoloadOncePaths = [...autoloadOncePaths];
  });

  afterEach(() => {
    for (const key of Object.keys(ENV)) {
      if (key.startsWith("FLIPPER_")) setEnv(key, savedEnv[key] ?? null);
    }
    Trails.env = trailsEnv;
    Trails.application = null;
    Dependencies.autoloadPaths = autoloadPaths;
    Dependencies.autoloadOncePaths = autoloadOncePaths;
  });

  const config = (): FlipperOptions => application().config.flipper;

  const subject = () => silence(() => application().initializeBang());

  const middlewareOf = (app: Application) => [
    ...(app.middleware as unknown as Iterable<Middleware>),
  ];

  const crossAppEntry = (middleware: Middleware[], klass: unknown) =>
    middleware.find(
      (entry) =>
        entry.klass === klass &&
        (entry.args.at(-1) as { envKey: string }).envKey === "flipper_cross_app",
    );

  function initializer(block: () => unknown): void {
    application().initializer("spec", { before: "load_config_initializers" }, () => void block());
  }

  const configureCrossApp = (block: (named: NamedConfiguration) => void = () => {}) =>
    initializer(() =>
      Flipper.configure((flipperConfig) => flipperConfig.named("cross_app", block)),
    );

  describe("cloudless", () => {
    configStrict({ config, subject, initializer });

    it("can set env_key from ENV", async () => {
      setEnv("FLIPPER_ENV_KEY", "flopper");
      await subject();
      expect(config().envKey).toEqual("flopper");
    });

    it("can set memoize from ENV", async () => {
      setEnv("FLIPPER_MEMOIZE", "false");
      await subject();
      expect(config().memoize).toEqual(false);
    });

    it("can set preload from ENV", async () => {
      setEnv("FLIPPER_PRELOAD", "false");
      await subject();
      expect(config().preload).toEqual(false);
    });

    it("can set instrumenter from ENV", async () => {
      class Instrumenter {}
      const topLevel = TopLevel as Record<string, unknown>;
      constSet(topLevel, "My", { Cool: { Instrumenter } });
      try {
        setEnv("FLIPPER_INSTRUMENTER", "My::Cool::Instrumenter");
        await subject();
        expect(config().instrumenter).toEqual(Instrumenter);
      } finally {
        delete topLevel["My"];
      }
    });

    it("can set log from ENV", async () => {
      setEnv("FLIPPER_LOG", "false");
      await subject();
      expect(config().log).toEqual(false);
    });

    it("sets defaults", async () => {
      await subject();
      expect(config().envKey).toEqual("flipper");
      expect(config().memoize).toBe(true);
      expect(config().preload).toBe(true);
    });

    it("configures instrumentor on default instance", async () => {
      await subject();
      expect(Flipper.instance.instrumenter).toEqual(Notifications);
    });

    it("uses Memoizer middleware if config.memoize = true", async () => {
      initializer(() => config().update({ memoize: true }));
      expect(middlewareOf(await subject()).map((m) => m.klass)).toContain(
        Flipper.Middleware.Memoizer,
      );
    });

    it("does not use Memoizer middleware if config.memoize = false", async () => {
      initializer(() => config().update({ memoize: false }));
      expect(middlewareOf(await subject()).map((m) => m.klass)).not.toContain(
        Flipper.Middleware.Memoizer,
      );
    });

    it("passes config to memoizer", async () => {
      initializer(() => {
        config().update({ envKey: "my_flipper", preload: ["stats", "search"] });
      });

      const app = await subject();
      expect(middlewareOf(app).map((m) => m.klass)).toContain(Flipper.Middleware.Memoizer);
      const middleware = middlewareOf(app).find((m) => m.klass === Flipper.Middleware.Memoizer)!;
      expect(middleware.args[0]).toEqual({
        envKey: config().envKey,
        preload: config().preload,
        if: null,
      });
    });

    it("configures independent middleware and inherited defaults for a named instance", async () => {
      configureCrossApp((named) => {
        named.preload = ["chat"];
      });

      const middleware = middlewareOf(await subject());
      const named = Flipper.configuration.namedConfiguration("cross_app")!;
      const setup = crossAppEntry(middleware, Flipper.Middleware.SetupEnv)!;
      const memoizer = crossAppEntry(middleware, Flipper.Middleware.Memoizer)!;

      expect(named.instrumenter).toBe(Notifications);
      expect(named.memoize).toBe(true);
      expect(named.preload).toEqual(["chat"]);
      expect(named.actorLimit).toEqual(100);
      expect(setup.args[0]).toBe(Flipper.crossApp);
      expect(memoizer.args[0]).toEqual({
        envKey: "flipper_cross_app",
        preload: ["chat"],
        if: null,
      });
      expect(Flipper.crossApp.instance.instrumenter).toBe(Notifications);
      expect(Flipper.crossApp.adapterStack()).toContain("actor_limit");
    });

    it("does not preload a named instance unless it opts in", async () => {
      initializer(() => {
        config().preload = true;
        Flipper.configure((flipperConfig) => {
          flipperConfig.named("cross_app");
        });
      });

      const memoizer = crossAppEntry(middlewareOf(await subject()), Flipper.Middleware.Memoizer)!;

      expect(Flipper.configuration.namedConfiguration("cross_app")!.preload).toBe(false);
      expect((memoizer.args[0] as { preload: unknown }).preload).toBe(false);
    });

    function buildRackApp(endpoint: Endpoint): Endpoint {
      const middleware = middlewareOf(application()).filter((entry) =>
        ([Flipper.Middleware.SetupEnv, Flipper.Middleware.Memoizer] as unknown[]).includes(
          entry.klass,
        ),
      );
      const rackApp = middleware
        .reverse()
        .reduce<ReturnType<Middleware["build"]>>((app, entry) => entry.build(app), endpoint);
      return (env) => rbProcCall(rackApp, env) as Promise<RackResponse>;
    }

    it("memoizes and preloads the default and named instances during the same request", async () => {
      class AdapterClass extends Flipper.Adapters.Memory {
        getAllCalls = 0;

        override async getAll(
          kwargs?: Record<string, unknown>,
        ): Promise<Record<string, GatesHash>> {
          this.getAllCalls += 1;
          return await super.getAll(kwargs);
        }
      }
      const regularAdapter = new AdapterClass();
      const crossAppAdapter = new AdapterClass();

      initializer(() => {
        config().preload = true;
        Flipper.configure((flipperConfig) => {
          flipperConfig.adapter(() => regularAdapter);
          flipperConfig.named("cross_app", (named) => {
            named.adapter(() => crossAppAdapter);
            named.preload = true;
          });
        });
      });

      await silence(() => application().initializeBang());
      const rackApp = buildRackApp(async (env) => {
        const body = JSON.stringify({
          regular: Flipper.isMemoizing(),
          cross_app: Flipper.crossApp.isMemoizing(),
          named_env: env["flipper_cross_app"] === Flipper.crossApp,
        });
        return [200, { [CONTENT_TYPE]: "application/json" }, [body]];
      });
      const response = await new MockRequest(rackApp).get("/memoization");

      expect(response.status).toEqual(200);
      expect(JSON.parse(response.body)).toEqual({
        regular: true,
        cross_app: true,
        named_env: true,
      });
      expect(regularAdapter.getAllCalls).toEqual(1);
      expect(crossAppAdapter.getAllCalls).toEqual(1);
      expect(Flipper.isMemoizing()).toBe(false);
      expect(Flipper.crossApp.isMemoizing()).toBe(false);
    });

    it("stops memoizing default and named instances when a request raises", async () => {
      configureCrossApp();

      await silence(() => application().initializeBang());
      const rackApp = buildRackApp(async () => {
        throw new RuntimeError("request failed");
      });

      await expect(new MockRequest(rackApp).get("/memoization")).rejects.toThrow("request failed");
      expect(Flipper.isMemoizing()).toBe(false);
      expect(Flipper.crossApp.isMemoizing()).toBe(false);
    });

    it("allows a named instance to opt out of inherited memoization", async () => {
      configureCrossApp((named) => {
        named.memoize = false;
      });

      const middleware = middlewareOf(await subject());

      expect(crossAppEntry(middleware, Flipper.Middleware.SetupEnv) == null).toBe(true);
    });

    it("does not construct a named adapter while Trails boots", async () => {
      let constructions = 0;
      configureCrossApp((named) => {
        named.adapter(() => {
          constructions += 1;
          return new Flipper.Adapters.Memory();
        });
      });

      await subject();

      expect(constructions).toEqual(0);
      void Flipper.crossApp.instance;
      expect(constructions).toEqual(1);
    });

    it("rejects duplicate Rack environment keys", async () => {
      configureCrossApp((named) => {
        named.envKey = "flipper";
      });

      await expect(subject()).rejects.toThrow(
        expect.objectContaining({
          constructor: Flipper.InvalidConfigurationValue,
          message: expect.stringMatching(/environment keys must be unique/),
        }),
      );
    });

    describe("test_help", () => {
      const require = vi.fn(() => ({ TestHelp }));

      beforeEach(() => {
        require.mockClear();
        vi.doMock("@blazetrails/flipper/test-help", require);
      });

      afterEach(() => {
        vi.doUnmock("@blazetrails/flipper/test-help");
      });

      it("is loaded if TRAILS_ENV=test", async () => {
        Trails.env = "test";
        await subject();
        expect(require).toHaveBeenCalled();
        expect(config().testHelp).toEqual(true);
      });

      it("is loaded if FLIPPER_TEST_HELP=true", async () => {
        setEnv("FLIPPER_TEST_HELP", "true");
        await subject();
        expect(require).toHaveBeenCalled();
        expect(config().testHelp).toEqual(true);
      });

      it("is loaded if config.flipper.test_help = true", async () => {
        initializer(() => config().update({ testHelp: true }));
        await subject();
        expect(require).toHaveBeenCalled();
      });

      it("is not loaded if FLIPPER_TEST_HELP=false", async () => {
        setEnv("FLIPPER_TEST_HELP", "false");
        await subject();
        expect(require).not.toHaveBeenCalled();
      });

      it("is not loaded if config.flipper.test_help = false", async () => {
        Trails.env = "true";
        initializer(() => config().update({ testHelp: false }));
        await subject();
        expect(require).not.toHaveBeenCalled();
      });
    });
  });

  describe("config.actor_limit", () => {
    async function adapter(): Promise<ActorLimit> {
      await silence(() => application().initializeBang());
      return wrapped<ActorLimit>(wrapped<Adapter>(Flipper.adapter));
    }

    it("defaults to 100", async () => {
      const actorLimit = await adapter();
      expect(actorLimit).toBeInstanceOf(Flipper.Adapters.ActorLimit);
      expect(actorLimit.limit).toEqual(100);
    });

    it("can be set from FLIPPER_ACTOR_LIMIT env", async () => {
      setEnv("FLIPPER_ACTOR_LIMIT", "500");
      expect((await adapter()).limit).toEqual(500);
    });

    it("can be set from an initializer", async () => {
      initializer(() => config().update({ actorLimit: 99 }));
      expect((await adapter()).limit).toEqual(99);
    });

    it("can be disabled from an initializer", async () => {
      initializer(() => config().update({ actorLimit: false }));
      expect(await adapter()).not.toBeInstanceOf(Flipper.Adapters.ActorLimit);
    });
  });
});
