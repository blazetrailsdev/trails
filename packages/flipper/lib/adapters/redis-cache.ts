import "../constants.redis-cache.generated.js";
import type { Duration } from "@blazetrails/activesupport";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import { Marshal } from "@blazetrails/ruby-compat/marshal";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { b } from "@blazetrails/ruby-compat/string/b";
import type { Adapter } from "../adapter.js";
import { CacheBase } from "./cache-base.js";
import { RedisShared, type RedisClient } from "./redis-shared/methods.js";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- the members `include` splices on.
export interface RedisCache extends Included<typeof RedisShared> {}

export class RedisCache extends CacheBase<RedisClient> {
  static {
    include(this, RedisShared);
  }

  /** @internal */
  _client: RedisClient;

  constructor(
    adapter: Adapter,
    cache: RedisClient,
    ttl: number | Duration | null = 3600,
    { prefix = null }: { prefix?: string | null } = {},
  ) {
    super(adapter, cache, ttl, { prefix });
    this._client = cache;
  }

  /** @internal */
  override async cacheFetch<T>(key: string, block: () => Promise<T>): Promise<T> {
    const cached = (await this.withConnection((conn) => conn.get(key))) as
      string | Uint8Array | null;
    if (cached != null) {
      return Marshal.load(b(cached)) as T;
    } else {
      const toCache = await block();
      await this.cacheWrite(key, toCache);
      return toCache;
    }
  }

  /** @internal */
  override async cacheReadMulti(keys: readonly string[]): Promise<Map<unknown, unknown>> {
    if (keys.length === 0) return new Map();

    const values = (
      (await this.withConnection((conn) => conn.mget(...keys))) as (string | Uint8Array | null)[]
    ).map((value) => (value != null ? Marshal.load(b(value)) : null));

    return new Map(keys.map((key, i) => [key, values[i]]));
  }

  /** @internal */
  override async cacheWrite(key: string, value: unknown): Promise<unknown> {
    const payload = Marshal.dump(value, -1, true);
    return await this.withConnection((conn) => {
      if (this.ttl == null || rbEqual(this.ttl, 0)) {
        return conn.set(key, payload);
      } else {
        return conn.setex(key, this.ttl, payload);
      }
    });
  }

  /** @internal */
  override async cacheDelete(key: string): Promise<unknown> {
    return await this.withConnection((conn) => conn.del(key));
  }
}
