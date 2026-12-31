import { include, rbClassNewInstance } from "@blazetrails/ruby-compat/include";
import {
  Adapter,
  type AdapterClassMethods,
  type AdapterFeature,
  type AdapterGate,
  type AdapterThing,
  type FeaturesHash,
  type GatesHash,
} from "../adapter.js";
import type { Instrumenter } from "../feature.js";
import type { SyncVersion } from "../sync-version.js";
import { FeatureSynchronizer } from "./sync/feature-synchronizer.js";
import { IntervalSynchronizer, type SynchronizerCallable } from "./sync/interval-synchronizer.js";
import { Synchronizer, type SynchronizerOptions } from "./sync/synchronizer.js";

export interface SyncOptions {
  synchronizer?: SynchronizerCallable;
  instrumenter?: Instrumenter | null;
  interval?: number | null;
}

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `include`; the class/interface merge surfaces the mixin. */
export interface Sync extends Adapter {}

export class Sync {
  declare static defaultConfig: AdapterClassMethods["defaultConfig"];

  static {
    include(this, Adapter);
  }

  static readonly FeatureSynchronizer: typeof FeatureSynchronizer = FeatureSynchronizer;
  static readonly IntervalSynchronizer: typeof IntervalSynchronizer = IntervalSynchronizer;
  static readonly Synchronizer: typeof Synchronizer = Synchronizer;

  readonly synchronizer: SynchronizerCallable;
  readonly local: Adapter;
  readonly remote: Adapter;

  static async new<T extends Sync>(
    this: { readonly prototype: T },
    local: Adapter,
    remote: Adapter,
    options: SyncOptions = {},
  ): Promise<T> {
    const instance = rbClassNewInstance(this, local, remote, options);
    await instance.synchronize();
    return instance;
  }

  protected constructor(local: Adapter, remote: Adapter, options: SyncOptions = {}) {
    this.local = local;
    this.remote = remote;
    if (Object.hasOwn(options, "synchronizer")) {
      this.synchronizer = options.synchronizer!;
    } else {
      const syncOptions: SynchronizerOptions = {
        raise: false,
      };
      const instrumenter = options.instrumenter;
      if (instrumenter) syncOptions.instrumenter = instrumenter;
      const synchronizer = new Synchronizer(this.local, this.remote, syncOptions);
      this.synchronizer = new IntervalSynchronizer(synchronizer, { interval: options.interval });
    }
  }

  adapterStack(): string {
    return `${this.name}(local: ${this.local.adapterStack()}, remote: ${this.remote.adapterStack()})`;
  }

  async features(): Promise<Set<string>> {
    await this.synchronize();
    return await this.local.features();
  }

  async get(feature: AdapterFeature): Promise<GatesHash> {
    await this.synchronize();
    return await this.local.get(feature);
  }

  async getMulti(features: readonly AdapterFeature[]): Promise<Record<string, GatesHash>> {
    await this.synchronize();
    return await this.local.getMulti(features);
  }

  async getAll(kwargs: Record<string, unknown> = {}): Promise<FeaturesHash> {
    await this.synchronize();
    return await this.local.getAll(kwargs);
  }

  async syncVersion(): Promise<SyncVersion | null> {
    return await this.local.syncVersion();
  }

  async setSyncVersion(version: SyncVersion | null): Promise<void> {
    await this.local.setSyncVersion(version);
  }

  async add(feature: AdapterFeature): Promise<boolean> {
    const result = await this.remote.add(feature);
    await this.local.add(feature);
    return result;
  }

  async remove(feature: AdapterFeature): Promise<boolean> {
    const result = await this.remote.remove(feature);
    await this.local.remove(feature);
    return result;
  }

  async clear(feature: AdapterFeature): Promise<boolean> {
    const result = await this.remote.clear(feature);
    await this.local.clear(feature);
    return result;
  }

  async enable(feature: AdapterFeature, gate: AdapterGate, thing: AdapterThing): Promise<boolean> {
    const result = await this.remote.enable(feature, gate, thing);
    await this.local.enable(feature, gate, thing);
    return result;
  }

  async disable(feature: AdapterFeature, gate: AdapterGate, thing: AdapterThing): Promise<boolean> {
    const result = await this.remote.disable(feature, gate, thing);
    await this.local.disable(feature, gate, thing);
    return result;
  }

  /** @internal */
  private async synchronize(): Promise<unknown> {
    return await (this.synchronizer as { call(): unknown }).call();
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Sync, null, "Flipper::Adapters::Sync"]]);
