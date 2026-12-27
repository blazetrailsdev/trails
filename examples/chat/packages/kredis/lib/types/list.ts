import type { Redis } from "@blazetrails/redis";
import { flatten } from "@blazetrails/ruby-compat/array";
import { prepend, rbClassNewInstance } from "@blazetrails/ruby-compat/include";
import { rtest } from "@blazetrails/ruby-compat/object";
import { DefaultValues, type DefaultValuesMethods } from "../default-values.js";
import type { Proxy } from "./proxy.js";
import { Proxying } from "./proxying.js";

export interface List
  extends
    DefaultValuesMethods,
    Pick<Proxy, "lrange" | "lrem" | "lpush" | "ltrim" | "rpush" | "del"> {}

export class List extends Proxying {
  static {
    prepend(this, DefaultValues);

    this.proxying("lrange", "lrem", "lpush", "ltrim", "rpush", "isExists", "del");
  }

  declare typed: string;

  protected constructor(redis: Redis, key: string, options: object = {}) {
    super(redis, key, options);
  }

  /** @inlinedFrom Kredis::DefaultValues#initialize kredis/v1.8.0/lib/kredis/default_values.rb:25-35 */
  static async new<T extends List>(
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

  async elements(): Promise<unknown[]> {
    return this.stringsToTypes((await this.lrange(0, -1)) ?? [], this.typed);
  }

  declare toA: List["elements"];

  async remove(...elements: unknown[]): Promise<unknown> {
    const strings = this.typesToStrings(elements, this.typed);
    for (const element of strings) await this.lrem(0, element);
    return strings;
  }

  async prepend(...elements: unknown[]): Promise<unknown> {
    if (flatten(elements).some(rtest)) return this.lpush(this.typesToStrings(elements, this.typed));
    return null;
  }

  async append(...elements: unknown[]): Promise<unknown> {
    if (flatten(elements).some(rtest)) return this.rpush(this.typesToStrings(elements, this.typed));
    return null;
  }

  declare push: List["append"];

  static {
    this.prototype.toA = this.prototype.elements;
    this.prototype.push = this.prototype.append;
  }

  clear(): Promise<number | null> {
    return this.del();
  }

  async last(n: number | null = null): Promise<unknown> {
    return n != null ? this.lrange(-n, -1) : ((await this.lrange(-1, -1))![0] ?? null);
  }

  /** @internal */
  async setDefault(): Promise<unknown> {
    return this.append(await this.default);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => List, null, "Kredis::Types::List"]]);
