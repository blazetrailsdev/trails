import {
  isBlank,
  isPlainObject,
  isPresent,
  symbolizeKeys,
  toParam,
} from "@blazetrails/activesupport";
import { block, fetch } from "@blazetrails/ruby-compat/hash";
import { rbInspect, toSym } from "@blazetrails/ruby-compat/object";
import { UrlGenerationError } from "../../action-controller/metal/exceptions.js";
import type { Route } from "./route.js";

export { UrlGenerationError };

export interface FormatterHost {
  routes(): { routes: readonly Route[] };
  namedRoutes: { isKey(name: string): boolean; get(name: string): Route | undefined };
}

export class RouteWithParams {
  constructor(
    private readonly _route: Route,
    private readonly _parameterizedParts: Record<string, unknown>,
    readonly params: Record<string, unknown>,
  ) {}

  path(_?: string | null): string {
    return this._route.format(this._parameterizedParts);
  }
}

export class MissingRoute {
  constructor(
    readonly constraints: Record<string, unknown>,
    readonly missingKeys: readonly string[],
    readonly unmatchedKeys: readonly string[],
    readonly routes: FormatterHost | undefined,
    readonly name: string | null,
  ) {}

  path(methodName: string | null): never {
    throw new UrlGenerationError(this.message, this.routes, this.name, methodName);
  }

  get params(): never {
    return this.path("unknown");
  }

  get message(): string {
    const sorted = Object.entries(this.constraints).sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0,
    );
    let msg = `No route matches ${rbInspect(symbolizeKeys(Object.fromEntries(sorted)))}`;
    if (this.missingKeys.length > 0) {
      msg += `, missing required keys: ${rbInspect([...this.missingKeys].sort().map(toSym))}`;
    }
    if (this.unmatchedKeys.length > 0) {
      msg += `, possible unmatched constraints: ${rbInspect([...this.unmatchedKeys].sort().map(toSym))}`;
    }
    return msg;
  }
}

export class Formatter {
  readonly routes: FormatterHost;
  /** @internal */
  private _cache: Record<string, unknown> | null = null;

  constructor(routes: FormatterHost) {
    this.routes = routes;
  }

  /** @perf 1.6x — PERMANENT */
  generate(
    name: string | null,
    options: Record<string, unknown>,
    pathParameters: Record<string, unknown>,
  ): RouteWithParams | MissingRoute {
    const originalOptions = options;
    let pathParams: Record<string, unknown> | null = null;
    if (Object.hasOwn(options, "pathParams")) {
      const { pathParams: rawPathParams, ...withoutPathParams } = options;
      options = withoutPathParams;
      if (isPlainObject(rawPathParams)) {
        pathParams = rawPathParams;
        options = { ...pathParams, ...options };
      }
    }
    const constraints = { ...pathParameters, ...options };
    let missingKeys: string[] | null = null;

    for (const route of this.matchRoute(name, constraints)) {
      const parameterizedParts = this.extractParameterizedParts(route, options, pathParameters);

      if (!name && !route.isDispatcher()) continue;

      missingKeys = this.missingKeys(route, parameterizedParts);
      if (missingKeys && missingKeys.length > 0) continue;

      const params: Record<string, unknown> = {};
      for (const key of Object.keys(options)) {
        if (!(
          Object.hasOwn(parameterizedParts, key) ||
          Object.hasOwn(route.defaults, key) ||
          (pathParams != null &&
            Object.hasOwn(pathParams, key) &&
            !Object.hasOwn(originalOptions, key))
        )) {
          if (key === "__proto__")
            Object.defineProperty(params, key, {
              value: options[key],
              enumerable: true,
              writable: true,
              configurable: true,
            });
          else params[key] = options[key];
        }
      }

      const defaults = route.defaults;
      const requiredParts = route.requiredParts;

      for (const key of Object.keys(parameterizedParts)) {
        if (isBlank(toS(parameterizedParts[key])) && !requiredParts.includes(key))
          delete parameterizedParts[key];
      }

      const parts = route.parts;

      for (let i = parts.length - 1; i >= 0; i--) {
        const key = parts[i];
        const partVal = parameterizedParts[key];
        if (defaults[key] == null && isPresent(partVal)) break;
        if (toS(partVal) !== toS(defaults[key])) continue;
        if (requiredParts.includes(key)) break;
        delete parameterizedParts[key];
      }

      return new RouteWithParams(route, parameterizedParts, params);
    }

    const constraintKeys = Object.keys(constraints);
    const unmatchedKeys = (missingKeys ?? []).filter((k) => constraintKeys.includes(k));
    missingKeys = (missingKeys ?? []).filter((k) => !unmatchedKeys.includes(k));

    return new MissingRoute(constraints, missingKeys, unmatchedKeys, this.routes, name);
  }

  clear(): void {
    this._cache = null;
  }

  eagerLoadBang(): void {
    void this.cache;
  }

  /**
   * @internal
   * @perf 1.5x — PERMANENT
   */
  private extractParameterizedParts(
    route: Route,
    options: Record<string, unknown>,
    recall: Record<string, unknown>,
  ): Record<string, unknown> {
    const merged: Record<string, unknown> = { ...recall, ...options };

    const reversed = [...route.parts].reverse();
    let dropped = 0;
    for (const part of reversed) {
      if (!(
        !(Object.hasOwn(options, part) || Object.hasOwn(route.scopeOptions, part)) ||
        (options[part] == null && recall[part] == null)
      )) {
        break;
      }
      dropped++;
    }
    const keysToKeep = reversed.slice(dropped);
    for (const part of route.requiredParts) if (!keysToKeep.includes(part)) keysToKeep.push(part);

    const parameterizedParts: Record<string, unknown> = {};
    for (const key of Object.keys(merged))
      if (keysToKeep.includes(key)) parameterizedParts[key] = merged[key];

    for (const k of Object.keys(parameterizedParts)) {
      const v = parameterizedParts[k];
      if (k === "controller") {
        parameterizedParts[k] = v;
      } else {
        parameterizedParts[k] = toParam(v);
      }
    }

    const compacted: Record<string, unknown> = {};
    for (const k of Object.keys(parameterizedParts))
      if (parameterizedParts[k] != null) compacted[k] = parameterizedParts[k];
    return compacted;
  }

  /** @internal */
  private *matchRoute(name: string | null, options: Record<string, unknown>): Generator<Route> {
    if (name != null && this.namedRoutes.isKey(name)) {
      const r = this.namedRoutes.get(name);
      if (r) yield r;
      return;
    }

    const routes = this.nonRecursive(this.cache, options);

    const suppliedSet = new Set<string>();
    for (const [k, v] of Object.entries(options)) {
      if (v != null && v !== false) suppliedSet.add(String(k));
    }

    const buckets = new Map<number, [number, Route][]>();
    for (const entry of routes) {
      const score = entry[1].score(suppliedSet);
      let bucket = buckets.get(score);
      if (!bucket) buckets.set(score, (bucket = []));
      bucket.push(entry);
    }

    const scores = [...buckets.keys()].sort((a, b) => b - a);
    for (const s of scores) {
      if (s < 0) break;
      const bucket = buckets.get(s)!;
      bucket.sort((a, b) => a[0] - b[0]);
      for (const [, r] of bucket) yield r;
    }
  }

  /** @internal */
  private nonRecursive(
    cache: Record<string, unknown>,
    options: Record<string, unknown>,
  ): [number, Route][] {
    let routes: [number, Route][] = [];
    const queue: Record<string, unknown>[] = [cache];
    while (queue.length > 0) {
      const c = queue.shift()!;
      if (Object.hasOwn(c, "___routes"))
        routes = routes.concat(c["___routes"] as [number, Route][]);
      for (const [k, v] of Object.entries(options)) {
        const pair = pairKey(k, v);
        if (Object.hasOwn(c, pair)) queue.push(c[pair] as Record<string, unknown>);
      }
    }
    return routes;
  }

  /** @internal */
  private missingKeys(route: Route, parts: Record<string, unknown>): string[] | null {
    let missing: string[] | null = null;
    const tests = route.path.requirementsForMissingKeysCheck;
    for (const key of route.requiredParts) {
      const test = tests[key];
      if (test == null) {
        const v = parts[key];
        if (v == null || v === false) {
          (missing ??= []).push(key);
        }
      } else {
        const v = parts[key];
        if (v == null || !test.test(String(v))) {
          (missing ??= []).push(key);
        }
      }
    }
    return missing;
  }

  /** @internal */
  private get namedRoutes(): FormatterHost["namedRoutes"] {
    return this.routes.namedRoutes;
  }

  /** @internal */
  private possibles(
    cache: Record<string, unknown>,
    options: Record<string, unknown>,
    depth = 0,
  ): [number, Route][] {
    return [
      ...fetch<[number, Route][]>(
        cache,
        "___routes",
        block(() => []),
      ),
      ...Object.entries(options)
        .map(([k, v]) => pairKey(k, v))
        .filter((pair) => Object.hasOwn(cache, pair))
        .flatMap((pair) =>
          this.possibles(cache[pair] as Record<string, unknown>, options, depth + 1),
        ),
    ];
  }

  /** @internal */
  private buildCache(): Record<string, unknown> {
    const root: Record<string, unknown> = { ___routes: [] as [number, Route][] };
    const list = this.routes.routes().routes;
    for (let i = 0; i < list.length; i++) {
      const route = list[i];
      const leaf = Object.entries(route.requiredDefaults).reduce<Record<string, unknown>>(
        (h, [k, v]) => (h[pairKey(k, v)] ||= {}) as Record<string, unknown>,
        root,
      );
      ((leaf["___routes"] ||= []) as [number, Route][]).push([i, route]);
    }
    return root;
  }

  /** @internal */
  private get cache(): Record<string, unknown> {
    return (this._cache ??= this.buildCache());
  }
}

function pairKey(k: string, v: unknown): string {
  return JSON.stringify([k, v ?? null]);
}

function toS(v: unknown): string {
  return v == null ? "" : String(v);
}
