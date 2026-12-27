import { afterEach, describe, expect, it, vi } from "vitest";
import { Distributed, Redis } from "@blazetrails/redis";
import type { ConnectionPool } from "@blazetrails/connection-pool";
import { getEnv } from "../../../lib/environment.js";
import { lookupStore } from "../../../lib/cache.js";
import { RedisCacheStore } from "../../../lib/cache/redis-cache-store.js";

const REDIS_URL = getEnv("REDIS_URL") ?? "redis://localhost:6379/0";

let REDIS_UP: boolean;
{
  const redis = new Redis({ url: REDIS_URL });
  try {
    await redis.ping();
    REDIS_UP = true;
  } catch {
    REDIS_UP = false;
  } finally {
    await redis.close();
  }
}

const stores: RedisCacheStore[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const store of stores.splice(0)) {
    if (store.redis instanceof Redis) await store.redis.close();
  }
});

describe("RedisCacheStore over several sentinel URLs", () => {
  const options = {
    url: ["redis://master1", "redis://master2"],
    sentinels: [{ host: "127.0.0.1", port: 1 }],
  };

  const resolveTo = (host: string, port: number): void => {
    const { config } = new Redis({ url: options.url[0], sentinels: options.sentinels })._client;
    const { sentinels } = config as unknown as { sentinels: object[] };
    const Config = sentinels[0].constructor as new (options: object) => object;
    vi.spyOn(
      Object.getPrototypeOf(config) as { resolveMaster(): Promise<object> },
      "resolveMaster",
    ).mockImplementation(async () => new Config({ host, port }));
  };

  it("resolves the nodes when the pool builds its connection", async () => {
    resolveTo("10.0.0.1", 7000);
    const pool = (await RedisCacheStore.new(options)).redis as ConnectionPool<Redis | Distributed>;
    const ids = await pool.with((redis) => (redis as Distributed).nodes.map((node) => node.id));
    expect(ids).toEqual(["redis://10.0.0.1:7000", "redis://10.0.0.1:7000"]);
  });

  it("resolves the nodes before it answers a store without a pool", async () => {
    resolveTo("10.0.0.1", 7000);
    const cache = (await lookupStore(":redis_cache_store", {
      ...options,
      pool: false,
    })) as RedisCacheStore;
    expect(cache).toBeInstanceOf(RedisCacheStore);
    expect((cache.redis as Distributed).nodes.map((node) => node.id)).toEqual([
      "redis://10.0.0.1:7000",
      "redis://10.0.0.1:7000",
    ]);
  });

  it("assigns redis in the constructor when no sentinel has to be queried", () => {
    class SeeingStore extends RedisCacheStore {
      readonly seen: unknown;

      protected constructor(options: { pool: false }) {
        super(options);
        this.seen = this.redis;
      }
    }
    expect(SeeingStore.new({ pool: false }).seen).toBeInstanceOf(Redis);
  });

  it("rejects when the sentinels cannot be reached", async () => {
    await expect(
      RedisCacheStore.new({ ...options, pool: false, reconnectAttempts: 0 }),
    ).rejects.toThrow("No sentinels available");
  });

  it.skipIf(!REDIS_UP)("reads and writes without a pool", async () => {
    const { hostname, port } = new URL(REDIS_URL);
    resolveTo(hostname, Number(port || 6379));
    const cache = await RedisCacheStore.new({ ...options, pool: false, namespace: "sentinels" });
    try {
      expect(await cache.write("name", "value")).toBe(true);
      expect(await cache.read("name")).toBe("value");
      expect(await cache.delete("name")).toBe(true);
    } finally {
      await (cache.redis as Distributed).close();
    }
  });
});

describe.skipIf(!REDIS_UP)("RedisCacheStoreSerializerErrorTest", () => {
  it("write_multi raises a coder error rather than failing safe", async () => {
    const cache = RedisCacheStore.new({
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
