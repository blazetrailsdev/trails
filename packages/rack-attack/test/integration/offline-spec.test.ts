import "../spec-helper.js";
import { MemCacheStore } from "@blazetrails/activesupport/cache/mem-cache-store";
import { RedisCacheStore } from "@blazetrails/activesupport/cache/redis-cache-store";
import type { ConnectionPool } from "@blazetrails/connection-pool";
import { Redis } from "ioredis";
import { Client } from "@blazetrails/dalli";
import { afterEach, beforeEach, describe, it } from "vitest";

import { Cache } from "../../lib/index.js";

function offlineExamples(cache: () => Cache): void {
  it("should write", async () => {
    await cache().write("cache-test-key", "foobar", 1);
  });

  it("should read", async () => {
    await cache().read("cache-test-key");
  });

  it("should count", async () => {
    await cache().count("cache-test-key", 1);
  });

  it("should delete", async () => {
    await cache().delete("cache-test-key");
  });
}

describe("when Redis is offline", () => {
  let cache: Cache;
  let store: RedisCacheStore;

  offlineExamples(() => cache);

  beforeEach(async () => {
    cache = await Cache.new();
    store = new RedisCacheStore({ host: "127.0.0.1", port: 3333 });
    await cache.setStore(store);
  });

  afterEach(async () => {
    const redis = store.redis;
    if (redis instanceof Redis) redis.disconnect();
    else if ("poolShutdown" in redis) await redis.poolShutdown((c: Redis) => c.disconnect());
    else await redis.shutdown((c: Redis) => c.disconnect());
  });
});

describe("when Memcached is offline", () => {
  let cache: Cache;
  let client: Client;

  offlineExamples(() => cache);

  beforeEach(async () => {
    cache = await Cache.new();
    client = new Client("127.0.0.1:22122");
    await cache.setStore(client);
  });

  afterEach(async () => {
    await client.close();
  });
});

describe("when Memcached is offline", () => {
  let cache: Cache;
  let store: MemCacheStore;

  offlineExamples(() => cache);

  beforeEach(async () => {
    cache = await Cache.new();
    store = new MemCacheStore("127.0.0.1:22122");
    await cache.setStore(store);
  });

  afterEach(async () => {
    const data = (store as unknown as { _data: Client | ConnectionPool<Client> })._data;
    if (data instanceof Client) await data.close();
    else await data.shutdown(async (c: Client) => await c.close());
  });
});

describe("when Redis is offline", () => {
  let cache: Cache;
  let redis: Redis;

  offlineExamples(() => cache);

  beforeEach(async () => {
    cache = await Cache.new();
    redis = new Redis({
      host: "127.0.0.1",
      port: 3333,
      maxRetriesPerRequest: 0,
      retryStrategy: () => null,
    });
    redis.on("error", () => {});
    await cache.setStore(redis);
  });

  afterEach(() => {
    redis.disconnect();
  });
});
