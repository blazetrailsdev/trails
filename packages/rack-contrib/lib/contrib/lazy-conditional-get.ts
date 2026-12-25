import {
  ConditionalGet,
  Rack,
  type RackApp,
  type RackEnv,
  type RackHeaders,
  type RackResponse,
} from "@blazetrails/rack";
import { Time } from "@blazetrails/date";
import { hashAref, hashAset, hasKey } from "@blazetrails/ruby-compat/hash";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { Thread } from "@blazetrails/ruby-compat/thread";

type Cache =
  | Record<string, string>
  | {
      get(key: string): string | null | undefined | Promise<string | null | undefined>;
      set(key: string, value: string): unknown;
    };

export class LazyConditionalGet {
  static readonly KEY = "global_last_modified";
  static readonly READ_METHODS = ["GET", "HEAD"];

  /** @internal */
  private _app: RackApp;
  /** @internal */
  private _cache: Cache;

  constructor(app: RackApp, cache: Cache = {}) {
    this._app = app;
    this._cache = cache;
    const updated = this.updateCache();
    if (updated instanceof Promise) new Thread(() => updated);
    return new ConditionalGet(this) as never;
  }

  /** @missingRailsCall new — PERMANENT */
  async call(env: RackEnv): Promise<RackResponse> {
    if (this.isReading(env) && (await this.isFresh(env))) {
      return [304, { "last-modified": env["HTTP_IF_MODIFIED_SINCE"] as string }, []];
    }

    const [status, headers, body] = (await rbProcCall(this._app, env)) as RackResponse;

    if (!(this.isReading(env) || this.isSkipping(headers))) await this.updateCache();
    if (this.isStampable(headers)) hashAset(headers, "last-modified", await this.cachedValue());
    return [status, headers, body];
  }

  /** @internal */
  protected async isFresh(env: RackEnv): Promise<boolean> {
    return (env["HTTP_IF_MODIFIED_SINCE"] ?? null) === ((await this.cachedValue()) ?? null);
  }

  /** @internal */
  protected isReading(env: RackEnv): boolean {
    return LazyConditionalGet.READ_METHODS.includes(env["REQUEST_METHOD"] as string);
  }

  /** @internal */
  protected isSkipping(headers: RackHeaders): boolean {
    return hashAref(headers, "rack-lazy-conditional-get") === "skip";
  }

  /** @internal */
  protected isStampable(headers: RackHeaders): boolean {
    return (
      !hasKey(headers, "last-modified") && hashAref(headers, "rack-lazy-conditional-get") === "yes"
    );
  }

  /** @internal */
  protected updateCache(): unknown {
    const stamp = Time.now().httpdate();
    if (typeof (this._cache as { set?: unknown }).set === "function") {
      return (this._cache as { set(key: string, value: string): unknown }).set(
        LazyConditionalGet.KEY,
        stamp,
      );
    } else {
      return hashAset(this._cache, LazyConditionalGet.KEY, stamp);
    }
  }

  /** @internal */
  protected cachedValue(): unknown {
    return typeof (this._cache as { get?: unknown }).get === "function"
      ? (this._cache as { get(key: string): unknown }).get(LazyConditionalGet.KEY)
      : hashAref(this._cache, LazyConditionalGet.KEY);
  }
}

Rack.LazyConditionalGet = LazyConditionalGet;

declare module "@blazetrails/rack" {
  interface RackNamespace {
    LazyConditionalGet?: typeof LazyConditionalGet;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => LazyConditionalGet, null, "Rack::LazyConditionalGet"]]);
