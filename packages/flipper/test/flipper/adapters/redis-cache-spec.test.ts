import { Redis } from "@blazetrails/redis";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { Marshal } from "@blazetrails/ruby-compat/marshal";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { GatesHash } from "../../../lib/adapter.js";
import { OperationLogger } from "../../../lib/adapters/operation-logger.js";
import { RedisCache } from "../../../lib/adapters/redis-cache.js";
import type { DSL } from "../../../lib/dsl.js";
import { Flipper } from "../../../lib/flipper.js";
import {
  aFlipperAdapter,
  anAdapterThatStoresItsSyncVersion,
} from "../../../lib/spec/shared-adapter-specs.js";

describe.runIf(ENV["REDIS_URL"])("Flipper::Adapters::RedisCache", () => {
  let client: Redis;
  let memoryAdapter: OperationLogger;
  let adapter: RedisCache;
  let flipper: DSL;

  const gatesOf = (value: unknown, key: string) => hashAref(value as object, key) as GatesHash;
  const load = async (key: string) => Marshal.load(await client.get(key));

  beforeEach(async () => {
    client = new Redis({ url: ENV["REDIS_URL"] });
    memoryAdapter = new OperationLogger(new Flipper.Adapters.Memory());
    adapter = new RedisCache(memoryAdapter, client, 10);
    flipper = Flipper.new(adapter);
    await client.flushdb();
  });

  afterEach(() => client.close());

  aFlipperAdapter(() => adapter);
  anAdapterThatStoresItsSyncVersion(() => adapter);

  it("knows ttl", () => {
    expect(adapter.ttl).toEqual(10);
  });

  it("knows features_cache_key", () => {
    expect(adapter.featuresCacheKey).toEqual("flipper/v1/features");
  });

  it("can expire features cache", async () => {
    await adapter.features();
    expect(await client.get("flipper/v1/features")).not.toBeNull();

    await adapter.expireFeaturesCache();
    expect(await client.get("flipper/v1/features")).toBeNull();
  });

  it("can expire feature cache", async () => {
    await adapter.get(flipper.get("stats"));
    expect(await client.get("flipper/v1/feature/stats")).not.toBeNull();

    await adapter.expireFeatureCache("stats");
    expect(await client.get("flipper/v1/feature/stats")).toBeNull();
  });

  it("can generate feature cache key", () => {
    expect(adapter.featureCacheKey("stats")).toEqual("flipper/v1/feature/stats");
  });

  describe("when using a prefix", () => {
    beforeEach(() => {
      Flipper.unregisterGroups();
      adapter = new RedisCache(memoryAdapter, client, 3600, { prefix: "foo/" });
      flipper = Flipper.new(adapter);
    });

    aFlipperAdapter(() => adapter);

    it("knows features_cache_key", () => {
      expect(adapter.featuresCacheKey).toEqual("foo/flipper/v1/features");
    });

    it("can generate feature cache key", () => {
      expect(adapter.featureCacheKey("stats")).toEqual("foo/flipper/v1/feature/stats");
    });

    it("uses the prefix for all keys", async () => {
      await adapter.get(flipper.get("stats"));
      expect(await load("foo/flipper/v1/feature/stats")).not.toBeNull();

      await adapter.remove(flipper.get("stats"));
      expect(await client.get("foo/flipper/v1/feature/stats")).toBeNull();

      await flipper.enablePercentageOfActors("search", 10);
      await flipper.enable("stats");

      await adapter.features();
      await adapter.getMulti([flipper.get("stats"), flipper.get("search")]);

      expect(await load("foo/flipper/v1/features")).toEqualRuby(new Set(["stats", "search"]));
      expect(gatesOf(await load("foo/flipper/v1/feature/search"), "percentage_of_actors")).toEqual(
        "10",
      );
      expect(gatesOf(await load("foo/flipper/v1/feature/stats"), "boolean")).toEqual("true");
    });
  });

  describe("#remove", () => {
    it("expires feature", async () => {
      const feature = flipper.get("stats");
      await adapter.get(feature);
      await adapter.remove(feature);
      expect(await client.get(`flipper/v1/feature/${feature.key}`)).toBeNull();
    });
  });

  describe("#get", () => {
    it("uses correct cache key", async () => {
      const stats = flipper.get("stats");
      await adapter.get(stats);
      expect(await client.get(`flipper/v1/feature/${stats.key}`)).not.toBeNull();
      expect(await client.ttl(`flipper/v1/feature/${stats.key}`)).toBeBetween(1, adapter.ttl);
    });

    for (const ttl of [null, 0]) {
      describe(`with a ttl of ${rbInspect(ttl)}`, () => {
        beforeEach(() => {
          adapter = new RedisCache(memoryAdapter, client, ttl);
          flipper = Flipper.new(adapter);
        });

        it("caches until the feature changes", async () => {
          const stats = flipper.get("stats");
          expect(await stats.isEnabled()).toBe(false);
          expect(await client.ttl(adapter.featureCacheKey(stats.key))).toEqual(-1);

          await stats.enable();

          expect(await stats.isEnabled()).toBe(true);
        });
      });
    }
  });

  describe("#get_multi", () => {
    it("warms uncached features", async () => {
      const stats = flipper.get("stats");
      const search = flipper.get("search");
      const other = flipper.get("other");
      await stats.enable();
      await search.enable();

      memoryAdapter.reset();

      await adapter.get(stats);
      expect(await client.get(`flipper/v1/feature/${search.key}`)).toBeNull();
      expect(await client.get(`flipper/v1/feature/${other.key}`)).toBeNull();

      await adapter.getMulti([stats, search, other]);

      const searchCacheValue = await load(`flipper/v1/feature/${search.key}`);
      const otherCacheValue = await load(`flipper/v1/feature/${other.key}`);
      expect(gatesOf(searchCacheValue, "boolean")).toEqual("true");
      expect(gatesOf(otherCacheValue, "boolean")).toBeNull();

      await adapter.getMulti([stats, search, other]);
      await adapter.getMulti([stats, search, other]);
      expect(memoryAdapter.count("getMulti")).toEqual(1);
    });
  });

  describe("#get_all", () => {
    beforeEach(async () => {
      await flipper.get("stats").enable();
      await flipper.get("search").add();
    });

    it("warms all features", async () => {
      await adapter.getAll();
      expect(gatesOf(gatesOf(await load("flipper/v1/get_all"), "stats"), "boolean")).toEqual(
        "true",
      );
      expect(await load("flipper/v1/features")).toEqualRuby(new Set(["stats", "search"]));
    });

    it("returns same result when already cached", async () => {
      expect(await adapter.getAll()).toEqualRuby(await adapter.getAll());
    });

    it("only invokes one calls to wrapped adapter (for features set and gate data for each feature in set)", async () => {
      memoryAdapter.reset();
      for (let i = 0; i < 5; i++) await adapter.getAll();
      expect(memoryAdapter.count("getAll")).toEqual(1);
      expect(memoryAdapter.count()).toEqual(1);
    });
  });

  describe("#name", () => {
    it("is redis_cache", () => {
      expect(adapter.name).toBe("redis_cache");
    });
  });
});
