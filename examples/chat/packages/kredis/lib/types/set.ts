import { prepend, rbClassNewInstance } from "@blazetrails/ruby-compat/include";
import { rtest } from "@blazetrails/ruby-compat/object";
import type { Redis } from "@blazetrails/redis";
import { DefaultValues, type DefaultValuesMethods } from "../default-values.js";
import type { Proxy } from "./proxy.js";
import { Proxying } from "./proxying.js";
import { flatten, sort } from "@blazetrails/ruby-compat/array";
import { toI } from "@blazetrails/ruby-compat/numeric";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";

export interface Set
  extends
    DefaultValuesMethods,
    Pick<
      Proxy,
      | "smembers"
      | "sadd"
      | "srem"
      | "multi"
      | "del"
      | "sismember"
      | "scard"
      | "spop"
      | "srandmember"
      | "smove"
    > {}

export class Set extends Proxying {
  static {
    prepend(this, DefaultValues);

    this.proxying(
      "smembers",
      "sadd",
      "srem",
      "multi",
      "del",
      "sismember",
      "scard",
      "spop",
      "isExists",
      "srandmember",
      "smove",
    );
  }

  declare typed: string;

  protected constructor(redis: Redis, key: string, options: object = {}) {
    super(redis, key, options);
  }

  /** @inlinedFrom Kredis::DefaultValues#initialize kredis/v1.8.0/lib/kredis/default_values.rb:25-35 */
  static async new<T extends Set>(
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

  move(set: Set | string, member: unknown): Promise<boolean | null> {
    const destination = rbObjRespondTo(set, "key") ? (set as Set).key : (set as string);
    return this.smove(destination, member);
  }

  async members(): Promise<unknown[]> {
    return sort(this.stringsToTypes((await this.smembers()) ?? [], this.typed));
  }

  declare toA: Set["members"];

  async add(...members: unknown[]): Promise<number | null> {
    if (flatten(members).some(rtest)) return this.sadd(this.typesToStrings(members, this.typed));
    return null;
  }

  declare push: Set["add"];

  static {
    this.prototype.toA = this.prototype.members;
    this.prototype.push = this.prototype.add;
  }

  async remove(...members: unknown[]): Promise<number | null> {
    if (flatten(members).some(rtest)) return this.srem(this.typesToStrings(members, this.typed));
    return null;
  }

  replace(...members: unknown[]): Promise<unknown[] | null> {
    return this.multi(async () => {
      await this.del();
      await this.add(members);
    });
  }

  isInclude(member: unknown): Promise<boolean | null> {
    return this.sismember(this.typeToString(member, this.typed));
  }

  async size(): Promise<number> {
    return toI(await this.scard()) as number;
  }

  async take(): Promise<unknown> {
    return this.stringToType(await this.spop(), this.typed);
  }

  clear(): Promise<number | null> {
    return this.del();
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async sample(count: number | null = null): Promise<any> {
    if (count == null) {
      return this.stringToType(await this.srandmember(count), this.typed);
    } else {
      return this.stringsToTypes(await this.srandmember(count), this.typed);
    }
  }

  /** @internal */
  async setDefault(): Promise<unknown> {
    return this.add(await this.default);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Set, null, "Kredis::Types::Set"]]);
