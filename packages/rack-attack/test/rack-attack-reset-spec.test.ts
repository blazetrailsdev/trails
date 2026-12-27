import "./spec-helper.js";
import { MemoryStore } from "@blazetrails/activesupport";
import { RedisCacheStore } from "@blazetrails/activesupport/cache/redis-cache-store";
import { Redis } from "@blazetrails/redis";
import { describe, expect, it } from "vitest";

import { Attack, IncompatibleStoreError } from "../lib/index.js";

const REDIS_URL = process.env.REDIS_URL;

describe("Rack::Attack.reset!", () => {
  it("raises an error when is not supported by cache store", async () => {
    await (await Attack.cache()).setStore(class {});
    await expect(Attack.resetBang()).rejects.toThrow(IncompatibleStoreError);
  });

  it.runIf(REDIS_URL)("should delete rack attack keys", async () => {
    const redis = new Redis({ url: REDIS_URL! });
    try {
      const prefix = (await Attack.cache()).prefix;
      await redis.set("key", "value");
      await redis.set(`${prefix}::key`, "value");
      await (await Attack.cache()).setStore(redis);
      await Attack.resetBang();

      expect(await redis.get("key")).toEqual("value");
      expect(await redis.get(`${prefix}::key`)).toBeNull();
    } finally {
      await redis.close();
    }
  });

  // PERMANENT-SKIP: packages/rack-attack/CLAUDE.md, "redis-store is not ported (`Redis::Store`)".
  it.skip("should delete rack attack keys", () => {});

  it.runIf(REDIS_URL)("should delete rack attack keys", async () => {
    const redisCacheStore = RedisCacheStore.new({ url: REDIS_URL });
    const prefix = (await Attack.cache()).prefix;
    await redisCacheStore.write("key", "value");
    await redisCacheStore.write(`${prefix}::key`, "value");
    await (await Attack.cache()).setStore(redisCacheStore);
    await Attack.resetBang();

    expect(await redisCacheStore.read("key")).toEqual("value");
    expect(await redisCacheStore.read(`${prefix}::key`)).toBeNull();
  });

  describe("with a namespaced cache", () => {
    it.runIf(REDIS_URL)("should delete rack attack keys", async () => {
      const redisCacheStore = RedisCacheStore.new({ url: REDIS_URL, namespace: "ns" });
      const prefix = (await Attack.cache()).prefix;
      await redisCacheStore.write("key", "value");
      await redisCacheStore.write(`${prefix}::key`, "value");
      await (await Attack.cache()).setStore(redisCacheStore);
      await Attack.resetBang();

      expect(await redisCacheStore.read("key")).toEqual("value");
      expect(await redisCacheStore.read(`${prefix}::key`)).toBeNull();
    });
  });

  it("should delete rack attack keys", async () => {
    const memoryStore = new MemoryStore();
    const prefix = (await Attack.cache()).prefix;
    await memoryStore.write("key", "value");
    await memoryStore.write(`${prefix}::key`, "value");
    await (await Attack.cache()).setStore(memoryStore);
    await Attack.resetBang();

    expect(await memoryStore.read("key")).toEqual("value");
    expect(await memoryStore.read(`${prefix}::key`)).toBeNull();
  });

  describe("with a namespaced cache", () => {
    it("should delete rack attack keys", async () => {
      const memoryStore = new MemoryStore({ namespace: "ns" });
      const prefix = (await Attack.cache()).prefix;
      await memoryStore.write("key", "value");
      await memoryStore.write(`${prefix}::key`, "value");
      await (await Attack.cache()).setStore(memoryStore);
      await Attack.resetBang();

      expect(await memoryStore.read("key")).toEqual("value");
      expect(await memoryStore.read(`${prefix}::key`)).toBeNull();
    });
  });
});
