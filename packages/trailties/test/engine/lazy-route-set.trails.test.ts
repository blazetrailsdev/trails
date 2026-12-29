import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { include } from "@blazetrails/ruby-compat/include";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { LazyRouteSet } from "../../lib/engine/lazy-route-set.js";
import { Trails } from "../../lib/trails.js";

describe("LazyRouteSet method_missing_module", () => {
  let reload: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    reload = vi.fn((): boolean => false).mockReturnValueOnce(true);
    Trails.application = { reloadRoutesUnlessLoaded: reload } as never;
  });

  afterEach(() => {
    Trails.application = null;
  });

  it("does not reload routes for a name Ruby answers before method_missing", async () => {
    const appUrlHelpers = new LazyRouteSet().urlHelpers() as unknown as Record<string, unknown>;

    expect(await appUrlHelpers).toBe(appUrlHelpers);
    void appUrlHelpers.toJSON;
    void appUrlHelpers.inspect;
    expect(reload).not.toHaveBeenCalled();
  });

  it("reloads routes for a name that misses the url helpers", () => {
    const appUrlHelpers = new LazyRouteSet().urlHelpers() as unknown as Record<string, unknown>;

    expect(appUrlHelpers.rootPath).toBeUndefined();
    expect(reload).toHaveBeenCalledTimes(2);
  });
});

describe("LazyRouteSet url helper modules", () => {
  let reload: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    reload = vi.fn((): boolean => false).mockReturnValueOnce(true);
    Trails.application = { reloadRoutesUnlessLoaded: reload } as never;
  });

  afterEach(() => {
    Trails.application = null;
  });

  it("reloads routes for a name that misses a path-less url helpers module", () => {
    const mod = new LazyRouteSet().generateUrlHelpers(false) as unknown as Record<string, unknown>;

    expect(mod.rootUrl).toBeUndefined();
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it("reloads routes for a path helper an including class misses", () => {
    const routes = new LazyRouteSet();
    class View {}
    include(View, routes.urlHelpers(true));
    reload.mockReset().mockImplementationOnce(() => {
      (View.prototype as Record<string, unknown>).userPath = () => "/users/1";
      return true;
    });
    const view = new View() as unknown as Record<string, () => string>;

    expect(view.title).toBeUndefined();
    expect(reload).not.toHaveBeenCalled();
    expect(view.userPath()).toBe("/users/1");
  });

  it("reloads routes for a class that gets the helpers through another module", () => {
    const routes = new LazyRouteSet();
    const Helper = {};
    include(Helper, routes.urlHelpers(true));
    class View {
      defaultUrlOptions = {};
    }
    include(View, Helper);
    reload.mockReset().mockImplementationOnce(() => {
      routes.draw(function () {
        this.resources("users");
      });
      return true;
    });
    const view = new View() as unknown as Record<string, () => string>;

    expect(view.title).toBeUndefined();
    expect(reload).not.toHaveBeenCalled();
    expect(view.usersPath()).toBe("/users");
  });

  it("adds one trap to a class however often the helpers are included", () => {
    const mod = new LazyRouteSet().urlHelpers(true);
    class View {}
    const depth = (klass: { prototype: object }): number => {
      let count = 0;
      for (let proto: object | null = klass.prototype; proto; proto = Object.getPrototypeOf(proto))
        count++;
      return count;
    };
    include(View, mod);
    const once = depth(View);
    include(View, mod);
    include(View, mod);
    expect(depth(View)).toBe(once);

    class SubView extends View {}
    include(SubView, mod);
    expect(depth(SubView)).toBe(once + 1);
  });

  it("asks an including class's own respond_to_missing? and method_missing", () => {
    class View {
      respondToMissing(name: string): boolean {
        return name === "customPath";
      }
      methodMissing(name: string, id: number): string {
        return `${name}/${id}`;
      }
    }
    include(View, new LazyRouteSet().urlHelpers(true));
    const view = new View() as unknown as Record<string, (id: number) => string>;

    expect(view.customPath(1)).toBe("customPath/1");
    expect(view.otherPath).toBeUndefined();
    expect(reload).not.toHaveBeenCalled();
  });

  it("falls through to the method_missing pair beneath the helpers", () => {
    class Parent {
      respondToMissing(name: string): boolean {
        return name === "customPath";
      }
      methodMissing(name: string, id: number): string {
        return `${name}/${id}`;
      }
    }
    class View extends Parent {}
    include(View, new LazyRouteSet().urlHelpers(true));
    reload.mockReset().mockReturnValue(false);
    const view = new View() as unknown as Record<string, (id: number) => string>;

    expect(view.customPath(1)).toBe("customPath/1");
    expect(view.otherPath).toBeUndefined();
    const helpers = new LazyRouteSet().urlHelpers(true) as unknown as {
      methodMissing(name: string): unknown;
    };
    expect(() => helpers.methodMissing("otherPath")).toThrow(NoMethodError);
  });

  it("prepends respond_to_missing? onto the named route helper modules", () => {
    const { namedRoutes } = new LazyRouteSet();

    expect(typeof namedRoutes.urlHelpersModule.prototype.respondToMissing).toBe("function");
    expect(typeof namedRoutes.pathHelpersModule.prototype.respondToMissing).toBe("function");
  });

  it("reloads routes before route_defined? answers", () => {
    const routes = new LazyRouteSet();

    expect(routes.namedRoutes.isRouteDefined("root_path")).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("reloads routes before polymorphic_mappings answers", () => {
    const routes = new LazyRouteSet();

    expect(routes.polymorphicMappings.size).toBe(0);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["urlFor", [{ host: "example.com" }]],
    ["fullUrlFor", [{ host: "example.com" }]],
    ["optimizeRoutesGeneration", []],
  ] as const)("reloads routes before %s delegates", (name, args) => {
    const mod = new LazyRouteSet().generateUrlHelpers(true) as unknown as Record<
      string,
      (...a: unknown[]) => unknown
    >;
    const delegate = vi.spyOn(mod._proxy as unknown as Record<string, () => unknown>, name);
    delegate.mockImplementation(() => {
      expect(reload).toHaveBeenCalledTimes(1);
      return "";
    });

    mod[name](...args);
    expect(delegate).toHaveBeenCalledTimes(1);
  });

  it("reloads routes before route_for answers", () => {
    const mod = new LazyRouteSet().generateUrlHelpers(true) as unknown as {
      routeFor(name: string): string;
    };

    expect(() => mod.routeFor("root")).toThrow();
    expect(reload).toHaveBeenCalledTimes(2);
  });
});

describe("LazyRouteSet#routes", () => {
  let reload: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    reload = vi.fn((): boolean => false).mockReturnValueOnce(true);
    Trails.application = { reloadRoutesUnlessLoaded: reload } as never;
  });

  afterEach(() => {
    Trails.application = null;
  });

  it("reloads routes when routes is read", () => {
    const routes = new LazyRouteSet();

    expect(routes.routes().routes).toEqual([]);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
