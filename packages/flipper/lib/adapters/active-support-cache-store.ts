import "../constants.active-support-cache-store.generated.js";
import { Duration, type CacheOptions, type CacheStore } from "@blazetrails/activesupport";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import type { Adapter, AdapterFeature, AdapterGate, AdapterThing } from "../adapter.js";
import { CacheBase } from "./cache-base.js";

export interface ActiveSupportCacheStoreOptions {
  expiresIn?: number | Duration | "none_provided" | null;
  raceConditionTtl?: number | null;
  writeThrough?: boolean;
  prefix?: string | null;
}

export class ActiveSupportCacheStore extends CacheBase<CacheStore> {
  readonly raceConditionTtl: number | null;

  /** @internal */
  private _writeThrough: boolean;

  constructor(
    adapter: Adapter,
    cache: CacheStore,
    ttl: number | Duration | null | ActiveSupportCacheStoreOptions = null,
    options: ActiveSupportCacheStoreOptions = {},
  ) {
    if (typeof ttl === "object" && ttl !== null && !(ttl instanceof Duration)) {
      options = ttl;
      ttl = null;
    }
    const {
      expiresIn = "none_provided",
      raceConditionTtl = null,
      writeThrough = false,
      prefix = null,
    } = options;
    if (expiresIn === "none_provided") {
      ttl ??= null;
    } else {
      warn(
        "DEPRECATION WARNING: The `expires_in` kwarg is deprecated for " +
          "Flipper::Adapters::ActiveSupportCacheStore and will be removed " +
          "in the next major version. Please pass in expires in as third " +
          "argument instead.",
      );
      ttl = expiresIn;
    }
    super(adapter, cache, ttl, { prefix });
    this.raceConditionTtl = raceConditionTtl;
    this._writeThrough = writeThrough;
  }

  override async remove(feature: AdapterFeature): Promise<boolean> {
    if (this._writeThrough) {
      const result = await this.adapter.remove(feature);
      await this.expireFeaturesCache();
      await this.cacheWrite(this.featureCacheKey(feature.key), this.defaultConfig());
      return result;
    } else {
      return await super.remove(feature);
    }
  }

  override async enable(
    feature: AdapterFeature,
    gate: AdapterGate,
    thing: AdapterThing,
  ): Promise<boolean> {
    if (this._writeThrough) {
      const result = await this.adapter.enable(feature, gate, thing);
      await this.cacheWrite(this.featureCacheKey(feature.key), await this.adapter.get(feature));
      await this.expireGetAllCache();
      return result;
    } else {
      return await super.enable(feature, gate, thing);
    }
  }

  override async disable(
    feature: AdapterFeature,
    gate: AdapterGate,
    thing: AdapterThing,
  ): Promise<boolean> {
    if (this._writeThrough) {
      const result = await this.adapter.disable(feature, gate, thing);
      await this.cacheWrite(this.featureCacheKey(feature.key), await this.adapter.get(feature));
      await this.expireGetAllCache();
      return result;
    } else {
      return await super.disable(feature, gate, thing);
    }
  }

  /** @internal */
  override async cacheFetch<T>(key: string, block: () => Promise<T>): Promise<T> {
    return (await this.cache.fetch(key, this.writeOptions(), block)) as T;
  }

  /** @internal */
  override async cacheReadMulti(keys: readonly string[]): Promise<Map<unknown, unknown>> {
    return await this.cache.readMulti(...keys);
  }

  /** @internal */
  override async cacheWrite(key: string, value: unknown): Promise<boolean> {
    return await this.cache.write(key, value, this.writeOptions());
  }

  /** @internal */
  override async cacheDelete(key: string): Promise<boolean> {
    return await this.cache.delete(key);
  }

  /** @internal */
  private writeOptions(): CacheOptions {
    const writeOptions: CacheOptions = {};
    if (this.ttl != null) writeOptions.expiresIn = this.ttl;
    if (this.raceConditionTtl != null) writeOptions.raceConditionTtl = this.raceConditionTtl;
    return writeOptions;
  }
}
