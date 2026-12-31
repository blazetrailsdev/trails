import "../constants.cache-base.generated.js";
import type { Duration } from "@blazetrails/activesupport";
import { hashAref, hashAset, keys } from "@blazetrails/ruby-compat/hash";
import { include } from "@blazetrails/ruby-compat/include";
import { Set } from "@blazetrails/ruby-compat/set";
import {
  Adapter,
  type AdapterClassMethods,
  type AdapterFeature,
  type AdapterGate,
  type AdapterSource,
  type AdapterThing,
  type FeaturesHash,
  type GatesHash,
} from "../adapter.js";

// eslint-disable-next-line unused-imports/no-unused-vars
export interface CacheBase<Cache = unknown> extends Adapter {
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  cacheFetch<T>(key: string, block: () => Promise<T>): Promise<T>;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  cacheReadMulti(keys: readonly string[]): Promise<Record<string, unknown> | Map<unknown, unknown>>;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  cacheWrite(key: string, value: unknown): Promise<unknown>;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  cacheDelete(key: string): Promise<unknown>;
}

export class CacheBase<Cache = unknown> {
  declare static defaultConfig: AdapterClassMethods["defaultConfig"];

  static {
    include(this, Adapter);
  }

  readonly adapter: Adapter;
  readonly cache: Cache;
  readonly ttl: number | Duration | null;
  readonly featuresCacheKey: string;
  readonly getAllCacheKey: string;

  /** @internal */
  private _cacheVersion: string;
  /** @internal */
  private _namespace: string;

  get expiresIn(): number | Duration | null {
    return this.ttl;
  }

  constructor(
    adapter: Adapter,
    cache: Cache,
    ttl: number | Duration | null = 300,
    { prefix = null }: { prefix?: string | null } = {},
  ) {
    this.adapter = adapter;
    this.cache = cache;
    this.ttl = ttl;

    this._cacheVersion = "v1";
    this._namespace = `flipper/${this._cacheVersion}`;
    if (prefix != null) this._namespace = `${prefix}${this._namespace}`;
    this.featuresCacheKey = `${this._namespace}/features`;
    this.getAllCacheKey = `${this._namespace}/get_all`;
  }

  isReadOnly(): boolean {
    return this.adapter.isReadOnly();
  }

  async expireGetAllCache(): Promise<unknown> {
    return await this.cacheDelete(this.getAllCacheKey);
  }

  async expireFeaturesCache(): Promise<unknown> {
    await this.cacheDelete(this.featuresCacheKey);
    return await this.expireGetAllCache();
  }

  async expireFeatureCache(key: string): Promise<unknown> {
    await this.cacheDelete(this.featureCacheKey(key));
    return await this.expireGetAllCache();
  }

  async features(): Promise<globalThis.Set<string>> {
    return await this.readFeatureKeys();
  }

  async add(feature: AdapterFeature): Promise<boolean> {
    const result = await this.adapter.add(feature);
    await this.expireFeaturesCache();
    return result;
  }

  async remove(feature: AdapterFeature): Promise<boolean> {
    const result = await this.adapter.remove(feature);
    await this.expireFeaturesCache();
    await this.expireFeatureCache(feature.key);
    return result;
  }

  async clear(feature: AdapterFeature): Promise<boolean> {
    const result = await this.adapter.clear(feature);
    await this.expireFeatureCache(feature.key);
    return result;
  }

  async get(feature: AdapterFeature): Promise<GatesHash> {
    return await this.readFeature(feature);
  }

  async getMulti(features: readonly AdapterFeature[]): Promise<Record<string, GatesHash>> {
    return await this.readManyFeatures(features);
  }

  /** @missingRailsCall to_set — PERMANENT */
  async getAll(kwargs: Record<string, unknown> = {}): Promise<FeaturesHash> {
    return await this.cacheFetch(this.getAllCacheKey, async () => {
      const result = await this.readAllFeatures(kwargs);
      const toSet = new Set(keys(result));
      await this.cacheWrite(this.featuresCacheKey, toSet);
      return result;
    });
  }

  async import(source: AdapterSource): Promise<boolean> {
    let featureKeys = await this.adapter.features();
    const result = await this.adapter.import(source);
    if (!result) return result;

    featureKeys = new Set([...featureKeys, ...(await this.adapter.features())]);

    for (const key of featureKeys) await this.cacheDelete(this.featureCacheKey(key));
    await this.expireFeaturesCache();
    return result;
  }

  async enable(feature: AdapterFeature, gate: AdapterGate, thing: AdapterThing): Promise<boolean> {
    const result = await this.adapter.enable(feature, gate, thing);
    await this.expireFeatureCache(feature.key);
    return result;
  }

  async disable(feature: AdapterFeature, gate: AdapterGate, thing: AdapterThing): Promise<boolean> {
    const result = await this.adapter.disable(feature, gate, thing);
    await this.expireFeatureCache(feature.key);
    return result;
  }

  featureCacheKey(key: string | AdapterFeature): string {
    return `${this._namespace}/feature/${key}`;
  }

  /** @internal */
  private async readAllFeatures(kwargs: Record<string, unknown> = {}): Promise<FeaturesHash> {
    return await this.adapter.getAll(kwargs);
  }

  /** @internal */
  private async readFeatureKeys(): Promise<globalThis.Set<string>> {
    return await this.cacheFetch(this.featuresCacheKey, () => this.adapter.features());
  }

  /** @internal */
  private async readFeature(feature: AdapterFeature): Promise<GatesHash> {
    return await this.cacheFetch(this.featureCacheKey(feature.key), () =>
      this.adapter.get(feature),
    );
  }

  /** @internal */
  private async readManyFeatures(
    features: readonly AdapterFeature[],
  ): Promise<Record<string, GatesHash>> {
    const keys = features.map((feature) => this.featureCacheKey(feature.key));
    const cacheResult = await this.cacheReadMulti(keys);
    const uncachedFeatures = features.filter(
      (feature) => !hashAref(cacheResult, this.featureCacheKey(feature)),
    );

    if (uncachedFeatures.length > 0) {
      const response = await this.adapter.getMulti(uncachedFeatures);
      for (const [key, value] of Object.entries(response)) {
        await this.cacheWrite(this.featureCacheKey(key), value);
        hashAset(cacheResult, this.featureCacheKey(key), value);
      }
    }

    const result: Record<string, GatesHash> = {};
    for (const feature of features) {
      hashAset(result, feature.key, hashAref(cacheResult, this.featureCacheKey(feature.key)));
    }
    return result;
  }
}
