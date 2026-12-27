import { prepend, rbClassNewInstance } from "@blazetrails/ruby-compat/include";
import { rtest } from "@blazetrails/ruby-compat/object";
import type { Redis } from "@blazetrails/redis";
import { DefaultValues, type DefaultValuesMethods } from "../default-values.js";
import type { Proxy } from "./proxy.js";
import { Proxying } from "./proxying.js";
import {
  compact,
  withIndifferentAccess,
  type HashWithIndifferentAccess,
} from "@blazetrails/activesupport";
import { transformValues } from "@blazetrails/ruby-compat/hash";
import { flatten } from "@blazetrails/ruby-compat/array";

export interface Hash
  extends
    DefaultValuesMethods,
    Pick<Proxy, "hget" | "hset" | "hmget" | "hdel" | "hgetall" | "hkeys" | "hvals" | "del"> {}

export class Hash extends Proxying {
  static {
    prepend(this, DefaultValues);

    this.proxying("hget", "hset", "hmget", "hdel", "hgetall", "hkeys", "hvals", "del", "isExists");
  }

  declare typed: string;

  protected constructor(redis: Redis, key: string, options: object = {}) {
    super(redis, key, options);
  }

  /** @inlinedFrom Kredis::DefaultValues#initialize kredis/v1.8.0/lib/kredis/default_values.rb:25-35 */
  static async new<T extends Hash>(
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

  async get(key: string): Promise<unknown> {
    return this.stringToType(await this.hget(key), this.typed);
  }

  set(key: string, value: unknown): Promise<unknown> {
    return this.update({ [key]: value });
  }

  async update(entries: Record<string, unknown>): Promise<unknown> {
    if (Object.entries(entries).flat().some(rtest)) {
      return this.hset(
        compact(transformValues(entries, (val) => this.typeToString(val, this.typed))),
      );
    }
    return null;
  }

  async valuesAt(...keys: unknown[]): Promise<unknown[]> {
    return this.stringsToTypes((await this.hmget(keys)) ?? [], this.typed);
  }

  async delete(...keys: unknown[]): Promise<number | null> {
    if (flatten(keys).some(rtest)) return this.hdel(keys);
    return null;
  }

  remove(): Promise<number | null> {
    return this.del();
  }

  declare clear: Hash["remove"];

  async entries(): Promise<HashWithIndifferentAccess<unknown>> {
    return withIndifferentAccess(
      transformValues((await this.hgetall()) ?? {}, (val) => this.stringToType(val, this.typed)),
    );
  }

  declare toH: Hash["entries"];

  static {
    this.prototype.clear = this.prototype.remove;
    this.prototype.toH = this.prototype.entries;
  }

  async keys(): Promise<string[]> {
    return (await this.hkeys()) ?? [];
  }

  async values(): Promise<unknown[]> {
    return this.stringsToTypes((await this.hvals()) ?? [], this.typed);
  }

  /** @internal */
  async setDefault(): Promise<unknown> {
    return this.update({ ...((await this.default) as Record<string, unknown>) });
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Hash, null, "Kredis::Types::Hash"]]);
