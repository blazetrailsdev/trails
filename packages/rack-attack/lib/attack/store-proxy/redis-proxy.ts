import type { Redis } from "@blazetrails/redis";
import { rbCmpint } from "@blazetrails/ruby-compat/comparable";
import { Gem } from "@blazetrails/ruby-compat/gem";
import { inherited } from "@blazetrails/ruby-compat/include";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";

import { BaseProxy } from "../base-proxy.js";

type Options = { expiresIn?: number };

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging, @typescript-eslint/no-empty-object-type
export interface RedisProxy extends Pick<
  Redis,
  "get" | "set" | "setex" | "del" | "pipelined" | "scan"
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
  static _Redis?: typeof import("@blazetrails/redis");

  constructor(...args: [unknown]) {
    const version = new Gem.Version(RedisProxy._Redis!.VERSION);
    const minimum = new Gem.Version("3");
    if (rbCmpint(version.compare(minimum), version, minimum) < 0) {
      warn("RackAttack requires Redis gem >= 3.0.0.");
    }

    super(...args);
  }

  static override isHandle(store: unknown): boolean {
    const Redis = RedisProxy._Redis;
    return Redis !== undefined && store != null && store.constructor === Redis.Redis;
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
    return await this.rescuing(
      async () =>
        (
          await this.pipelined((redis) => {
            redis.incrby(key, amount);
            if (options.expiresIn != null) redis.expire(key, options.expiresIn);
          })
        )[0] as number,
    );
  }

  async delete(key: string, _options: Options = {}): Promise<number | null> {
    return await this.rescuing(() => this.del(key));
  }

  async deleteMatched(matcher: RegExp, _options: Options | null = null): Promise<null> {
    let cursor: unknown = "0";
    const source = matcher.source;

    return await this.rescuing(async () => {
      for (;;) {
        let keys: string[];
        [cursor, keys] = await this.scan(cursor, { match: source, count: 1000 });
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
      if (!(error instanceof RedisProxy._Redis!.BaseConnectionError)) throw error;
      return null;
    }
  }
}
