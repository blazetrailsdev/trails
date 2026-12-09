import { constSetPath } from "../../support/const-set-path.js";
import { camelize } from "@blazetrails/activesupport";
import { constDefined } from "@blazetrails/ruby-compat/include";
import { rbModMethodDefined } from "@blazetrails/ruby-compat/object";
import { constGet, rbModRemoveConst } from "@blazetrails/ruby-compat/variable";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { TopLevel } from "@blazetrails/activesupport";
import { Engine } from "@blazetrails/trailties/engine";
import { Trailtie } from "@blazetrails/trailties/trailtie";

import {
  Constraints,
  Mapper,
  Scope,
  type ConstraintsRequest,
  type MountableApp,
} from "../../../lib/action-dispatch/routing/mapper.js";
import { RouteSet } from "../../../lib/action-dispatch/routing/route-set.js";
import type { Request } from "../../../lib/action-dispatch/http/request.js";
import { X_CASCADE } from "../../../lib/action-dispatch/constants.js";
import { deprecator } from "../../../lib/action-dispatch/deprecator.js";
import { Base } from "../../../lib/action-controller/base.js";

function fakeRequest(): ConstraintsRequest & Request {
  return {
    env: { PATH_INFO: "/" },
    pathParameters: { id: "1" },
  } as unknown as ConstraintsRequest & Request;
}

describe("ActionDispatch::Routing::Mapper::Constraints", () => {
  it("CALL dispatches an app's own call member with the env", async () => {
    const req = fakeRequest();
    const app = { call: (env: unknown) => ["called", env] };
    const c = new Constraints(app, [], Constraints.CALL);
    expect(await c.serve(req)).toEqual(["called", req.env]);
  });

  it("hands each constraint the arguments its arity asks for", () => {
    const req = fakeRequest();
    const seen: unknown[][] = [];
    const zero = () => (seen.push([]), true);
    const one = (r: unknown) => (seen.push([r]), true);
    const two = (params: unknown, r: unknown) => (seen.push([params, r]), true);
    expect(new Constraints({}, [zero, one, two], Constraints.SERVE).matches(req)).toBe(true);
    expect(seen).toEqual([[], [req], [req.pathParameters, req]]);
  });

  it("reads arity off the call method of a call-answering object", () => {
    const req = fakeRequest();
    let args: unknown[] = [];
    const constraint = {
      call(params: unknown, r: unknown) {
        args = [params, r];
        return true;
      },
    };
    expect(new Constraints({}, [constraint], Constraints.SERVE).matches(req)).toBe(true);
    expect(args).toEqual([req.pathParameters, req]);
  });

  it("prefers an explicit arity over the callable's own", () => {
    const req = fakeRequest();
    let args: unknown[] = [];
    const constraint = Object.assign((...a: unknown[]) => ((args = a), true), { arity: 1 });
    expect(new Constraints({}, [constraint], Constraints.SERVE).matches(req)).toBe(true);
    expect(args).toEqual([req]);
  });

  it("falls back to call when matches? is falsy", () => {
    const constraint = { matches: () => false, call: () => true };
    expect(new Constraints({}, [constraint], Constraints.SERVE).matches(fakeRequest())).toBe(true);
  });

  it("CALL invokes a function app and a call-answering app with env", async () => {
    const req = fakeRequest();
    const fn = (env: unknown) => ["fn", env];
    const obj = { call: (env: unknown) => ["obj", env] };
    expect(await new Constraints(fn, [], Constraints.CALL).serve(req)).toEqual(["fn", req.env]);
    expect(await new Constraints(obj, [], Constraints.CALL).serve(req)).toEqual(["obj", req.env]);
  });

  it("SERVE hands the request to the app's serve and is a dispatcher", async () => {
    const req = fakeRequest();
    const app = { serve: (r: unknown) => ["served", r] };
    const serve = new Constraints(app, [], Constraints.SERVE);
    expect(await serve.serve(req)).toEqual(["served", req]);
    expect(serve.dispatcher()).toBe(true);
    expect(new Constraints(app, [], Constraints.CALL).dispatcher()).toBe(false);
  });

  it("cascades with X-Cascade: pass when a constraint rejects the request", async () => {
    const app = { serve: () => ["served"] };
    const c = new Constraints(app, [() => false], Constraints.SERVE);
    expect(await c.serve(fakeRequest())).toEqual([404, { [X_CASCADE]: "pass" }, []]);
  });

  it("unwraps a Constraints app, appending its constraints", () => {
    const app = { serve: () => ["served"] };
    const outer = () => true;
    const inner = () => true;
    const wrapped = new Constraints(
      new Constraints(app, [inner], Constraints.SERVE),
      [outer],
      Constraints.SERVE,
    );
    expect(wrapped.app()).toBe(app);
    expect(wrapped.constraints).toEqual([outer, inner]);
  });
});

describe("Mapper#nested under a singleton resource", () => {
  it("constrains the nested param as SingletonResource#nested_param names it", () => {
    const set = new RouteSet();
    const m = new Mapper(set);
    let nestedConstraints: unknown;
    m.resource("session", { constraints: { id: /\d+/ } }, () => {
      m.resources("infos");
      m.nested(() => {
        nestedConstraints = m._scope.get("constraints");
      });
    });
    const index = set
      .routes()
      .routes.find(
        (r) => r.defaults.action === "index" && String(r.defaults.controller).endsWith("infos"),
      );
    expect(index?.path.spec.toString()).toBe("/session/infos(.:format)");
    expect(index?.name).toBe("session_infos");
    expect((nestedConstraints as Record<string, unknown>)["session_id"]).toEqual(/\d+/);
  });
});

describe("Mapper#match hash form and multi-path arms", () => {
  it("takes the route path from the one key that is not a Symbol", () => {
    const set = new RouteSet();
    new Mapper(set).match({ "/foo": "posts#index", ":via": "get" });
    const [route] = set.routes().routes;
    expect(route.path.spec.toString()).toBe("/foo(.:format)");
    expect(route.defaults.controller).toBe("posts");
    expect(route.defaults.action).toBe("index");
  });

  it("keys a multi-word Symbol option by its camelCase name", () => {
    const m = new Mapper(new RouteSet());
    let received: unknown;
    vi.spyOn(m, "mapMatch").mockImplementation((_paths, options) => void (received = options));
    m.match({ "/foo": "posts#index", ":via": "get", ":path_names": { new: "nuevo" } });
    expect(received).toEqual({
      via: "get",
      pathNames: { new: "nuevo" },
      to: "posts#index",
    });
  });

  it("leaves a second String key as it is", () => {
    const m = new Mapper(new RouteSet());
    let received: unknown;
    vi.spyOn(m, "mapMatch").mockImplementation((_paths, options) => void (received = options));
    m.match({ "/foo": "posts#index", extra: "x", ":via": "get" });
    expect(received).toEqual({ extra: "x", via: "get", to: "posts#index" });
  });

  it("raises when no route path is specified", () => {
    expect(() => new Mapper(new RouteSet()).match({ ":to": "posts#index", ":via": "get" })).toThrow(
      "Route path not specified",
    );
  });

  it("maps a Symbol to onto :action and a String to without # onto :controller", () => {
    const set = new RouteSet();
    const m = new Mapper(set);
    m.controller("posts", () => m.match({ "/all": ":index", ":via": "get" }));
    m.match({ "/comments/:action": "comments", ":via": "get" });
    const [all, comments] = set.routes().routes;
    expect([all.defaults.controller, all.defaults.action]).toEqual(["posts", "index"]);
    expect(comments.defaults.controller).toBe("comments");
  });

  it("maps every path of the multi-path form and warns that it is deprecated", () => {
    const set = new RouteSet();
    const warnings: string[] = [];
    const m = new Mapper(set);
    const dep = deprecator();
    const previous = dep.behavior;
    dep.behavior = (message: unknown) => void warnings.push(String(message));
    try {
      m.match("/one", "/two", { to: "posts#index", via: "get" });
    } finally {
      dep.behavior = previous;
    }
    expect(set.routes().routes.map((r) => r.path.spec.toString())).toEqual([
      "/one(.:format)",
      "/two(.:format)",
    ]);
    expect(warnings[0]).toContain("Mapping a route with multiple paths is deprecated");
  });
});

describe("Mapper HTTP verb helpers forward args through map_method", () => {
  it("draws the hash form through match's hash arm", () => {
    const set = new RouteSet();
    const m = new Mapper(set);
    expect(m.get({ "/foo": "posts#index" })).toBe(m);
    const [route] = set.routes().routes;
    expect(route.path.spec.toString()).toBe("/foo(.:format)");
    expect(route.verb).toBe("GET");
    expect([route.defaults.controller, route.defaults.action]).toEqual(["posts", "index"]);
  });

  it("maps every path of the multi-path form", () => {
    const set = new RouteSet();
    const m = new Mapper(set);
    const dep = deprecator();
    const previous = dep.behavior;
    dep.behavior = () => {};
    try {
      m.post("/one", "/two", { to: "posts#create" });
    } finally {
      dep.behavior = previous;
    }
    expect(set.routes().routes.map((r) => [r.verb, r.path.spec.toString()])).toEqual([
      ["POST", "/one(.:format)"],
      ["POST", "/two(.:format)"],
    ]);
  });

  it("connect maps GET and CONNECT", () => {
    const set = new RouteSet();
    new Mapper(set).connect("/live", { to: "live#index" });
    expect(set.routes().routes[0].verb).toBe("GET|CONNECT");
  });
});

describe("Mapper::Scope", () => {
  it("root is the ROOT sentinel; isRoot reports children of ROOT", () => {
    expect(Scope.ROOT.isNull()).toBe(false);
    const child = new Scope({ path: "/admin" });
    expect(child.isRoot()).toBe(true);
    expect(child.isNull()).toBe(false);
  });

  it("newChild merges over parent frame and inherits scopeLevel", () => {
    const a = new Scope({ path: "/admin", as: "admin" }, Scope.ROOT, "resources");
    const b = a.new({ as: "users" });
    expect(b.get("path")).toBe("/admin");
    expect(b.get("as")).toBe("users");
    expect(b.scopeLevel).toBe("resources");
    expect(b.parent).toBe(a);
  });

  it("newLevel preserves frame, changes scopeLevel", () => {
    const a = new Scope({ path: "/admin" }, Scope.ROOT, "resources");
    const b = a.newLevel("nested");
    expect(b.get("path")).toBe("/admin");
    expect(b.scopeLevel).toBe("nested");
    expect(b.isNested()).toBe(true);
  });

  it("scope-level predicates match Rails RESOURCE_SCOPES / RESOURCE_METHOD_SCOPES", () => {
    expect(new Scope({}, Scope.ROOT, "resource").isResourceScope()).toBe(true);
    expect(new Scope({}, Scope.ROOT, "resources").isResourceScope()).toBe(true);
    expect(new Scope({}, Scope.ROOT, "member").isResourceScope()).toBe(false);
    expect(new Scope({}, Scope.ROOT, "collection").isResourceMethodScope()).toBe(true);
    expect(new Scope({}, Scope.ROOT, "member").isResourceMethodScope()).toBe(true);
    expect(new Scope({}, Scope.ROOT, "new").isResourceMethodScope()).toBe(true);
    expect(new Scope({}, Scope.ROOT, "nested").isResourceMethodScope()).toBe(false);
  });

  it("actionName returns Rails-ordered tuples per scope level", () => {
    const s = (lvl: Parameters<Scope["newLevel"]>[0]) => new Scope({}, Scope.ROOT, lvl);
    expect(s("nested").actionName("np", "pre", "coll", "mem")).toEqual(["np", "pre"]);
    expect(s("collection").actionName("np", "pre", "coll", "mem")).toEqual(["pre", "np", "coll"]);
    expect(s("new").actionName("np", "pre", "coll", "mem")).toEqual(["pre", "new", "np", "mem"]);
    expect(s("member").actionName("np", "pre", "coll", "mem")).toEqual(["pre", "np", "mem"]);
    expect(s("root").actionName("np", "pre", "coll", "mem")).toEqual(["np", "coll", "pre"]);
    expect(s(null).actionName("np", "pre", "coll", "mem")).toEqual(["np", "mem", "pre"]);
  });

  it("each yields each frame up to (not including) ROOT", () => {
    const a = new Scope({ path: "/a" });
    const b = a.new({ as: "b" });
    const c = b.new({ controller: "c" });
    const nodes: Scope[] = [];
    c.each((node) => nodes.push(node));
    expect(nodes).toEqual([c, b, a]);
    expect(c.findAll((node) => node.frame.controller)).toEqual([c]);
    expect(Scope.ROOT.findAll(() => true)).toEqual([]);
  });
});

describe("ActionDispatch::Routing::Mapper::Resources inflection", () => {
  it("singularizes resources :people through the ActiveSupport inflector (mapper.rb:1228-1230)", () => {
    const routes = new RouteSet();
    routes.draw(function () {
      this.resources("people");
    });
    expect(routes.namedRoutes.isKey("person")).toBe(true);
    expect(routes.namedRoutes.isKey("people")).toBe(true);
    expect(routes.namedRoutes.isKey("edit_person")).toBe(true);
    expect(routes.namedRoutes.isKey("people_index")).toBe(false);
    expect(routes.fromRequirements({ controller: "people", action: "index" })?.name).toBe("people");
  });

  it("pluralizes a singleton resource's controller through the ActiveSupport inflector (mapper.rb:1298-1300)", () => {
    const routes = new RouteSet();
    routes.draw(function () {
      this.resource("person");
    });
    expect(routes.fromRequirements({ controller: "people", action: "show" })?.name).toBe("person");
  });
});

describe("Mapper::Mapping#build_conditions", () => {
  it("keeps only constraints naming a public Request method", () => {
    const set = new RouteSet();
    new Mapper(set).get("/foo", {
      to: "posts#index",
      constraints: { ip: "127.0.0.1", hasOwnProperty: "x" },
    });
    const [route] = set.routes().routes;
    expect(Object.keys(route.conditions)).toContain("ip");
    expect(Object.keys(route.conditions)).not.toContain("hasOwnProperty");
  });

  it("keeps a constraint naming a Rails-private Request method", () => {
    const set = new RouteSet();
    new Mapper(set).get("/foo", {
      to: "posts#index",
      constraints: { checkMethod: "GET" },
    });
    const [route] = set.routes().routes;
    expect(Object.keys(route.conditions)).toContain("checkMethod");
  });
});

describe("Mapper#trails_app?", () => {
  it("answers app < Trails::Railtie (mapper.rb:657-659)", () => {
    class App extends Trailtie {}
    const trails = TopLevel.Trails;
    TopLevel.Trails = { Trailtie } as never;
    try {
      const mapper = new Mapper(new RouteSet());
      expect(mapper.isTrailsApp(App as unknown as MountableApp)).toBe(true);
      expect(mapper.isTrailsApp(Trailtie as unknown as MountableApp)).toBe(false);
      expect(mapper.isTrailsApp(new App() as unknown as MountableApp)).toBe(false);
      expect(mapper.isTrailsApp(() => [200, {}, []] as never)).toBe(false);
    } finally {
      TopLevel.Trails = trails;
    }
  });
});

describe("Mapper#mount", () => {
  it("names a Rails app mounted with no :as after its railtie_name (mapper.rb:629,661-663)", () => {
    class ShorthandApp extends Engine {
      private static _routes?: RouteSet;

      static {
        Engine.register(this);
      }

      static routes(): RouteSet {
        return (this._routes ??= new RouteSet());
      }
    }
    const trails = TopLevel.Trails;
    TopLevel.Trails = { Engine, Trailtie } as never;
    try {
      const set = new RouteSet();
      set.draw(function () {
        this.mount(ShorthandApp as unknown as MountableApp, { at: "/shorthand_app" });
      });

      expect(set.namedRoutes.isKey("shorthand_app")).toBe(true);
      expect(rbModMethodDefined(ShorthandApp.routes().mountedHelpers(), "shorthandApp")).toBe(true);
    } finally {
      TopLevel.Trails = trails;
    }
  });

  it("writes :as and :via to the shorthand hash it was given (mapper.rb:613-616,629-632)", () => {
    const someRackApp = { call: () => [200, {}, []] };
    const options = new Map<unknown, unknown>([[someRackApp, "/some_route"]]);

    new RouteSet().draw(function () {
      this.mount(options);
    });

    expect([...options]).toEqual([
      ["as", undefined],
      ["via", ":all"],
    ]);
  });

  it("replaces a false :via, as `options[:via] ||= :all` does (mapper.rb:632)", () => {
    const options = { at: "/app", via: false as const };

    new RouteSet().draw(function () {
      this.mount(() => [200, {}, []] as never, options);
    });

    expect(options).toEqual({ as: undefined, via: ":all" });
  });
});

describe("Mapper block receivers", () => {
  class StubController extends Base {
    static actionEncodingTemplate(): null {
      return null;
    }
  }

  const names = ["health", "owners", "reports", "admin/posts", "posts", "pages", "profiles"];

  beforeAll(() => {
    for (const name of names) {
      constSetPath(`${camelize(name)}Controller`, StubController);
    }
  });

  afterAll(() => {
    for (const name of names) {
      const path = `${camelize(name)}Controller`;
      if (!constDefined(Object, path, false)) continue;
      const i = path.lastIndexOf("::");
      rbModRemoveConst(
        i < 0 ? Object : (constGet(Object, path.slice(0, i)) as object),
        i < 0 ? path : path.slice(i + 2),
      );
    }
  });

  it("binds a nested constraints block to the mapper, as draw binds its own", () => {
    const routes = new RouteSet();
    routes.draw(function () {
      this.get("up", { to: "health#show" });

      this.constraints({ owner: /blazetrailsdev/ }, function () {
        this.get("/:owner", { to: "owners#show" });
      });
    });

    expect(routes.recognizePath("/up").action).toBe("show");
    expect(routes.recognizePath("/blazetrailsdev").controller).toBe("owners");
  });

  it("binds a nested scope block to the mapper", () => {
    const routes = new RouteSet();
    routes.draw(function () {
      this.scope("admin", function () {
        this.scope("reports", function () {
          this.get("daily", { to: "reports#daily" });
        });
      });
    });

    const m = routes.recognizePath("/admin/reports/daily");
    expect([m.controller, m.action]).toEqual(["reports", "daily"]);
  });

  it("binds namespace, resources, member and collection blocks to the mapper", () => {
    const routes = new RouteSet();
    routes.draw(function () {
      this.namespace("admin", function () {
        this.resources("posts", function () {
          this.member(function () {
            this.get("preview", { to: "posts#preview" });
          });
          this.collection(function () {
            this.get("archive", { to: "posts#archive" });
          });
        });
      });
    });

    expect(routes.recognizePath("/admin/posts/1/preview").action).toBe("preview");
    expect(routes.recognizePath("/admin/posts/archive").action).toBe("archive");
  });

  it("binds controller, defaults and resource blocks to the mapper", () => {
    const routes = new RouteSet();
    routes.draw(function () {
      this.controller("pages", function () {
        this.defaults({ format: "html" }, function () {
          this.get("about", { action: "about" });
        });
      });
      this.resource("profile", function () {
        this.get("avatar", { to: "profiles#avatar" });
      });
    });

    const about = routes.recognizePath("/about");
    expect([about.controller, about.action]).toEqual(["pages", "about"]);
    expect(routes.recognizePath("/profile/avatar").action).toBe("avatar");
  });

  it("binds shallow, nested and new blocks to the mapper", () => {
    const routes = new RouteSet();
    routes.draw(function () {
      this.shallow(function () {
        this.resources("posts", function () {
          this.new(function () {
            this.get("draft", { to: "posts#draft" });
          });
          this.nested(function () {
            this.get("stats", { to: "posts#stats" });
          });
        });
      });
    });

    expect(routes.recognizePath("/posts/new/draft").action).toBe("draft");
    expect(routes.recognizePath("/posts/1/stats").action).toBe("stats");
  });

  it("leaves an arrow block's lexical this alone", () => {
    const routes = new RouteSet();
    routes.draw(function () {
      this.scope("api", () => {
        this.get("ping", { to: "health#ping" });
      });
    });

    expect(routes.recognizePath("/api/ping").action).toBe("ping");
  });
});
