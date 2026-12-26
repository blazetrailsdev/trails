import { ActionDispatch } from "@blazetrails/actionpack";
import { isBlank } from "@blazetrails/activesupport";
import type { RackApp, RackEnv } from "@blazetrails/rack";
import { rbAutoloadLoad } from "@blazetrails/ruby-compat/variable";
import { InertiaRails } from "../namespaces.js";

type RouteOptions = Record<string, unknown>;
type Route = [path: string, component: string];

/** @noRailsEquivalent PERMANENT */
const ROUTE_OPTIONS = [
  ...ActionDispatch.Routing.RouteSet.RESERVED_OPTIONS,
  "action",
  "as",
  "concerns",
  "constraints",
  "controller",
  "defaults",
  "except",
  "format",
  "internal",
  "module",
  "on",
  "only",
  "param",
  "path",
  "pathNames",
  "shallow",
  "shallowPath",
  "shallowPrefix",
  "to",
  "via",
];

interface MapperHost {
  _scope: { get(key: string): unknown };
  isResourceScope(): boolean;
  get(route: string, options: RouteOptions): unknown;
  extractRoutes: typeof extractRoutes;
  routeWithDefaultComponent: typeof routeWithDefaultComponent;
}

export function inertia(this: MapperHost, ...args: (string | RouteOptions)[]): void {
  const options = typeof args.at(-1) === "object" ? { ...(args.pop() as RouteOptions) } : {};
  let defaults = (options.defaults ?? {}) as RouteOptions;
  delete options.defaults;
  if (Object.hasOwn(options, "props")) {
    defaults = { ...defaults, props: options.props };
    delete options.props;
  }

  for (const [route, component] of this.extractRoutes(args as string[], options)) {
    this.get(route, {
      to: async (env: RackEnv) => {
        await rbAutoloadLoad(InertiaRails, "StaticController");
        return (InertiaRails.StaticController!.action("static") as RackApp)(env);
      },
      defaults: { ...defaults, component },
      ...options,
    });
  }
}

/** @internal */
export function extractRoutes(this: MapperHost, args: string[], options: RouteOptions): Route[] {
  if (args.length > 0) return [this.routeWithDefaultComponent(args[0])];

  const route = Object.keys(options)[0];
  const routes: Route[] = [[route, options[route] as string]];
  delete options[route];
  for (const extra of Object.keys(options).filter(
    (key) => typeof options[key] === "string" && !ROUTE_OPTIONS.includes(key),
  )) {
    routes.push([extra, options[extra] as string]);
    delete options[extra];
  }
  return routes;
}

/** @internal */
export function routeWithDefaultComponent(this: MapperHost, path: string): Route {
  if (this.isResourceScope()) {
    return [
      path,
      InertiaRails.configuration().componentPathResolver({
        path: [this._scope.get("module"), this._scope.get("controller")]
          .filter((part) => part != null)
          .join("/"),
        action: path,
      }),
    ];
  } else if (isBlank(this._scope.get("module"))) {
    return [path, path];
  } else {
    return [
      path,
      InertiaRails.configuration().componentPathResolver({
        path: this._scope.get("module") as string,
        action: path,
      }),
    ];
  }
}

export const InertiaMapper = { inertia, extractRoutes, routeWithDefaultComponent };

declare module "@blazetrails/actionpack" {
  interface Mapper {
    inertia(...args: (string | RouteOptions)[]): void;
  }
}
