import "../../spec-helper.js";
import { itWorksForCacheBackedFeatures } from "../../support/cache-store-helper.js";
import { RedisCacheStore } from "@blazetrails/activesupport/cache/redis-cache-store";
import { SimpleDelegator } from "@blazetrails/ruby-compat";
import { Redis } from "ioredis";
import { afterEach, beforeEach, describe } from "vitest";

import { Attack } from "../../../lib/index.js";
const REDIS_URL = process.env.REDIS_URL;

describe.runIf(REDIS_URL)(
  "ActiveSupport::Cache::RedisCacheStore (pooled) as a cache backend",
  () => {
    beforeEach(async () => {
      await (await Attack.cache()).setStore(new RedisCacheStore({ url: REDIS_URL, pool: true }));
    });

    afterEach(async () => {
      const store = (
        (await Attack.cache()).store as unknown as SimpleDelegator
      ).__getobj__() as RedisCacheStore;
      await store.clear();
      const redis = store.redis;
      if (redis instanceof Redis) redis.disconnect();
      else if ("poolShutdown" in redis) await redis.poolShutdown((c: Redis) => c.disconnect());
      else await redis.shutdown((c: Redis) => c.disconnect());
    });

    itWorksForCacheBackedFeatures({
      fetchFromStore: async (key) =>
        await ((await Attack.cache()).store as unknown as RedisCacheStore).read(key),
    });
  },
);
