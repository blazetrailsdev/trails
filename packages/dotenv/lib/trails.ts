import {
  delegate,
  DeprecatedConstantProxy,
  Deprecation,
  EnvironmentInquirer,
  NotificationEvent as Event,
  Notifications,
  OrderedOptions,
  TaggedLogging,
} from "@blazetrails/activesupport";
import type {} from "@blazetrails/rake";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { Gem } from "@blazetrails/ruby-compat/gem";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import type { Logger } from "@blazetrails/ruby-compat/logger";
import { TopLevel, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { Trails as TopLevelTrails, Trailtie as TopLevelTrailtie } from "@blazetrails/trailties";
import type { Application } from "@blazetrails/trailties";
import "./dotenv.js";
import type { Environment } from "./environment.js";
import "./log-subscriber.js";
import { Dotenv } from "./namespaces.js";
import { ReplayLogger } from "./replay-logger.js";

type Overwrite = Environment["overwrite"];

type Options = OrderedOptions & {
  logger: Logger;
  overwrite: Overwrite;
  files: (string | Pathname)[];
  autorestore: boolean;
};

declare module "@blazetrails/trailties/trailtie/configuration" {
  interface Configuration {
    dotenv: Options;
  }
}

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    Spring?: { watch?(path: string): void };
    ClimateControl?: object;
    IceAge?: object;
  }
}

if (
  !new Gem.Requirement(">= 6.1").isSatisfiedBy(new Gem.Version(TopLevelTrails.RAILS_VERSION.STRING))
) {
  warn("dotenv 3.0 only supports Rails 6.1 or later. Use dotenv ~> 2.0.");
}

Dotenv.instrumenter = Notifications;

Notifications.subscribe("load.dotenv", (...args: ConstructorParameters<typeof Event>) => {
  if (TopLevel.Spring !== undefined && rbObjRespondTo(TopLevel.Spring, "watch")) {
    const event = new Event(...args);
    if (TopLevelTrails.application != null) {
      TopLevel.Spring.watch!((event.payload.env as Environment).filename);
    }
  }
});

export class Trails extends TopLevelTrailtie {
  declare static files: Options["files"];
  declare static overwrite: Overwrite;
  declare static autorestore: boolean;
  declare static logger: Logger;
  declare static env: EnvironmentInquirer;
  declare static overload: () => Record<string, unknown>;
  declare static root: () => Pathname;
  declare static deprecator: () => Deprecation;

  declare files: Options["files"];
  declare overwrite: Overwrite;
  declare autorestore: boolean;
  private _env?: EnvironmentInquirer;
  private _deprecator?: Deprecation;

  static {
    TopLevelTrailtie.register(this);

    delegate.call(
      this.prototype,
      "files",
      "files=",
      "overwrite",
      "overwrite=",
      "autorestore",
      "autorestore=",
      "logger",
      { to: "config.dotenv" },
    );
  }

  constructor() {
    super();
    this.config.dotenv = new OrderedOptions().update({
      logger: new ReplayLogger(),
      overwrite: false,
      files: [
        `.env.${this.env}.local`,
        !this.env.isTest() ? ".env.local" : null,
        `.env.${this.env}`,
        ".env",
      ].filter((file) => file != null),
      autorestore:
        this.env.isTest() && TopLevel.ClimateControl === undefined && TopLevel.IceAge === undefined,
    }) as Options;
  }

  load(): Record<string, unknown> {
    return Dotenv.load(...this.files.map((file) => this.root().join(file).toString()), {
      overwrite: this.overwrite,
    });
  }

  overload(): Record<string, unknown> {
    this.deprecator().warn(
      "Dotenv::Trails.overload is deprecated. Set `Dotenv::Trails.overwrite = true` and call Dotenv::Trails.load instead.",
    );
    return Dotenv.load(...this.files.map((file) => this.root().join(file).toString()), {
      overwrite: true,
    });
  }

  root(): Pathname {
    return TopLevelTrails.root() ?? new Pathname(ENV["TRAILS_ROOT"] ?? Dir.pwd());
  }

  set logger(newLogger: Logger) {
    if (this.logger instanceof ReplayLogger) this.logger.replay(newLogger);
    this.config.dotenv.logger = newLogger;
  }

  get env(): EnvironmentInquirer {
    if (this._env === undefined) {
      if (
        TopLevel.Rake?.application !== undefined &&
        TopLevel.Rake.application.topLevelTasks.some((task) => Trails.TEST_RAKE_TASKS.test(task))
      ) {
        const { showTasks } = TopLevel.Rake.application.options;
        const env = showTasks != null ? "development" : "test";
        this._env = new EnvironmentInquirer(env);
      } else {
        this._env = TopLevelTrails.env;
      }
    }
    return this._env;
  }

  static readonly TEST_RAKE_TASKS = /^(default$|test(:|$)|parallel:spec|spec(:|$))/m;

  deprecator(): Deprecation {
    return (this._deprecator ??= new Deprecation());
  }

  static load(): Record<string, unknown> {
    return this.instance().load();
  }

  static {
    this.initializer("dotenv", { after: "initialize_logger" }, function (this: Trails) {
      if (this.logger instanceof ReplayLogger) {
        this.logger = TaggedLogging.new(TopLevelTrails.logger!).tagged("dotenv");
      }
    });

    this.initializer("dotenv.deprecator", function (this: Trails, app: Application) {
      if (rbObjRespondTo(app, "deprecators")) app.deprecators.set("dotenv", this.deprecator());
    });

    this.initializer("dotenv.autorestore", async function (this: Trails) {
      if (this.autorestore) await import("./autorestore.js");
    });

    this.config.beforeConfiguration(() => {
      this.load();
    });
  }
}

Dotenv.Trails = Trails;

export const Trailtie = new DeprecatedConstantProxy(
  "Dotenv::Trailtie",
  "Dotenv::Trails",
  Trails.deprecator(),
) as unknown as typeof Trails;

Dotenv.Trailtie = Trailtie;
