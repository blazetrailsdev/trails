import { beforeEach, describe, expect, it } from "vitest";
import { RoutingUrlFor, type RoutingUrlForHost } from "../lib/routing-url-for.js";
import { _backUrl, type UrlHelperHost } from "../lib/helpers/url-helper.js";
import { TopLevel, include } from "@blazetrails/activesupport";
import { UrlFor } from "@blazetrails/actionpack";
import { isModuleIncluded } from "@blazetrails/ruby-compat";
import { Base } from "../lib/base.js";

class Parameters {
  constructor(private readonly data: Record<string, unknown>) {}
  hasKey(key: string): boolean {
    return Object.hasOwn(this.data, key);
  }
  get(key: string): unknown {
    return this.data[key];
  }
  set(key: string, value: unknown): void {
    this.data[key] = value;
  }
  toH(): Record<string, unknown> {
    return { ...this.data };
  }
}

const builder = {
  handleStringCall: (_target: unknown, name: symbol) => `string:${name.description}`,
  handleClassCall: (_target: unknown, klass: unknown) =>
    `class:${(klass as { name: string }).name}`,
  handleModelCall: (_target: unknown, record: unknown) => `model:${(record as { id: number }).id}`,
};

interface Host extends RoutingUrlFor, RoutingUrlForHost, UrlHelperHost {
  seen: unknown[];
}

let host: Host;

class UrlForSuper {
  urlFor(this: Host, options?: unknown) {
    this.seen.push(options);
    return "/super";
  }

  urlOptions() {
    return { host: "example.com" };
  }

  optimizeRoutesGeneration() {
    return true;
  }

  polymorphicPath(record: unknown, options: unknown) {
    return `path:${JSON.stringify([record, options])}`;
  }

  polymorphicUrl(record: unknown, options: unknown) {
    return `url:${JSON.stringify([record, options])}`;
  }
}

class View extends UrlForSuper {}
include(View, RoutingUrlFor);

beforeEach(() => {
  TopLevel.ActionController = { Parameters };
  TopLevel.ActionDispatch = {
    Routing: {
      PolymorphicRoutes: { HelperMethodBuilder: { path: () => builder, url: () => builder } },
    },
  } as never;
  host = Object.assign(Object.create(View.prototype) as RoutingUrlFor, {
    controller: null,
    seen: [] as unknown[],
    _backUrl,
    _filteredReferrer: () => "http://www.example.com",
  });
});

class Workshop {
  constructor(readonly id: number) {}
}

describe("ActionView::RoutingUrlFor#url_for", () => {
  it("passes a String straight through", () => {
    expect(host.urlFor("http://www.example.com")).toBe("http://www.example.com");
  });

  it("asks for the current page when given nil", () => {
    expect(host.urlFor(null)).toBe("/super");
    expect(host.seen[0]).toEqual({ onlyPath: true });
  });

  it("defaults :only_path on a Hash unless :host is given", () => {
    host.urlFor({ action: "index" });
    expect(host.seen[0]).toEqual({ action: "index", onlyPath: true });

    host.urlFor({ action: "index", host: "example.com" });
    expect(host.seen[1]).toEqual({ action: "index", host: "example.com" });
  });

  it("treats an empty :host as given, per Ruby truthiness", () => {
    host.urlFor({ action: "index", host: "" });
    expect(host.seen[0]).toEqual({ action: "index", host: "" });
  });

  it("does not mutate the Hash the caller passed", () => {
    const options = { action: "index" };
    host.urlFor(options);
    expect(options).toEqual({ action: "index" });
  });

  it("honors an explicit only_path: false", () => {
    host.urlFor({ action: "index", onlyPath: false });
    expect(host.seen[0]).toEqual({ action: "index", onlyPath: false });
  });

  it("routes ActionController::Parameters through super", () => {
    const params = new Parameters({ action: "index" });
    expect(host.urlFor(params)).toBe("/super");
    expect(host.seen[0]).toBe(params);
  });

  it("defaults :only_path through the Parameters writer, not a bare property", () => {
    const params = new Parameters({ action: "index" });
    host.urlFor(params);
    expect(params.hasKey("only_path")).toBe(true);
    expect(params.get("only_path")).toBe(true);
    expect(params.toH()).toEqual({ action: "index", only_path: true });
  });

  it("leaves :only_path alone on Parameters carrying a :host", () => {
    const params = new Parameters({ action: "index", host: "example.com" });
    host.urlFor(params);
    expect(params.hasKey("only_path")).toBe(false);
  });

  it("routes a Symbol through handle_string_call", () => {
    expect(host.urlFor(Symbol.for("root"))).toBe("string:root");
  });

  it("routes a Class through handle_class_call", () => {
    expect(host.urlFor(Workshop)).toBe("class:Workshop");
  });

  it("routes a record through handle_model_call", () => {
    expect(host.urlFor(new Workshop(5))).toBe("model:5");
  });

  it("returns _back_url for :back", () => {
    expect(host.urlFor(Symbol.for("back"))).toBe("http://www.example.com");
  });

  it("routes an Array through polymorphic_path when only_path", () => {
    const record = new Workshop(1);
    expect(host.urlFor([record])).toBe(`path:${JSON.stringify([[record], { onlyPath: true }])}`);
  });

  it("routes an Array through polymorphic_url when not only_path", () => {
    const record = new Workshop(1);
    expect(host.urlFor([record, { host: "example.com" }])).toBe(
      `url:${JSON.stringify([[record], { host: "example.com" }])}`,
    );
  });
});

describe("ActionView::RoutingUrlFor#url_options", () => {
  it("delegates to the controller when it responds to url_options", () => {
    host.controller = { urlOptions: () => ({ script_name: "/app" }) };
    expect(host.urlOptions()).toEqual({ script_name: "/app" });
  });

  it("falls back to super when the controller does not", () => {
    expect(host.urlOptions()).toEqual({ host: "example.com" });
  });
});

describe("ActionView::RoutingUrlFor private helpers", () => {
  it("_routes_context is the controller", () => {
    host.controller = { name: "posts" };
    expect(host._routesContext()).toBe(host.controller);
  });

  it("_generate_paths_by_default is true", () => {
    expect(host._generatePathsByDefault()).toBe(true);
  });

  it("ensure_only_path_option leaves an existing key alone", () => {
    const options: Record<string, unknown> = { onlyPath: false };
    host.ensureOnlyPathOption(options);
    expect(options).toEqual({ onlyPath: false });
  });
});

describe("ActionView::RoutingUrlFor including ActionDispatch::Routing::UrlFor", () => {
  it("does not run UrlFor's included block on a class that included RoutingUrlFor before it", () => {
    class Bare {
      controller = null;
    }
    include(Bare, RoutingUrlFor);
    include(RoutingUrlFor, UrlFor);
    expect(Object.hasOwn(Bare, "defaultUrlOptions")).toBe(false);
    expect(Object.hasOwn(Bare.prototype, "defaultUrlOptions")).toBe(false);
    expect(typeof (new Bare() as unknown as { routeFor: unknown }).routeFor).toBe("function");
  });

  it("reaches UrlFor#url_options through super in a class that included RoutingUrlFor before it", () => {
    class Early {
      controller = null;
      get defaultUrlOptions(): Record<string, unknown> {
        return { host: "example.net" };
      }
    }
    include(Early, RoutingUrlFor);
    include(RoutingUrlFor, UrlFor);
    const early = new Early() as unknown as RoutingUrlFor;
    expect(early.urlOptions()).toEqual({ host: "example.net" });
    expect(typeof (early as unknown as { routeFor: unknown }).routeFor).toBe("function");
  });

  it("reaches UrlFor#url_options through super in a class that includes RoutingUrlFor after it", () => {
    include(RoutingUrlFor, UrlFor);
    class Late {
      controller = null;
      get defaultUrlOptions(): Record<string, unknown> {
        return { host: "example.org" };
      }
    }
    include(Late, RoutingUrlFor);
    const late = new Late() as unknown as RoutingUrlFor;
    expect(late.urlOptions()).toEqual({ host: "example.org" });
    expect(typeof (late as unknown as { fullUrlFor: unknown }).fullUrlFor).toBe("function");
  });

  it("is not included by ActionView::Base before the action_controller load hook", () => {
    expect(isModuleIncluded(Base, RoutingUrlFor)).toBe(false);
  });
});
