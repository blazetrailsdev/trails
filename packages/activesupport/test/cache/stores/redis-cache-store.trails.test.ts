import { afterEach, describe, expect, it } from "vitest";
import { Redis } from "ioredis";
import { getEnv } from "../../../lib/environment.js";
import { RedisCacheStore } from "../../../lib/cache/redis-cache-store.js";

const REDIS_URL = getEnv("REDIS_URL") ?? "redis://localhost:6379/0";

let REDIS_UP: boolean;
{
  const redis = new Redis(REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 0 });
  try {
    await redis.connect();
    await redis.ping();
    REDIS_UP = true;
  } catch {
    REDIS_UP = false;
  } finally {
    redis.disconnect();
  }
}

const stores: RedisCacheStore[] = [];
afterEach(() => {
  for (const store of stores.splice(0)) {
    if (store.redis instanceof Redis) store.redis.disconnect();
  }
});

describe.skipIf(!REDIS_UP)("RedisCacheStoreSerializerErrorTest", () => {
  it("write_multi raises a coder error rather than failing safe", async () => {
    const cache = new RedisCacheStore({
      url: REDIS_URL,
      pool: false,
      coder: {
        dump: () => {
          throw new Error("coder failure");
        },
        load: (payload: unknown) => payload,
      },
    });
    stores.push(cache);
    await expect(cache.writeMulti({ a: 1, b: 2 })).rejects.toThrow("coder failure");
  });
});
