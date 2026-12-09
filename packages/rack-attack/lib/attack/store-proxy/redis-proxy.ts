import type { Redis } from "ioredis";
import { inherited } from "@blazetrails/ruby-compat/include";

import { BaseProxy } from "../base-proxy.js";

type Options = { expiresIn?: number };

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging, @typescript-eslint/no-empty-object-type
export interface RedisProxy extends Pick<
  Redis,
  "get" | "set" | "setex" | "del" | "pipeline" | "scan"
> {}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class RedisProxy extends BaseProxy {
  static {
    BaseProxy[inherited](this);
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  static _Redis?: Pick<typeof import("ioredis"), "Redis" | "ReplyError">;

  /** @missingRailsCall new — PERMANENT */
  constructor(...args: [unknown]) {
    super(...args);
  }

  static override isHandle(store: unknown): boolean {
    const Redis = RedisProxy._Redis;
    return (
      Redis !== undefined && store != null && Object.getPrototypeOf(store) === Redis.Redis.prototype
    );
  }

  async read(key: string): Promise<string | null> {
    return await this.rescuing(() => this.get(key));
  }

  async write(key: string, value: string | number, options: Options = {}): Promise<unknown> {
    const expiresIn = options.expiresIn;
    if (expiresIn != null) {
      return await this.rescuing(() => this.setex(key, expiresIn, value));
    } else {
      return await this.rescuing(() => this.set(key, value));
    }
  }

  async increment(key: string, amount: number, options: Options = {}): Promise<number | null> {
    return await this.rescuing(async () => {
      const redis = this.pipeline();
      redis.incrby(key, amount);
      if (options.expiresIn != null) redis.expire(key, options.expiresIn);
      const results = (await redis.exec())!;
      for (const [error] of results) {
        if (error != null) throw error;
      }
      return results[0][1] as number;
    });
  }

  async delete(key: string, _options: Options = {}): Promise<number | null> {
    return await this.rescuing(() => this.del(key));
  }

  async deleteMatched(matcher: RegExp, _options: Options | null = null): Promise<null> {
    let cursor = "0";
    const source = matcher.source;

    return await this.rescuing(async () => {
      for (;;) {
        let keys: string[];
        [cursor, keys] = await this.scan(cursor, "MATCH", source, "COUNT", 1000);
        if (!(keys.length === 0)) await this.del(...keys);
        if (cursor === "0") break;
      }
      return null;
    });
  }

  /** @internal */
  protected async rescuing<T>(block: () => Promise<T>): Promise<T | null> {
    try {
      return await block();
    } catch (error) {
      const { ReplyError } = RedisProxy._Redis!;
      const RedisError = Object.getPrototypeOf(ReplyError) as typeof Error;
      if (
        error instanceof Error &&
        (error.constructor === Error ||
          error instanceof AggregateError ||
          (error instanceof RedisError && !(error instanceof ReplyError)))
      ) {
        return null;
      }
      throw error;
    }
  }
}
