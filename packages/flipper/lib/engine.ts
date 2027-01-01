import "./constants.engine.generated.js";
import { constantize, Notifications, onLoad, OrderedOptions } from "@blazetrails/activesupport";
import { Gem } from "@blazetrails/ruby-compat/gem";
import { include } from "@blazetrails/ruby-compat/include";
import { File } from "@blazetrails/ruby-compat/file";
import { toI } from "@blazetrails/ruby-compat/numeric";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { env as ENV, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { Trails, type Application } from "@blazetrails/trailties";
import { Engine as TrailsEngine } from "@blazetrails/trailties/engine";
import { InvalidConfigurationValue } from "./errors.js";
import type { Instrumenter } from "./feature.js";
import { Flipper } from "./flipper.js";
import type { MemoizerOptions } from "./middleware/memoizer.js";
import { ActiveRecord } from "./model/active-record.js";
import type { MemoizeOption, PreloadOption } from "./named-configuration.js";

const __FILE__ = decodeURIComponent(new URL(import.meta.url).pathname);

export interface FlipperOptions extends OrderedOptions {
  envKey: string;
  memoize: MemoizeOption;
  preload: PreloadOption;
  instrumenter: Instrumenter;
  log: boolean;
  cloudPath: string;
  strict: boolean | string;
  actorLimit: number | false | null;
  testHelp: boolean;
}

declare module "@blazetrails/trailties/trailtie/configuration" {
  interface Configuration {
    flipper: FlipperOptions;
  }
}

declare module "@blazetrails/ruby-compat/object" {
  interface TrailsConfiguration {
    flipper: FlipperOptions;
  }
}

declare module "@blazetrails/activerecord/base.js" {
  interface Base {
    flipperId(): string;
    flipperProperties(): Record<string, unknown>;
  }
}

export class Engine extends TrailsEngine {
  static defaultStrictValue(): string | boolean {
    const value = ENV["FLIPPER_STRICT"];
    if (value !== undefined && ["warn", "raise", "noop"].includes(value)) {
      return value;
    } else if (value !== undefined) {
      return Flipper.Typecast.toBoolean(value) ? "raise" : false;
    } else if (Trails.env.isProduction()) {
      return false;
    } else {
      return Trails.env.isDevelopment() && "warn";
    }
  }

  static {
    TrailsEngine.register(this, import.meta.url);

    this.config
      .paths()
      .set("config/routes.ts", [
        File.join(File.dirname(__FILE__), "cloud", `routes${File.extname(__FILE__)}`),
      ]);

    this.config.beforeConfiguration(() => {
      this.config.set(
        "flipper",
        new OrderedOptions().update({
          envKey: ENV["FLIPPER_ENV_KEY"] ?? "flipper",
          memoize: (ENV["FLIPPER_MEMOIZE"] ?? "true").toLowerCase() === "true",
          preload: (ENV["FLIPPER_PRELOAD"] ?? "true").toLowerCase() === "true",
          instrumenter: constantize(ENV["FLIPPER_INSTRUMENTER"] ?? "ActiveSupport::Notifications"),
          log: (ENV["FLIPPER_LOG"] ?? "true").toLowerCase() === "true",
          cloudPath: "_flipper",
          strict: this.defaultStrictValue(),
          actorLimit: ENV["FLIPPER_ACTOR_LIMIT"] != null ? toI(ENV["FLIPPER_ACTOR_LIMIT"]) : 100,
          testHelp: Flipper.Typecast.toBoolean(ENV["FLIPPER_TEST_HELP"] ?? Trails.env.isTest()),
        }),
      );
    });

    this.initializer("flipper.properties", () => {
      onLoad("active_record", function (this: object) {
        include(this, ActiveRecord);
      });
    });

    this.initializer(
      "flipper.default",
      { before: "load_config_initializers" },
      async function (this: Engine, app: Application) {
        const credentials = await app.credentials();
        if (ENV["FLIPPER_CLOUD_TOKEN"] == null) {
          setEnv("FLIPPER_CLOUD_TOKEN", credentials.dig("flipper", "cloud_token") as string | null);
        }
        if (ENV["FLIPPER_CLOUD_SYNC_SECRET"] == null) {
          setEnv(
            "FLIPPER_CLOUD_SYNC_SECRET",
            credentials.dig("flipper", "cloud_sync_secret") as string | null,
          );
        }

        if (this.isCloud()) {
          const { Cloud } = await import("./cloud.js");
          Cloud.setDefault(() => ({ instrumenter: app.config.flipper.instrumenter }));
        } else {
          Flipper.configure((config) => {
            config.default(() =>
              Flipper.new(config.adapter(), { instrumenter: app.config.flipper.instrumenter }),
            );
          });
        }
      },
    );

    this.initializer(
      "flipper.log",
      { after: "load_config_initializers" },
      async (app: Application) => {
        const flipper = app.config.flipper;

        if (flipper.log && flipper.instrumenter === Notifications) {
          await import("./instrumentation/log-subscriber.js");
        }
      },
    );

    this.initializer(
      "flipper.adapters",
      { after: "load_config_initializers" },
      async (app: Application) => {
        const flipper = app.config.flipper;

        Flipper.configure((config) => {
          if (flipper.strict) config.use(Flipper.Adapters.Strict, flipper.strict);
          if (flipper.actorLimit != null && flipper.actorLimit !== false) {
            config.use(Flipper.Adapters.ActorLimit, flipper.actorLimit);
          }
        });

        if (flipper.testHelp) {
          const { TestHelp } = await import("@blazetrails/flipper/test-help");
          TestHelp.flipperConfigureNamedInstances();
        }

        for (const named of Flipper.namedConfigurations()) {
          named.inheritTrailsConfiguration(flipper);
          if (named.isCloud() && !flipper.testHelp) {
            await import("./cloud.js");
            const credentials = await app.credentials();
            named.resolveCloudCredentials({
              token: credentials.dig("flipper", named.name, "cloud_token") as string | null,
              syncSecret: credentials.dig("flipper", named.name, "cloud_sync_secret") as
                string | false | null,
            });
          }
          if (named.strict) named.use(Flipper.Adapters.Strict, named.strict);
          if (named.actorLimit != null && named.actorLimit !== false) {
            named.use(Flipper.Adapters.ActorLimit, named.actorLimit);
          }
        }
      },
    );

    this.initializer(
      "flipper.memoizer",
      { after: "load_config_initializers" },
      (app: Application) => {
        const flipper = app.config.flipper;

        if (flipper.memoize) {
          app.middleware.use(Flipper.Middleware.Memoizer, {
            envKey: flipper.envKey,
            preload: flipper.preload,
            if: rbObjRespondTo(flipper.memoize, "call") ? flipper.memoize : null,
          } as MemoizerOptions);
        }

        const namedConfigurations = Flipper.namedConfigurations();
        const envKeys = [flipper.envKey, ...namedConfigurations.map((named) => named.envKey)];
        if (new Set(envKeys).size !== envKeys.length) {
          throw new InvalidConfigurationValue("Flipper Rack environment keys must be unique");
        }

        for (const named of namedConfigurations) {
          if (!named.memoize) continue;

          app.middleware.use(Flipper.Middleware.SetupEnv, Flipper.named(named.name), {
            envKey: named.envKey,
          });
          app.middleware.use(Flipper.Middleware.Memoizer, {
            envKey: named.envKey,
            preload: named.preload,
            if: rbObjRespondTo(named.memoize, "call") ? named.memoize : null,
          } as MemoizerOptions);
        }
      },
    );

    this.initializer(
      "flipper.named_cloud_paths",
      { after: "load_config_initializers" },
      function (this: Engine, app: Application) {
        if (app.config.flipper.testHelp) return;

        const namedPaths = Flipper.namedConfigurations()
          .map((named) => named.cloudWebhookPath())
          .filter((path) => path != null);
        const defaultPaths =
          this.isCloud() && (ENV["FLIPPER_CLOUD_SYNC_SECRET"] ?? "") !== ""
            ? [app.config.flipper.cloudPath]
            : [];
        const paths = [...defaultPaths, ...namedPaths].map((path) =>
          Engine.normalizeCloudPath(path),
        );
        const endpoints = paths.flatMap((path) => [
          path,
          [path, "webhooks"].filter((part) => part !== "").join("/"),
        ]);
        if (new Set(endpoints).size !== endpoints.length) {
          throw new InvalidConfigurationValue("Flipper Cloud webhook paths must be unique");
        }
      },
    );

    this.initializer("flipper.test", async (app: Application) => {
      if (app.config.flipper.testHelp) await import("@blazetrails/flipper/test-help");
    });
  }

  isCloud(): boolean {
    return ENV["FLIPPER_CLOUD_TOKEN"] != null;
  }

  static normalizeCloudPath(path: string): string {
    return path.replace(/^\/+/, "").replace(/\/+$/, "");
  }

  /** @missingRailsArgs new — PERMANENT */
  static isDeprecatedTrailsVersion(): boolean {
    return (
      new Gem.Version(Trails.RAILS_VERSION.STRING).compare(
        new Gem.Version(Flipper.NEXT_REQUIRED_RAILS_VERSION),
      )! < 0
    );
  }
}
