import { describe, expect, it } from "vitest";

import { RouteSet } from "../../../lib/action-dispatch/routing/route-set.js";
import { ActionController } from "../../../lib/index.js";
import {
  RoutesHelpers,
  type RoutesHelpersControllerClass,
} from "../../../lib/abstract-controller/trailties/routes-helpers.js";
import {
  constSet,
  include,
  prepend,
  rbCallSuper,
  rbClassInheritedP,
  rbModAncestors,
} from "@blazetrails/ruby-compat/include";
import { rbFSend, rbObjRespondTo, TopLevel } from "@blazetrails/ruby-compat/object";

describe("RoutesHelpers.with (trails)", () => {
  it("records the url helpers in a subclass's ancestry, not the wired class's", () => {
    const routes = new RouteSet();
    const cls = class {};
    RoutesHelpers.with(routes)(cls);
    const sub = class extends cls {};
    const { urlHelpersModule, pathHelpersModule } = routes.namedRoutes;
    for (const m of [urlHelpersModule, pathHelpersModule]) {
      expect(rbClassInheritedP(sub, m)).toBe(true);
      expect(rbClassInheritedP(cls, m)).not.toBe(true);
    }
    expect(rbModAncestors(sub).filter((m) => m === urlHelpersModule)).toHaveLength(1);
    expect(rbModAncestors(cls)).not.toContain(urlHelpersModule);
    const mod = routes.urlHelpers();
    for (const klass of [sub, class extends sub {}]) {
      const ancestors = rbModAncestors(klass);
      const at = (m: object): number => ancestors.indexOf(m);
      expect(at(sub)).toBeLessThan(at(mod));
      expect(at(mod)).toBeLessThan(at(pathHelpersModule));
      expect(at(pathHelpersModule)).toBeLessThan(at(urlHelpersModule));
      expect(at(urlHelpersModule)).toBeLessThan(at(cls));
      expect(rbClassInheritedP(klass, urlHelpersModule)).toBe(true);
    }
  });

  it("accepts a real RouteSet with no cast", () => {
    expect(typeof RoutesHelpers.with(new RouteSet())).toBe("function");
  });

  it("the url helpers outrank a member an earlier include copied onto the class", () => {
    const cls = class {};
    const UrlFor = {
      rootPath(): string {
        throw new Error("include routing helpers explicitly");
      },
    };
    include(cls, UrlFor);
    RoutesHelpers.with({ urlHelpers: () => ({ rootPath: () => "/" }) })(cls);
    expect((new (class extends cls {})() as unknown as { rootPath(): string }).rootPath()).toBe(
      "/",
    );
  });

  it("a later include outranks an earlier one", () => {
    const cls = class {};
    const wired = cls as unknown as RoutesHelpersControllerClass;
    RoutesHelpers.with({ urlHelpers: () => ({ rootPath: () => "/a" }) })(wired);
    RoutesHelpers.with({ urlHelpers: () => ({ rootPath: () => "/b" }) })(wired);
    expect((new (class extends cls {})() as unknown as { rootPath(): string }).rootPath()).toBe(
      "/b",
    );
  });

  it("a route drawn later does not replace a method the class defined after the include", () => {
    const routes = new RouteSet();
    routes.draw(function () {
      this.get("posts", { to: "posts#index", as: "posts" });
    });
    const cls = class {};
    RoutesHelpers.with(routes)(cls);
    Object.defineProperty(cls.prototype, "postsPath", {
      value: () => "mine",
      writable: true,
      configurable: true,
    });
    routes.draw(function () {
      this.get("posts", { to: "posts#index", as: "posts" });
    });
    expect((new (class extends cls {})() as unknown as { postsPath(): string }).postsPath()).toBe(
      "mine",
    );
  });

  it("a redraw of an earlier route set does not replace a later one's helper", () => {
    const draw = (routes: RouteSet, to: string): void =>
      routes.draw(function () {
        this.get(to, { to: `${to}#index`, as: "posts" });
      });
    const a = new RouteSet();
    const b = new RouteSet();
    draw(a, "a");
    draw(b, "b");
    const cls = class {};
    const wired = cls as unknown as RoutesHelpersControllerClass;
    RoutesHelpers.with(a)(wired);
    RoutesHelpers.with(b)(wired);
    const own = Object.getOwnPropertyDescriptor(cls.prototype, "postsPath")!.get;
    draw(a, "a2");
    expect(Object.getOwnPropertyDescriptor(cls.prototype, "postsPath")!.get).toBe(own);
    a.namedRoutes.clear();
    expect(Object.getOwnPropertyDescriptor(cls.prototype, "postsPath")!.get).toBe(own);
  });

  it("clearing a later route set falls back to an earlier one's helper", () => {
    const a = new RouteSet();
    const b = new RouteSet();
    for (const routes of [a, b]) {
      routes.draw(function () {
        this.get("posts", { to: "posts#index", as: "posts" });
      });
    }
    const cls = class {};
    const wired = cls as unknown as RoutesHelpersControllerClass;
    RoutesHelpers.with(a)(wired);
    const fromA = Object.getOwnPropertyDescriptor(cls.prototype, "postsPath")!.get;
    RoutesHelpers.with(b)(wired);
    b.namedRoutes.clear();
    expect(Object.getOwnPropertyDescriptor(cls.prototype, "postsPath")!.get).toBe(fromA);
  });

  it("a route drawn in a later include outranks an earlier include's helper", () => {
    const earlier = new RouteSet();
    const later = new RouteSet();
    earlier.draw(function () {
      this.get("posts", { to: "posts#index", as: "posts" });
    });
    const cls = class {
      defaultUrlOptions = {};
    };
    const wired = cls as unknown as RoutesHelpersControllerClass;
    RoutesHelpers.with(earlier)(wired);
    RoutesHelpers.with(later)(wired);
    later.draw(function () {
      this.get("later_posts", { to: "posts#index", as: "posts" });
    });
    expect((new (class extends cls {})() as unknown as { postsPath(): string }).postsPath()).toBe(
      "/later_posts",
    );
  });

  it("clearing a later include restores the earlier include's redrawn helper", () => {
    const earlier = new RouteSet();
    const later = new RouteSet();
    for (const routes of [earlier, later]) {
      routes.draw(function () {
        this.get("posts", { to: "posts#index", as: "posts" });
      });
    }
    const cls = class {
      defaultUrlOptions = {};
    };
    const wired = cls as unknown as RoutesHelpersControllerClass;
    RoutesHelpers.with(earlier)(wired);
    RoutesHelpers.with(later)(wired);
    earlier.draw(function () {
      this.get("redrawn", { to: "posts#index", as: "posts" });
    });
    later.namedRoutes.clear();
    expect((new (class extends cls {})() as unknown as { postsPath(): string }).postsPath()).toBe(
      "/redrawn",
    );
  });

  it("splices nothing into the class's prototype chain", () => {
    const parent = class {};
    const cls = class extends parent {};
    RoutesHelpers.with(new RouteSet())(cls);
    expect(Object.getPrototypeOf(cls.prototype)).toBe(parent.prototype);
  });

  it("copies a namespaced module's helpers, which no route set records", () => {
    const cls = class {};
    const wired = cls as unknown as RoutesHelpersControllerClass;
    const Blog = { trailtieRoutesUrlHelpers: () => ({ enginePath: () => "/engine" }) };
    constSet(TopLevel, "Blog", Blog);
    constSet(Blog, "PostsController", cls);
    RoutesHelpers.with(new RouteSet())(wired);
    expect((new (class extends cls {})() as unknown as { enginePath(): string }).enginePath()).toBe(
      "/engine",
    );
  });

  it.each([ActionController.Base, ActionController.API])(
    "inherited gives a namespaced controller its engine's helpers beneath its own modules",
    (base) => {
      const engine = new RouteSet();
      engine.draw(function () {
        this.resources("posts");
      });
      const Shop = { trailtieRoutesUrlHelpers: (paths?: boolean) => engine.urlHelpers(paths) };
      constSet(TopLevel, "Shop", Shop);
      class PostsController extends (base as typeof ActionController.Base) {}
      constSet(Shop, "PostsController", PostsController);
      include(PostsController, { postsPath: () => "/own", commentsPath: () => "/own" });
      RoutesHelpers.inherited(PostsController);
      const proto = PostsController.prototype as unknown as Record<string, () => string>;
      expect(PostsController._routes).toBe(engine);
      expect(proto.postPath).toBeTypeOf("function");
      expect(proto.postsPath()).toBe("/own");
      engine.draw(function () {
        this.resources("posts");
        this.resources("comments");
      });
      expect(proto.postsPath()).toBe("/own");
      expect(proto.commentsPath()).toBe("/own");
    },
  );

  it("inherited hides the wired routes from a namespaced class, and restores them below it", () => {
    const app = new RouteSet();
    app.draw(function () {
      this.get("bar", { to: "bar#index", as: "bar" });
    });
    const engine = new RouteSet();
    engine.draw(function () {
      this.get("foo", { to: "foo#index", as: "foo" });
    });
    const base = class {};
    RoutesHelpers.with(app)(base);
    const Isolated = { trailtieRoutesUrlHelpers: (paths?: boolean) => engine.urlHelpers(paths) };
    constSet(TopLevel, "Isolated", Isolated);
    const foo = constSet(Isolated, "Foo", class extends base {});
    RoutesHelpers.inherited(foo);
    const bar = constSet(TopLevel, "IsolatedBar", class extends foo {});
    RoutesHelpers.inherited(bar);

    app.draw(function () {
      this.get("bar", { to: "bar#index", as: "bar" });
      this.get("baz", { to: "baz#index", as: "baz" });
    });

    const answers = (klass: new () => object): boolean[] =>
      ["fooUrl", "barUrl", "bazUrl"].map((name) => rbObjRespondTo(new klass(), name));
    expect(answers(foo)).toEqual([true, false, false]);
    expect(answers(bar)).toEqual([true, true, true]);
    expect(answers(class extends base {})).toEqual([false, true, true]);
    expect((bar as unknown as { _routes: unknown })._routes).toBe(app);

    const application = class extends base {};
    const session = constSet(Isolated, "Session", class extends application {});
    RoutesHelpers.inherited(session);
    expect(answers(session)).toEqual([true, true, true]);
    expect((session as unknown as { _routes: unknown })._routes).toBe(engine);
    const below = constSet(TopLevel, "IsolatedBelow", class extends session {});
    RoutesHelpers.inherited(below);
    expect((below as unknown as { _routes: unknown })._routes).toBe(app);

    const other = new RouteSet();
    other.draw(function () {
      this.get("qux", { to: "qux#index", as: "qux" });
    });
    RoutesHelpers.with(other)(base);
    const both = constSet(TopLevel, "IsolatedBoth", class extends foo {});
    RoutesHelpers.inherited(both);
    expect(answers(both)).toEqual([true, true, true]);
    expect(rbObjRespondTo(new both(), "quxUrl")).toBe(true);
    expect(rbObjRespondTo(new foo(), "quxUrl")).toBe(false);
    expect((both as unknown as { _routes: unknown })._routes).toBe(other);
  });

  it("inherited includes a route set whose respondToMissing calls super once", () => {
    const lazy = (): RouteSet => {
      const routes = new RouteSet();
      const hooks = {
        respondToMissing(this: object, name: string, includeAll: boolean = false): boolean {
          return rbCallSuper(this, hooks.respondToMissing, name, includeAll) as boolean;
        },
      };
      prepend(routes.namedRoutes.urlHelpersModule, hooks);
      return routes;
    };
    const app = lazy();
    app.draw(function () {
      this.get("bar", { to: "bar#index", as: "bar" });
    });
    const engine = lazy();
    const LazyIsolated = constSet(TopLevel, "LazyIsolated", {});
    Object.defineProperty(LazyIsolated, "trailtieRoutesUrlHelpers", {
      value: (includePathHelpers?: boolean) => engine.urlHelpers(includePathHelpers),
    });
    const base = class {};
    RoutesHelpers.with(app)(base);
    const foo = constSet(LazyIsolated, "FooController", class extends base {});
    RoutesHelpers.inherited(foo);
    const below = constSet(TopLevel, "LazyBelow", class extends foo {});
    RoutesHelpers.inherited(below);
    for (const klass of [base, foo, below]) {
      expect(rbObjRespondTo(new klass(), "missing")).toBe(false);
    }
    expect(rbObjRespondTo(new below(), "barUrl")).toBe(true);

    let calls = 0;
    class Own extends foo {
      respondToMissing(name: string, includeAll: boolean = false): boolean {
        calls++;
        return rbCallSuper(this, Own.prototype.respondToMissing, name, includeAll) as boolean;
      }
    }
    constSet(TopLevel, "LazyOwn", Own);
    RoutesHelpers.inherited(Own);
    const mid = constSet(TopLevel, "LazyMid", class extends foo {});
    RoutesHelpers.inherited(mid);
    const Mine = {
      respondToMissing(this: object, name: string, includeAll: boolean = false): boolean {
        calls++;
        return rbCallSuper(this, Mine.respondToMissing, name, includeAll) as boolean;
      },
    };
    include(mid, Mine);
    for (const klass of [Own, mid, class extends Own {}, class extends mid {}]) {
      calls = 0;
      expect(rbObjRespondTo(new klass(), "missing")).toBe(false);
      expect(calls).toBe(1);
      expect(rbObjRespondTo(new klass(), "barUrl")).toBe(true);
    }
  });

  it("inherited seats the url helpers under the modules a class body included", () => {
    const calls: string[] = [];
    const hooks = (label: string) => {
      const mod = {
        respondToMissing(this: object, name: string, includeAll: boolean = false): boolean {
          calls.push(label);
          return rbCallSuper(this, mod.respondToMissing, name, includeAll) as boolean;
        },
      };
      return mod;
    };
    const app = new RouteSet();
    prepend(app.namedRoutes.urlHelpersModule, hooks("app"));
    const engine = new RouteSet();
    prepend(engine.namedRoutes.urlHelpersModule, hooks("engine"));
    const SeatIsolated = constSet(TopLevel, "SeatIsolated", {});
    Object.defineProperty(SeatIsolated, "trailtieRoutesUrlHelpers", {
      value: (includePathHelpers?: boolean) => engine.urlHelpers(includePathHelpers),
    });
    const base = class {};
    RoutesHelpers.with(app)(base);
    const foo = constSet(SeatIsolated, "FooController", class extends base {});
    RoutesHelpers.inherited(foo);

    const one = constSet(TopLevel, "SeatOne", class extends foo {});
    include(one, hooks("first"));
    include(one, hooks("second"));
    RoutesHelpers.inherited(one);
    class Own extends foo {
      respondToMissing(name: string, includeAll: boolean = false): boolean {
        calls.push("own");
        return rbCallSuper(this, Own.prototype.respondToMissing, name, includeAll) as boolean;
      }
    }
    constSet(TopLevel, "SeatOwn", Own);
    include(Own, hooks("first"));
    RoutesHelpers.inherited(Own);

    expect(rbObjRespondTo(new one(), "missing")).toBe(false);
    expect(calls.splice(0)).toEqual(["second", "first", "app", "engine"]);
    expect(rbObjRespondTo(new Own(), "missing")).toBe(false);
    expect(calls.splice(0).sort()).toEqual(["app", "engine", "first", "own"]);

    const mine = {
      barUrl(this: object, options: object): string {
        return `${rbCallSuper(this, mine.barUrl, options) as string}?mine`;
      },
    };
    app.draw(function () {
      this.get("bar", { to: "bar#index", as: "bar" });
    });
    const override = constSet(TopLevel, "SeatOverride", class extends foo {});
    include(override, mine);
    RoutesHelpers.inherited(override);
    expect((new override() as unknown as typeof mine).barUrl({ host: "example.com" })).toBe(
      "http://example.com/bar?mine",
    );
  });

  it("inherited reads no superclass getter a class-body module overrides", () => {
    const engine = new RouteSet();
    const GetterIsolated = constSet(TopLevel, "GetterIsolated", {
      trailtieRoutesUrlHelpers: (paths?: boolean) => engine.urlHelpers(paths),
    });
    const base = class {
      get thing(): string {
        throw new Error("read");
      }
      get other(): unknown {
        throw new Error("read");
      }
    };
    RoutesHelpers.with(new RouteSet())(base);
    const foo = constSet(GetterIsolated, "Foo", class extends base {});
    include(foo, {
      get thing() {
        return "included";
      },
      other() {
        return "method";
      },
    });
    RoutesHelpers.inherited(foo);
    expect(new foo().thing).toBe("included");
    expect((new foo().other as () => string)()).toBe("method");
  });

  it("a class that includes the wired url helpers itself can override one and call super", () => {
    const app = new RouteSet();
    app.draw(function () {
      this.get("bar", { to: "bar#index", as: "bar" });
    });
    const base = class {
      declare barUrl: (options: object) => string;
    };
    RoutesHelpers.with(app)(base);
    const klass = class extends base {};
    Object.defineProperty(klass.prototype, "barUrl", {
      value(this: object, options: object): string {
        const { barUrl } = base.prototype;
        return `${barUrl.call(this as never, options)}?sub`;
      },
      writable: true,
      configurable: true,
    });
    include(klass, app.urlHelpers());
    expect(new klass().barUrl({ host: "example.com" })).toBe("http://example.com/bar?sub");
  });

  it("redefines a getter-only _routes the class extended from UrlFor::ClassMethods", () => {
    const routes = new RouteSet();
    const cls = class {
      static get _routes(): null {
        return null;
      }
    };
    RoutesHelpers.with(routes)(cls);
    expect((cls as unknown as { _routes: unknown })._routes).toBeNull();
    expect((class extends cls {} as unknown as { _routes: unknown })._routes).toBe(routes);
  });

  it("a helper sent by name to a subclass instance receives its arguments", () => {
    const cls = class {};
    RoutesHelpers.with({ urlHelpers: () => ({ postPath: (id: unknown) => `/posts/${id}` }) })(cls);
    expect(rbFSend(new (class extends cls {})(), "postPath", 1)).toBe("/posts/1");
  });
});
