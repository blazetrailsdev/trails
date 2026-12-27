import type { Redis } from "@blazetrails/redis";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { prepend, rbClassNewInstance } from "@blazetrails/ruby-compat/include";
import { rtest } from "@blazetrails/ruby-compat/object";
import { Process } from "@blazetrails/ruby-compat/process";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { rbStrToF } from "@blazetrails/ruby-compat/string/convert";
import { DefaultValues, type DefaultValuesMethods } from "../default-values.js";
import type { Proxy } from "./proxy.js";
import { Proxying } from "./proxying.js";

export interface OrderedSet
  extends
    DefaultValuesMethods,
    Pick<
      Proxy,
      "multi" | "zrange" | "zrem" | "zadd" | "zremrangebyrank" | "zcard" | "del" | "zscore"
    > {}

export class OrderedSet extends Proxying {
  static {
    prepend(this, DefaultValues);

    this.proxying(
      "multi",
      "zrange",
      "zrem",
      "zadd",
      "zremrangebyrank",
      "zcard",
      "isExists",
      "del",
      "zscore",
    );
  }

  declare typed: string;
  /** @internal */
  declare _limit: number | null | undefined;
  /** @internal */
  declare _processStartTime: number | undefined;

  protected constructor(redis: Redis, key: string, options: object = {}) {
    super(redis, key, options);
  }

  /** @inlinedFrom Kredis::DefaultValues#initialize kredis/v1.8.0/lib/kredis/default_values.rb:25-35 */
  static async new<T extends OrderedSet>(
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

  get limit(): number | null {
    return this._limit ?? null;
  }

  async elements(): Promise<unknown[]> {
    return this.stringsToTypes((await this.zrange(0, -1)) ?? [], this.typed);
  }

  declare toA: OrderedSet["elements"];

  remove(...elements: unknown[]): Promise<unknown> {
    return this.zrem(this.typesToStrings(elements, this.typed));
  }

  async isInclude(element: unknown): Promise<boolean> {
    return (await this.zscore(this.typeToString(element, this.typed))) != null;
  }

  prepend(elements: unknown): Promise<unknown> {
    return this.insert(elements, { prepending: true });
  }

  append(elements: unknown): Promise<unknown> {
    return this.insert(elements);
  }

  declare push: OrderedSet["append"];

  static {
    this.prototype.toA = this.prototype.elements;
    this.prototype.push = this.prototype.append;
  }

  set limit(limit: number | null) {
    if (limit != null && limit <= 0) throw new RuntimeError("Limit must be greater than 0");

    this._limit = limit;
  }

  /** @internal */
  async insert(
    elements: unknown,
    { prepending = false }: { prepending?: boolean } = {},
  ): Promise<unknown> {
    elements = rbFArray(elements);
    if ((elements as unknown[]).length === 0) return null;

    const elementsWithScores: [number, unknown][] = [];
    for (const [index, element] of this.typesToStrings(elements, this.typed).entries()) {
      const incrementalScore = index * 0.000001;

      let score: number;
      if (prepending) {
        score = -(await this.baseScore()) - incrementalScore;
      } else {
        score = (await this.baseScore()) + incrementalScore;
      }

      elementsWithScores.push([score, element]);
    }

    return this.multi(async () => {
      await this.zadd(elementsWithScores);
      await this.trim({ fromBeginning: prepending });
    });
  }

  /** @internal */
  async baseScore(): Promise<number> {
    return (await this.processStartTime()) + this.processUptime();
  }

  /** @internal */
  async processStartTime(): Promise<number> {
    return (this._processStartTime ??=
      rbStrToF((await this.unproxiedRedis().time()).join(".")) - this.processUptime());
  }

  /** @internal */
  processUptime(): number {
    return Process.clockGettime(Process.CLOCK_MONOTONIC);
  }

  /** @internal */
  async trim({ fromBeginning }: { fromBeginning: boolean }): Promise<unknown> {
    if (this.limit == null) return null;

    if (fromBeginning) {
      return this.zremrangebyrank(this.limit, -1);
    } else {
      return this.zremrangebyrank(0, -(this.limit + 1));
    }
  }

  /** @internal */
  async setDefault(): Promise<unknown> {
    return this.append(await this.default);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => OrderedSet, null, "Kredis::Types::OrderedSet"]]);
