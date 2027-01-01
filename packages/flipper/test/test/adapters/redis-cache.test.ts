import { Redis } from "@blazetrails/redis";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { afterEach, beforeEach, describe } from "vitest";
import { RedisCache } from "../../../lib/adapters/redis-cache.js";
import { Flipper } from "../../../lib/flipper.js";
import { sharedAdapterTests } from "../../../lib/test/shared-adapter-test.js";

describe.runIf(ENV["REDIS_URL"])("RedisCacheTest", () => {
  let cache: Redis;
  let adapter: RedisCache;

  beforeEach(async () => {
    cache = new Redis({ url: ENV["REDIS_URL"] });
    await cache.flushdb();
    const memoryAdapter = new Flipper.Adapters.Memory();
    adapter = new RedisCache(memoryAdapter, cache);
  });

  afterEach(async () => {
    await cache.flushdb();
    await cache.close();
  });

  sharedAdapterTests(() => adapter);
});
