import "./trailties/active-support.js";
import "./trailties/action-dispatch.js";
import { EnvironmentInquirer } from "@blazetrails/activesupport";
import { getEnv } from "@blazetrails/activesupport";
import { ActiveSupport, Autoload, extend } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import type { ErrorReporter, EventReporter } from "@blazetrails/activesupport";
import type { BroadcastLogger, CacheStore, Logger } from "@blazetrails/activesupport";
import { Application } from "./application.js";
import { BacktraceCleaner } from "./backtrace-cleaner.js";
import { Engine } from "./engine.js";
import { Trailtie } from "./trailtie.js";
import type { Autoloaders } from "./autoloaders.js";
import type { Generators } from "./generators.js";
import type { Configuration } from "./application/configuration.js";
import type { Console } from "./commands/console.js";
import type { Server } from "./commands/server.js";
import { resolveEnv } from "./database.js";
import type { InitializerGroup } from "./initializable.js";
import type { ActionMethods } from "./generators/trails/app/app-generator.js";
import { RAILS_VERSION, VERSION, gemVersion } from "./gem-version.js";
import { deprecator } from "./deprecator.js";
import { version } from "./version.js";
import type { Info } from "./info.js";
import type { InfoController } from "./info-controller.js";
import type { WelcomeController } from "./welcome-controller.js";
import type { HealthController } from "./health-controller.js";
import type { PwaController } from "./pwa-controller.js";
import type { MailersController } from "./mailers-controller.js";
import * as TrailsConfiguration from "./configuration.js";
import * as Paths from "./paths.js";
import { SourceAnnotationExtractor } from "./source-annotation-extractor.js";

let _application: Application | null = null;

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ApplicationRegistry {}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ConfigurationRegistry {}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface CustomRegistry {}

type RegisteredApplication = ApplicationRegistry extends { application: infer A }
  ? A
  : Application | null;

let _cache: CacheStore | null = null;
let _logger: Logger | BroadcastLogger | null = null;
let _env: EnvironmentInquirer | undefined;
let _backtraceCleaner: BacktraceCleaner | undefined;

export class Trails {
  declare static HealthController: typeof HealthController;
  declare static Info: typeof Info;
  declare static InfoController: typeof InfoController;
  declare static MailersController: typeof MailersController;
  declare static PwaController: typeof PwaController;
  declare static WelcomeController: typeof WelcomeController;
  declare static Configuration: typeof TrailsConfiguration;
  declare static Paths: typeof Paths;
  declare static SourceAnnotationExtractor: typeof SourceAnnotationExtractor;
  declare static Rack?: typeof import("./rack.js");
  declare static Server?: typeof Server;
  declare static Console?: typeof Console;
  declare static Generators?: typeof Generators;
  declare static TestUnitRailtie?: typeof import("./test-unit/trailtie.js").TestUnitRailtie;
  declare static eagerLoadBang: () => Promise<void>;
  declare static autoload: (constName: string, path?: string | null) => void;
  declare static eagerAutoload: (block: () => void) => void;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  declare static _autoloads?: Record<string, () => Promise<string>>;
  /** @internal */
  declare static _eagerloadedConstants?: string[] | null;

  static loadPath: Record<string, () => Promise<unknown>> = {
    "trails/info": () => import("./info.js"),
    "trails/info_controller": () => import("./info-controller.js"),
    "trails/mailers_controller": () => import("./mailers-controller.js"),
    "trails/welcome_controller": () => import("./welcome-controller.js"),
    "trails/health_controller": () => import("./health-controller.js"),
    "trails/pwa_controller": () => import("./pwa-controller.js"),
    "rack/cache": () => import("@blazetrails/rack-cache"),
    "action_dispatch/http/rack_cache": () =>
      import("@blazetrails/actionpack/action-dispatch/http/rack-cache"),
  };

  private constructor() {
    throw new Error("Trails is a static-only namespace; do not instantiate.");
  }

  static get Application(): typeof Application {
    return Application;
  }

  static get Engine(): typeof Engine {
    return Engine;
  }

  static get Trailtie(): typeof Trailtie {
    return Trailtie;
  }

  declare static ActionMethods: typeof ActionMethods;

  static get application(): RegisteredApplication {
    if (_application) return _application;
    const appClass = Trails.appClass;
    if (!appClass) return null as RegisteredApplication;
    _application = appClass.instance();
    return _application;
  }
  static set application(app: Application | null) {
    _application = app;
  }

  static get autoloaders(): Autoloaders {
    return Trails.application!.autoloaders;
  }

  static appClass: typeof Application | null = null;

  static get cache(): CacheStore | null {
    return _cache;
  }
  static set cache(value: CacheStore | null) {
    _cache = value;
  }

  static get logger(): Logger | BroadcastLogger | null {
    return _logger;
  }
  static set logger(value: Logger | BroadcastLogger | null) {
    _logger = value;
  }

  static VERSION = VERSION;
  /** @noRailsEquivalent PERMANENT */
  static RAILS_VERSION = RAILS_VERSION;
  static gemVersion = gemVersion;
  declare static Command?: {
    invoke(fullNamespace: string, args?: string[], config?: Record<string, unknown>): Promise<void>;
  };
  static version = version;
  static deprecator = deprecator;

  static get configuration(): Configuration | null {
    return Trails.application?.config ?? null;
  }

  static get env(): EnvironmentInquirer {
    return (_env ??= new EnvironmentInquirer(resolveEnv()));
  }
  static set env(environment: string | EnvironmentInquirer) {
    _env = new EnvironmentInquirer(environment);
  }

  static async initializeBang(group: InitializerGroup = "default"): Promise<Application> {
    const app = Trails.application;
    if (!app)
      throw new Error("Trails.application is not set — register an Application subclass first.");
    return app.initializeBang(group);
  }

  static isInitialized(): boolean {
    const app = Trails.application;
    if (!app)
      throw new Error("Trails.application is not set — register an Application subclass first.");
    return app.isInitialized();
  }

  static get backtraceCleaner(): BacktraceCleaner {
    return (_backtraceCleaner ??= new BacktraceCleaner());
  }

  static root(): Pathname | null | undefined {
    const app = Trails.application;
    return app?.config.root;
  }

  static publicPath(): Pathname | null {
    const app = Trails.application;
    return app && new Pathname(app.paths().get("public")!.first()!);
  }

  static get error(): ErrorReporter {
    return ActiveSupport.errorReporter;
  }

  static get event(): EventReporter {
    return ActiveSupport.eventReporter;
  }

  static groups(...args: Array<string | Record<string, string[]>>): string[] {
    const last = args[args.length - 1];
    const isPlainObject =
      last !== null &&
      typeof last === "object" &&
      !Array.isArray(last) &&
      (Object.getPrototypeOf(last) === Object.prototype || Object.getPrototypeOf(last) === null);
    const opts = isPlainObject ? (args.pop() as Record<string, string[]>) : {};
    const env = Trails.env.toString();
    const out: string[] = ["default", env, ...(args as string[])];
    const envGroups = getEnv("TRAILS_GROUPS");
    if (envGroups) {
      const parts = envGroups.split(",");
      while (parts.length > 0 && parts[parts.length - 1] === "") parts.pop();
      for (const g of parts) out.push(g);
    }
    for (const [k, envs] of Object.entries(opts)) {
      if (envs.includes(env)) out.push(k);
    }
    return [...new Set(out)];
  }
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export function _resetEnv(): void {
  _env = undefined;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export function _resetTrailsEnv(): void {
  _resetEnv();
  _backtraceCleaner = undefined;
}

extend(Trails, Autoload);
const reopened = TopLevel.Trails;
constSet(TopLevel, "Trails", Trails);
if (reopened !== undefined) {
  Object.assign(
    Trails,
    Object.fromEntries(Object.entries(reopened).filter(([id]) => !(id in Trails))),
  );
}

Trails.autoload("Info");
Trails.autoload("InfoController");
Trails.autoload("MailersController");
Trails.autoload("WelcomeController");

Trails.eagerAutoload(() => {
  Trails.autoload("HealthController");
  Trails.autoload("PwaController");
});

Trails.Configuration = TrailsConfiguration;
Trails.Paths = Paths;
Trails.SourceAnnotationExtractor = SourceAnnotationExtractor;
