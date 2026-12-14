import { rbFRequire } from "@blazetrails/ruby-compat/load";
import type { Included } from "@blazetrails/ruby-compat/include";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { ActiveSupport } from "../../namespaces.js";
import type { RackApp, RackBody, RackEnv, RackMiddleware, RackResponse } from "@blazetrails/rack";
import type { LocalCache } from "./local-cache.js";

type Cache = Pick<Included<typeof LocalCache>, "newLocalCache" | "unsetLocalCache">;

export class Middleware {
  static toString(): string {
    return "ActiveSupport::Cache::Strategy::LocalCache::Middleware";
  }

  readonly name: string;
  cache: Cache;
  /** @internal */
  private app: RackApp | RackMiddleware | null;

  constructor(name: string, cache: Cache) {
    this.name = name;
    this.cache = cache;
    this.app = null;
  }

  new(app: RackApp | RackMiddleware): this {
    this.app = app;
    return this;
  }

  async call(env: RackEnv): Promise<RackResponse> {
    await rbFRequire(ActiveSupport.loadPath, "rack/body_proxy");
    await rbFRequire(ActiveSupport.loadPath, "rack/utils");
    let cleanupOnBodyClose = false;
    try {
      this.cache.newLocalCache();
      const response = (await rbProcCall(this.app, env)) as RackResponse;
      const BodyProxy = constGet(Object, "::Rack::BodyProxy") as new (
        body: unknown,
        block: () => void,
      ) => RackBody;
      response[2] = new BodyProxy(response[2], () => {
        this.cache.unsetLocalCache();
      });
      cleanupOnBodyClose = true;
      return response;
    } catch (error) {
      if (error instanceof (constGet(Object, "Rack::Utils::InvalidParameterError") as typeof Error))
        return [400, {}, []];
      throw error;
    } finally {
      if (!cleanupOnBodyClose) this.cache.unsetLocalCache();
    }
  }
}

const Strategy = (ActiveSupport.Cache.Strategy ??= { name: "ActiveSupport::Cache::Strategy" });
(Strategy.LocalCache ??= {} as NonNullable<typeof Strategy.LocalCache>).Middleware = Middleware;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Middleware, null, "ActiveSupport::Cache::Strategy::LocalCache::Middleware"],
]);
