import { realpathSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MockRequest } from "@blazetrails/rack";
import { Model } from "@blazetrails/activemodel";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Engine } from "../lib/engine.js";
import { Application } from "../lib/application.js";
import { Configuration as TrailtieConfiguration } from "../lib/trailtie/configuration.js";

describe("Engine#buildRequest", () => {
  it("merges env_config and sets routes and engine_script_name on the request", () => {
    class RequestEngine extends Engine {}
    Engine.register(
      RequestEngine,
      new URL("./fixtures/initializer-engine", import.meta.url).pathname,
    );
    const engine = RequestEngine.instance();
    engine.envConfig()["engine.flag"] = "on";
    const env = MockRequest.envFor("/bukkits/posts", { SCRIPT_NAME: "/bukkits" });

    const req = engine.buildRequest(env);

    expect(env["engine.flag"]).toBe("on");
    expect(req.routes).toBe(engine.routes());
    expect(req.engineScriptName(engine.routes())).toBe("/bukkits");
  });

  it("Application#buildRequest records ORIGINAL_FULLPATH and ORIGINAL_SCRIPT_NAME", () => {
    class RequestApp extends Application {}
    Application.register(RequestApp);
    RequestApp.instance().config.secretKeyBase = "b3c631c314c0bbca50c1b2843150fe33";
    const env = MockRequest.envFor("/posts?page=2", { SCRIPT_NAME: "/app" });

    RequestApp.instance().buildRequest(env);

    expect(env["ORIGINAL_FULLPATH"]).toBe("/app/posts?page=2");
    expect(env["ORIGINAL_SCRIPT_NAME"]).toBe("/app");
  });
});

describe("Railtie class-level method_missing", () => {
  it("forwards routes and call to the instance, so RoutesInspector prints a mounted Engine's routes", async () => {
    await import("../lib/trails.js");
    const { RouteSet, RoutesInspector, ConsoleFormatter } = await import("@blazetrails/actionpack");
    class BlogEngine extends Engine {
      static inspect(): string {
        return "Blog::Engine";
      }
    }
    Engine.register(BlogEngine, new URL("./fixtures/initializer-engine", import.meta.url).pathname);
    const blog = BlogEngine as unknown as typeof BlogEngine & Pick<Engine, "routes">;
    expect(blog.routes()).toBe(BlogEngine.instance().routes());
    blog.routes().draw(function () {
      this.get("/cart", { to: "cart#show" });
    });

    const set = new RouteSet();
    set.draw(function () {
      this.mount(BlogEngine as never, undefined, { at: "/blog", as: "blog" });
    });
    const output = new RoutesInspector(set.routes()).format(new ConsoleFormatter.Sheet());

    expect(output).toContain("Routes for Blog::Engine:");
    expect(output).toContain("cart GET  /cart(.:format) cart#show");
  });
});

describe("Engine.isolate_namespace", () => {
  it("names the engine after the module, scopes its routes and defines the module's railtie readers", () => {
    class IsolatedEngine extends Engine {}
    Engine.register(
      IsolatedEngine,
      new URL("./fixtures/initializer-engine", import.meta.url).pathname,
    );
    const mod: Parameters<typeof Engine.isolateNamespace>[0] = { name: "Blog::Admin" };
    IsolatedEngine.isolateNamespace(mod);
    const routes = IsolatedEngine.instance().routes();

    expect(IsolatedEngine.engineName()).toBe("blog_admin");
    expect(IsolatedEngine.isolated()).toBe(true);
    expect(routes.defaultScope).toEqual({ module: "blog/admin" });
    expect(mod.railtieNamespace!()).toBe(IsolatedEngine);
    expect(mod.tableNamePrefix).toBe("blog_admin_");
    expect(mod.isUseRelativeModelNaming!()).toBe(true);
    expect(mod.trailtieRoutesUrlHelpers!()).toBe(routes.urlHelpers());
  });

  it("reaches a model under the seated namespace through module_parents", () => {
    class ShopEngine extends Engine {}
    Engine.register(ShopEngine, new URL("./fixtures/initializer-engine", import.meta.url).pathname);
    const Shop: Parameters<typeof Engine.isolateNamespace>[0] = { name: "Shop" };
    constSet(TopLevel, "Shop", Shop);
    ShopEngine.isolateNamespace(Shop);
    class Product extends Model {}
    constSet(Shop, "Product", Product);

    expect(Product.modelName.name).toBe("Shop::Product");
    expect(Product.modelName.paramKey).toBe("product");
    expect(Product.modelName.routeKey).toBe("products");
    expect(Product.modelName.singularRouteKey).toBe("product");
    expect(Product.modelName.i18nKey).toBe("shop/product");
  });
});

describe("Engine.findRoot", () => {
  it("stops at a package root that has a package.json and no lib", () => {
    const src = new URL("../lib/", import.meta.url).pathname;
    expect(Engine.findRoot(src).toString()).toBe(
      new URL("../", import.meta.url).pathname.replace(/\/$/, ""),
    );
  });

  it("does not take an application's root for an engine bundled into it", async () => {
    const root = await mkdtemp(join(realpathSync(tmpdir()), "trails-bundled-engine-"));
    try {
      const assets = join(root, "dist-vite", "assets");
      await mkdir(assets, { recursive: true });
      await writeFile(join(root, "package.json"), "{}");
      await writeFile(join(root, "config.ts"), "");
      expect(Engine.findRoot(assets).toString()).toBe(assets);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe("Application.findRoot", () => {
  it("finds a root a compiled tree marks with config.js, and prefers config.ts", async () => {
    const root = await mkdtemp(join(realpathSync(tmpdir()), "trails-find-root-"));
    try {
      await mkdir(join(root, "config"));
      await writeFile(join(root, "config.js"), "");
      expect(Application.findRoot(join(root, "config")).toString()).toBe(root);
      await mkdir(join(root, "config", "inner"));
      await writeFile(join(root, "config", "config.ts"), "");
      expect(Application.findRoot(join(root, "config", "inner")).toString()).toBe(
        join(root, "config"),
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe("Engine#config paths", () => {
  it("points a package-shipped engine's lib path at the directory it was called from", async () => {
    class PackageEngine extends Engine {}
    const out = new URL("./fixtures/package-engine/out", import.meta.url).pathname;
    Engine.register(PackageEngine, out);

    const paths = PackageEngine.instance().paths();
    const root = new URL("./fixtures/package-engine", import.meta.url).pathname;
    expect(paths.loadPaths()).toEqual([out]);
    expect(paths.get("lib/tasks")!.expanded()).toEqual([`${out}/tasks/sample.rake.js`]);
    expect(paths.get("lib/assets")!.expanded()).toEqual([`${root}/lib/assets`]);
  });

  it("points a checkout engine loaded from dist at dist, not at the lib beside it", async () => {
    const root = await mkdtemp(join(realpathSync(tmpdir()), "trails-dist-engine-"));
    try {
      for (const dir of ["lib", "dist"]) await mkdir(join(root, dir));
      await writeFile(join(root, "package.json"), "{}");
      class DistEngine extends Engine {}
      Engine.register(DistEngine, join(root, "dist"));
      expect(DistEngine.instance().paths().loadPaths()).toEqual([join(root, "dist")]);
      class SourceEngine extends Engine {}
      Engine.register(SourceEngine, join(root, "lib"));
      expect(SourceEngine.instance().paths().loadPaths()).toEqual([join(root, "lib")]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("leaves lib alone for an engine declared outside it", async () => {
    const root = realpathSync(await mkdtemp(join(tmpdir(), "engine-lib-")));
    try {
      for (const dir of ["lib", "config"]) await mkdir(join(root, dir));
      await writeFile(join(root, "package.json"), "{}");
      class ConfigEngine extends Engine {}
      Engine.register(ConfigEngine, join(root, "config"));
      expect(ConfigEngine.instance().paths().get("lib")!.expanded()).toEqual([join(root, "lib")]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe("Engine.register eager_load_namespaces", () => {
  it("lists an engine registered twice only once", () => {
    class TwiceEngine extends Engine {}
    Engine.register(TwiceEngine, "/");
    Engine.register(TwiceEngine, "/");
    expect(TrailtieConfiguration.eagerLoadNamespaces.filter((e) => e === TwiceEngine)).toHaveLength(
      1,
    );
  });
});

describe("Engine lib/tasks", () => {
  it("loads only *.rake task files from an engine's lib/tasks", async () => {
    class TasksEngine extends Engine {}
    const root = new URL("./fixtures/tasks-engine", import.meta.url).pathname;
    Engine.register(TasksEngine, root);

    expect(TasksEngine.instance().paths().get("lib/tasks")!.existent()).toEqual([
      `${root}/lib/tasks/sample.rake.ts`,
    ]);
  });
});

describe("Engine#loadServer awaits server blocks", () => {
  const fixtureRoot = new URL("./fixtures/initializer-engine", import.meta.url).pathname;

  it("awaits each server block, in registration order, before it resolves", async () => {
    class AsyncServerEngine extends Engine {}
    Engine.register(AsyncServerEngine, fixtureRoot);
    const seen: string[] = [];
    AsyncServerEngine.server(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      seen.push("first");
    });
    AsyncServerEngine.server(() => {
      seen.push("second");
    });
    await AsyncServerEngine.instance().loadServer();
    expect(seen).toEqual(["first", "second"]);
  });

  it("rejects with a server block's error", async () => {
    class FailingServerEngine extends Engine {}
    Engine.register(FailingServerEngine, fixtureRoot);
    FailingServerEngine.server(async () => {
      throw new Error("no database");
    });
    await expect(FailingServerEngine.instance().loadServer()).rejects.toThrow("no database");
  });
});
