import "../constants.dual-write.generated.js";
import { include } from "@blazetrails/ruby-compat/include";
import {
  Adapter,
  type AdapterClassMethods,
  type AdapterFeature,
  type AdapterGate,
  type AdapterThing,
  type FeaturesHash,
  type GatesHash,
} from "../adapter.js";
import type { SyncVersion } from "../sync-version.js";

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `include`; the class/interface merge surfaces the mixin. */
export interface DualWrite extends Adapter {}

export class DualWrite {
  declare static defaultConfig: AdapterClassMethods["defaultConfig"];

  static {
    include(this, Adapter);
  }

  readonly local: Adapter;
  readonly remote: Adapter;

  constructor(local: Adapter, remote: Adapter, _options: object = {}) {
    this.local = local;
    this.remote = remote;
  }

  adapterStack(): string {
    return `${this.name}(local: ${this.local.adapterStack()}, remote: ${this.remote.adapterStack()})`;
  }

  isReadOnly(): boolean {
    return this.remote.isReadOnly() || this.local.isReadOnly();
  }

  async features(): Promise<Set<string>> {
    return await this.local.features();
  }

  async get(feature: AdapterFeature): Promise<GatesHash> {
    return await this.local.get(feature);
  }

  async getMulti(features: readonly AdapterFeature[]): Promise<Record<string, GatesHash>> {
    return await this.local.getMulti(features);
  }

  async getAll(kwargs: Record<string, unknown> = {}): Promise<FeaturesHash> {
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
}
