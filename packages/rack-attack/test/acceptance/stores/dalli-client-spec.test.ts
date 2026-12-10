import "../../spec-helper.js";
import { itWorksForCacheBackedFeatures } from "../../support/cache-store-helper.js";
import { Client } from "@blazetrails/dalli";
import { afterEach, beforeEach, describe } from "vitest";

import { Attack } from "../../../lib/index.js";
const MEMCACHE_SERVERS = process.env.MEMCACHE_SERVERS;

describe.runIf(MEMCACHE_SERVERS)("Dalli::Client as a cache backend", () => {
  beforeEach(async () => {
    await (await Attack.cache()).setStore(new Client());
  });

  afterEach(async () => {
    const client = (await Attack.cache()).store as unknown as Client;
    await client.flush();
    await client.close();
  });

  itWorksForCacheBackedFeatures({
    fetchFromStore: async (key) =>
      await ((await Attack.cache()).store as unknown as Client).get(key),
  });
});
