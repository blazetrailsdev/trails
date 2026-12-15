import { hashAref } from "@blazetrails/ruby-compat/hash";
import { X_CASCADE } from "../constants.js";
import { Utils } from "./router/utils.js";
import { CGI } from "@blazetrails/ruby-compat/cgi";
import type { Route, VerbRequest } from "./route.js";
import type { Routes } from "./routes.js";

export interface RouterRequest extends VerbRequest {
  pathInfo: string;
  scriptName: string;
  pathParameters: Record<string, unknown>;
  route?: unknown;
}

export interface RackishResponse {
  0: number;
  1: Record<string, string>;
  2: unknown;
}

export interface RoutableApp {
  serve(req: RouterRequest): RackishResponse | Promise<RackishResponse>;
}

export class Router {
  static readonly Utils = Utils;

  routes: Routes;

  constructor(routes: Routes) {
    this.routes = routes;
  }

  eagerLoadBang(): void {
    this.simulator();
  }

  async serve(req: RouterRequest): Promise<RackishResponse> {
    for (const [route, parameters] of this._recognize(req)) {
      req.pathParameters = parameters;
      req.route = route;

      const response = await (route.app as RoutableApp).serve(req);
      const headers = response[1];

      if (hashAref(headers, X_CASCADE) !== "pass") return response;
    }

    return [404, { [X_CASCADE]: "pass" }, ["Not Found"]] as RackishResponse;
  }

  recognize(
    req: RouterRequest,
    block: (route: Route, parameters: Record<string, unknown>) => unknown,
  ): void {
    for (const [route, parameters] of this._recognize(req)) {
      if (block(route, parameters) === true) return;
    }
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  private *_recognize(req: RouterRequest): Generator<[Route, Record<string, unknown>]> {
    const reqParams = req.pathParameters;
    const pathInfo = req.pathInfo;
    const scriptName = req.scriptName;

    let routes = this.filterRoutes(pathInfo);

    for (const r of this.customRoutes()) {
      if (r.path.isMatch(pathInfo)) routes.push(r);
    }

    if (req.isHead()) {
      routes = this.matchHeadRoutes(routes, req);
    } else {
      routes = routes.filter((r) => r.matches(req));
    }

    if (routes.length > 1) {
      routes.sort((a, b) => a.precedence - b.precedence);
    }

    for (const r of routes) {
      const matchData = r.path.match(pathInfo)!;

      const pathParameters: Record<string, unknown> = { ...reqParams, ...r.defaults };

      let index = 1;
      for (const name of matchData.names) {
        let val = matchData.at(index);
        if (val != null) {
          val = val.includes("%") ? CGI.unescapeURIComponent(val) : val;
          pathParameters[name] = val;
        }
        index += 1;
      }

      if (r.path.anchored) {
        yield [r, pathParameters];
      } else {
        req.scriptName = ((scriptName ?? "") + matchData.toString()).replace(/\/$/, "");
        req.pathInfo = matchData.postMatch();
        if (!req.pathInfo.startsWith("/")) req.pathInfo = "/" + req.pathInfo;

        yield [r, pathParameters];

        req.scriptName = scriptName;
        req.pathInfo = pathInfo;
      }

      req.pathParameters = reqParams;
    }
  }

  /** @internal */
  private simulator() {
    return this.routes.simulator;
  }

  /** @internal */
  private customRoutes(): readonly Route[] {
    return this.routes.customRoutes;
  }

  /** @internal */
  private filterRoutes(path: string): Route[] {
    return [...(this.simulator().memos(path, () => []) as Route[])];
  }

  /** @internal */
  private matchHeadRoutes(routes: Route[], req: RouterRequest): Route[] {
    const head = routes.filter((r) => r.isRequiresMatchingVerb() && r.matches(req));
    if (head.length > 0) return head;

    const original = req.requestMethod;
    try {
      req.requestMethod = "GET";
      return routes.filter((r) => r.matches(req));
    } finally {
      req.requestMethod = original;
    }
  }
}

interface PatternMatch {
  names: readonly string[];
  at(i: number): string | undefined;
  postMatch(): string;
  toString(): string;
}
