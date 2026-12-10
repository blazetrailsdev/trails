import "../../spec-helper.js";
import { itWorksForCacheBackedFeatures } from "../../support/cache-store-helper.js";
import { RedisCacheStore } from "@blazetrails/activesupport/cache/redis-cache-store";
import { SimpleDelegator } from "@blazetrails/ruby-compat";
import { Distributed, Redis } from "@blazetrails/redis";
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
      if (redis instanceof Redis || redis instanceof Distributed) await redis.close();
      else if ("poolShutdown" in redis) await redis.poolShutdown((c) => c.close());
      else await redis.shutdown((c) => c.close());
    });

    itWorksForCacheBackedFeatures({
      fetchFromStore: async (key) =>
        await ((await Attack.cache()).store as unknown as RedisCacheStore).read(key),
    });
  },
);
