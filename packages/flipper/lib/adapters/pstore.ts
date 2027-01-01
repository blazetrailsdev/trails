import "../constants.pstore.generated.js";
import { hashAset } from "@blazetrails/ruby-compat/hash";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import { rbInspect, rbModName, rbObjAsString, rbObjId } from "@blazetrails/ruby-compat/object";
import { PStore as PStoreDatabase } from "@blazetrails/ruby-compat/pstore";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Set } from "@blazetrails/ruby-compat/set";
import {
  Adapter,
  type AdapterClassMethods,
  type AdapterFeature,
  type AdapterGate,
  type AdapterThing,
  type GatesHash,
} from "../adapter.js";
import { Feature } from "../feature.js";
import { Flipper } from "../flipper.js";
import { SyncVersion } from "../sync-version.js";
import { Typecast } from "../typecast.js";

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `include`; the class/interface merge surfaces the mixin. */
export interface PStore extends Adapter {}

export class PStore {
  declare static defaultConfig: AdapterClassMethods["defaultConfig"];

  static {
    include(this, Adapter);
  }

  readonly path: string;

  /** @internal */
  private _threadSafe: boolean;
  /** @internal */
  private _store: PStoreDatabase | null;
  /** @internal */
  private _opening: Promise<PStoreDatabase> | null;
  /** @internal */
  private _featuresKey: string;

  constructor(path: string = "flipper.pstore", threadSafe: boolean = true) {
    this.path = path;
    this._threadSafe = threadSafe;
    this._store = null;
    this._opening = null;
    this._featuresKey = "flipper_features";
  }

  async features(): Promise<globalThis.Set<string>> {
    const store = (this._store ??= await (this._opening ??= PStoreDatabase.new(
      this.path,
      this._threadSafe,
    )));
    return (await store.transaction(() => this.readFeatureKeys()))!;
  }

  async syncVersion(): Promise<SyncVersion | null> {
    const store = (this._store ??= await (this._opening ??= PStoreDatabase.new(
      this.path,
      this._threadSafe,
    )));
    return await store.transaction(() => SyncVersion.parse(this.read(SyncVersion.KEY)));
  }

  async setSyncVersion(version: SyncVersion | null): Promise<void> {
    const store = (this._store ??= await (this._opening ??= PStoreDatabase.new(
      this.path,
      this._threadSafe,
    )));
    await store.transaction(() => {
      this.write(SyncVersion.KEY, version);
    });
  }

  async add(feature: AdapterFeature): Promise<boolean> {
    const store = (this._store ??= await (this._opening ??= PStoreDatabase.new(
      this.path,
      this._threadSafe,
    )));
    await store.transaction(() => {
      this.setAdd(this._featuresKey, feature.key);
    });
    return true;
  }

  async remove(feature: AdapterFeature): Promise<boolean> {
    const store = (this._store ??= await (this._opening ??= PStoreDatabase.new(
      this.path,
      this._threadSafe,
    )));
    await store.transaction(() => {
      this.setDelete(this._featuresKey, feature.key);
      this.clearGates(feature as Feature);
    });
    return true;
  }

  async clear(feature: AdapterFeature): Promise<boolean> {
    const store = (this._store ??= await (this._opening ??= PStoreDatabase.new(
      this.path,
      this._threadSafe,
    )));
    await store.transaction(() => {
      this.clearGates(feature as Feature);
    });
    return true;
  }

  async get(feature: AdapterFeature): Promise<GatesHash> {
    const store = (this._store ??= await (this._opening ??= PStoreDatabase.new(
      this.path,
      this._threadSafe,
    )));
    return (await store.transaction(() => this.resultForFeature(feature as Feature)))!;
  }

  async getMulti(features: readonly AdapterFeature[]): Promise<Record<string, GatesHash>> {
    const store = (this._store ??= await (this._opening ??= PStoreDatabase.new(
      this.path,
      this._threadSafe,
    )));
    return (await store.transaction(() => this.readManyFeatures(features as readonly Feature[])))!;
  }

  /** @missingRailsCall order:constructor,map — PERMANENT */
  async getAll(_kwargs: Record<string, unknown> = {}): Promise<Record<string, GatesHash>> {
    const store = (this._store ??= await (this._opening ??= PStoreDatabase.new(
      this.path,
      this._threadSafe,
    )));
    return (await store.transaction(() => {
      const features = [...this.readFeatureKeys()].map((key) => new Feature(key, this));
      return this.readManyFeatures(features);
    }))!;
  }

  /** @missingRailsName toJson — PERMANENT */
  async enable(feature: AdapterFeature, gate: AdapterGate, thing: AdapterThing): Promise<boolean> {
    const store = (this._store ??= await (this._opening ??= PStoreDatabase.new(
      this.path,
      this._threadSafe,
    )));
    await store.transaction(() => {
      switch (gate.dataType) {
        case "boolean":
          this.clearGates(feature as Feature);
          this.write(this.key(feature, gate), rbObjAsString(thing.value));
          break;
        case "integer":
          this.write(this.key(feature, gate), rbObjAsString(thing.value));
          break;
        case "set":
          this.setAdd(this.key(feature, gate), rbObjAsString(thing.value));
          break;
        case "json":
          this.write(this.key(feature, gate), Typecast.toJSON(thing.value));
          break;
        default:
          throw new RuntimeError(`${rbObjAsString(gate)} is not supported by this adapter yet`);
      }
    });

    return true;
  }

  async disable(feature: AdapterFeature, gate: AdapterGate, thing: AdapterThing): Promise<boolean> {
    const store = (this._store ??= await (this._opening ??= PStoreDatabase.new(
      this.path,
      this._threadSafe,
    )));
    switch (gate.dataType) {
      case "boolean":
        await this.clear(feature);
        break;
      case "integer":
        await store.transaction(() => {
          this.write(this.key(feature, gate), rbObjAsString(thing.value));
        });
        break;
      case "set":
        await store.transaction(() => {
          this.setDelete(this.key(feature, gate), rbObjAsString(thing.value));
        });
        break;
      case "json":
        await store.transaction(() => {
          this.delete(this.key(feature, gate));
        });
        break;
      default:
        throw new RuntimeError(`${rbObjAsString(gate)} is not supported by this adapter yet`);
    }

    return true;
  }

  inspect(): string {
    const attributes = [
      `name=${rbInspect(this._name == null ? null : `:${this._name}`)}`,
      `path=${rbInspect(this.path)}`,
      `store=${rbObjAsString(this._store)}`,
    ];
    return `#<${rbModName(this.constructor)}:${rbObjId(this)} ${attributes.join(", ")}>`;
  }

  /** @internal */
  private clearGates(feature: Feature): void {
    for (const gate of feature.gates) {
      this.delete(this.key(feature, gate));
    }
  }

  /** @internal */
  private readFeatureKeys(): Set<string> {
    return this.setMembers(this._featuresKey);
  }

  /** @internal */
  private readManyFeatures(features: readonly Feature[]): Record<string, GatesHash> {
    const result: Record<string, GatesHash> = {};
    for (const feature of features) {
      hashAset(result, feature.key, this.resultForFeature(feature));
    }
    return result;
  }

  /** @internal */
  private resultForFeature(feature: Feature): GatesHash {
    const result: GatesHash = {};

    for (const gate of feature.gates) {
      const key = this.key(feature, gate);
      switch (gate.dataType) {
        case "boolean":
        case "integer":
          result[gate.key] = this.read(key);
          break;
        case "set":
          result[gate.key] = this.setMembers(key);
          break;
        case "json": {
          const value = this.read(key);
          result[gate.key] = Typecast.fromJson(value);
          break;
        }
        default:
          throw new RuntimeError(`${rbObjAsString(gate)} is not supported by this adapter yet`);
      }
    }

    return result;
  }

  /** @internal */
  private key(feature: AdapterFeature, gate: AdapterGate): string {
    return `${feature.key}/${gate.key}`;
  }

  /** @internal */
  private read(key: string): string | null {
    return this._store!.get(key) as string | null;
  }

  /** @internal */
  private write(key: string, value: unknown): void {
    this._store!.set(key, rbObjAsString(value));
  }

  /** @internal */
  private delete(key: string): unknown {
    return this._store!.delete(key);
  }

  /** @internal */
  private setAdd(key: string, value: string): unknown {
    return this.setMembers(key, (members) => members.add(value));
  }

  /** @internal */
  private setDelete(key: string, value: string): unknown {
    return this.setMembers(key, (members) => members.delete(value));
  }

  /** @internal */
  private setMembers(key: string): Set<string>;
  private setMembers(key: string, block: (members: Set<string>) => unknown): unknown;
  private setMembers(key: string, block?: (members: Set<string>) => unknown): unknown {
    if (this._store!.get(key) == null) this._store!.set(key, new Set<string>());

    if (block) {
      return block(this._store!.get(key) as Set<string>);
    } else {
      return this._store!.get(key);
    }
  }
}

constSet(Flipper.Adapters, "PStore", PStore);

Flipper.configure((config) => {
  config.adapter(() => new PStore());
});
