import { block, eachPair, fetch, Hash, hashAset, hashClear } from "@blazetrails/ruby-compat/hash";
import { include } from "@blazetrails/ruby-compat/include";
import { methodMissingPrototype } from "@blazetrails/ruby-compat/method-missing-proxy";
import { rbFSend } from "@blazetrails/ruby-compat/object";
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
import type { Export } from "../export.js";

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `include`; the class/interface merge surfaces the mixin. */
export interface Memoizable extends Adapter {}

export class Memoizable {
  declare static defaultConfig: AdapterClassMethods["defaultConfig"];

  static {
    include(this, Adapter);
  }

  readonly cache: Record<string, unknown>;

  readonly adapter: Adapter;

  /** @internal */
  private _memoize: boolean;
  /** @internal */
  private _featuresKey: string;
  /** @internal */
  private _getAllKey: string;
  /** @internal */
  private _cacheKeyByFeatureKey: Hash<string, string>;
  /** @internal */
  private _expirations = 0;

  constructor(adapter: Adapter, cache: Record<string, unknown> | null = null) {
    this.adapter = adapter;
    this.cache = cache ?? {};
    this._memoize = false;
    this._featuresKey = "flipper_features";
    this._getAllKey = "all_memoized";
    this._cacheKeyByFeatureKey = new Hash<string, string>((hash, key) =>
      hashAset(hash, key, `feature/${key}`),
    );
  }

  /** @inventedArm if — PERMANENT */
  async features(): Promise<globalThis.Set<string>> {
    if (this.isMemoizing()) {
      return await fetch(
        this.cache,
        this._featuresKey,
        block(async () => {
          const expirations = this._expirations;
          const features = await this.adapter.features();
          if (expirations === this._expirations) this.cache[this._featuresKey] = features;
          return features;
        }),
      );
    } else {
      return await this.adapter.features();
    }
  }

  async add(feature: AdapterFeature): Promise<boolean> {
    const result = await this.adapter.add(feature);
    this.expireFeaturesSet();
    return result;
  }

  async remove(feature: AdapterFeature): Promise<boolean> {
    const result = await this.adapter.remove(feature);
    this.expireFeaturesSet();
    this.expireFeature(feature);
    return result;
  }

  async clear(feature: AdapterFeature): Promise<boolean> {
    const result = await this.adapter.clear(feature);
    this.expireFeature(feature);
    return result;
  }

  /** @inventedArm if — PERMANENT */
  async get(feature: AdapterFeature): Promise<GatesHash> {
    if (this.isMemoizing()) {
      return await fetch(
        this.cache,
        this.keyFor(feature.key),
        block(async () => {
          const expirations = this._expirations;
          const gates = this.isPreloadedMissing(feature)
            ? this.defaultConfig()
            : await this.adapter.get(feature);
          if (expirations === this._expirations) this.cache[this.keyFor(feature.key)] = gates;
          return gates;
        }),
      );
    } else {
      return await this.adapter.get(feature);
    }
  }

  /** @inventedArm if — PERMANENT */
  async getMulti(features: readonly AdapterFeature[]): Promise<Record<string, GatesHash>> {
    if (this.isMemoizing()) {
      const expirations = this._expirations;
      const memo: Record<string, unknown> = {};
      const uncachedFeatures = features.filter((feature) => {
        if (this.isPreloadedMissing(feature)) {
          this.cache[this.keyFor(feature.key)] ??= this.defaultConfig();
        }
        const gates = this.cache[this.keyFor(feature.key)];
        memo[this.keyFor(feature.key)] = gates;
        return gates == null;
      });

      if (uncachedFeatures.length > 0) {
        const response = await this.adapter.getMulti(uncachedFeatures);
        for (const [key, hash] of Object.entries(response)) {
          memo[this.keyFor(key)] = hash;
          if (expirations === this._expirations) this.cache[this.keyFor(key)] = hash;
        }
      }

      const result: Record<string, GatesHash> = {};
      for (const feature of features) {
        hashAset(result, feature.key, memo[this.keyFor(feature.key)] ?? null);
      }
      return result;
    } else {
      return await this.adapter.getMulti(features);
    }
  }

  /**
   * @missingRailsCall to_set — PERMANENT
   * @inventedArm if — PERMANENT
   * @inventedArm if — PERMANENT
   */
  async getAll(kwargs: Record<string, unknown> = {}): Promise<FeaturesHash> {
    if (this.isMemoizing()) {
      const response = new Hash<string, GatesHash>((memo, key) =>
        hashAset(memo, key, this.defaultConfig()),
      );
      if (this.cache[this._getAllKey]) {
        for (const key of this.cache[this._featuresKey] as Set<string>) {
          response.set(key, this.cache[this.keyFor(key)] as GatesHash);
        }
      } else {
        const expirations = this._expirations;
        const getAll = await this.adapter.getAll(kwargs);
        eachPair(getAll, (key, value) => {
          response.set(key, value);
          if (expirations === this._expirations) this.cache[this.keyFor(key)] = value;
        });
        if (expirations === this._expirations) {
          this.cache[this._featuresKey] = new Set(response.keys());
          this.cache[this._getAllKey] = true;
        }
      }

      return response;
    } else {
      return await this.adapter.getAll(kwargs);
    }
  }

  async enable(feature: AdapterFeature, gate: AdapterGate, thing: AdapterThing): Promise<boolean> {
    const result = await this.adapter.enable(feature, gate, thing);
    this.expireFeature(feature);
    return result;
  }

  async disable(feature: AdapterFeature, gate: AdapterGate, thing: AdapterThing): Promise<boolean> {
    const result = await this.adapter.disable(feature, gate, thing);
    this.expireFeature(feature);
    return result;
  }

  isReadOnly(): boolean {
    return this.adapter.isReadOnly();
  }

  /** @missingRailsCall clear — PERMANENT */
  async import(source: AdapterSource): Promise<boolean> {
    const result = await this.adapter.import(source);
    if (this.isMemoizing()) {
      this._expirations++;
      hashClear(this.cache);
    }
    return result;
  }

  async export({
    format = "json",
    version = 1,
  }: { format?: string; version?: number } = {}): Promise<Export> {
    return await this.adapter.export({ format, version });
  }

  /** @missingRailsCall clear — PERMANENT */
  set memoize(value: boolean) {
    this._expirations++;
    hashClear(this.cache);
    this._memoize = value;
  }

  isMemoizing(): boolean {
    return !!this._memoize;
  }

  methodMissing(name: string, ...args: unknown[] | [...unknown[], () => unknown]): unknown {
    return rbFSend(this.adapter, name, ...args);
  }

  /** @internal */
  private isPreloadedMissing(feature: AdapterFeature): boolean {
    const features = this.cache[this._featuresKey] as Set<string> | undefined;
    return !!this.cache[this._getAllKey] && features != null && !features.has(feature.key);
  }

  /** @internal */
  private keyFor(key: string): string {
    return this._cacheKeyByFeatureKey.get(key)!;
  }

  /** @internal */
  private expireFeature(feature: AdapterFeature): void {
    if (this.isMemoizing()) {
      this._expirations++;
      delete this.cache[this.keyFor(feature.key)];
      delete this.cache[this._getAllKey];
    }
  }

  /** @internal */
  private expireFeaturesSet(): void {
    if (this.isMemoizing()) {
      this._expirations++;
      delete this.cache[this._featuresKey];
      delete this.cache[this._getAllKey];
    }
  }
}

methodMissingPrototype(Memoizable, { delegate: (receiver) => receiver.adapter });

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Memoizable, null, "Flipper::Adapters::Memoizable"]]);
