import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { MockRequest } from "@blazetrails/rack";
import { ActionController, RouteSet } from "@blazetrails/actionpack";
import { LazyRouteSet } from "../../lib/engine/lazy-route-set.js";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { Methods } from "@blazetrails/rack-test";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import { rbModMethodDefined, rbObjRespondTo, TopLevel } from "@blazetrails/ruby-compat/object";
import { rbModRemoveConst } from "@blazetrails/ruby-compat/variable";
import { Trails } from "../../lib/trails.js";
import type { Engine } from "../../lib/engine.js";
import { constGet } from "@blazetrails/ruby-compat/variable";
import type { Generation } from "../support/isolation/abstract-unit.js";
import "../support/isolation/abstract-unit.js";

interface LazyRouteSetTest extends Omit<Generation, "buildApp"> {
  get(path: string): Promise<{ status: number }>;
}

class LazyRouteSetTest extends TestCase {
  async buildApp(): Promise<void> {
    await (TestCase.prototype as unknown as Generation).buildApp.call(this as never);
    const model = (name: string) =>
      `import { Base } from "@blazetrails/activerecord"; export class ${name} extends Base {}`;
    await this.appFile("app/models/user.ts", model("User"));
    await this.appFile(
      "config/routes.ts",
      `import { Trails } from "@blazetrails/trailties";
import { constGet, TopLevel } from "@blazetrails/ruby-compat";
Trails.application.routes().draw(function () {
  this.root({ to: () => [200, {}, []] });
  this.resources("products");
  this.resources("users", { module: "trails/engine/lazy_route_set_test" });
  this.resolve("Comment", () => "https://example.org");
  this.mount(constGet(TopLevel, "Plugin::Engine"), undefined, { at: "/plugin" });
});
`,
    );
    await this.buildEngine(model("Post"));
  }

  async buildEngine(post: string): Promise<void> {
    await this.engine("plugin", async (plugin) => {
      await plugin.write("app/models/post.ts", post);
      await plugin.write(
        "lib/plugin.ts",
        `import { Engine as TrailsEngine } from "@blazetrails/trailties";
import { constSet, TopLevel } from "@blazetrails/ruby-compat";
export const Plugin = { name: "Plugin" };
constSet(TopLevel, "Plugin", Plugin);
export class Engine extends TrailsEngine {}
constSet(Plugin, "Engine", Engine);
TrailsEngine.register(Engine, import.meta.dirname);
`,
      );
      await plugin.write(
        "config/routes.ts",
        `import { constGet, TopLevel } from "@blazetrails/ruby-compat";
constGet(TopLevel, "Plugin::Engine").routes().draw(function () {
  this.root({ to: () => [200, {}, []] });
  this.resources("posts");
});
`,
      );
    });
  }

  mountedHelpers(): Record<string, unknown> {
    const klass = class {};
    include(klass, Trails.application!.routes().mountedHelpers());
    return new klass() as Record<string, unknown>;
  }

  urlAndMountedHelpers(): Record<string, unknown> {
    const klass = class {};
    include(klass, Trails.application!.routes().urlHelpers());
    include(klass, Trails.application!.routes().mountedHelpers());
    return new klass() as Record<string, unknown>;
  }

  engineUrlHelpers(): { rootPath(): string; urlFor(options: object): string } {
    const engine = constGet(TopLevel, "Plugin::Engine") as typeof Engine;
    return engine.instance().routes().urlHelpers() as never;
  }
}
include(LazyRouteSetTest, Isolation);
include(LazyRouteSetTest, Methods);
registerSpecType(/^Engine::LazyRouteSetTest$/, LazyRouteSetTest);

class StubController extends ActionController.Base {
  static actionEncodingTemplate(): null {
    return null;
  }
}

function assertOperator(o1: object, operator: "respond_to?", o2: string): void;
function assertOperator(o1: string, operator: "in", o2: object): void;
function assertOperator(
  o1: object | string,
  operator: "respond_to?" | "in",
  o2: string | object,
): void {
  const result =
    operator === "in" ? (o1 as string) in (o2 as object) : rbObjRespondTo(o1, o2 as string);
  expect(result, `Expected ${String(o1)} to be ${operator} ${String(o2)}`).toBe(true);
}

function assertNotOperator(o1: string, operator: "in", o2: object): void {
  expect(o1 in o2, `Expected ${o1} to not be ${operator} ${String(o2)}`).toBe(false);
}

describe("Engine", () => {
  describe("LazyRouteSetTest", () => {
    let routes: LazyRouteSet;
    let reload: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      routes = new LazyRouteSet();
      reload = vi.fn((): boolean | null => true);
      Trails.application = { reloadRoutesUnlessLoaded: reload } as never;
      constSet(TopLevel, "PostsController", StubController);
    });

    afterEach(() => {
      Trails.application = null;
      vi.restoreAllMocks();
    });

    it("reloads routes when draw is called", () => {
      routes.draw(function () {});
      expect(reload).toHaveBeenCalledTimes(1);
    });

    it("reloads routes when recognize_path is called", () => {
      routes.draw(function () {
        this.get("/posts", { to: "posts#index" });
      });
      expect(routes.recognizePath("/posts")).toEqual({ controller: "posts", action: "index" });
    });

    it("reloads routes when recognize_path_with_request is called", () => {
      routes.draw(function () {
        this.get("/posts", { to: "posts#index" });
      });
      const path = "/posts";
      const req = routes.makeRequest(MockRequest.envFor(path));

      expect(routes.recognizePathWithRequest(req, path, {})).toEqual({
        controller: "posts",
        action: "index",
      });
    });

    it("reloads routes when generate_extras is called", () => {
      routes.draw(function () {
        this.get("/posts", { to: "posts#index", as: "posts" });
      });
      reload.mockClear();
      routes.generateExtras({ useRoute: "posts" });
      expect(reload).toHaveBeenCalledTimes(1);
    });

    it("reloads routes when call is invoked", async () => {
      const superCall = vi
        .spyOn(RouteSet.prototype, "call")
        .mockResolvedValue([200, {}, []] as never);
      reload.mockClear();
      await routes.call({ REQUEST_METHOD: "GET", PATH_INFO: "/" });
      expect(reload).toHaveBeenCalledTimes(1);
      expect(superCall).toHaveBeenCalledTimes(1);
    });

    it("reloads routes when url helpers are invoked", () => {
      const mod = routes.generateUrlHelpers(true) as unknown as {
        urlFor: (o: Record<string, unknown>) => string;
      };
      expect(() => mod.urlFor({ host: "example.com" })).toThrow();
      expect(reload).toHaveBeenCalled();
    });

    it("tolerates a missing application", () => {
      Trails.application = null;
      expect(() => routes.draw(function () {})).not.toThrow();
    });

    function loadRoutesLazily(): void {
      let loaded = false;
      reload.mockImplementation(() => {
        if (loaded) return null;
        loaded = true;
        routes.draw(function () {
          this.root({ to: () => [200, {}, []] });
          this.resources("products");
          this.resolve("Comment", () => "https://example.org");
        });
        return true;
      });
    }

    it("app lazily loads routes when invoking url helpers", () => {
      loadRoutesLazily();
      const appUrlHelpers = routes.urlHelpers() as unknown as { rootPath(): string };

      assertNotOperator("rootPath", "in", appUrlHelpers);
      expect(appUrlHelpers.rootPath()).toBe("/");
    });

    it("app lazily loads routes when checking respond_to?", () => {
      loadRoutesLazily();
      const appUrlHelpers = routes.urlHelpers();

      assertNotOperator("rootPath", "in", appUrlHelpers);
      assertOperator(appUrlHelpers, "respond_to?", "rootPath");
    });

    it("app lazily loads routes when making a request", async () => {
      loadRoutesLazily();
      const appUrlHelpers = routes.urlHelpers();

      assertNotOperator("rootPath", "in", appUrlHelpers);
      const response = await routes.call(MockRequest.envFor("/"));
      expect(response[0]).toBe(200);
    });

    it("app lazily loads routes when polymorphic_url is called", () => {
      class Comment {}
      constSet(TopLevel, "Comment", Comment);
      onTestFinished(() => {
        rbModRemoveConst(TopLevel, "Comment");
      });
      loadRoutesLazily();
      const appUrlHelpers = routes.urlHelpers() as unknown as {
        polymorphicUrl(record: object): string;
      };

      expect(appUrlHelpers.polymorphicUrl(new Comment())).toMatch("https://example.org");
    });

    it("app lazily loads routes when url_for is used", () => {
      loadRoutesLazily();
      const appUrlHelpers = routes.urlHelpers() as unknown as {
        urlFor(o: Record<string, unknown>): string;
      };

      assertNotOperator("productsPath", "in", appUrlHelpers);
      expect(
        appUrlHelpers.urlFor({ controller: "products", action: "index", onlyPath: true }),
      ).toBe("/products");
      assertOperator("productsPath", "in", appUrlHelpers);
    });

    it("new_with_config builds an instance of the receiving subclass", () => {
      expect(LazyRouteSet.newWithConfig({})).toBeInstanceOf(LazyRouteSet);
      expect(RouteSet.newWithConfig({})).not.toBeInstanceOf(LazyRouteSet);
    });
  });
});

describe("Engine", () => {
  describe("LazyRouteSetTest", { timeout: 240_000 }, () => {
    let t: LazyRouteSetTest;
    beforeEach(async () => {
      t = new LazyRouteSetTest("test");
      await t.buildApp();
    });

    afterEach(async () => {
      await t.teardownApp();
      Trails.application = null;
      Trails.appClass = null;
    });

    it("engine lazily loads routes when invoking url helpers", async () => {
      await t.bootTrails();
      assertNotOperator("rootPath", "in", t.engineUrlHelpers());
      expect(t.engineUrlHelpers().rootPath()).toBe("/plugin/");
    });

    it("engine lazily loads routes when checking respond_to?", async () => {
      await t.bootTrails();
      assertNotOperator("rootPath", "in", t.engineUrlHelpers());
      assertOperator(t.engineUrlHelpers(), "respond_to?", "rootPath");
    });

    it("engine lazily loads routes when making a request", async () => {
      await t.bootTrails();
      assertNotOperator("rootPath", "in", t.engineUrlHelpers());
      expect((await t.get("/plugin/")).status).toBe(200);
    });

    it("engine lazily loads routes when url_for is used", async () => {
      await t.bootTrails();
      assertNotOperator("pluginPostsPath", "in", t.engineUrlHelpers());
      const options = { controller: "posts", action: "index", onlyPath: true };
      expect(t.engineUrlHelpers().urlFor(options)).toBe("/plugin/posts");
      assertNotOperator("pluginPostsPath", "in", t.engineUrlHelpers());
    });

    it("railties can access lazy routes", async () => {
      await t.appFile(
        "config/application.ts",
        `
import { Trailtie } from "@blazetrails/trailties";
class MyRailtie extends Trailtie {
  static {
    Trailtie.register(this);
    this.initializer("some_railtie_init", (app) => app.routes());
  }
}
`,
        "a",
      );
      await t.bootTrails();
      expect(Trails.application!.routes() instanceof LazyRouteSet).toBeTruthy();
    });

    it("mounted helpers lazily load routes", async () => {
      await t.bootTrails();

      const helpers = t.mountedHelpers() as {
        pluginEngine: { postsPath(): string };
        mainApp: { rootPath(): string };
      };

      assertNotOperator(
        "pluginEngine",
        "in",
        Trails.application!.routes().mountedHelpers().prototype,
      );
      expect(helpers.pluginEngine.postsPath()).toBe("/plugin/posts");
      expect(helpers.mainApp.rootPath()).toBe("/");
    });

    it("mounted helpers lazily load routes when checking respond_to?", async () => {
      await t.bootTrails();

      const helpers = t.mountedHelpers();

      assertNotOperator(
        "pluginEngine",
        "in",
        Trails.application!.routes().mountedHelpers().prototype,
      );
      assertOperator(helpers, "respond_to?", "pluginEngine");
    });

    it("unrelated missing methods on mounted helpers still raise NoMethodError", async () => {
      await t.bootTrails();

      const helpers = t.mountedHelpers() as { notAMountedHelper(): unknown };

      expect(() => helpers.notAMountedHelper()).toThrow();
      expect(rbObjRespondTo(helpers, "toAry")).toBeFalsy();
    });

    it("url helpers still lazily load routes when mounted helpers are included in the same class", async () => {
      await t.bootTrails();

      expect((t.urlAndMountedHelpers() as { rootPath(): string }).rootPath()).toBe("/");
    });

    it("url helpers still lazily load routes on respond_to? when mounted helpers are included in the same class", async () => {
      await t.bootTrails();

      assertOperator(t.urlAndMountedHelpers(), "respond_to?", "rootPath");
    });

    it("mounted helpers module of the lazy route set exposes helpers defined by mount", async () => {
      await t.bootTrails();

      Trails.application!.reloadRoutesUnlessLoaded();

      expect(
        rbModMethodDefined(Trails.application!.routes().mountedHelpers(), "mainApp"),
      ).toBeTruthy();
      expect(
        rbModMethodDefined(Trails.application!.routes().mountedHelpers(), "pluginEngine"),
      ).toBeTruthy();
      expect(
        rbModMethodDefined(Trails.application!.routes().mountedHelpers(), "urlOptions"),
      ).toBeFalsy();
    });

    it("integration tests can call a mounted helper before any request", async () => {
      await t.appFile(
        "test/integration/mounted-helper.test.ts",
        `import "../test-helper.js";
import { describe, it, expect } from "vitest";
import { IntegrationTest } from "@blazetrails/actionpack/testing";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";

export class MountedHelperTest extends IntegrationTest {
  static {
    constSet(TopLevel, "MountedHelperTest", this);
  }
}

describe("MountedHelperTest", () => {
  it<{ testCase: MountedHelperTest & { pluginEngine: { postsPath(): string } } }>(
    "mounted helper resolves before first request",
    ({ testCase: t }) => {
      expect(t.pluginEngine.postsPath()).toBe("/plugin/posts");
    },
  );
});

`,
      );

      const output = await t.trails("test", "test/integration/mounted-helper.test.ts");
      expect(output).toMatch(/0 failures, 0 errors/);
    });

    // PERMANENT-SKIP: docs/porting/out-of-scope.md, "Core extensions are not installed on native prototypes"
    it.skip("including url_helpers into Object does not load routes on unrelated methods", () => {});

    // PERMANENT-SKIP: packages/trailties/CLAUDE.md, "`method_missing` definers in this package"
    it.skip("concurrent requests during the first route load wait for routes to be fully drawn", () => {});

    // PERMANENT-SKIP: packages/trailties/CLAUDE.md, "`method_missing` definers in this package"
    it.skip("url helpers called while another thread draws the routes wait for the draw", () => {});

    // PERMANENT-SKIP: packages/trailties/CLAUDE.md, "`method_missing` definers in this package"
    it.skip("respond_to? on url helpers called while another thread draws the routes waits for the draw", () => {});

    it("plain route sets keep the shared mounted helpers module without lazy hooks", async () => {
      await t.bootTrails();

      const shared = RouteSet.MountedHelpers;

      expect(Trails.application!.routes().mountedHelpers()).toEqual(LazyRouteSet.MountedHelpers);
      expect(new RouteSet().mountedHelpers()).toEqual(shared);
      expect(Object.getOwnPropertyNames(shared.prototype)).not.toContain("methodMissing");
      expect(Object.getOwnPropertyNames(shared.prototype)).not.toContain("respondToMissing");
    });
  });
});
