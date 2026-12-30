import { assertValidKeys, camelize, underscore } from "@blazetrails/activesupport";
import type { AddModuleOptions } from "@blazetrails/devise/devise.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { uniqBang } from "@blazetrails/ruby-compat/array";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";
import { rbFSend, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Devise } from "./namespaces.js";

declare module "@blazetrails/actionpack" {
  namespace ActionController {
    interface Base {
      afterMagicLinkSentPathFor(resourceOrScope: unknown): string;
      magicLinkPath(resourceOrScope: unknown, ...args: unknown[]): string;
      magicLinkUrl(resourceOrScope: unknown, ...args: unknown[]): string;
    }
  }
}

rbModDefineMethod(Devise.Mapping!, "routes", {
  get(this: { modules: string[]; _routes?: string[] }): string[] {
    return (this._routes ??= [
      ...new Set(
        this.modules
          .map((k) => Devise.ROUTES[k] ?? null)
          .filter((x) => x != null)
          .flat(),
      ),
    ]);
  },
});

export function addModule(moduleName: string, options: AddModuleOptions = {}): void {
  assertValidKeys(
    options as Record<string, unknown>,
    "strategy",
    "model",
    "controller",
    "route",
    "noInput",
    "insertAt",
  );

  const insertAt = options.insertAt ?? -1;
  const { ALL, STRATEGIES, CONTROLLERS, NO_INPUT, URL_HELPERS } = Devise;
  const ROUTES = Devise.ROUTES as Record<string, string | string[]>;
  ALL.splice(insertAt < 0 ? ALL.length + insertAt + 1 : insertAt, 0, moduleName);

  let strategy = options.strategy;
  if (strategy != null && strategy !== false) {
    strategy = strategy === true ? moduleName : strategy;
    STRATEGIES[moduleName] = strategy;
  }

  let controller = options.controller;
  if (controller != null && controller !== false) {
    controller = controller === true ? moduleName : controller;
    CONTROLLERS[moduleName] = controller;
  }

  if (options.noInput != null && options.noInput !== false) NO_INPUT.push(strategy ?? null);

  const route = options.route;
  if (route != null && route !== false) {
    let routes: Record<string, (string | null)[]> = {};

    if (route === true) {
      routes[moduleName] = [];
    } else if (typeof route === "string") {
      routes[route] = [];
    } else if (typeof route === "object" && !Array.isArray(route)) {
      routes = route as Record<string, (string | null)[]>;
    } else {
      throw new ArgumentError(":route should be true, a Symbol or a Hash");
    }

    for (const [key, value] of Object.entries(routes)) {
      URL_HELPERS[key] ??= [];
      URL_HELPERS[key].push(...value);
      uniqBang(URL_HELPERS[key]);

      ROUTES[moduleName] = key;
    }

    if (Object.keys(routes).length > 1) {
      ROUTES[moduleName] = Object.keys(routes);
    }
  }

  if (options.model != null && options.model !== false) {
    const path = options.model === true ? `devise/models/${underscore(moduleName)}` : options.model;
    const camelized = camelize(moduleName);
    Devise.Models!.autoload(camelized, path);
  }

  Devise.Mapping!.addModule(moduleName);
}

Devise.addModule = addModule;

rbModDefineMethod(
  Devise.Controllers.Helpers!,
  "afterMagicLinkSentPathFor",
  function (this: object, resourceOrScope: unknown): string {
    const scope = Devise.Mapping!.findScopeBang(resourceOrScope);
    const routerName = Devise.mappings[scope].routerName;
    const context = routerName != null ? rbFSend(this, routerName) : this;
    return rbObjRespondTo(context, "rootPath")
      ? (context as { rootPath(): string }).rootPath()
      : "/";
  },
);
