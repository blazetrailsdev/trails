import "./trails/routes.js";
import "./trails/warden-compat.js";

import { TopLevel } from "@blazetrails/activesupport";
import { CachingKeyGenerator, KeyGenerator } from "@blazetrails/activesupport/key-generator";
import { File } from "@blazetrails/ruby-compat/file";
import { constDefined } from "@blazetrails/ruby-compat/include";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { rbFRequire } from "@blazetrails/ruby-compat/load";
import { LoadError } from "@blazetrails/ruby-compat/load-error";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Trails, type Application } from "@blazetrails/trailties";
import { Engine as TrailsEngine } from "@blazetrails/trailties/engine";
import { Manager, type Config } from "@blazetrails/warden";
import { Devise } from "./namespaces.js";
import type { Config as OmniAuthConfig } from "./omniauth/config.js";

declare module "@blazetrails/trailties/trailtie/configuration" {
  interface Configuration {
    devise: typeof Devise;
  }
}

export class Engine extends TrailsEngine {
  static {
    TrailsEngine.register(this, import.meta.dirname);

    this.config.set("devise", Devise);

    /** @inventedArm add — PERMANENT */
    this.config.paths().add("config/locales", {
      with: File.join(import.meta.dirname, "config", "locales"),
      glob: `**/*${File.extname(import.meta.filename)}`,
    });

    this.config.appMiddleware().use(Manager, (config: Config) => {
      Devise.wardenConfig = config;
    });

    this.config.beforeEagerLoad(async (app) => {
      if (Devise.reloadRoutes) await (app as Application).reloadRoutesBang();
    });

    this.initializer("devise.deprecator", (app: Application) => {
      if (rbObjRespondTo(app, "deprecators")) app.deprecators.set("devise", Devise.deprecator());
    });

    this.initializer(
      "devise.require_omniauth",
      { before: "load_config_initializers" },
      async () => {
        try {
          await rbFRequire(Devise.loadPath, "devise/omniauth");
        } catch (e) {
          if (!String(e).includes("Cannot find package '@blazetrails/omniauth'")) throw e;
          Object.defineProperty(Devise, "OmniAuth", {
            configurable: true,
            get() {
              warn(
                "Could not load 'omniauth'. Please ensure you have the omniauth gem >= 1.0.0 installed and listed in your Gemfile.",
              );
              throw new LoadError(String(e));
            },
          });
        }
      },
    );

    this.initializer("devise.url_helpers", () => {
      Devise.includeHelpers(Devise.Controllers);
    });

    this.initializer(
      "devise.omniauth",
      { after: "load_config_initializers", before: "build_middleware_stack" },
      (app: Application) => {
        for (const config of Object.values(Devise.omniauthConfigs) as OmniAuthConfig[]) {
          app.middleware.use(
            config.strategyClass() as Parameters<Application["middleware"]["use"]>[0],
            ...config.args,
            (strategy: unknown) => {
              config.strategy = strategy;
            },
          );
        }

        if (Object.keys(Devise.omniauthConfigs).length > 0) {
          Devise.includeHelpers(Devise.OmniAuth!);
        }
      },
    );

    this.initializer(
      "devise.failure_app",
      { after: "load_config_initializers", before: "build_middleware_stack" },
      async () => {
        await rbFRequire(Devise.loadPath, "devise/failure_app");
      },
    );

    this.initializer("devise.secret_key", (app: Application) => {
      Devise.secretKey ??= app.secretKeyBase();

      let secretKey;
      Devise.tokenGenerator ??=
        (secretKey = Devise.secretKey) != null
          ? new Devise.TokenGenerator!(new CachingKeyGenerator(new KeyGenerator(secretKey)))
          : null;
    });

    this.initializer("devise.configure_zeitwerk", () => {
      if (Trails.autoloaders.isZeitwerkEnabled() && !constDefined(TopLevel, "ActionMailer")) {
        Trails.autoloaders.main.ignore(`${this.instance().root()}/app/mailers/devise/mailer.ts`);
      }
    });
  }
}

Devise.Engine = Engine;
