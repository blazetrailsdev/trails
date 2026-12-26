import type { Request } from "@blazetrails/actionpack";
import { rbModName } from "@blazetrails/ruby-compat/object";
import { rbStrRpartition } from "@blazetrails/ruby-compat/string/sub";
import { Trails } from "@blazetrails/trailties";
import type { Controller } from "../base-prop.js";
import { InertiaRails } from "../namespaces.js";
import { SourceLocator, type Source } from "./source-locator.js";

interface MatchedRoute {
  name: string | null;
  sourceLocation: string | null;
}

/** @noRailsEquivalent PERMANENT */
export interface Route {
  name: string | null;
  uri: string;
  action: string | null;
  actionSource?: Source;
}

export function resolve(request: Request, controller: Controller | null): Route {
  const uri = String(request.routeUriPattern ?? "").replace(/\(\.:format\)$/, "");

  const route: Route = {
    name: matchedRoute(request)?.name ?? null,
    uri,
    action: controllerAction(request, controller),
  };
  const source = actionSource(request, controller);
  if (source) route.actionSource = source;
  return route;
}

/** @missingRailsName class — PERMANENT */
export function actionSource(request: Request, controller: Controller | null): Source | null {
  if (!controller) return null;
  if (InertiaRails.StaticController && controller instanceof InertiaRails.StaticController) {
    return source(request);
  }

  return SourceLocator.methodSource(controller.constructor, controller.actionName);
}

export function source(request: Request): Source | null {
  const location = matchedRoute(request)?.sourceLocation;
  if (location == null) return null;

  const [file, , line] = rbStrRpartition(location, ":");
  return { file: String(Trails.root()!.join(file)), line: Number.parseInt(line, 10) };
}

/** @internal */
export function matchedRoute(request: Request): MatchedRoute | null {
  return (request.getHeader("action_dispatch.route") as MatchedRoute | undefined) ?? null;
}

/** @internal */
export function controllerAction(request: Request, controller: Controller | null): string | null {
  if (controller) return `${rbModName(controller.constructor)}#${controller.actionName}`;

  const params = request.pathParameters;
  if (!(params.controller != null && params.action != null)) return null;

  return `${String(params.controller)}#${String(params.action)}`;
}

export const RouteLocator = { resolve, actionSource, source };
