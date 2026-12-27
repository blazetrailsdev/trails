import "../../spec-helper.js";
import { itWorksForCacheBackedFeatures } from "../../support/cache-store-helper.js";
import { Redis } from "@blazetrails/redis";
import { afterEach, beforeEach, describe } from "vitest";

import { Attack } from "../../../lib/index.js";
const REDIS_URL = process.env.REDIS_URL;

describe.runIf(REDIS_URL)("Plain redis as a cache backend", () => {
  beforeEach(async () => {
    await (await Attack.cache()).setStore(new Redis({ url: REDIS_URL! }));
  });

  afterEach(async () => {
    const redis = (await Attack.cache()).store as unknown as Redis;
    await redis.flushdb();
    await redis.close();
  });

  itWorksForCacheBackedFeatures({
    fetchFromStore: async (key) =>
      await ((await Attack.cache()).store as unknown as Redis).get(key),
  });
});
