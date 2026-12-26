import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Distributed, Redis } from "@blazetrails/redis";
import type { ConnectionPool } from "@blazetrails/connection-pool";
import { getEnv } from "../../../lib/environment.js";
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
    redis.close();
  }
}

const stores: RedisCacheStore[] = [];
afterEach(() => {
  for (const store of stores.splice(0)) {
    if (store.redis instanceof Redis) store.redis.close();
  }
});

describe("RedisCacheStore over several sentinel URLs", () => {
  const options = {
    url: ["redis://master1", "redis://master2"],
    sentinels: [{ host: "127.0.0.1", port: 1 }],
  };

  it("resolves the nodes when the pool builds its connection", async () => {
    const { config } = new Redis({ url: options.url[0], sentinels: options.sentinels })._client;
    const sentinelConfig = Object.getPrototypeOf(config) as typeof config;
    let resolved = false;
    vi.spyOn(sentinelConfig, "host", "get").mockReturnValue("10.0.0.1");
    vi.spyOn(sentinelConfig, "port", "get").mockReturnValue(7000);
    vi.spyOn(sentinelConfig, "isResolved").mockImplementation(() => resolved);
    vi.spyOn(sentinelConfig, "serverKey", "get").mockImplementation(async () => {
      resolved = true;
      return [];
    });
    const pool = new RedisCacheStore(options).redis as ConnectionPool<Redis | Distributed>;
    const ids = await pool.with((redis) => (redis as Distributed).nodes.map((node) => node.id));
    expect(ids).toEqual(["redis://10.0.0.1:7000", "redis://10.0.0.1:7000"]);
    vi.restoreAllMocks();
  });

  it("refuses to build them without a pool", () => {
    expect(() => new RedisCacheStore({ ...options, pool: false })).toThrow(
      new ArgumentError("Redis::Distributed over sentinels requires a connection pool"),
    );
  });
});

describe.skipIf(!REDIS_UP)("RedisCacheStoreSerializerErrorTest", () => {
  it("write_multi raises a coder error rather than failing safe", async () => {
    const cache = new RedisCacheStore({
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
