import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { afterEach, beforeEach, describe, expect, it, onTestFinished } from "vitest";
import { resetLoadHooks, runLoadHooks } from "@blazetrails/activesupport";
import {
  fsAdapterConfig,
  registerFsAdapter,
  type FsAdapter,
  type PathAdapter,
} from "@blazetrails/ruby-compat/fs-adapter";
import { env, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { RouteSet } from "@blazetrails/actionpack";
import { MockRequest } from "@blazetrails/rack";
import { Application } from "../lib/application.js";
import { Engine } from "../lib/engine.js";
import { Trails } from "../lib/trails.js";
import { loaded } from "./fixtures/loaded.js";
import { Configuration as EngineConfiguration } from "../lib/engine/configuration.js";
import { MiddlewareStackProxy } from "../lib/configuration.js";
import { Trailties } from "../lib/engine/trailties.js";
import { Configuration as TrailtieConfiguration } from "../lib/trailtie/configuration.js";

const posixPath: PathAdapter = {
  join: (...p) => p.join("/").replace(/\/+/g, "/"),
  dirname: (p) => p.replace(/\/[^/]*$/, "") || "/",
  basename: (p) => p.split("/").pop() ?? "",
  resolve: (...p) =>
    p
      .reduce((o, x) => (!x ? o : x.startsWith("/") ? x : o ? `${o}/${x}` : x), "")
      .replace(/\/+/g, "/"),
  extname: (p) => (p.lastIndexOf(".") > 0 ? p.slice(p.lastIndexOf(".")) : ""),
  isAbsolute: (p) => p.startsWith("/"),
  sep: "/",
};

const FIXED_MTIME = new Date(0);
const stat = (d: boolean) => ({
  isDirectory: () => d,
  isFile: () => !d,
  size: 0,
  atime: FIXED_MTIME,
  mtime: FIXED_MTIME,
});

function installFs(dirs: Set<string>, files: Set<string>): void {
  const norm = (p: string) => p.replace(/\/+/g, "/");
  registerFsAdapter(
    "engine-test",
    {
      cwd: () => "/",
      exists: async (p: string) => dirs.has(norm(p)) || files.has(norm(p)),
      stat: async (p: string) => {
        if (dirs.has(norm(p))) return stat(true);
        if (files.has(norm(p))) return stat(false);
        throw new Error("ENOENT");
      },
      existsSync: (p: string) => dirs.has(norm(p)) || files.has(norm(p)),
      statSync: (p: string) => {
        if (dirs.has(norm(p))) return stat(true);
        if (files.has(norm(p))) return stat(false);
        throw new Error("ENOENT");
      },
      realpath: async (p: string) => p,
    } as unknown as FsAdapter,
    posixPath,
  );
  fsAdapterConfig.adapter = "engine-test";
}

const fixtureRoot = new URL("./fixtures/initializer-engine", import.meta.url).pathname;

const PREV = fsAdapterConfig.adapter;
afterEach(() => {
  fsAdapterConfig.adapter = PREV;
});

describe("Engine", () => {
  it("Engine is abstract and cannot be instantiated directly", () => {
    expect(() => new Engine()).toThrow(
      "Trails::Engine is abstract, you cannot instantiate it directly.",
    );
  });

  it("engine_name aliases railtie_name", () => {
    class BlogEngine extends Engine {}
    Engine.register(BlogEngine, "/");
    expect(BlogEngine.engineName()).toBe("blog_engine");
    expect(BlogEngine.engineName()).toBe(BlogEngine.railtieName());
  });

  it("registering an engine pushes it onto the eager_load_namespaces", () => {
    class EagerEngine extends Engine {}
    Engine.register(EagerEngine, "/");
    expect(TrailtieConfiguration.eagerLoadNamespaces).toContain(EagerEngine);
    expect(new TrailtieConfiguration().eagerLoadNamespaces).toContain(EagerEngine);
  });

  it("isolated? defaults to false", () => {
    class PlainEngine extends Engine {}
    Engine.register(PlainEngine, "/");
    expect(PlainEngine.isolated()).toBe(false);
    expect(PlainEngine.instance().isolated()).toBe(false);
  });

  describe("find_root_with_flag", () => {
    beforeEach(() =>
      installFs(new Set(["/", "/app", "/app/sub", "/app/sub/deep"]), new Set(["/app/lib"])),
    );

    it("walks parents until the flag is found", () => {
      expect(Engine.findRootWithFlag("lib", "/app/sub/deep")?.toString()).toBe("/app");
    });
    it("returns the fallback when nothing matches", () => {
      expect(Engine.findRootWithFlag("missing", "/app/sub", "/fallback")?.toString()).toBe(
        "/fallback",
      );
    });
    it("throws when no flag and no fallback", () => {
      expect(() => Engine.findRootWithFlag("missing", "/app/sub")).toThrow(/Could not find root/);
    });
    it("find_root uses 'lib' as the flag", () => {
      expect(Engine.findRoot("/app")?.toString()).toBe("/app");
    });
  });

  it("paths declares the Rails default layout (root memoized once resolved)", () => {
    installFs(new Set(["/", "/blog", "/blog/sub"]), new Set(["/blog/lib"]));
    class PathsEngine extends Engine {}
    Engine.register(PathsEngine, "/blog/sub");
    const inst = PathsEngine.instance();
    const paths = inst.paths();
    for (const k of ["app", "app/models", "lib", "config/routes.ts", "db/migrate", "vendor"]) {
      expect(paths.get(k), k).toBeDefined();
    }
    expect(paths.get("lib")!.isLoadPath()).toBe(true);
    expect(paths.get("vendor")!.isLoadPath()).toBe(true);
    expect(inst.paths()).toBe(paths);
  });

  it("find() locates the engine whose root matches", async () => {
    installFs(
      new Set(["/", "/found", "/found/sub", "/blog", "/blog/sub"]),
      new Set(["/lib", "/found/lib", "/blog/sub/lib"]),
    );
    class FoundEngine extends Engine {}
    Engine.register(FoundEngine, "/found/sub");
    expect(FoundEngine.instance().root()?.toString()).toBe("/found");
    expect(await Engine.find("/found")).toBe(FoundEngine.instance());
    expect(await Engine.find("/elsewhere")).toBeUndefined();
  });

  it("helpersPaths returns only existing app/helpers directories", async () => {
    installFs(new Set(["/", "/blog", "/blog/app", "/blog/app/helpers"]), new Set(["/blog/lib"]));
    class HelpersEngine extends Engine {}
    Engine.register(HelpersEngine, "/blog");
    expect(await HelpersEngine.instance().helpersPaths()).toEqual(["/blog/app/helpers"]);
  });

  describe("EngineConfiguration", () => {
    it("defaults match Rails Engine::Configuration", () => {
      const cfg = new EngineConfiguration();
      expect(cfg.root).toBeNull();
      expect(cfg.middleware).toBeInstanceOf(MiddlewareStackProxy);
      expect(cfg.javascriptPath).toBe("javascript");
      expect(cfg.routeSetClass).toBe(RouteSet);
      expect(cfg.defaultScope).toBeNull();
      expect(cfg.autoloadPaths).toEqual([]);
      expect(cfg.autoloadOncePaths).toEqual([]);
      expect(cfg.eagerLoadPaths).toEqual([]);
      expect(cfg.tableNamePrefix).toBeNull();
    });

    it("root= re-expands paths.path", () => {
      const cfg = new EngineConfiguration(null);
      const paths = cfg.paths();
      expect(paths.path).toBeNull();
      cfg.setRoot("/blog");
      expect(cfg.root?.toString()).toBe("/blog");
      expect(paths.path?.toString()).toBe("/blog");
      expect(cfg.paths()).toBe(paths);
    });

    it("paths declares the Rails default layout", () => {
      const paths = new EngineConfiguration(new Pathname("/blog")).paths();
      for (const k of ["app", "app/models", "lib", "config/routes.ts", "db/migrate", "vendor"]) {
        expect(paths.get(k), k).toBeDefined();
      }
      expect(paths.get("lib")!.isLoadPath()).toBe(true);
      expect(paths.get("vendor")!.isLoadPath()).toBe(true);
      expect(paths.get("app")!.isEagerLoad()).toBe(true);
      expect(paths.get("app/models")!.isEagerLoad()).toBe(true);
      expect(paths.get("app/views")!.isEagerLoad()).toBe(false);
      expect(paths.get("test/mailers/previews")!.isAutoload()).toBe(true);
      expect(paths.get("app")!.isAutoload()).toBe(false);
    });

    it("all_autoload_paths unions the paths registry contribution", async () => {
      installFs(new Set(["/blog", "/blog/test/mailers/previews"]), new Set());
      const cfg = new EngineConfiguration(new Pathname("/blog"));
      cfg.autoloadPaths.push("/x/auto");
      expect(await cfg.allAutoloadPaths()).toEqual(["/x/auto", "/blog/test/mailers/previews"]);
      expect(await cfg.allAutoloadOncePaths()).toEqual([]);
    });

    it("autoload_paths, autoload_once_paths, eager_load_paths are independently writable", async () => {
      const cfg = new EngineConfiguration(new Pathname("/nonexistent-engine-root"));
      cfg.autoloadPaths.push("/x/auto");
      cfg.autoloadOncePaths.push("/x/once");
      cfg.eagerLoadPaths.push("/x/eager");
      expect(await cfg.allAutoloadPaths()).toEqual(["/x/auto"]);
      expect(await cfg.allAutoloadOncePaths()).toEqual(["/x/once"]);
      expect(await cfg.allEagerLoadPaths()).toEqual(["/x/eager"]);
    });
  });

  describe("endpoint", () => {
    it("returns the registered endpoint", () => {
      class MountedEngine extends Engine {}
      Engine.register(MountedEngine, fixtureRoot);
      const rack = async () => [200, {}, ["OK"]] as const;
      MountedEngine.endpoint(rack as never);
      expect(MountedEngine.instance().endpoint()).toBe(rack);
    });
  });

  describe("load_server", () => {
    it("invokes the registered server blocks and returns self", async () => {
      class ServerEngine extends Engine {}
      Engine.register(ServerEngine, fixtureRoot);
      const seen: unknown[] = [];
      ServerEngine.server((app: unknown) => {
        seen.push(app);
      });
      const engine = ServerEngine.instance();
      expect(await engine.loadServer()).toBe(engine);
      expect(seen).toEqual([engine]);
    });

    it("passes the given app to the server blocks", async () => {
      class ServerAppEngine extends Engine {}
      Engine.register(ServerAppEngine, fixtureRoot);
      const seen: unknown[] = [];
      ServerAppEngine.server((app: unknown) => {
        seen.push(app);
      });
      const other = {};
      await ServerAppEngine.instance().loadServer(other);
      expect(seen).toEqual([other]);
    });
  });

  describe("tableNamePrefix", () => {
    it("defaults to null when not isolated and unset", () => {
      class PlainNamespacedEngine extends Engine {}
      Engine.register(PlainNamespacedEngine, fixtureRoot);
      expect(PlainNamespacedEngine.instance().tableNamePrefix()).toBeNull();
    });

    it("returns the explicit option when set", () => {
      class ShopEngine extends Engine {}
      Engine.register(ShopEngine, fixtureRoot);
      ShopEngine.instance().config.tableNamePrefix = "shop_";
      expect(ShopEngine.instance().tableNamePrefix()).toBe("shop_");
    });

    it("falls back to `${engine_name}_` when isolated and unset", () => {
      class IsoEngine extends Engine {}
      Engine.register(IsoEngine, fixtureRoot);
      IsoEngine.isolated(true);
      expect(IsoEngine.instance().tableNamePrefix()).toBe("iso_engine_");
    });
  });

  it("config.eager_load_namespaces accumulates across engines", () => {
    class A extends Engine {}
    class B extends Engine {}
    Engine.register(A, fixtureRoot);
    Engine.register(B, fixtureRoot);
    const before = A.instance().config.eagerLoadNamespaces.length;
    A.instance().config.eagerLoadNamespaces.push("ANs");
    B.instance().config.eagerLoadNamespaces.push("BNs");
    expect(A.instance().config.eagerLoadNamespaces).toBe(B.instance().config.eagerLoadNamespaces);
    expect(A.instance().config.eagerLoadNamespaces.length).toBe(before + 2);
  });

  it("routes lazily instantiates routeSetClass, append-buffers blocks, and hasRoutes flips", () => {
    class MountedEngine extends Engine {}
    Engine.register(MountedEngine, fixtureRoot);
    expect(MountedEngine.instance().hasRoutes()).toBe(false);
    const r1 = MountedEngine.instance().routes(function () {
      this.get("/mounted", { to: "mounted#index" });
    });
    expect(r1).toBeInstanceOf(RouteSet);
    expect(MountedEngine.instance().routes(function () {})).toBe(r1);
    expect(MountedEngine.instance().hasRoutes()).toBe(true);
  });

  it("generators(block) yields a mutable options bag", () => {
    const cfg = new EngineConfiguration();
    cfg.generators((g) => {
      (g as unknown as { orm: string }).orm = "active_record";
    });
    expect(cfg.generators().options.get("trails")).toEqual({ orm: "active_record" });
    expect(cfg.generators().templates).toEqual([]);
  });

  it("railties returns a Trailties collection over registered subclasses", () => {
    class RailtiesEngine extends Engine {}
    Engine.register(RailtiesEngine, fixtureRoot);
    const inst = RailtiesEngine.instance();
    const collection = inst.railties();
    expect(collection).toBeInstanceOf(Trailties);
    expect(Array.from(collection)).toContain(inst);
    expect(collection.minus([inst])).not.toContain(inst);
  });

  it("add_routing_paths registers the routes file and route set on the reloader", async () => {
    class RoutingEngine extends Engine {}
    Engine.register(RoutingEngine, fixtureRoot);
    const engine = RoutingEngine.instance();
    engine.config.setRoot(new URL("./fixtures/boot-app", import.meta.url).pathname);
    const reloader = { paths: [] as string[], routeSets: [] as unknown[], externalRoutes: [] };
    const appRoutes = new RouteSet();

    await engine.initializers
      .find((i) => i.name === "add_routing_paths")!
      .run({ routes: () => appRoutes, routesReloader: () => reloader });

    expect(reloader.paths).toHaveLength(1);
    expect(reloader.paths[0]).toMatch(/config\/routes\.ts$/);
    expect(reloader.routeSets).toEqual([engine.routes()]);
    expect(engine.routes().drawPaths).toEqual(appRoutes.drawPaths);
    expect(String(appRoutes.drawPaths[0])).toMatch(/config\/routes$/);
  });

  it("add_view_paths prepends app/views onto the action_controller load hook", async () => {
    resetLoadHooks();
    class ViewEngine extends Engine {}
    Engine.register(ViewEngine, fixtureRoot);
    const engine = ViewEngine.instance();
    engine.config.setRoot(new URL("./fixtures/boot-app", import.meta.url).pathname);

    await engine.initializers.find((i) => i.name === "add_view_paths")!.run();

    const prepended: string[][] = [];
    runLoadHooks("action_controller", {
      prependViewPath: (views: string[]) => prepended.push(views),
    });
    expect(prepended).toHaveLength(1);
    expect(prepended[0][0]).toMatch(/app\/views$/);
    resetLoadHooks();
  });

  it("add_view_paths renders through the prepended path", async () => {
    resetLoadHooks();
    const { ActionController, ActionView, Request, Response } =
      await import("@blazetrails/actionpack");
    ActionView.Template.registerTemplateHandler("raw", new ActionView.RawHandler());

    class RenderEngine extends Engine {}
    Engine.register(RenderEngine, fixtureRoot);
    const engine = RenderEngine.instance();
    engine.config.setRoot(new URL("./fixtures/boot-app", import.meta.url).pathname);
    await engine.initializers.find((i) => i.name === "add_view_paths")!.run();

    class PostsController extends ActionController.Base {}
    PostsController.layout(false);
    runLoadHooks("action_controller", PostsController);

    const controller = new PostsController();
    controller.setRequestBang(new Request(MockRequest.envFor("/posts")));
    await controller.setResponseBang(await Response.new());
    await controller.render({ action: "index" });
    expect(controller.response.body).toBe("posts#index\n");
    resetLoadHooks();
  });

  describe("remaining Engine initializers", () => {
    let previousEnv: string | undefined;

    beforeEach(() => {
      previousEnv = env.TRAILS_ENV;
      setEnv("TRAILS_ENV", "test");
      loaded.length = 0;
    });
    afterEach(() => {
      setEnv("TRAILS_ENV", previousEnv);
    });

    it("load_environment_config requires config/environments/$env", async () => {
      class EnvironmentEngine extends Engine {}
      Engine.register(EnvironmentEngine, fixtureRoot);
      const engine = EnvironmentEngine.instance();

      await engine.initializers.find((i) => i.name === "load_environment_config")!.run();

      expect(loaded).toEqual(["environments/test"]);
    });

    it("prepend_helpers_path unshifts app/helpers onto the application config", async () => {
      class HelpersEngine extends Engine {}
      Engine.register(HelpersEngine, fixtureRoot);
      const engine = HelpersEngine.instance();
      const app = { config: { helpersPaths: ["existing"] } };

      await engine.initializers.find((i) => i.name === "prepend_helpers_path")!.run(app);

      expect(app.config.helpersPaths).toHaveLength(2);
      expect(app.config.helpersPaths[0]).toMatch(/app\/helpers$/);
      expect(app.config.helpersPaths[1]).toBe("existing");
    });

    it("prepend_helpers_path skips an isolated engine that is not the application", async () => {
      class IsolatedEngine extends Engine {}
      Engine.register(IsolatedEngine, fixtureRoot);
      IsolatedEngine.isolated(true);
      const engine = IsolatedEngine.instance();
      const app = { config: { helpersPaths: [] as string[] } };

      await engine.initializers.find((i) => i.name === "prepend_helpers_path")!.run(app);

      expect(app.config.helpersPaths).toEqual([]);
    });
  });
});

describe("EngineTest", () => {
  it("reports routes as available only if they're actually present", () => {
    class engine extends Engine {
      constructor() {
        super();
        this._routes = undefined;
      }
    }
    Engine.register(engine, fixtureRoot);

    expect(engine.instance().hasRoutes()).toBeFalsy();
  });

  it("application can be subclassed", () => {
    class klass extends Application {
      hello: string;
      constructor() {
        super();
        this.hello = "world";
      }
    }
    Application.register(klass);
    onTestFinished(() => {
      Trails.application = null;
      Application.appClass = null;
    });
    expect(klass.instance().hello).toBe("world");
  });
});
