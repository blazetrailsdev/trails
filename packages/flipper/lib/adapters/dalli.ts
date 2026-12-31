import "../constants.dalli.generated.js";
import type { Client } from "@blazetrails/dalli";
import type { Adapter } from "../adapter.js";
import { CacheBase } from "./cache-base.js";

export class Dalli extends CacheBase<Client> {
  constructor(
    adapter: Adapter,
    cache: Client,
    ttl: number = 0,
    { prefix = null }: { prefix?: string | null } = {},
  ) {
    super(adapter, cache, ttl, { prefix });
  }

  /** @internal */
  override async cacheFetch<T>(key: string, block: () => Promise<T>): Promise<T> {
    return (await this.cache.fetch(key, this.ttl, undefined, block)) as T;
  }

  /** @internal */
  override async cacheReadMulti(keys: readonly string[]): Promise<Map<unknown, unknown>> {
    return (await this.cache.getMulti(keys)) as Map<unknown, unknown>;
  }

  /** @internal */
  override async cacheWrite(key: string, value: unknown): Promise<unknown> {
    return await this.cache.set(key, value, this.ttl);
  }

  /** @internal */
  override async cacheDelete(key: string): Promise<unknown> {
    return await this.cache.delete(key);
  }
}
