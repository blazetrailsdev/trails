import {
  Dependencies,
  DescendantsTracker,
  moduleParents,
  runLoadHooks,
  type ExecutionHook,
} from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { constDefined, include, rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rbFRequire } from "@blazetrails/ruby-compat/load";
import { LoadError } from "@blazetrails/ruby-compat/load-error";
import { Monitor } from "@blazetrails/ruby-compat/monitor";
import { rbClassSuperclass, rbObjRespondTo, TopLevel } from "@blazetrails/ruby-compat/object";
import type { Pathname } from "@blazetrails/ruby-compat/pathname";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { Loader } from "@blazetrails/zeitwerk";
import type { Autoloaders } from "../autoloaders.js";
import { Initializable, type InitializableClass } from "../initializable.js";
import { Trails } from "../trails.js";
import { LazyRouteSet } from "../engine/lazy-route-set.js";
import type { ConfigurationBlock } from "../trailtie/configuration.js";
import type { DrawCallback } from "@blazetrails/actionpack/action-dispatch";
import {
  AbstractController,
  ActionController,
  ActionDispatch,
} from "@blazetrails/actionpack/action-dispatch";

type AnyClass = Parameters<typeof DescendantsTracker.registerSubclass>[0];

type AutoloadedValue =
  | AnyClass
  | Record<string, unknown>
  | string
  | number
  | bigint
  | boolean
  | symbol
  | null
  | undefined;

export interface FinisherRoutes {
  prepend(block: DrawCallback): void;
  append(block: DrawCallback): void;
  defineMountedHelper(name: string): void;
}

export interface FinisherReloaderInstance {
  requireUnloadLockBang(): Promise<void>;
  classUnloadBang(block?: () => unknown): unknown;
}

export interface FinisherReloader {
  check: () => boolean;
  toPrepare(block: ConfigurationBlock): void;
  toRun(block: (this: FinisherReloaderInstance) => unknown, options?: { prepend?: boolean }): void;
  toRun(
    kind: "after",
    block: (this: FinisherReloaderInstance) => unknown,
    options?: { prepend?: boolean },
  ): void;
  prepareBang(): void | Promise<void>;
}

export interface FinisherExecutor {
  registerHook(hook: ExecutionHook, options?: { outer?: boolean }): void;
}

export interface FinisherConfig {
  root: Pathname | null;
  allowConcurrency: boolean | "unsafe" | null;
  toPrepareBlocks: ConfigurationBlock[];
  eagerLoad: boolean | null;
  deferBootEagerLoad?: boolean;
  eagerLoadNamespaces: unknown[];
  reloadClassesOnlyOnChange: boolean;
  fileWatcher: unknown;
  isReloadingEnabled(): boolean;
  isSessionStore(): unknown;
  sessionStore(newSessionStore?: unknown, options?: Record<string, unknown>): unknown;
  actionDispatch: { rackCache: boolean | Record<string, unknown> };
}

export interface FinisherRoutesReloader {
  eagerLoad: boolean;
  runOnceAfterLoadPaths: (() => void) | null;
  prefetchBang(): Promise<void>;
  execute(): void;
  executeUnlessLoaded(): boolean;
}

export interface FinisherHost {
  config: FinisherConfig;
  autoloaders: Autoloaders;
  readonly constructor: { name: string };
  readonly railtieName: string;
  routes(): FinisherRoutes;
  executor: FinisherExecutor;
  reloader: FinisherReloader;
  readonly reloaders: unknown[];
  routesReloader(): FinisherRoutesReloader;
  watchableArgs(): [string[], Record<string, string[]>];
  ensureGeneratorTemplatesAdded(): Promise<void>;
  buildMiddlewareStack(): void;
}

export const Finisher = {} as InitializableClass;
include(Finisher, Initializable);

Finisher.initializer("add_generator_templates", async function (this: FinisherHost) {
  await this.ensureGeneratorTemplatesAdded();
});

Finisher.initializer("setup_main_autoloader", async function (this: FinisherHost) {
  const autoloader = this.autoloaders.main;
  autoloader.manifestRoot ??= this.config.root?.toString() ?? null;

  const alreadyConfiguredDirs = new Set(autoloader.dirs() as readonly string[]);

  Object.freeze(Dependencies.autoloadPaths);
  for (const path of new Set(Dependencies.autoloadPaths)) {
    if (!(await File.isDirectoryAsync(path))) continue;
    if (alreadyConfiguredDirs.has(path)) continue;

    await autoloader.pushDir(path);
    if (!Dependencies.isEagerLoad(path)) autoloader.doNotEagerLoad(path);
  }

  if (this.config.isReloadingEnabled()) {
    autoloader.enableReloading();
    Dependencies.autoloader = autoloader;

    autoloader.onLoad((_cpath: unknown, value: AutoloadedValue) => {
      if (typeof value === "function" && rbObjIsKindOf(value, DescendantsTracker)) {
        Dependencies._autoloadedTrackedClasses.add(value);
      }
    });
  }

  autoloader.onLoad(_registerAutoloaded);
  await autoloader.setup();
});

Finisher.initializer(
  "setup_default_session_store",
  { before: "build_middleware_stack" },
  function (this: FinisherHost) {
    if (this.config.isSessionStore() == null) {
      const appName = this.constructor.name ? this.railtieName.replace(/_application$/, "") : "";
      this.config.sessionStore(":cookie_store", { key: `_${appName}_session` });
    }
  },
);

Finisher.initializer("build_middleware_stack", async function (this: FinisherHost) {
  /** @inventedArm if — PERMANENT */
  if (this.config.actionDispatch.rackCache) {
    for (const feature of ["rack/cache", "action_dispatch/http/rack_cache"]) {
      await rbFRequire(Trails.loadPath, feature).catch((e: unknown) => {
        if (!(e instanceof LoadError)) throw e;
      });
    }
  }
  /** @inventedArm rbFRequire — PERMANENT */
  await rbFRequire(ActionDispatch.loadPath, "action_dispatch/middleware/debug_exceptions");
  this.buildMiddlewareStack();
});

Finisher.initializer("define_main_app_helper", function (this: FinisherHost) {
  this.routes().defineMountedHelper("main_app");
});

Finisher.initializer("add_to_prepare_blocks", function (this: FinisherHost) {
  for (const block of this.config.toPrepareBlocks) {
    this.reloader.toPrepare(block);
  }
});

Finisher.initializer("run_prepare_callbacks", async function (this: FinisherHost) {
  await this.reloader.prepareBang();
});

/**
 * @inventedArm if — PERMANENT
 * @inventedArm eagerLoad — PERMANENT
 * @inventedArm toPrepare — PERMANENT
 */
Finisher.initializer("eager_load!", async function (this: FinisherHost) {
  if (!this.config.deferBootEagerLoad) await this.autoloaders.main.eagerLoad();
  if (this.config.eagerLoad === true) {
    await runLoadHooks("before_eager_load", this);
    await Loader.eagerLoadAll();
    await Trails.eagerLoadBang();
    for (const namespace of this.config.eagerLoadNamespaces) {
      await (namespace as { eagerLoadBang(): Promise<void> }).eagerLoadBang();
    }
  }

  /** @inventedArm for — PERMANENT */
  for (const constName of Trails._eagerloadedConstants ?? []) {
    if ((Trails as unknown as Record<string, unknown>)[constName] === undefined) {
      await Trails.loadPath[await Trails._autoloads![constName]()]();
    }
  }

  if (this.config.isReloadingEnabled()) {
    this.reloader.toPrepare(() => this.autoloaders.main.eagerLoad());
  }
});

Finisher.initializer("finisher_hook", async function (this: FinisherHost) {
  await runLoadHooks("after_initialize", this);
});

export class MonitorHook {
  private monitor: Monitor;

  constructor(monitor: Monitor = new Monitor()) {
    this.monitor = monitor;
  }

  run(): unknown {
    return this.monitor.enter();
  }

  complete(_state: unknown): void {
    this.monitor.exit();
  }
}

export const InterlockHook = {
  run(): unknown {
    return Dependencies.interlock.startRunning();
  },

  complete(_state: unknown): unknown {
    return Dependencies.interlock.doneRunning();
  },
};

Finisher.initializer("configure_executor_for_concurrency", function (this: FinisherHost) {
  if (this.config.allowConcurrency === false) {
    this.executor.registerHook(new MonitorHook(), { outer: true });
  } else if (this.config.allowConcurrency === "unsafe") {
    return;
  } else {
    if (this.config.isReloadingEnabled()) {
      this.executor.registerHook(InterlockHook, { outer: true });
    }
  }
});

Finisher.initializer("add_internal_routes", async function (this: FinisherHost) {
  if (!Trails.env.isDevelopment()) return;
  /** @inventedArm for — PERMANENT */
  for (const feature of ["trails/info_controller", "trails/welcome_controller"]) {
    await Trails.loadPath[feature]();
  }
  this.routes().prepend(function () {
    this.get("/trails/info/properties", { to: "trails/info#properties", internal: true });
    this.get("/trails/info/routes", { to: "trails/info#routes", internal: true });
    this.get("/trails/info/notes", { to: "trails/info#notes", internal: true });
    this.get("/trails/info/api", { to: "trails/info#api", internal: true });
    this.get("/trails/info", { to: "trails/info#index", internal: true });
  });

  this.routesReloader().runOnceAfterLoadPaths = () => {
    this.routes().append(function () {
      this.get("/", { to: "trails/welcome#index", internal: true });
    });
  };
});

Finisher.initializer("set_routes_reloader_hook", async function (this: FinisherHost) {
  const reloader = this.routesReloader();
  reloader.eagerLoad = this.config.eagerLoad === true;
  this.reloaders.push(reloader);

  this.reloader.toRun(
    "after",
    async function (this: FinisherReloaderInstance) {
      await this.requireUnloadLockBang();
      await reloader.prefetchBang();
      reloader.execute();
      await runLoadHooks("after_routes_loaded", this);
    },
    { prepend: true },
  );

  await reloader.prefetchBang();
  if (!(this.routes() instanceof LazyRouteSet) || this.config.eagerLoad === true) {
    reloader.executeUnlessLoaded();
  }
});

Finisher.initializer(
  "set_clear_dependencies_hook",
  { group: "all" },
  function (this: FinisherHost) {
    const callback = async (): Promise<void> => {
      DescendantsTracker.clear(Dependencies._autoloadedTrackedClasses);
      await Dependencies.clear();
    };

    if (this.config.isReloadingEnabled()) {
      if (this.config.reloadClassesOnlyOnChange) {
        this.reloader.check = () => {
          return this.reloaders
            .map((r) => (r as { isUpdated(): boolean }).isUpdated())
            .concat(!this.autoloaders.main._eagerLoaded)
            .some((u) => u);
        };
      } else {
        this.reloader.check = () => true;
      }
    } else {
      this.reloader.check = () => false;
    }

    if (this.config.isReloadingEnabled()) {
      if (this.config.reloadClassesOnlyOnChange) {
        const FileWatcher = this.config.fileWatcher as new (
          files: string[],
          dirs: Record<string, string[]>,
          block: () => Promise<void>,
        ) => { execute(): Promise<void> };
        const reloader = new FileWatcher(...this.watchableArgs(), callback);
        this.reloaders.push(reloader);

        this.reloader.toRun(
          function (this: FinisherReloaderInstance) {
            return this.classUnloadBang(() => {
              return reloader.execute();
            });
          },
          { prepend: true },
        );
      } else {
        this.reloader.toRun(
          function (this: FinisherReloaderInstance) {
            return this.classUnloadBang(callback);
          },
          { prepend: true },
        );
      }
    } else {
      DescendantsTracker.disableClearBang();
    }
  },
);

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export async function _registerAutoloaded(_cpath: unknown, value: AutoloadedValue): Promise<void> {
  if (typeof value !== "function") return;
  /** @inventedArm rbFRequire — PERMANENT */
  await rbFRequire(ActionController.loadPath, "action_controller/metal");
  if (!(value.prototype instanceof ActionController.Metal)) {
    const superclass = rbClassSuperclass(value);
    if (superclass != null) DescendantsTracker.registerSubclass(superclass, value);
  }
  await runInherited(value);
}

const inheritedClasses = new WeakSet<object>();

async function runInherited(klass: object): Promise<void> {
  const mailer = constDefined(TopLevel, "ActionMailer")
    ? (constGet(TopLevel, "ActionMailer") as { Base?: abstract new (...args: never) => unknown })
        .Base
    : undefined;
  const base = [ActionController.Base, ActionController.API, mailer].find(
    (base) => base !== undefined && (klass as { prototype: unknown }).prototype instanceof base,
  );
  if (!base) return;

  const superclass = Object.getPrototypeOf(klass) as object;
  if (superclass !== base) await runInherited(superclass);

  if (inheritedClasses.has(klass)) return;
  inheritedClasses.add(klass);
  if (base === mailer) {
    AbstractController.Trailties.RoutesHelpers.inherited(klass as { prototype: object }, false);
    return;
  }
  const main = Trails.application!.autoloaders.main;
  const roots = main.dirs() as readonly string[];
  const namespace = moduleParents(klass).find((m) => rbObjRespondTo(m, "trailtieHelpersPaths")) as
    { trailtieHelpersPaths(): Promise<string[]> } | undefined;
  const paths =
    namespace != null
      ? await namespace.trailtieHelpersPaths()
      : await Trails.application!.helpersPaths();
  for (const path of paths) {
    if (roots.includes(path)) await main.eagerLoadDir(path);
  }
  AbstractController.Trailties.RoutesHelpers.inherited(klass as { prototype: object });
  await ActionController.Trailties.Helpers.inherited(klass);
}
