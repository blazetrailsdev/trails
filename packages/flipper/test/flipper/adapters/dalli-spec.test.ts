import { Client, Dalli } from "@blazetrails/dalli";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { Logger } from "@blazetrails/ruby-compat/logger";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { GatesHash } from "../../../lib/adapter.js";
import { Dalli as DalliAdapter } from "../../../lib/adapters/dalli.js";
import { OperationLogger } from "../../../lib/adapters/operation-logger.js";
import type { DSL } from "../../../lib/dsl.js";
import { Flipper } from "../../../lib/flipper.js";
import {
  aFlipperAdapter,
  anAdapterThatStoresItsSyncVersion,
} from "../../../lib/spec/shared-adapter-specs.js";

describe.runIf(ENV["MEMCACHED_URL"])("Flipper::Adapters::Dalli", () => {
  let memoryAdapter: OperationLogger;
  let cache: Client;
  let adapter: DalliAdapter;
  let flipper: DSL;

  const gatesOf = (value: unknown, key: string) => hashAref(value as object, key) as GatesHash;

  beforeEach(async () => {
    memoryAdapter = new OperationLogger(new Flipper.Adapters.Memory());
    cache = new Client(ENV["MEMCACHED_URL"], { protocol: "meta" });
    adapter = new DalliAdapter(memoryAdapter, cache, 10);
    flipper = Flipper.new(adapter);
    Dalli.setLogger(new Logger(null));
    await cache.flush();
  });

  afterEach(() => cache.close());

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
    expect(await cache.get("flipper/v1/features")).not.toBeNull();

    await adapter.expireFeaturesCache();
    expect(await cache.get("flipper/v1/features")).toBeNull();
  });

  it("can expire feature cache", async () => {
    await adapter.get(flipper.get("stats"));
    expect(await cache.get("flipper/v1/feature/stats")).not.toBeNull();

    await adapter.expireFeatureCache("stats");
    expect(await cache.get("flipper/v1/feature/stats")).toBeNull();
  });

  it("can generate feature cache key", () => {
    expect(adapter.featureCacheKey("stats")).toEqual("flipper/v1/feature/stats");
  });

  describe("when using a prefix", () => {
    beforeEach(() => {
      Flipper.unregisterGroups();
      adapter = new DalliAdapter(memoryAdapter, cache, 0, { prefix: "foo/" });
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
      expect(await cache.get("foo/flipper/v1/feature/stats")).not.toBeNull();

      await adapter.remove(flipper.get("stats"));
      expect(await cache.get("foo/flipper/v1/feature/stats")).toBeNull();

      await flipper.enablePercentageOfActors("search", 10);
      await flipper.enable("stats");

      await adapter.features();
      await adapter.getMulti([flipper.get("stats"), flipper.get("search")]);

      expect(await cache.get("foo/flipper/v1/features")).toEqualRuby(new Set(["stats", "search"]));
      expect(
        gatesOf(await cache.get("foo/flipper/v1/feature/search"), "percentage_of_actors"),
      ).toEqual("10");
      expect(gatesOf(await cache.get("foo/flipper/v1/feature/stats"), "boolean")).toEqual("true");
    });
  });

  describe("#remove", () => {
    it("expires feature", async () => {
      const feature = flipper.get("stats");
      await adapter.get(feature);
      await adapter.remove(feature);
      expect(await cache.get(`flipper/v1/${feature.key}`)).toBeNull();
    });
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
      expect(await cache.get(`flipper/v1/feature/${search.key}`)).toBeNull();
      expect(await cache.get(`flipper/v1/feature/${other.key}`)).toBeNull();

      await adapter.getMulti([stats, search, other]);

      expect(gatesOf(await cache.get(`flipper/v1/feature/${search.key}`), "boolean")).toEqual(
        "true",
      );
      expect(gatesOf(await cache.get(`flipper/v1/feature/${other.key}`), "boolean")).toBeNull();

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
      const getAllCacheValue = await cache.get("flipper/v1/get_all");
      expect(gatesOf(getAllCacheValue, "stats").boolean).toEqual("true");
      expect(gatesOf(getAllCacheValue, "search").boolean).toBeNull();
      expect(await cache.get("flipper/v1/features")).toEqualRuby(new Set(["stats", "search"]));
    });

    it("returns same result when already cached", async () => {
      expect(await adapter.getAll()).toEqualRuby(await adapter.getAll());
    });

    it("only invokes one call to wrapped adapter (for features set and gate data for each feature in set)", async () => {
      memoryAdapter.reset();
      for (let i = 0; i < 5; i++) await adapter.getAll();
      expect(memoryAdapter.count("getAll")).toEqual(1);
      expect(memoryAdapter.count()).toEqual(1);
    });
  });

  describe("#name", () => {
    it("is dalli", () => {
      expect(adapter.name).toBe("dalli");
    });
  });
});
