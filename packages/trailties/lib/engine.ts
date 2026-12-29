import { Pathname } from "@blazetrails/ruby-compat/pathname";
import "./constants.engine.generated.js";
import {
  Callbacks as ASCallbacks,
  dasherize,
  include,
  Notifications,
  onLoad,
  TopLevel,
  Dependencies,
  underscore,
  type Extended,
  type Included,
} from "@blazetrails/activesupport";
import { uniqBang } from "@blazetrails/ruby-compat/array";
import { File } from "@blazetrails/ruby-compat/file";
import { getPath } from "@blazetrails/ruby-compat/fs-adapter";
import { inherited } from "@blazetrails/ruby-compat/include";
import { block } from "@blazetrails/ruby-compat/hash";
import { LOAD_PATH, rbFLoad, rbFRequireFile, resolveTsThenJs } from "@blazetrails/ruby-compat/load";
import { rbModName, rbObjRespondTo, rbProcCall } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { DSL, Task } from "@blazetrails/rake";
import { Helpers } from "@blazetrails/actionpack/abstract-controller/helpers";
import {
  MiddlewareStack,
  type DrawCallback,
  type RackApp,
  type RackAppObject,
  Request,
  type RouteSet,
} from "@blazetrails/actionpack/action-dispatch";
import type { RackEnv, RackResponse } from "@blazetrails/rack";
import { Root } from "./paths.js";
import type {} from "./trailties/i18n.js";
import type { RouteSetLike } from "./application/routes-reloader.js";
import { generateRailtieName, Trailtie } from "./trailtie.js";
import { Trailties } from "./engine/trailties.js";
import { Configuration as TrailtieConfiguration } from "./trailtie/configuration.js";
import { Configuration as EngineConfiguration } from "./engine/configuration.js";
import type { MiddlewareStackProxy } from "./configuration.js";
import { LazyRouteSet } from "./engine/lazy-route-set.js";
import { readOwnState, writeOwnState } from "./trailtie/per-class-state.js";

type IsolatedNamespace = {
  name?: string;
  railtieNamespace?: () => typeof Engine;
  tableNamePrefix?: string;
  isUseRelativeModelNaming?: () => boolean;
  trailtieHelpersPaths?: () => Promise<string[]>;
  trailtieRoutesUrlHelpers?: (includePathHelpers?: boolean) => unknown;
};

export class Engine extends Trailtie {
  declare static LazyRouteSet: typeof LazyRouteSet;
  declare static defineCallbacks: Extended<typeof ASCallbacks.ClassMethods>["defineCallbacks"];
  declare static setCallback: Extended<typeof ASCallbacks.ClassMethods>["setCallback"];
  declare runCallbacks: Included<typeof ASCallbacks>["runCallbacks"];

  protected _railties?: Trailties;
  protected _helpers?: object;
  private _allAutoloadPathsCache?: string[];
  private _allLoadPathsCache?: string[];
  protected _routes?: RouteSet;
  private _app?: RackApp | RackAppObject;
  private _envConfig?: Record<string, unknown>;

  static eagerLoadBang(): void | Promise<void> {
    return this.instance().eagerLoadBang();
  }

  static calledFrom(value?: string): string | undefined {
    if (value !== undefined) writeOwnState(this, "_calledFrom", value);
    return readOwnState<string>(this, "_calledFrom");
  }
  static endpoint(endpoint?: RackApp | RackAppObject): RackApp | RackAppObject | undefined {
    if (endpoint) writeOwnState(this, "_endpoint", endpoint);
    return readOwnState<RackApp | RackAppObject>(this, "_endpoint");
  }

  static call(env: RackEnv): Promise<RackResponse> {
    return this.methodMissing("call", env) as Promise<RackResponse>;
  }

  static isolated(value?: boolean): boolean {
    if (value !== undefined) writeOwnState(this, "_isolated", value);
    return readOwnState<boolean>(this, "_isolated") === true;
  }

  static override get config(): EngineConfiguration {
    return this.instance().config;
  }

  static override register(base: typeof Trailtie, calledFrom?: string): void {
    if (calledFrom !== undefined) {
      if (calledFrom.startsWith("file:")) {
        calledFrom = File.dirname(getPath().fileURLToPath!(calledFrom));
      }
      for (let klass = base as typeof Engine; !klass.isAbstractRailtie();) {
        if (klass === base || klass.calledFrom() === undefined) klass.calledFrom(calledFrom);
        klass = Object.getPrototypeOf(klass) as typeof Engine;
      }
    }
    super.register(base);
  }

  static override [inherited](base: typeof Trailtie): void {
    if (!base.isAbstractRailtie()) {
      TrailtieConfiguration.eagerLoadNamespaces.push(base);
    }

    super[inherited](base);
  }

  static engineName(name?: string): string {
    return this.railtieName(name);
  }

  static isolateNamespace(mod: IsolatedNamespace): void {
    this.engineName(generateRailtieName(rbModName(mod)!));

    this.config.defaultScope = { module: underscore(rbModName(mod)!) };

    this.isolated(true);

    if (!rbObjRespondTo(mod, "railtieNamespace")) {
      const [name, railtie] = [this.engineName(), this] as const;
      mod.railtieNamespace = () => railtie;

      if (!rbObjRespondTo(mod, "tableNamePrefix")) {
        Object.defineProperty(mod, "tableNamePrefix", {
          configurable: true,
          get: () => `${name}_`,
        });

        onLoad("active_record", (base: { tableNamePrefix: string }) => {
          Object.defineProperty(mod, "tableNamePrefix", {
            configurable: true,
            get: () => `${base.tableNamePrefix}${name}_`,
          });
        });
      }

      if (!rbObjRespondTo(mod, "isUseRelativeModelNaming")) {
        mod.isUseRelativeModelNaming = () => true;
      }

      if (!rbObjRespondTo(mod, "trailtieHelpersPaths")) {
        mod.trailtieHelpersPaths = () => railtie.instance().helpersPaths();
      }

      if (!rbObjRespondTo(mod, "trailtieRoutesUrlHelpers")) {
        mod.trailtieRoutesUrlHelpers = (includePathHelpers = true) =>
          railtie.instance().routes().urlHelpers(includePathHelpers);
      }
    }
  }

  static async find(path: string): Promise<Engine | undefined> {
    const expandedPath = File.expandPath(path);
    for (const klass of Engine.subclasses()) {
      const engine = klass.instance() as Engine;
      if (File.expandPath(engine.root()!) === expandedPath) return engine;
    }
    return undefined;
  }

  /** @inventedArm resolveTsThenJs — PERMANENT */
  static findRootWithFlag(
    flag: string,
    rootPath: string | undefined,
    defaultValue?: string,
  ): Pathname {
    while (
      rootPath &&
      File.isDirectory(rootPath) &&
      !File.isExist(resolveTsThenJs(`${rootPath}/${flag}`))
    ) {
      const parent = File.dirname(rootPath);
      rootPath = parent !== rootPath ? parent : undefined;
    }
    const root =
      rootPath && File.isExist(resolveTsThenJs(`${rootPath}/${flag}`)) ? rootPath : defaultValue;
    if (!root) throw new RuntimeError(`Could not find root path for ${rbModName(this)}`);
    return new Pathname(File.realpath(root));
  }

  /**
   * @inventedArm loop — PERMANENT
   * @inventedArm if — PERMANENT
   * @inventedArm resolveTsThenJs — PERMANENT
   */
  static findRoot(from: string | undefined): Pathname {
    let packageRoot = from;
    while (
      packageRoot &&
      File.isDirectory(packageRoot) &&
      !File.isExist(`${packageRoot}/lib`) &&
      !File.isExist(`${packageRoot}/package.json`)
    ) {
      const parent = File.dirname(packageRoot);
      packageRoot = parent !== packageRoot ? parent : undefined;
    }
    if (
      packageRoot &&
      !File.isExist(`${packageRoot}/lib`) &&
      File.isExist(`${packageRoot}/package.json`)
    ) {
      if (File.isExist(resolveTsThenJs(`${packageRoot}/config.ts`))) {
        return new Pathname(File.realpath(from!));
      }
      return new Pathname(File.realpath(packageRoot));
    }
    return this.findRootWithFlag("lib", from);
  }

  engineName(): string {
    return (this.constructor as typeof Engine).engineName();
  }
  isolated(): boolean {
    return (this.constructor as typeof Engine).isolated();
  }

  get middleware(): EngineConfiguration["middleware"] {
    return this.config.middleware;
  }

  root(): Pathname | null {
    return this.config.root;
  }

  override get config(): EngineConfiguration {
    const cfg = this._config;
    if (cfg instanceof EngineConfiguration) return cfg;
    const klass = this.constructor as typeof Engine;
    const calledFrom = klass.calledFrom();
    const newCfg = new EngineConfiguration(klass.findRoot(calledFrom));
    if (
      calledFrom !== undefined &&
      (!File.isExist(File.join(newCfg.root!, "lib")) ||
        File.realpath(calledFrom) === File.join(newCfg.root!, "dist"))
    ) {
      newCfg.paths().add("lib", { with: calledFrom, loadPath: true });
      newCfg.paths().add("lib/tasks", {
        with: File.join(calledFrom, "tasks"),
        glob: "**/*.rake.{ts,js}",
      });
    }
    if (calledFrom !== undefined && File.isDirectory(File.join(calledFrom, "app"))) {
      for (const path of [
        "app",
        "app/controllers",
        "app/channels",
        "app/helpers",
        "app/models",
        "app/mailers",
      ]) {
        newCfg.paths().get(path)!.push(File.join(calledFrom, path));
      }
    }
    this._config = newCfg;
    return newCfg;
  }

  tableNamePrefix(): string | null {
    return this.config.tableNamePrefix ?? this.defaultTableNamePrefix();
  }

  private defaultTableNamePrefix(): string | null {
    return this.isolated() ? `${this.engineName()}_` : null;
  }

  paths(): Root {
    return this.config.paths();
  }

  async helpersPaths(): Promise<string[]> {
    const node = this.paths().get("app/helpers");
    return node ? node.existent() : [];
  }

  eagerLoadBang(): void | Promise<void> {}

  railties(): Trailties {
    if (!this._railties) this._railties = new Trailties();
    return this._railties;
  }

  async helpers(): Promise<object> {
    if (this._helpers) return this._helpers;
    const helpers = {};
    for (const mod of Helpers.helperModulesFromPaths(await this.helpersPaths())) {
      include(helpers, mod);
    }
    return (this._helpers = helpers);
  }

  routes(block?: DrawCallback): RouteSet {
    this._routes ??= this.config.routeSetClass.newWithConfig(this.config);
    if (block) this._routes.append(block);
    return this._routes;
  }
  hasRoutes(): boolean {
    return this._routes !== undefined;
  }

  async loadConsole(app: unknown = this): Promise<this> {
    await this.runConsoleBlocks(app);
    return this;
  }

  loadRunner(app: unknown = this): this {
    this.runRunnerBlocks(app);
    return this;
  }

  async loadGenerators(app: Engine = this): Promise<this> {
    await import("./generators.js");
    this.runGeneratorsBlocks(app);
    TopLevel.Trails!.Generators!.configureBang(app.config.generators());
    return this;
  }

  async loadTasks(app: unknown = this): Promise<this> {
    await this.runTasksBlocks(app);
    return this;
  }

  /** @internal */
  override async runTasksBlocks(app: unknown): Promise<void> {
    await super.runTasksBlocks(app);
    for (const ext of this.paths().get("lib/tasks")!.existent().sort()) await rbFLoad(ext);
  }

  async loadServer(app: unknown = this): Promise<this> {
    await this.runServerBlocks(app);
    return this;
  }

  app(): RackApp | RackAppObject {
    if (this._app != null) return this._app;
    const stack = this.defaultMiddlewareStack();
    this.config.middleware = this.buildMiddleware().mergeInto(stack);
    return (this._app = this.config.middleware.build(this.endpoint()));
  }

  endpoint(): RackApp | RackAppObject {
    return (this.constructor as typeof Engine).endpoint() ?? this.routes();
  }

  call(env: RackEnv): Promise<RackResponse> {
    const req = this.buildRequest(env);
    return rbProcCall(this.app(), req.env) as Promise<RackResponse>;
  }

  envConfig(): Record<string, unknown> {
    return (this._envConfig ??= {});
  }

  protected async loadConfigInitializer(initializer: string): Promise<void> {
    await Notifications.instrument(
      "load_config_initializer.railties",
      { initializer },
      async () => {
        await rbFLoad(initializer);
      },
    );
  }

  async loadSeed(): Promise<void> {
    const seedFile = (this.paths().get("db/seeds.ts")?.existent() ?? [])[0];
    if (seedFile !== undefined) {
      await this.runCallbacks("load_seed", async () => {
        await rbFLoad(seedFile);
      });
    }
  }

  /** @internal */
  defaultMiddlewareStack(): MiddlewareStack {
    return new MiddlewareStack();
  }

  /** @internal */
  buildRequest(env: RackEnv): Request {
    /** @perf 3.8x — PERMANENT */
    const envConfig = this.envConfig();
    for (const key of Object.keys(envConfig)) env[key] = envConfig[key];
    const req = new Request(env);
    req.routes = this.routes();
    req.setEngineScriptName(req.scriptName);
    return req;
  }

  /** @internal */
  buildMiddleware(): MiddlewareStackProxy {
    return this.config.middleware as MiddlewareStackProxy;
  }

  /** @internal */
  protected async isHasMigrations(): Promise<boolean> {
    return this.paths().get("db/migrate")!.existent().length > 0;
  }

  /** @internal */
  async _allAutoloadOncePaths(): Promise<(string | Pathname)[]> {
    return Array.from(new Set(await this.config.allAutoloadOncePaths()));
  }

  /** @internal */
  async _allAutoloadPaths(): Promise<string[]> {
    if (this._allAutoloadPathsCache) return this._allAutoloadPathsCache;
    const autoloadOncePaths = await this.config.allAutoloadOncePaths();
    const autoloadPaths = [
      ...(await this.config.allAutoloadPaths()),
      ...(await this.config.allEagerLoadPaths()),
    ].filter((path) => !autoloadOncePaths.includes(path));
    return (this._allAutoloadPathsCache = Array.from(new Set(autoloadPaths)));
  }

  /** @internal */
  async _allLoadPaths(addAutoloadPathsToLoadPath = true): Promise<string[]> {
    if (this._allLoadPathsCache) return this._allLoadPathsCache;
    const paths = this.paths();
    const out = [...paths.loadPaths()];
    if (addAutoloadPathsToLoadPath) {
      out.push(...(await this._allAutoloadPaths()));
      out.push(...(await this._allAutoloadOncePaths()).map(String));
    }
    this._allLoadPathsCache = Array.from(new Set(out));
    return this._allLoadPathsCache;
  }

  /** @internal */
  async fixturesInRootAndNotInVendorOrDotDir(fixtures: Pathname): Promise<boolean> {
    return (
      (await File.isExistAsync(fixtures.toString())) &&
      fixtures.toString().startsWith(TopLevel.Trails!.root()!.toString()) &&
      !fixtures.toString().startsWith(TopLevel.Trails!.root()!.join("vendor").toString()) &&
      !fixtures.toString().startsWith(`${TopLevel.Trails!.root()}/.`.toString())
    );
  }
}

export interface EngineInitializerApp {
  config: { helpersPaths: string[] };
  routes(): { drawPaths: Array<string | Pathname> };
  routesReloader(): {
    paths: string[];
    routeSets: RouteSetLike[];
    externalRoutes: Array<string | Pathname>;
  };
}

Engine.LazyRouteSet = LazyRouteSet;

Engine.initializer(
  "load_environment_config",
  { before: "load_environment_hook", group: "all" },
  async function (this: Engine) {
    for (const environment of this.paths().get("config/environments")?.existent() ?? []) {
      await rbFRequireFile(environment);
    }
  },
);

Engine.initializer(
  "set_load_path",
  { before: "bootstrap_hook" },
  async function (this: Engine, ...args: unknown[]) {
    const app = args[0] as { config: { addAutoloadPathsToLoadPath: boolean } };
    for (const path of [
      ...(await this._allLoadPaths(app.config.addAutoloadPathsToLoadPath)),
    ].reverse()) {
      if (File.isDirectory(path)) LOAD_PATH.unshift(path);
    }
    uniqBang(LOAD_PATH);
  },
);

Engine.initializer(
  "set_autoload_paths",
  { before: "bootstrap_hook" },
  async function (this: Engine) {
    Dependencies.autoloadPaths.unshift(...(await this._allAutoloadPaths()));
    Dependencies.autoloadOncePaths.unshift(...(await this._allAutoloadOncePaths()));

    Object.freeze(this.config.autoloadPaths);
    Object.freeze(this.config.autoloadOncePaths);
  },
);

Engine.initializer(
  "set_eager_load_paths",
  { before: "bootstrap_hook" },
  async function (this: Engine) {
    for (const path of await this.config.allEagerLoadPaths()) {
      Dependencies._eagerLoadPaths.add(path);
    }
    Object.freeze(this.config.eagerLoadPaths);
  },
);

Engine.initializer("make_routes_lazy", { before: "bootstrap_hook" }, function (this: Engine) {
  if (TopLevel.Trails!.env.isLocal()) this.config.routeSetClass = LazyRouteSet;
});

Engine.initializer("add_routing_paths", async function (this: Engine, ...args: unknown[]) {
  const app = args[0] as EngineInitializerApp;
  const paths = this.paths();
  const routingPaths = paths.get("config/routes.ts")?.existent() ?? [];
  const externalPaths = this.paths().get("config/routes")!.paths();
  this.routes().drawPaths.push(...externalPaths);
  app.routes().drawPaths.push(...externalPaths);

  if (this.hasRoutes() || routingPaths.length > 0) {
    app.routesReloader().paths.unshift(...routingPaths);
    app.routesReloader().routeSets.push(this.routes());
    app.routesReloader().externalRoutes.unshift(...externalPaths);
  }
});

Engine.initializer("add_locales", function (this: Engine) {
  this.config.i18n.railtiesLoadPath.push(this.paths().get("config/locales"));
});

Engine.initializer("add_view_paths", async function (this: Engine) {
  const views = this.paths().get("app/views")?.existent() ?? [];
  if (views.length === 0) return;
  onLoad("action_controller", (base: ActionControllerBaseLike) => {
    if (typeof base.prependViewPath === "function") base.prependViewPath(views);
  });
  onLoad("action_mailer", (base: ActionControllerBaseLike) => {
    base.prependViewPath!(views);
  });
});

Engine.initializer("add_mailer_preview_paths", function (this: Engine) {
  const previews = this.paths().get("test/mailers/previews")!.existent();
  if (previews.length > 0) {
    onLoad("action_mailer", (base: { previewPaths: string[] }) => {
      base.previewPaths = [...new Set([...base.previewPaths, ...previews])];
    });
  }
});

Engine.initializer("add_fixture_paths", async function (this: Engine) {
  if (this instanceof TopLevel.Trails!.Application) return;

  const fixtures = this.config.root!.join("test", "fixtures");
  if (await this.fixturesInRootAndNotInVendorOrDotDir(fixtures)) {
    onLoad("active_record_fixtures", (base: ActiveRecordFixturesLike) => {
      base.fixturePaths = [...new Set([...base.fixturePaths, `${fixtures}/`])];
    });
  }
});

Engine.initializer("prepend_helpers_path", async function (this: Engine, ...args: unknown[]) {
  const app = args[0] as EngineInitializerApp;
  if (!this.isolated() || (app as unknown) === this) {
    const helpers = this.paths().get("app/helpers")?.existent() ?? [];
    app.config.helpersPaths.unshift(...helpers);
  }
});

Engine.initializer("load_config_initializers", async function (this: Engine) {
  const existent = this.paths().get("config/initializers")?.existent() ?? [];
  for (const initializer of existent.sort()) {
    await this.loadConfigInitializer(initializer);
  }
});

Engine.initializer("wrap_reloader_around_load_seed", function (this: Engine, ...args: unknown[]) {
  const app = args[0] as EngineReloaderApp;
  (this.constructor as typeof Engine).setCallback(
    "load_seed",
    "around",
    (_engine: Engine, seedsBlock: () => void | Promise<void>) => app.reloader.wrap(seedsBlock),
  );
});

Engine.initializer("engines_blank_point", function () {});

Engine.rakeTasks(async function (this: Trailtie) {
  if (this instanceof TopLevel.Trails!.Application) return;
  if (!(await (this as Engine)["isHasMigrations"]())) return;

  DSL.namespace(dasherize(this.railtieName), () => {
    DSL.namespace("install", () => {
      DSL.desc(`Copy migrations from ${this.railtieName} to application`);
      DSL.task(
        "migrations",
        block(async () => {
          setEnv("FROM", this.railtieName);
          if (Task.isTaskDefined("railties:install:migrations")) {
            await (await Task.get("railties:install:migrations")).invoke();
          } else {
            await (await Task.get("app:railties:install:migrations")).invoke();
          }
        }),
      );
    });
  });
});

/** @internal */
interface EngineReloaderApp {
  reloader: { wrap(block: () => void | Promise<void>): void | Promise<void> };
}

/** @internal */
interface ActiveRecordFixturesLike {
  fixturePaths: string[];
}

/** @internal */
interface ActionControllerBaseLike {
  prependViewPath?: (views: string[]) => void;
}

Object.defineProperty(Engine, "name", { value: "Trails::Engine" });

include(Engine, ASCallbacks);
Engine.defineCallbacks("load_seed");
