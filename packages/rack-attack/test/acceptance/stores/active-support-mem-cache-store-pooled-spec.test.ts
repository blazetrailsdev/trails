import "../../spec-helper.js";
import { itWorksForCacheBackedFeatures } from "../../support/cache-store-helper.js";
import { MemCacheStore } from "@blazetrails/activesupport/cache/mem-cache-store";
import { SimpleDelegator } from "@blazetrails/ruby-compat";
import type { Pool } from "generic-pool";
import { Client } from "@blazetrails/dalli";
import { afterEach, beforeEach, describe } from "vitest";

import { Attack } from "../../../lib/index.js";
const MEMCACHE_SERVERS = process.env.MEMCACHE_SERVERS;

describe.runIf(MEMCACHE_SERVERS)(
  "ActiveSupport::Cache::MemCacheStore (pooled) as a cache backend",
  () => {
    beforeEach(async () => {
      await (await Attack.cache()).setStore(new MemCacheStore({ pool: true }));
    });

    afterEach(async () => {
      const store = (
        (await Attack.cache()).store as unknown as SimpleDelegator
      ).__getobj__() as MemCacheStore;
      await store.clear();
      const data = (store as unknown as { _data: Client | Pool<Client> })._data;
      if (data instanceof Client) await data.close();
      else await data.drain().then(() => data.clear());
    });

    itWorksForCacheBackedFeatures({
      fetchFromStore: async (key) =>
        await ((await Attack.cache()).store as unknown as MemCacheStore).read(key),
    });
  },
);
