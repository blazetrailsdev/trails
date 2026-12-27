import { delegate } from "@blazetrails/activesupport";
import type { Redis } from "@blazetrails/redis";
import type { TypeCasting } from "../type-casting.js";
import { Proxy } from "./proxy.js";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Proxying extends TypeCasting {}

export class Proxying {
  proxy: Proxy;
  key: string;
  /** @internal */
  _redis: Redis;

  static proxying(...commands: string[]): void {
    delegate.call(this.prototype, ...commands, { to: "proxy" });
  }

  constructor(redis: Redis, key: string, options: object = {}) {
    this._redis = redis;
    this.key = key;
    this.proxy = new Proxy(redis, key);
    for (const [key, value] of Object.entries(options)) {
      (this as unknown as Record<string, unknown>)[key] = value;
    }
  }

  failsafe<T, R = null>(
    { returning = null as R }: { returning?: R },
    block: () => T | Promise<T>,
  ): Promise<T | R> {
    return this.proxy.suppressFailsafeWith({ returning }, block);
  }

  unproxiedRedis(): Redis {
    return this._redis;
  }
}

delegate.call(
  Proxying.prototype,
  "typeToString",
  "stringToType",
  "typesToStrings",
  "stringsToTypes",
  { to: "Kredis" },
);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Proxying, null, "Kredis::Types::Proxying"]]);
