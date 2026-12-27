import { prepend } from "@blazetrails/ruby-compat/include";
import { toI } from "@blazetrails/ruby-compat/numeric";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";

import { Pagy } from "../pagy.js";
import type { Options, Params } from "../pagy.js";

interface RackRequest {
  baseUrl: string;
  path: string;
  GET: Params | (() => Params);
  POST: Params | (() => Params);
  cookies: Record<string, string> | Map<string, string>;
}

function isHash(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) return false;
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
}

export class Request {
  /** @internal */
  private readonly _options: Options;
  /** @internal */
  private readonly _baseUrl: string | null;
  /** @internal */
  private readonly _path: string | null;
  /** @internal */
  private readonly _params: Params;
  /** @internal */
  private readonly _cookie: string | null;

  constructor(options: Options) {
    this._options = options;
    const request = this._options.request;
    if (isHash(request)) {
      this._baseUrl = (request.baseUrl as string) ?? null;
      this._path = (request.path as string) ?? null;
      this._params = request.params as Params;
      this._cookie = (request.cookie as string) ?? null;
    } else {
      const rack = request as RackRequest;
      const cookies = rack.cookies;
      this._baseUrl = rack.baseUrl;
      this._path = rack.path;
      this._params = this.getParams(request as RackRequest);
      this._cookie = (cookies instanceof Map ? cookies.get("pagy") : cookies["pagy"]) ?? null;
    }
    const rootKey = this._options.rootKey;
    if (
      typeof rootKey === "string" &&
      !isHash(Object.hasOwn(this._params, rootKey) ? this._params[rootKey] : {})
    ) {
      const { [rootKey]: _dropped, ...rest } = this._params;
      this._params = Object.freeze(rest);
    }
    Object.freeze(this);
  }

  get baseUrl(): string | null {
    return this._baseUrl;
  }

  get path(): string | null {
    return this._path;
  }

  get params(): Params {
    return this._params;
  }

  get cookie(): string | null {
    return this._cookie;
  }

  resolvePage(options?: { forceInteger?: boolean }): unknown;
  resolvePage(pageKey?: string, options?: { forceInteger?: boolean }): unknown;
  resolvePage(
    pageKey: string | { forceInteger?: boolean } = this._options.pageKey != null &&
    (this._options.pageKey as unknown) !== false
      ? this._options.pageKey
      : Pagy.DEFAULT.pageKey!,
    { forceInteger = true }: { forceInteger?: boolean } = {},
  ): unknown {
    if (typeof pageKey !== "string") {
      ({ forceInteger = true } = pageKey);
      pageKey =
        this._options.pageKey != null && (this._options.pageKey as unknown) !== false
          ? this._options.pageKey
          : Pagy.DEFAULT.pageKey!;
    }
    const rootKey = this._options.rootKey;
    const root = (typeof rootKey === "string" ? this._params[rootKey] : null) as
      Params | null | undefined;
    const page =
      root != null && root[pageKey] != null && root[pageKey] !== false
        ? root[pageKey]
        : this._params[pageKey];
    if (forceInteger) return Math.max(Number(toI(rbObjAsString(page))), 1);

    return typeof page === "string" && page !== "" ? page : null;
  }

  resolveLimit(): number {
    const default_ = (
      this._options.limit != null && (this._options.limit as unknown) !== false
        ? this._options.limit
        : Pagy.DEFAULT.limit
    ) as number;
    const clientLimit = this._options.clientLimit;
    if (clientLimit == null || (clientLimit as unknown) === false) return default_;

    const limitKey =
      this._options.limitKey != null && (this._options.limitKey as unknown) !== false
        ? this._options.limitKey
        : Pagy.DEFAULT.limitKey!;
    const rootKey = this._options.rootKey;
    const root = (typeof rootKey === "string" ? this._params[rootKey] : null) as
      Params | null | undefined;
    const value =
      root != null && root[limitKey] != null && root[limitKey] !== false
        ? root[limitKey]
        : this._params[limitKey];
    const limit = Number(toI(rbObjAsString(value)));
    return limit > 0 ? Math.min(limit, clientLimit) : default_;
  }

  /** @internal */
  private getParams(request: RackRequest): Params {
    const get = typeof request.GET === "function" ? request.GET() : request.GET;
    const post = typeof request.POST === "function" ? request.POST() : request.POST;
    return Object.freeze({ ...get, ...post });
  }

  static {
    if (Pagy.Deprecated?.Request != null) prepend(this, Pagy.Deprecated.Request);
  }
}

Pagy.Request = Request;
