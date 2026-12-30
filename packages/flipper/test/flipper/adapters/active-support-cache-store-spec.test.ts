import { MemoryStore } from "@blazetrails/activesupport";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GatesHash } from "../../../lib/adapter.js";
import { ActiveSupportCacheStore } from "../../../lib/adapters/active-support-cache-store.js";
import { OperationLogger } from "../../../lib/adapters/operation-logger.js";
import type { DSL } from "../../../lib/dsl.js";
import type { Feature } from "../../../lib/feature.js";
import { Flipper } from "../../../lib/flipper.js";
import {
  aFlipperAdapter,
  anAdapterThatStoresItsSyncVersion,
} from "../../../lib/spec/shared-adapter-specs.js";
import { silence } from "../../support/spec-helpers.js";

const { Memory } = Flipper.Adapters;

describe("Flipper::Adapters::ActiveSupportCacheStore", () => {
  const raceConditionTtl = 5;
  let memoryAdapter: OperationLogger;
  let cache: MemoryStore;
  let adapter: ActiveSupportCacheStore;
  let flipper: DSL;

  function build(writeThrough = false): void {
    adapter = new ActiveSupportCacheStore(memoryAdapter, cache, 10, {
      raceConditionTtl,
      writeThrough,
    });
    flipper = Flipper.new(adapter);
  }

  const readHash = async (key: string) => (await cache.read(key)) as Record<string, GatesHash>;
  const gatesOf = (value: object, key: string) => hashAref(value, key) as GatesHash;

  beforeEach(async () => {
    memoryAdapter = new OperationLogger(new Memory());
    cache = new MemoryStore();
    build();
    await cache.clear();
  });

  aFlipperAdapter(() => adapter);
  anAdapterThatStoresItsSyncVersion(() => adapter);

  it("knows ttl", () => {
    expect(adapter.ttl).toEqual(10);
  });

  it("knows ttl when only expires_in provided", async () => {
    await silence(() => {
      const adapter = new ActiveSupportCacheStore(memoryAdapter, cache, { expiresIn: 10 });
      expect(adapter.ttl).toEqual(10);
    });
  });

  it("knows ttl when ttl and expires_in are provided", async () => {
    await silence(() => {
      const adapter = new ActiveSupportCacheStore(memoryAdapter, cache, 200, { expiresIn: 10 });
      expect(adapter.ttl).toEqual(10);
    });
  });

  it("knows default when no ttl or expires_in provided", () => {
    const adapter = new ActiveSupportCacheStore(memoryAdapter, cache);
    expect(adapter.ttl).toBe(null);
  });

  it("knows race_condition_ttl", () => {
    expect(adapter.raceConditionTtl).toEqual(raceConditionTtl);
  });

  it("knows default when no ttl or expires_in provided", () => {
    const adapter = new ActiveSupportCacheStore(memoryAdapter, cache);
    expect(adapter.raceConditionTtl).toBe(null);
  });

  it("passes race_condition_ttl to the cache when writing", async () => {
    const fetch = vi.spyOn(cache, "fetch");
    await adapter.get(flipper.get("stats"));
    expect(fetch).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      expect.objectContaining({ raceConditionTtl }),
      expect.any(Function),
    );
  });

  it("does not pass race_condition_ttl to the cache when not configured", async () => {
    const adapter = new ActiveSupportCacheStore(memoryAdapter, cache, 10);
    const fetch = vi.spyOn(cache, "fetch");
    await adapter.get(flipper.get("stats"));
    expect(fetch).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      expect.not.objectContaining({ raceConditionTtl: expect.anything() }),
      expect.any(Function),
    );
  });

  it("knows features_cache_key", () => {
    expect(adapter.featuresCacheKey).toEqual("flipper/v1/features");
  });

  it("can expire features cache", async () => {
    await adapter.features();
    expect(await cache.read("flipper/v1/features")).not.toBe(null);

    await adapter.getAll();
    expect(await cache.read("flipper/v1/get_all")).not.toBe(null);

    await adapter.expireFeaturesCache();
    expect(await cache.read("flipper/v1/features")).toBe(null);
    expect(await cache.read("flipper/v1/get_all")).toBe(null);
  });

  it("can expire feature cache", async () => {
    await adapter.get(flipper.get("stats"));
    expect(await cache.read("flipper/v1/feature/stats")).not.toBe(null);

    await adapter.getAll();
    expect(await cache.read("flipper/v1/get_all")).not.toBe(null);

    await adapter.expireFeatureCache("stats");
    expect(await cache.read("flipper/v1/feature/stats")).toBe(null);
    expect(await cache.read("flipper/v1/get_all")).toBe(null);
  });

  it("can generate feature cache key", () => {
    expect(adapter.featureCacheKey("stats")).toEqual("flipper/v1/feature/stats");
  });

  describe("when using a prefix", () => {
    beforeEach(() => {
      Flipper.unregisterGroups();
      adapter = new ActiveSupportCacheStore(memoryAdapter, cache, 10, { prefix: "foo/" });
      flipper = Flipper.new(adapter);
    });

    aFlipperAdapter(() => adapter);

    it("knows features_cache_key", () => {
      expect(adapter.featuresCacheKey).toEqual("foo/flipper/v1/features");
    });

    it("knows get_all_cache_key", () => {
      expect(adapter.getAllCacheKey).toEqual("foo/flipper/v1/get_all");
    });

    it("can generate feature cache key", () => {
      expect(adapter.featureCacheKey("stats")).toEqual("foo/flipper/v1/feature/stats");
    });

    it("uses the prefix for all keys", async () => {
      await adapter.get(flipper.get("stats"));
      expect(await cache.read("foo/flipper/v1/feature/stats")).not.toBe(null);

      await adapter.remove(flipper.get("stats"));
      expect(await cache.read("foo/flipper/v1/feature/stats")).toBe(null);

      await flipper.enablePercentageOfActors("search", 10);
      await flipper.enable("stats");

      await adapter.getAll();

      const getAllCacheValue = await readHash("foo/flipper/v1/get_all");
      expect(await cache.read("foo/flipper/v1/features")).toEqualRuby(new Set(["stats", "search"]));
      expect(gatesOf(getAllCacheValue, "search").percentage_of_actors).toEqual("10");
      expect(gatesOf(getAllCacheValue, "stats").boolean).toEqual("true");
    });
  });

  describe("#remove", () => {
    let feature: Feature;

    async function remove(writeThrough = false): Promise<void> {
      build(writeThrough);
      feature = flipper.get("stats");
      await adapter.get(feature);
      await adapter.getAll();
      await adapter.remove(feature);
    }

    beforeEach(async () => await remove());

    it("expires feature and deletes the cache", async () => {
      expect(await cache.read(`flipper/v1/feature/${feature.key}`)).toBeNull();
      expect(await cache.read("flipper/v1/get_all")).toBe(null);
      expect(await cache.isExist(`flipper/v1/feature/${feature.key}`)).toBe(false);
      expect(await feature.isEnabled()).toBeFalsy();
    });

    describe("with write-through caching", () => {
      beforeEach(async () => await remove(true));

      it("expires feature and writes an empty value to the cache", async () => {
        expect(await cache.read(`flipper/v1/feature/${feature.key}`)).toEqualRuby(
          adapter.defaultConfig(),
        );
        expect(await cache.isExist(`flipper/v1/feature/${feature.key}`)).toBe(true);
        expect(await feature.isEnabled()).toBeFalsy();
      });
    });
  });

  describe("#enable", () => {
    let feature: Feature;

    async function enable(writeThrough = false): Promise<void> {
      build(writeThrough);
      feature = flipper.get("stats");
      await adapter.get(feature);
      await adapter.getAll();
      await adapter.enable(feature, feature.gate("boolean")!, new Flipper.Types.Boolean(true));
    }

    beforeEach(async () => await enable());

    it("enables feature and deletes the cache", async () => {
      expect(await cache.read("flipper/v1/get_all")).toBe(null);
      expect(await cache.read(`flipper/v1/feature/${feature.key}`)).toBeNull();
      expect(await cache.isExist(`flipper/v1/feature/${feature.key}`)).toBe(false);
      expect(await feature.isEnabled()).toBeTruthy();
    });

    describe("with write-through caching", () => {
      beforeEach(async () => await enable(true));

      it("expires feature and writes to the cache", async () => {
        expect(await cache.read("flipper/v1/get_all")).toBe(null);
        expect(await cache.isExist(`flipper/v1/feature/${feature.key}`)).toBe(true);
        expect(await cache.read(`flipper/v1/feature/${feature.key}`)).toMatchObject({
          boolean: "true",
        });
        expect(await feature.isEnabled()).toBeTruthy();
      });
    });
  });

  describe("#disable", () => {
    let feature: Feature;

    async function disable(writeThrough = false): Promise<void> {
      build(writeThrough);
      feature = flipper.get("stats");
      await adapter.get(feature);
      await adapter.getAll();
      await adapter.disable(feature, feature.gate("boolean")!, new Flipper.Types.Boolean());
    }

    beforeEach(async () => await disable());

    it("disables feature and deletes the cache", async () => {
      expect(await cache.read("flipper/v1/get_all")).toBe(null);
      expect(await cache.read(`flipper/v1/feature/${feature.key}`)).toBeNull();
      expect(await cache.isExist(`flipper/v1/feature/${feature.key}`)).toBe(false);
      expect(await feature.isEnabled()).toBeFalsy();
    });

    describe("with write-through caching", () => {
      beforeEach(async () => await disable(true));

      it("expires feature and writes to the cache", async () => {
        expect(await cache.isExist(`flipper/v1/feature/${feature.key}`)).toBe(true);
        expect(await cache.read(`flipper/v1/feature/${feature.key}`)).toMatchObject({
          boolean: null,
        });
        expect(await feature.isEnabled()).toBeFalsy();
      });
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
      expect(await cache.read(`flipper/v1/feature/${search.key}`)).toBe(null);
      expect(await cache.read(`flipper/v1/feature/${other.key}`)).toBe(null);

      await adapter.getMulti([stats, search, other]);

      expect((await readHash(`flipper/v1/feature/${search.key}`))["boolean"]).toEqual("true");
      expect((await readHash(`flipper/v1/feature/${other.key}`))["boolean"]).toBe(null);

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
      const getAllCacheValue = await readHash("flipper/v1/get_all");
      expect(getAllCacheValue).not.toBe(null);
      expect(gatesOf(getAllCacheValue, "stats").boolean).toEqual("true");
      expect(gatesOf(getAllCacheValue, "search").boolean).toBe(null);
      expect(await cache.read("flipper/v1/features")).toEqualRuby(new Set(["stats", "search"]));
    });

    it("returns same result when already cached", async () => {
      expect(await adapter.getAll()).toEqualRuby(await adapter.getAll());
    });

    it("only invokes two calls to wrapped adapter (for features set and gate data for each feature in set)", async () => {
      memoryAdapter.reset();
      for (let i = 0; i < 5; i++) await adapter.getAll();
      expect(memoryAdapter.count("getAll")).toEqual(1);
      expect(memoryAdapter.count()).toEqual(1);
    });
  });

  describe("#import", () => {
    it("delegates to the wrapped adapter's import", async () => {
      const source = new Memory();
      const result = {} as never;
      const import_ = vi.spyOn(memoryAdapter, "import").mockResolvedValue(result);

      expect(await adapter.import(source)).toBe(result);
      expect(import_).toHaveBeenCalledExactlyOnceWith(source);
    });

    it("expires caches for changed, added, and removed features", async () => {
      await flipper.get("changed").add();
      await flipper.get("removed").enable();

      const sourceAdapter = new Memory();
      const sourceFlipper = Flipper.new(sourceAdapter);
      await sourceFlipper.get("changed").enable();
      await sourceFlipper.get("added").enable();

      for (const key of ["changed", "added", "removed"]) await adapter.get(flipper.get(key));
      await adapter.features();
      await adapter.getAll();

      expect(await adapter.import(sourceAdapter)).toBe(true);
      expect(await cache.read("flipper/v1/feature/changed")).toBeNull();
      expect(await cache.read("flipper/v1/feature/added")).toBeNull();
      expect(await cache.read("flipper/v1/feature/removed")).toBeNull();
      expect(await cache.read("flipper/v1/features")).toBeNull();
      expect(await cache.read("flipper/v1/get_all")).toBeNull();
      expect(await flipper.get("changed").isEnabled()).toBeTruthy();
      expect(await flipper.get("added").isEnabled()).toBeTruthy();
      expect(await flipper.get("removed").isEnabled()).toBeFalsy();
    });

    it("preserves import errors without expiring caches", async () => {
      await flipper.get("existing").enable();
      await adapter.get(flipper.get("existing"));
      await adapter.features();
      await adapter.getAll();

      const cachedFeature = await cache.read("flipper/v1/feature/existing");
      const cachedFeatures = await cache.read("flipper/v1/features");
      const cachedGetAll = await cache.read("flipper/v1/get_all");
      const error = new (class extends StandardError {})("import failed");
      vi.spyOn(memoryAdapter, "import").mockRejectedValue(error);
      const delete_ = vi.spyOn(cache, "delete");

      const raised = await adapter.import(new Memory()).catch((raised: unknown) => raised);
      expect(raised).toBe(error);
      expect(delete_).not.toHaveBeenCalled();
      expect(await cache.read("flipper/v1/feature/existing")).toEqualRuby(cachedFeature);
      expect(await cache.read("flipper/v1/features")).toEqualRuby(cachedFeatures);
      expect(await cache.read("flipper/v1/get_all")).toEqualRuby(cachedGetAll);
    });

    it("does not expire caches when the wrapped adapter declines the import", async () => {
      await flipper.get("existing").enable();
      await adapter.get(flipper.get("existing"));
      vi.spyOn(memoryAdapter, "import").mockResolvedValue(false);
      const delete_ = vi.spyOn(cache, "delete");

      expect(await adapter.import(new Memory())).toBe(false);
      expect(delete_).not.toHaveBeenCalled();
      expect(await cache.read("flipper/v1/feature/existing")).not.toBeNull();
    });
  });

  describe("#name", () => {
    it("is active_support_cache_store", () => {
      expect(adapter.name).toBe("active_support_cache_store");
    });
  });
});
