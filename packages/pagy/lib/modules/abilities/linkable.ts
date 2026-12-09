import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { CGI } from "@blazetrails/ruby-compat/cgi";
import { rbProcCall, toS } from "@blazetrails/ruby-compat/object";
import { URI } from "@blazetrails/ruby-compat/uri";

import type { Options, Params } from "../../pagy.js";

export class EscapedValue extends String {}

export interface LinkableHost {
  /** @internal */
  _options: Options;
  /** @internal */
  _request: { params: Params; baseUrl?: string | null; path?: string | null };
  composePageParam(page: unknown): unknown;
  composeUrl(absolute: unknown, path: unknown, params: Params, fragment: string): string;
}

function isHash(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) return false;
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
}

export const QueryUtils = {
  buildNestedQuery(value: unknown, prefix: unknown = null): string {
    if (Array.isArray(value)) {
      return value
        .map((v) =>
          QueryUtils.buildNestedQuery(v, `${typeof prefix === "string" ? prefix : toS(prefix)}[]`),
        )
        .join("&");
    } else if (isHash(value)) {
      return Object.entries(value)
        .map(([k, v]) =>
          QueryUtils.buildNestedQuery(
            v,
            prefix != null ? `${typeof prefix === "string" ? prefix : toS(prefix)}[${k}]` : k,
          ),
        )
        .filter((s) => s !== "")
        .join("&");
    } else if (value == null) {
      return QueryUtils.escape(prefix);
    } else {
      if (prefix == null) throw new ArgumentError("value must be a Hash");

      const escapedValue = value instanceof EscapedValue ? value : QueryUtils.escape(value);
      return `${QueryUtils.escape(prefix)}=${escapedValue}`;
    }
  },

  escape(str: unknown): string {
    const bytes = typeof str === "string" || str instanceof Uint8Array ? str : toS(str);
    const text = typeof bytes === "string" ? bytes : String.fromCharCode(...bytes);
    if (/[*~]/.test(text)) return URI.encodeWwwFormComponent(bytes);

    return typeof bytes === "string" ? CGI.escape(bytes) : URI.encodeWwwFormComponent(bytes);
  },
};

export const Linkable = {
  QueryUtils,

  /** @internal */
  composePageParam(this: unknown, page: unknown): unknown {
    return page;
  },

  /** @internal */
  composePageUrl(this: LinkableHost, page: unknown, options: Options = {}): string {
    const opts: Options = { ...this._options, ...options };
    const params: Params = { ...this._request.params };
    const rootKey = opts.rootKey;
    let container: Params;
    if (rootKey != null) {
      const nested = params[rootKey] as Params | null | undefined;
      container = params[rootKey] = nested != null ? { ...nested } : {};
    } else {
      container = params;
    }

    for (const [k, v] of [
      [opts.pageKey, this.composePageParam(page)],
      [
        opts.limitKey,
        opts.clientLimit != null && (opts.clientLimit as unknown) !== false
          ? opts.limit
          : opts.clientLimit,
      ],
    ] as [string, unknown][]) {
      if (v != null && v !== false) {
        container[k] = v;
      } else {
        delete container[k];
      }
    }

    if (opts.querify != null) rbProcCall(opts.querify, params);
    const fragment = (
      typeof opts.fragment === "string" ? opts.fragment : toS(opts.fragment)
    ).replace(/^(?=[^#])/, "#");

    return this.composeUrl(opts.absolute, opts.path, params, fragment);
  },

  /** @internal */
  composeUrl(
    this: LinkableHost,
    absolute: unknown,
    path: unknown,
    params: Params,
    fragment: string,
  ): string {
    const queryString = QueryUtils.buildNestedQuery(params).replace(/^(?=.)/s, "?");
    const baseUrl = absolute != null && absolute !== false ? (this._request.baseUrl ?? "") : "";
    return `${baseUrl}${String((path != null && path !== false ? path : this._request.path) ?? "")}${queryString}${fragment}`;
  },
};
