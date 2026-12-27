import type { Duration } from "@blazetrails/activesupport";
import { prepend, rbClassNewInstance } from "@blazetrails/ruby-compat/include";
import { rtest } from "@blazetrails/ruby-compat/object";
import type { Redis } from "@blazetrails/redis";
import { DefaultValues, type DefaultValuesMethods } from "../default-values.js";
import type { Proxy } from "./proxy.js";
import { Proxying } from "./proxying.js";

export interface Flag extends DefaultValuesMethods, Pick<Proxy, "set" | "del"> {}

export class Flag extends Proxying {
  static {
    prepend(this, DefaultValues);

    this.proxying("set", "isExists", "del");
  }

  declare expiresIn: number | Duration | null | undefined;

  protected constructor(redis: Redis, key: string, options: object = {}) {
    super(redis, key, options);
  }

  /** @inlinedFrom Kredis::DefaultValues#initialize kredis/v1.8.0/lib/kredis/default_values.rb:25-35 */
  static async new<T extends Flag>(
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

  mark({
    expiresIn = null,
    force = true,
  }: { expiresIn?: number | Duration | null; force?: boolean } = {}): Promise<unknown> {
    return this.set(1, {
      ex: (expiresIn ?? this.expiresIn) as number | null | undefined,
      nx: !force,
    });
  }

  isMarked(): Promise<boolean | null> {
    return this.isExists();
  }

  remove(): Promise<number | null> {
    return this.del();
  }

  /** @internal */
  async setDefault(): Promise<unknown> {
    if (rtest(await this.default)) return this.mark();
    return null;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Flag, null, "Kredis::Types::Flag"]]);
