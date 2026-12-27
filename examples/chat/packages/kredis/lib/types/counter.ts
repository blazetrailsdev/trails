import { prepend, rbClassNewInstance } from "@blazetrails/ruby-compat/include";
import { rtest } from "@blazetrails/ruby-compat/object";
import type { Redis } from "@blazetrails/redis";
import { DefaultValues, type DefaultValuesMethods } from "../default-values.js";
import type { Proxy } from "./proxy.js";
import { Proxying } from "./proxying.js";
import { toI } from "@blazetrails/ruby-compat/numeric";

export interface Counter
  extends
    DefaultValuesMethods,
    Pick<Proxy, "multi" | "set" | "incrby" | "decrby" | "get" | "del"> {}

export class Counter extends Proxying {
  static {
    prepend(this, DefaultValues);

    this.proxying("multi", "set", "incrby", "decrby", "get", "del", "isExists");
  }

  declare expiresIn: number | null | undefined;

  protected constructor(redis: Redis, key: string, options: object = {}) {
    super(redis, key, options);
  }

  /** @inlinedFrom Kredis::DefaultValues#initialize kredis/v1.8.0/lib/kredis/default_values.rb:25-35 */
  static async new<T extends Counter>(
    this: { prototype: T },
    redis: Redis,
    key: string,
    options: object = {},
  ): Promise<T> {
    const type = rbClassNewInstance(this, redis, key, options);

    if (rtest(await type.default)) {
      await type.watch(async () => {
        if (!(await type.isExists())) await type.setDefault();

        await type.unwatch();
      });
    }

    return type;
  }

  async increment({ by = 1 }: { by?: unknown } = {}): Promise<number> {
    return (await this.multi(async () => {
      if (this.expiresIn != null) await this.set(0, { ex: this.expiresIn, nx: true });
      await this.incrby(by);
    }))!.at(-1) as number;
  }

  async decrement({ by = 1 }: { by?: unknown } = {}): Promise<number> {
    return (await this.multi(async () => {
      if (this.expiresIn != null) await this.set(0, { ex: this.expiresIn, nx: true });
      await this.decrby(by);
    }))!.at(-1) as number;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async value(): Promise<any> {
    return toI(await this.get());
  }

  reset(): Promise<number | null> {
    return this.del();
  }

  /** @internal */
  async setDefault(): Promise<unknown> {
    return this.increment({ by: await this.default });
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Counter, null, "Kredis::Types::Counter"]]);
