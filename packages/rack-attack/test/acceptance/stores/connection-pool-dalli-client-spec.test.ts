import "../../spec-helper.js";
import { itWorksForCacheBackedFeatures } from "../../support/cache-store-helper.js";
import { createPool, type Pool } from "generic-pool";
import { Client } from "@blazetrails/dalli";
import { afterEach, beforeEach, describe } from "vitest";

import { Attack } from "../../../lib/index.js";
const MEMCACHE_SERVERS = process.env.MEMCACHE_SERVERS;

describe.runIf(MEMCACHE_SERVERS)("ConnectionPool with Dalli::Client as a cache backend", () => {
  beforeEach(async () => {
    await (
      await Attack.cache()
    ).setStore(
      createPool<Client>({
        create: async () => new Client(),
        destroy: async (client) => await client.close(),
      }),
    );
  });

  afterEach(async () => {
    const pool = (await Attack.cache()).store as unknown as Pool<Client>;
    await pool.use((client) => client.flush());
    await pool.drain().then(() => pool.clear());
  });

  itWorksForCacheBackedFeatures({
    fetchFromStore: async (key) =>
      await ((await Attack.cache()).store as unknown as Pool<Client>).use(
        async (client) => await client.get(key),
      ),
  });
});
