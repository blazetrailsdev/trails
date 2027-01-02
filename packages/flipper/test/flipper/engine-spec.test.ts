import type { Middleware } from "@blazetrails/actionpack";
import { Base } from "@blazetrails/activerecord";
import { Dependencies, Logger, Notifications } from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import { CONTENT_TYPE, MockRequest, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { Session } from "@blazetrails/rack-test";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { rbObjDig } from "@blazetrails/ruby-compat/hash";
import { constSet, rbModAncestors } from "@blazetrails/ruby-compat/include";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { rbInspect, rbProcCall, TopLevel } from "@blazetrails/ruby-compat/object";
import { env as ENV, setEnv, stdout } from "@blazetrails/ruby-compat/process-adapter";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { stringToSym } from "@blazetrails/ruby-compat/symbol";
import { YAML } from "@blazetrails/ruby-compat/yaml";
import { Application, Trails } from "@blazetrails/trailties";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Adapter } from "../../lib/adapter.js";
import type { ActorLimit } from "../../lib/adapters/actor-limit.js";
import type { DualWrite } from "../../lib/adapters/dual-write.js";
import type { Strict } from "../../lib/adapters/strict.js";
import { DSL as CloudDSL } from "../../lib/cloud/dsl.js";
import { Telemetry } from "../../lib/cloud/telemetry.js";
import { Cloud } from "../../lib/cloud.js";
import { DSL } from "../../lib/dsl.js";
import "../../lib/engine.js";
import type { FlipperOptions } from "../../lib/engine.js";
import { Flipper as FlipperModule } from "../../lib/flipper.js";
import { ActiveRecord } from "../../lib/model/active-record.js";
import type { NamedCloudOptions, NamedConfiguration } from "../../lib/named-configuration.js";
import type { NamedProxy } from "../../lib/named-proxy.js";
import { TestHelp } from "../../lib/test-help.js";
import { silence } from "../support/spec-helpers.js";
import { stubRequest } from "../support/webmock.js";

const Flipper = FlipperModule as typeof FlipperModule & { crossApp: NamedProxy };

type Endpoint = (env: RackEnv) => Promise<RackResponse>;

const wrapped = <T extends Adapter>(adapter: Adapter) =>
  (adapter as Adapter & { adapter: T }).adapter;

function configStrict(
  config: () => FlipperOptions,
  subject: () => Promise<unknown>,
  initializer: (block: () => unknown) => void,
  adapter = () => wrapped<Strict>(Flipper.adapter),
): void {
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
      initializer(() => {
        config().strict = value;
      });
      await subject();
      expect(adapter()).toBeInstanceOf(Flipper.Adapters.Strict);
      expect(adapter().handler).toBe(value);
    });
  }

  it("can set strict=false in initializer", async () => {
    initializer(() => {
      config().strict = false;
    });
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
  let paths: [typeof Dependencies.autoloadPaths, typeof Dependencies.autoloadOncePaths];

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
    stubRequest("GET", /flippercloud\.io/, { body: "{}" });
    _application = null;
    savedEnv = { ...ENV };
    trailsEnv = Trails.env.toString();
    Trails.env = "development";
    Trails.application = null;
    paths = [Dependencies.autoloadPaths, Dependencies.autoloadOncePaths];
    Dependencies.autoloadPaths = [...paths[0]];
    Dependencies.autoloadOncePaths = [...paths[1]];
  });

  afterEach(() => {
    for (const key of Object.keys(ENV)) {
      if (key.startsWith("FLIPPER_")) setEnv(key, savedEnv[key] ?? null);
    }
    Trails.env = trailsEnv;
    Trails.application = null;
    [Dependencies.autoloadPaths, Dependencies.autoloadOncePaths] = paths;
  });

  const config = (): FlipperOptions => application().config.flipper;

  const subject = () => silence(() => application().initializeBang());

  const middlewareOf = (app: Application) => [
    ...(app.middleware as unknown as Iterable<Middleware>),
  ];

  const klassesOf = (app: Application) => middlewareOf(app).map((m) => m.klass);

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

  const webhookBody = () =>
    JSON.stringify({
      environment_id: 1,
      webhook_id: 1,
      delivery_id: SecureRandom.uuid(),
      action: "sync",
    });

  const post = async (path: string, body?: string, env?: Record<string, string>) =>
    await new Session(application().routes()).post(path, body, env);

  const SYNC =
    /https:\/\/www\.flippercloud\.io\/adapter\/features\?exclude_gate_names=true&_cb=\d+/;

  describe("cloudless", () => {
    configStrict(config, subject, initializer);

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
      initializer(() => {
        config().memoize = true;
      });
      expect(klassesOf(await subject())).toContain(Flipper.Middleware.Memoizer);
    });

    it("does not use Memoizer middleware if config.memoize = false", async () => {
      initializer(() => {
        config().memoize = false;
      });
      expect(klassesOf(await subject())).not.toContain(Flipper.Middleware.Memoizer);
    });

    it("passes config to memoizer", async () => {
      initializer(() => config().update({ envKey: "my_flipper", preload: ["stats", "search"] }));

      const app = await subject();
      expect(klassesOf(app)).toContain(Flipper.Middleware.Memoizer);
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
      const klasses: unknown[] = [Flipper.Middleware.SetupEnv, Flipper.Middleware.Memoizer];
      const middleware = middlewareOf(application()).filter(({ klass }) => klasses.includes(klass));
      const rackApp = middleware
        .reverse()
        .reduce<ReturnType<Middleware["build"]>>((app, entry) => entry.build(app), endpoint);
      return (env) => rbProcCall(rackApp, env) as Promise<RackResponse>;
    }

    it("memoizes and preloads the default and named instances during the same request", async () => {
      class AdapterClass extends Flipper.Adapters.Memory {
        getAllCalls = 0;

        override async getAll(kwargs?: Record<string, unknown>) {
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
        new Flipper.InvalidConfigurationValue("Flipper Rack environment keys must be unique"),
      );
    });

    it("boots test apps with named Cloud configured and no credentials", async () => {
      Trails.env = "test";
      configureCrossApp((named) => {
        named.cloud({ path: "_cross_app" });
      });

      await expect(subject()).resolves.not.toThrow();
      expect(Flipper.crossApp.instance).toBeInstanceOf(DSL);
      expect(await Flipper.crossApp.isEnabled("chat")).toBe(false);
    });

    describe("with named Cloud", () => {
      const webhookPathsMustBeUnique = new Flipper.InvalidConfigurationValue(
        "Flipper Cloud webhook paths must be unique",
      );
      let namedCloudOptions: NamedCloudOptions;

      async function postWebhook(path: string) {
        const requestBody = webhookBody();
        const timestamp = Time.now();
        const signature = new Cloud.MessageVerifier({ secret: "named-secret" }).generate(
          requestBody,
          timestamp,
        );
        return await post(path, requestBody, {
          HTTP_FLIPPER_CLOUD_SIGNATURE: new Cloud.MessageVerifier({
            secret: "header-secret",
          }).header(signature, timestamp),
        });
      }

      const stubNamedSync = () =>
        stubRequest("GET", SYNC, {
          with: { headers: { "flipper-cloud-token": "named-token" } },
          body: JSON.stringify({ features: {} }),
        });

      function setDefaultCloudEnv(): void {
        setEnv("FLIPPER_CLOUD_TOKEN", "default-token");
        setEnv("FLIPPER_CLOUD_SYNC_SECRET", "default-secret");
      }

      beforeEach(() => {
        namedCloudOptions = { path: "_cross_app" };
        setEnv("FLIPPER_CLOUD_CROSS_APP_TOKEN", "named-token");
        setEnv("FLIPPER_CLOUD_CROSS_APP_SYNC_SECRET", "named-secret");
        configureCrossApp((named) => {
          named.cloud(namedCloudOptions);
          named.register("cross_app_group", () => true);
        });
      });

      it("mounts a separate webhook using the named credentials and groups", async () => {
        await silence(() => application().initializeBang());
        const stub = stubNamedSync();

        const lastResponse = await postWebhook("/_cross_app");

        expect(lastResponse.status).toEqual(200);
        expect(JSON.parse(lastResponse.body)).toEqual({ groups: [{ name: "cross_app_group" }] });
        expect(stub).toHaveBeenCalledTimes(1);
        expect(Flipper.instance).toBeInstanceOf(DSL);
        expect(Flipper.crossApp.instance).toBeInstanceOf(CloudDSL);
      });

      describe("when nested under the default Cloud path", () => {
        beforeEach(() => {
          namedCloudOptions = { path: "_flipper/cross_app" };
          setDefaultCloudEnv();
        });

        it("routes the more specific named webhook first", async () => {
          await silence(() => application().initializeBang());
          const stub = stubNamedSync();

          const lastResponse = await postWebhook("/_flipper/cross_app");

          expect(lastResponse.status).toEqual(200);
          expect(stub).toHaveBeenCalledTimes(1);
        });
      });

      describe("when the path matches the default", () => {
        beforeEach(() => {
          namedCloudOptions = { path: "/_flipper/" };
        });

        it("normalizes paths before checking uniqueness", async () => {
          setDefaultCloudEnv();

          await expect(silence(() => application().initializeBang())).rejects.toThrow(
            webhookPathsMustBeUnique,
          );
        });
      });

      describe("when the path matches the default webhook alias", () => {
        beforeEach(() => {
          namedCloudOptions = { path: "_flipper/webhooks" };
        });

        it("rejects the effective endpoint collision", async () => {
          setDefaultCloudEnv();

          await expect(silence(() => application().initializeBang())).rejects.toThrow(
            webhookPathsMustBeUnique,
          );
        });
      });

      describe("with an empty sync secret", () => {
        beforeEach(() => {
          setEnv("FLIPPER_CLOUD_CROSS_APP_SYNC_SECRET", "");
        });

        it("does not mount a webhook", async () => {
          await silence(() => application().initializeBang());

          expect((await postWebhook("/_cross_app")).status).toEqual(404);
        });
      });

      describe("without the named token", () => {
        beforeEach(() => {
          setEnv("FLIPPER_CLOUD_CROSS_APP_TOKEN", null);
        });

        it("boots, mounts no named webhook and uses the named adapter", async () => {
          await expect(silence(() => application().initializeBang())).resolves.not.toThrow();

          expect((await postWebhook("/_cross_app")).status).toEqual(404);
          await expect(() => void Flipper.crossApp.instance).toOutput(/CROSS_APP_TOKEN/, "stderr");
          expect(Flipper.crossApp.instance).toBeInstanceOf(DSL);
        });
      });

      describe("with a false sync secret", () => {
        beforeEach(() => {
          namedCloudOptions = { path: "_cross_app", syncSecret: false };
        });

        it("does not mount a webhook", async () => {
          await silence(() => application().initializeBang());

          expect((await postWebhook("/_cross_app")).status).toEqual(404);
        });
      });
    });

    it("rejects effective webhook endpoint collisions between named instances", async () => {
      initializer(() =>
        Flipper.configure((flipperConfig) => {
          flipperConfig.named("people", (named) => {
            named.cloud({ token: "people-token", syncSecret: "people-secret", path: "_shared" });
          });
          flipperConfig.named("services", (named) => {
            named.cloud({
              token: "services-token",
              syncSecret: "services-secret",
              path: "_shared/webhooks",
            });
          });
        }),
      );

      await expect(silence(() => application().initializeBang())).rejects.toThrow(
        new Flipper.InvalidConfigurationValue("Flipper Cloud webhook paths must be unique"),
      );
    });

    it("loads named Cloud credentials from the matching Trails credential scope", async () => {
      const credentials = {
        flipper: {
          cross_app: {
            cloud_token: "credentials-token",
            cloud_sync_secret: "credentials-secret",
          },
        },
      };
      vi.spyOn(application(), "credentials").mockResolvedValue({
        dig: (...keys: [string, ...string[]]) => rbObjDig(credentials, ...keys),
      } as never);
      configureCrossApp((named) => {
        named.cloud();
      });

      await silence(() => application().initializeBang());
      const cloud = (Flipper.crossApp.instance as unknown as CloudDSL).cloudConfiguration;

      expect(cloud.token).toEqual("credentials-token");
      expect(cloud.syncSecret).toEqual("credentials-secret");
    });

    describe("test_help", () => {
      const require = vi.fn(() => ({ TestHelp }));

      beforeEach(() => {
        require.mockClear();
        vi.doMock("@blazetrails/flipper/test-help", require);
        return () => vi.doUnmock("@blazetrails/flipper/test-help");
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
        initializer(() => {
          config().testHelp = true;
        });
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
        initializer(() => {
          config().testHelp = false;
        });
        await subject();
        expect(require).not.toHaveBeenCalled();
      });
    });
  });

  describe("with cloud", () => {
    beforeEach(() => {
      setEnv("FLIPPER_CLOUD_TOKEN", "test-token");
    });

    configStrict(config, subject, initializer, () => {
      const dualWrite = wrapped<DualWrite & Adapter>(Flipper.adapter);
      return wrapped<Strict>(dualWrite.local);
    });

    it("initializes cloud configuration", async () => {
      await silence(() => application().initializeBang());

      const instance = Flipper.instance as unknown as CloudDSL;
      expect(instance).toBeInstanceOf(CloudDSL);
      expect(instance.instrumenter).toBeInstanceOf(Telemetry.Instrumenter);
      expect(
        (instance.instrumenter as InstanceType<typeof Telemetry.Instrumenter>).instrumenter,
      ).toBe(Notifications);
      expect(instance.cloudConfiguration.isMemoryReads()).toBe(true);
      expect(instance.isPreload()).toBe(false);
    });

    describe("with CLOUD_SYNC_SECRET", () => {
      beforeEach(() => {
        setEnv("FLIPPER_CLOUD_SYNC_SECRET", "test-secret");
      });

      it("configures webhook app and uses cache busting", async () => {
        await silence(() => application().initializeBang());

        const stub = stubRequest("GET", SYNC, {
          with: { headers: { "flipper-cloud-token": ENV["FLIPPER_CLOUD_TOKEN"]! } },
          body: JSON.stringify({ features: {} }),
        });

        const requestBody = webhookBody();
        const timestamp = Time.now();
        const signature = new Cloud.MessageVerifier({
          secret: ENV["FLIPPER_CLOUD_SYNC_SECRET"]!,
        }).generate(requestBody, timestamp);
        const lastResponse = await post("/_flipper", requestBody, {
          HTTP_FLIPPER_CLOUD_SIGNATURE: Cloud.MessageVerifier.header(signature, timestamp),
        });

        expect(lastResponse.status).toEqual(200);
        expect(stub).toHaveBeenCalledTimes(1);
      });
    });

    describe("without CLOUD_SYNC_SECRET", () => {
      it("does not configure webhook app", async () => {
        await silence(() => application().initializeBang());

        expect((await post("/_flipper")).status).toEqual(404);
      });
    });

    describe("with empty CLOUD_SYNC_SECRET", () => {
      beforeEach(() => {
        setEnv("FLIPPER_CLOUD_SYNC_SECRET", "");
      });

      it("does not configure webhook app", async () => {
        await silence(() => application().initializeBang());

        expect((await post("/_flipper")).status).toEqual(404);
      });
    });

    describe("without FLIPPER_CLOUD_TOKEN", () => {
      it("gracefully skips configuring webhook app", async () => {
        setEnv("FLIPPER_CLOUD_TOKEN", null);
        await silence(() => application().initializeBang());
        expect(Flipper.instance).toBeInstanceOf(DSL);

        expect((await post("/_flipper")).status).toEqual(404);
      });
    });
  });

  describe("with cloud secrets in Trails.credentials", () => {
    beforeEach(async () => {
      const dir = Dir.mktmpdir();
      const masterKey = ENV["TRAILS_MASTER_KEY"] ?? null;
      setEnv("TRAILS_MASTER_KEY", "a".repeat(32));

      const { credentials } = application().config;
      credentials.contentPath = new Pathname(dir).join("credentials.yml.enc");
      const encrypted = await application().encrypted(credentials.contentPath, {
        keyPath: credentials.keyPath,
      });
      await encrypted.write(
        YAML.dump({
          flipper: {
            cloud_token: "credentials-token",
            cloud_sync_secret: "credentials-secret",
          },
        }),
      );

      return async () => {
        setEnv("TRAILS_MASTER_KEY", masterKey);
        await FileUtils.rmRfAsync(dir);
      };
    });

    it("enables cloud", async () => {
      await silence(() => application().initializeBang());
      expect(ENV["FLIPPER_CLOUD_TOKEN"]).toEqual("credentials-token");
      expect(ENV["FLIPPER_CLOUD_SYNC_SECRET"]).toEqual("credentials-secret");
      expect(Flipper.instance).toBeInstanceOf(CloudDSL);
    });
  });

  it("includes model methods", async () => {
    await subject();
    expect(rbModAncestors(Base)).toContain(ActiveRecord);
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
      initializer(() => {
        config().actorLimit = 99;
      });
      expect((await adapter()).limit).toEqual(99);
    });

    it("can be disabled from an initializer", async () => {
      initializer(() => {
        config().actorLimit = false;
      });
      expect(await adapter()).not.toBeInstanceOf(Flipper.Adapters.ActorLimit);
    });
  });
});
