import "../../spec-helper.js";
import { itWorksForCacheBackedFeatures } from "../../support/cache-store-helper.js";
import { ConnectionPool } from "@blazetrails/connection-pool";
import { Client } from "@blazetrails/dalli";
import { afterEach, beforeEach, describe } from "vitest";

import { Attack } from "../../../lib/index.js";
const MEMCACHE_SERVERS = process.env.MEMCACHE_SERVERS;

describe.runIf(MEMCACHE_SERVERS)("ConnectionPool with Dalli::Client as a cache backend", () => {
  beforeEach(async () => {
    await (await Attack.cache()).setStore(new ConnectionPool(() => new Client()));
  });

  afterEach(async () => {
    const pool = (await Attack.cache()).store as unknown as ConnectionPool<Client>;
    await pool.with((client) => client.flushAll());
    await pool.shutdown((client) => client.close());
  });

  itWorksForCacheBackedFeatures({
    fetchFromStore: async (key) =>
      await ((await Attack.cache()).store as unknown as ConnectionPool<Client>).with(
        async (client) => await client.fetch(key),
      ),
  });
});
