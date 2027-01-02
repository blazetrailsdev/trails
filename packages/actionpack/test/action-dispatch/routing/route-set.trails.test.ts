import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Hash, hashAref } from "@blazetrails/ruby-compat/hash";
import { ActiveSupport, HashWithIndifferentAccess } from "@blazetrails/activesupport";
import { stderr } from "@blazetrails/ruby-compat/process-adapter";
import { describe, it, expect, vi } from "vitest";
import { include } from "@blazetrails/ruby-compat/include";
import { rbModMethodDefined, rbObjIvarGet } from "@blazetrails/ruby-compat/object";
import {
  RouteSet,
  StaticDispatcher,
  type DrawCallback,
} from "../../../lib/action-dispatch/routing/route-set.js";
import type { RoutesProxyInstance } from "../../../lib/action-dispatch/routing/routes-proxy.js";
import { Parameters } from "../../../lib/action-controller/metal/strong-parameters.js";
import { UrlGenerationError } from "../../../lib/action-controller/metal/exceptions.js";
import { Constraints } from "../../../lib/action-dispatch/routing/mapper.js";
import { X_CASCADE } from "../../../lib/action-dispatch/constants.js";
import type { Request } from "../../../lib/action-dispatch/http/request.js";

describe("ActionDispatch::Routing::RouteSet generation", () => {
  it("trims a trailing part that restates the route default", () => {
    const routes = new RouteSet();
    routes.draw(function () {
      this.get("/posts(/:page)", { to: "posts#index", as: "posts", defaults: { page: "1" } });
    });
    expect(routes.generate("posts", { page: "1" }).path(null)).toBe("/posts");
    expect(routes.generate("posts", { page: "2" }).path(null)).toBe("/posts/2");
  });

  it("trims a format that restates a Symbol default", () => {
    const routes = new RouteSet();
    routes.draw(function () {
      this.get("/feed", { to: "posts#feed", as: "feed", defaults: { format: Symbol.for("json") } });
    });
    for (const format of ["json", Symbol.for("json")]) {
      expect(routes.generate("feed", { format }).path(null)).toBe("/feed");
    }
    expect(routes.generate("feed", { format: "xml" }).path(null)).toBe("/feed.xml");
  });

  it("tells routes apart by a Symbol, String or nil default", () => {
    const routes = new RouteSet();
    routes.draw(function () {
      this.get("/x", { to: "a#b", kind: Symbol.for("x") });
      this.get("/y", { to: "a#b", kind: Symbol.for("y") });
      this.get("/text", { to: "a#b", kind: "y" });
    });
    const path = (kind: unknown) =>
      routes.generate(null, { controller: "a", action: "b", kind }).path(null);
    expect([Symbol.for("x"), Symbol.for("y"), "y"].map(path)).toEqual(["/x", "/y", "/text"]);
  });

  it("never trims a required part that restates the route default", () => {
    const routes = new RouteSet();
    routes.draw(function () {
      this.get("/posts/:page", { to: "posts#index", as: "posts", defaults: { page: "1" } });
    });
    expect(routes.generate("posts", { page: "1" }).path(null)).toBe("/posts/1");
  });

  it("keeps a __proto__ option key as data in url_for's path options", () => {
    const routes = new RouteSet();
    routes.draw(function () {
      this.get("/posts", { to: "posts#index" });
    });
    const options = JSON.parse(
      '{"__proto__":{"controller":"posts","action":"index"},"onlyPath":true}',
    ) as Record<string, unknown>;
    const generate = vi.spyOn(routes, "generate");
    expect(() => routes.urlFor(options)).toThrow(UrlGenerationError);
    const pathOptions = generate.mock.calls[0][1];
    expect(Object.hasOwn(pathOptions, "__proto__")).toBe(true);
    expect(Object.getPrototypeOf(pathOptions)).toBe(Object.prototype);
  });

  it("keeps a trailing part named only by the enclosing scope", () => {
    const routes = new RouteSet();
    routes.draw(function () {
      this.scope({ page: "1" }, () => {
        this.get("/posts(/:page)", { to: "posts#index", as: "posts" });
      });
    });
    expect(routes.generate("posts", {}, { page: "3" }).path(null)).toBe("/posts/3");
  });
});

describe("ActionDispatch::Routing::Mapper::Mapping#app", () => {
  it("wraps the dispatcher in Constraints(SERVE) for a route under a constraints block", () => {
    const routes = new RouteSet();
    const constraint = (req: Request) => req.path === "/posts";
    routes.draw(function () {
      this.constraints(constraint, () => {
        this.get("/posts", { to: "posts#index" });
      });
      this.get("/comments", { to: "comments#index" });
    });
    const [posts, comments] = routes.routes().routes;
    expect(posts.app).toBeInstanceOf(Constraints);
    expect((posts.app as Constraints).dispatcher()).toBe(true);
    expect((posts.app as Constraints).constraints).toEqual([constraint]);
    expect(comments.app).not.toBeInstanceOf(Constraints);
  });

  it("cascades when the constraints block rejects the request", async () => {
    const routes = new RouteSet();
    routes.draw(function () {
      this.constraints(
        () => false,
        () => {
          this.get("/posts", { to: "posts#index" });
        },
      );
    });
    const [status, headers] = await routes.call({
      REQUEST_METHOD: "GET",
      PATH_INFO: "/posts",
      HTTP_HOST: "example.org",
      "rack.url_scheme": "http",
    });
    expect(status).toBe(404);
    expect(hashAref(headers, X_CASCADE)).toBe("pass");
  });

  const env = {
    REQUEST_METHOD: "GET",
    PATH_INFO: "/posts",
    HTTP_HOST: "example.org",
    "rack.url_scheme": "http",
  };
  const ok = () => [200, {}, ["ok"]];

  it("awaits an async lambda constraint before dispatching", async () => {
    for (const [answer, status] of [
      [true, 200],
      [false, 404],
      [null, 404],
    ] as const) {
      const routes = new RouteSet();
      routes.draw(function () {
        const constraint: () => unknown = async () => answer;
        this.constraints(constraint, () => {
          this.get("/posts", { to: ok });
        });
      });
      const [got, headers] = await routes.call({ ...env });
      expect(got).toBe(status);
      expect(hashAref(headers, X_CASCADE) ?? null).toBe(status === 404 ? "pass" : null);
    }
  });

  it("awaits an async matches constraint and falls to its call arm", async () => {
    for (const [matched, called, status] of [
      [true, false, 200],
      [false, true, 200],
      [false, false, 404],
    ] as const) {
      const routes = new RouteSet();
      const constraint = new (class {
        arity = 0;
        async matches() {
          return matched;
        }
        async call() {
          return called;
        }
      })();
      routes.draw(function () {
        this.constraints(constraint, () => {
          this.get("/posts", { to: ok });
        });
      });
      expect((await routes.call({ ...env }))[0]).toBe(status);
    }
  });

  it("stops at the first async constraint that rejects the request", async () => {
    const seen: string[] = [];
    const app = new Constraints(
      ok,
      [async () => (seen.push("first"), false), () => (seen.push("second"), true)],
      Constraints.CALL,
    );
    expect(await app.matches({ env } as never)).toBe(false);
    expect(seen).toEqual(["first"]);
  });

  it("answers matches synchronously when every constraint is synchronous", () => {
    expect(new Constraints(ok, [() => true, () => 0], Constraints.CALL).matches({} as never)).toBe(
      true,
    );
  });

  it("raises from recognizePath when a constraint is async", () => {
    const routes = new RouteSet();
    routes.draw(function () {
      const constraint: () => unknown = async () => true;
      this.constraints(constraint, () => {
        this.get("/posts", { to: "posts#index" });
      });
    });
    expect(() => routes.recognizePath("/posts")).toThrow(
      'recognize_path cannot await the async constraint on "/posts"',
    );
  });

  it("wraps resource routes in Constraints(SERVE) under a constraints block", () => {
    const routes = new RouteSet();
    const constraint = () => true;
    routes.draw(function () {
      this.constraints(constraint, () => {
        this.resources("posts", { only: ["index", "show"] });
      });
    });
    const apps = routes.routes().routes.map((route) => route.app);
    expect(apps).toHaveLength(2);
    for (const app of apps) {
      expect(app).toBeInstanceOf(Constraints);
      expect((app as Constraints).constraints).toEqual([constraint]);
    }
  });

  it("dispatches a mounted app answering action through StaticDispatcher", () => {
    const routes = new RouteSet();
    const app = { action: () => app, call: () => [200, {}, []] };
    routes.draw(function () {
      this.mount(app as never, undefined, { at: "/static" });
    });
    expect(routes.routes().routes[0].app).toBeInstanceOf(StaticDispatcher);
  });

  it("merges nested Hash scope constraints onto a matched route", () => {
    const routes = new RouteSet();
    routes.draw(function () {
      this.scope({ constraints: { subdomain: "api" } }, () => {
        this.scope({ constraints: { id: /\d+/ } }, () => {
          this.get("/posts/:id", { to: "posts#show", constraints: { format: "json" } });
        });
      });
    });
    const [route] = routes.routes().routes;
    expect(route.constraints).toEqual({ subdomain: "api" });
    expect(route.path.requirements).toEqual({ id: /\d+/, format: "json" });
  });

  it("raises for a constraint answering neither call nor matches?", () => {
    const routes = new RouteSet();
    expect(() =>
      routes.draw(function () {
        this.get("/posts", { to: "posts#index", constraints: 1 });
      }),
    ).toThrow("Invalid constraint: 1 must respond to :call or :matches?");
  });
});

describe("ActionDispatch::Routing::RouteSet::NamedRouteCollection::UrlHelper.optimize_helper?", () => {
  function helperGoesThroughUrlFor(draw: DrawCallback, ...args: unknown[]): boolean {
    const routes = new RouteSet();
    routes.draw(draw);
    const spy = vi.spyOn(routes, "urlFor");
    (routes.urlHelpers() as unknown as Record<string, (...a: unknown[]) => string>).fooPath(
      ...args,
    );
    return spy.mock.calls.length > 0;
  }

  it("optimizes a route whose path carries no requirements", () => {
    expect(
      helperGoesThroughUrlFor(function () {
        this.get("/foo/:id", { to: "foo#show", as: "foo" });
      }, 1),
    ).toBe(false);
  });

  it("uses the generic helper for a format: true route", () => {
    expect(
      helperGoesThroughUrlFor(function () {
        this.get("/foo", { to: "foo#index", as: "foo", format: true });
      }, "json"),
    ).toBe(true);
  });

  it("uses the generic helper when a :controller requirement is not a path segment", () => {
    expect(
      helperGoesThroughUrlFor(function () {
        this.get("/foo/:id", { to: "foo#show", as: "foo", constraints: { controller: /foo/ } });
      }, 1),
    ).toBe(true);
  });
});

describe("ActionDispatch::Routing::RouteSet::Config", () => {
  it("is a positional struct of relative_url_root, api_only and default_scope", () => {
    const config = new RouteSet.Config("/app", true, { module: "admin" });
    expect([config.relativeUrlRoot, config.apiOnly, config.defaultScope]).toEqual([
      "/app",
      true,
      { module: "admin" },
    ]);
    expect(new RouteSet.Config().apiOnly).toBeNull();
  });

  it("new_with_config copies only the keys the config responds to", () => {
    const routes = RouteSet.newWithConfig({ apiOnly: true });
    expect(routes.isApiOnly()).toBe(true);
    expect(routes.relativeUrlRoot).toBeNull();
    expect(RouteSet.DEFAULT_CONFIG.apiOnly).toBe(false);
  });

  it("each route set gets its own copy of DEFAULT_CONFIG", () => {
    const routes = new RouteSet();
    routes.defaultScope = { module: "admin" };
    expect(RouteSet.DEFAULT_CONFIG.defaultScope).toBeNull();
    expect(new RouteSet().defaultScope).toBeNull();
  });
});

describe("ActionDispatch::Routing::RouteSet#default_env", () => {
  function envFor(defaultUrlOptions: Record<string, unknown>) {
    const routes = new RouteSet();
    routes.defaultUrlOptions = defaultUrlOptions;
    const env = routes.defaultEnv();
    return [env["HTTPS"], env["rack.url_scheme"], env["HTTP_HOST"], env["SCRIPT_NAME"]];
  }

  it("defaults to http://example.org", () => {
    expect(envFor({})).toEqual(["off", "http", "example.org", ""]);
  });

  it("normalizes the protocol through Http::URL.full_url_for", () => {
    expect(envFor({ protocol: "https://" })).toEqual(["on", "https", "example.org", ""]);
  });

  it("drops the port only when it is the scheme's default", () => {
    expect(envFor({ protocol: "https", port: 443 })).toEqual(["on", "https", "example.org", ""]);
    expect(envFor({ port: 8080 })).toEqual(["off", "http", "example.org:8080", ""]);
    expect(envFor({ host: "example.com:3000" })).toEqual(["off", "http", "example.com:3000", ""]);
  });

  it("applies subdomain and script_name", () => {
    expect(envFor({ host: "example.com", subdomain: "api", scriptName: "/app/" })).toEqual([
      "off",
      "http",
      "api.example.com",
      "/app",
    ]);
  });
});

describe("ActionDispatch::Routing::RouteSet#generate_url_helpers", () => {
  it("includes a copy of the module into an includer whose _routes is another route set", () => {
    const a = new RouteSet();
    const b = new RouteSet();
    const helpers = a.urlHelpers();
    class Parent {
      declare static _routes: unknown;
    }
    include(Parent, helpers);
    expect(Parent._routes).toBe(a);

    class Child extends Parent {}
    include(Child, b.urlHelpers());
    expect(Child._routes).toBe(b);

    include(Child, helpers);
    expect(Child._routes).toBe(a);
    expect(helpers.dupForReinclude).toBeDefined();
  });

  it("answers the route set from _routes until an instance assigns its own", () => {
    const routes = new RouteSet();
    const other = new RouteSet();
    class Host {}
    include(Host, routes.urlHelpers());
    const host = new Host() as { _routes: RouteSet | null };
    expect(host._routes).toBe(routes);
    host._routes = other;
    expect(host._routes).toBe(other);
    host._routes = null;
    expect(host._routes).toBe(routes);
  });

  it("gives an includer the default_url_options class attribute", () => {
    class Host {
      declare static defaultUrlOptions: Record<string, unknown>;
    }
    include(Host, new RouteSet().urlHelpers());
    expect(Host.defaultUrlOptions).toEqual({});
  });
});

describe("ActionDispatch::Routing::RouteSet#define_mounted_helper", () => {
  it("defines the helper under its camelCase name, once", () => {
    const routes = new RouteSet();
    routes.draw(function () {
      this.get("/posts", { to: "posts#index", as: "posts" });
    });
    routes.defineMountedHelper("trails_test_app");
    const mod = routes.mountedHelpers();
    expect(rbModMethodDefined(mod, "trailsTestApp")).toBe(true);
    expect(rbModMethodDefined(mod, "_trailsTestApp")).toBe(true);
    expect(rbModMethodDefined(mod, "trails_test_app")).toBe(false);

    const other = new RouteSet();
    other.defineMountedHelper("trailsTestApp");
    class Host {}
    include(Host, mod);
    const host = new Host() as { trailsTestApp: RoutesProxyInstance };
    expect(host.trailsTestApp.routes).toBe(routes);
    expect(host.trailsTestApp.postsPath()).toBe("/posts");
  });

  it("reaches a class that included MountedHelpers before the helper was defined", () => {
    const routes = new RouteSet();
    class Host {}
    include(Host, routes.mountedHelpers());
    routes.defineMountedHelper("trails_late_app");
    const host = new Host() as { trailsLateApp: RoutesProxyInstance };
    expect(host.trailsLateApp.scope).toBe(host);
  });

  it("memoizes the helper in @_name without shadowing the _name factory", () => {
    for (const late of [false, true]) {
      const routes = new RouteSet();
      class Host {}
      if (!late) routes.defineMountedHelper("trails_memo_app");
      include(Host, routes.mountedHelpers());
      if (late) routes.defineMountedHelper("trails_memo_app");
      const host = new Host() as {
        trailsMemoApp: RoutesProxyInstance;
        _trailsMemoApp(): RoutesProxyInstance;
      };
      const proxy = host.trailsMemoApp;
      expect(host.trailsMemoApp).toBe(proxy);
      expect(rbObjIvarGet(host, "@_trailsMemoApp")).toBe(proxy);
      expect(host._trailsMemoApp()).not.toBe(proxy);
    }
  });
});

describe("ActionDispatch::Routing::RouteSet::NamedRouteCollection#define_url_helper", () => {
  it("takes a trailing ActionController::Parameters as the options", () => {
    const routes = new RouteSet();
    routes.draw(function () {
      this.get("/posts/:id", { to: "posts#show", as: "post" });
    });
    const helpers = routes.urlHelpers() as unknown as { postPath(...args: unknown[]): string };
    const params = new Parameters({ id: "7", page: "2" }).permit("id", "page");
    expect(helpers.postPath(params)).toBe("/posts/7?page=2");
  });

  it("carries a nested hash of the Parameters into the query string", () => {
    const routes = new RouteSet();
    routes.draw(function () {
      this.get("/posts/:id", { to: "posts#show", as: "post" });
    });
    const helpers = routes.urlHelpers() as unknown as {
      postPath(...args: unknown[]): string;
      urlFor(options: unknown): string;
    };
    const params = new Parameters({ id: "7", filter: { a: "1", tags: ["x", "y"] } });
    params.permitBang();
    const query = "filter%5Ba%5D=1&filter%5Btags%5D%5B%5D=x&filter%5Btags%5D%5B%5D=y";
    expect(helpers.postPath(params)).toBe(`/posts/7?${query}`);

    const options = new Parameters({
      controller: "posts",
      action: "show",
      id: "7",
      filter: { a: "1", tags: ["x", "y"] },
    });
    options.set("onlyPath", true);
    options.permitBang();
    expect(helpers.urlFor(options)).toBe(`/posts/7?${query}`);
  });

  it("routes a HashWithIndifferentAccess straight through url_for", () => {
    const routes = new RouteSet();
    routes.draw(function () {
      this.get("/posts/:id", { to: "posts#show", as: "post" });
    });
    const options = new HashWithIndifferentAccess({
      controller: "posts",
      action: "show",
      id: "7",
      page: "2",
      onlyPath: true,
    });
    expect(routes.urlFor(options)).toBe("/posts/7?page=2");
  });
});

describe("ActionDispatch::Routing::RouteSet#urlFor", () => {
  it("takes a params Hash with Symbol keys", () => {
    const routes = new RouteSet();
    routes.draw(function () {
      this.get("/foo/:id", { to: "foo#show" });
    });
    const params = new Hash().set(Symbol.for("q"), "x");
    expect(
      routes.urlFor({ controller: "foo", action: "show", id: 1, onlyPath: true, params }),
    ).toBe("/foo/1?q=x");
  });
});

describe("ActionDispatch::Routing::RouteSet::CustomUrlHelper", () => {
  type Host = { routeFor(name: string, ...args: unknown[]): string };
  type Paths = Record<string, (...args: unknown[]) => string | Promise<string>>;

  function viewOf(routes: RouteSet): Paths {
    class View {
      urlOptions() {
        const _recall = { controller: "leaves", action: "show", bookId: "1", id: "3", slug: "a" };
        return { host: "example.org", protocol: "http://", _recall };
      }
    }
    include(View, routes.urlHelpers());
    return new View() as unknown as Paths;
  }

  it("answers a promise of the URL where a direct block is async", async () => {
    const routes = new RouteSet();
    routes.draw(function () {
      this.get("/books/:id", { to: "books#show", as: "book" });
      this.direct("leaf", {}, async function (this: unknown, leaf: { book: Promise<number> }) {
        return (this as Host).routeFor("book", await leaf.book);
      } as never);
      this.direct("shelf", {}, () => "https://example.org/shelf");
    });
    const view = viewOf(routes);

    const leaf = { book: Promise.resolve(7) };
    expect(await view.leafPath(leaf)).toBe("/books/7");
    expect(await view.leafUrl(leaf)).toBe("http://example.org/books/7");
    expect(view.shelfPath()).toBe("/shelf");
  });

  it("raises where a resolve block is async, not a URL holding [object Promise]", () => {
    class Leaf {
      static modelName = { name: "Leaf", singularRouteKey: "leaf", routeKey: "leaves" };
      modelName = Leaf.modelName;
      toModel = () => this;
      isPersisted = () => true;
    }
    const routes = new RouteSet();
    routes.draw(function () {
      this.get("/books/:id", { to: "books#show", as: "book" });
      this.resolve("Leaf", {}, async function (this: unknown) {
        return (this as Host).routeFor("book", await Promise.resolve(7));
      });
    });
    const view = viewOf(routes);

    expect(() => view.polymorphicPath(new Leaf())).toThrow(/`resolve` block must answer/);
    expect(() => view.polymorphicUrl(new Leaf())).toThrow(/`resolve` block must answer/);
  });

  it("gives a rejected resolve block to a Thread when its error subscriber rejects too", async () => {
    class Leaf {
      static modelName = { name: "Leaf", singularRouteKey: "leaf", routeKey: "leaves" };
      modelName = Leaf.modelName;
      toModel = () => this;
      isPersisted = () => true;
    }
    const routes = new RouteSet();
    routes.draw(function () {
      this.resolve("Leaf", {}, async () => {
        throw new Error("leaf failed");
      });
    });
    const write = vi.spyOn(stderr, "write").mockImplementation(() => true);
    const { logger } = ActiveSupport.errorReporter;
    const subscriber = {
      async report(error: Error): Promise<void> {
        throw new TypeError(`cannot send: ${error.message}`);
      },
    };
    ActiveSupport.errorReporter.logger = null;
    ActiveSupport.errorReporter.subscribe(subscriber);
    try {
      expect(() => viewOf(routes).polymorphicPath(new Leaf())).toThrow(ArgumentError);
      await vi.waitFor(() =>
        expect(write.mock.calls.map(String).join("")).toContain("cannot send: leaf failed"),
      );
    } finally {
      ActiveSupport.errorReporter.unsubscribe(subscriber);
      ActiveSupport.errorReporter.logger = logger;
      write.mockRestore();
    }
  });

  it("carries every positional argument past the request's path params", () => {
    const routes = new RouteSet();
    routes.draw(function () {
      this.get("/:bookId/:id/:slug", { to: "leaves#show", as: "leaf" });
      this.get("/representations/:signedBlobId/:variationKey/*filename", {
        to: "representations#show",
        as: "representation",
      });
      this.direct("redirect", {}, function (this: unknown, _model: unknown, options: unknown) {
        return (this as Host).routeFor("representation", "blob", "variation", "a.png", options);
      });
    });

    expect(viewOf(routes).redirectPath({})).toBe("/representations/blob/variation/a.png");
  });
});
