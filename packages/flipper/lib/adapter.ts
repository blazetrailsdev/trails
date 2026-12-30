import { classModule, extend, included, rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import type { Extended } from "@blazetrails/ruby-compat/include";
import { hashAset } from "@blazetrails/ruby-compat/hash";
import { rbModName, rbObjRespondTo, TopLevel } from "@blazetrails/ruby-compat/object";
import { Set } from "@blazetrails/ruby-compat/set";
import { ReservedKeyError } from "./errors.js";
import type { Export } from "./export.js";
import type { SyncVersion } from "./sync-version.js";

export interface AdapterFeature {
  readonly key: string;
}

export interface AdapterGate {
  readonly key: string;
  readonly dataType: string;
}

export interface AdapterThing {
  readonly value: unknown;
}

export type GatesHash = Record<string, unknown>;
export type FeaturesHash = Record<string, GatesHash> | Map<string, GatesHash>;
export type AdapterSource = Adapter | { readonly adapter: Adapter };

interface FeatureAndSync {
  Feature: new (name: string, adapter: Adapter) => AdapterFeature;
  Adapters: {
    Sync: {
      Synchronizer: new (
        local: Adapter,
        remote: Adapter,
        options: { raise: boolean; keepNewer: boolean },
      ) => { call(): Promise<unknown> };
    };
  };
}

const ClassMethods = {
  defaultConfig(): GatesHash {
    return {
      boolean: null,
      groups: new Set<string>(),
      actors: new Set<string>(),
      expression: null,
      percentage_of_actors: null,
      percentage_of_time: null,
    };
  },

  from(source: AdapterSource): Adapter {
    if (rbObjIsKindOf(source, Adapter)) return source as Adapter;
    return (source as { adapter: Adapter }).adapter;
  },
};

export type AdapterClassMethods = Extended<typeof ClassMethods>;

export interface Adapter {
  /** @noRailsEquivalent PERMANENT */
  readonly adapter?: Adapter;
  /** @noRailsEquivalent PERMANENT */
  features(): Promise<globalThis.Set<string>>;
  /** @noRailsEquivalent PERMANENT */
  add(feature: AdapterFeature): Promise<boolean>;
  /** @noRailsEquivalent PERMANENT */
  remove(feature: AdapterFeature): Promise<boolean>;
  /** @noRailsEquivalent PERMANENT */
  clear(feature: AdapterFeature): Promise<boolean>;
  /** @noRailsEquivalent PERMANENT */
  get(feature: AdapterFeature): Promise<GatesHash>;
  /** @noRailsEquivalent PERMANENT */
  enable(feature: AdapterFeature, gate: AdapterGate, thing: AdapterThing): Promise<boolean>;
  /** @noRailsEquivalent PERMANENT */
  disable(feature: AdapterFeature, gate: AdapterGate, thing: AdapterThing): Promise<boolean>;
}

export class Adapter {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  static readonly ClassMethods: typeof ClassMethods = ClassMethods;

  /** @internal */
  declare private _name?: string;

  static [included](base: object): void {
    extend(base, ClassMethods);
  }

  isReadOnly(): boolean {
    return false;
  }

  async getAll(_kwargs: Record<string, unknown> = {}): Promise<FeaturesHash> {
    const { Feature } = TopLevel.Flipper as typeof TopLevel.Flipper & FeatureAndSync;
    const instances = [...(await this.features())].map((key) => new Feature(key, this));
    return await this.getMulti(instances);
  }

  async getMulti(features: readonly AdapterFeature[]): Promise<Record<string, GatesHash>> {
    const result: Record<string, GatesHash> = {};
    for (const feature of features) {
      hashAset(result, feature.key, await this.get(feature));
    }
    return result;
  }

  async import(source: AdapterSource): Promise<boolean> {
    const { Synchronizer } = (TopLevel.Flipper as typeof TopLevel.Flipper & FeatureAndSync).Adapters
      .Sync;
    await new Synchronizer(
      this,
      (this.constructor as typeof this.constructor & AdapterClassMethods).from(source),
      { raise: true, keepNewer: false },
    ).call();
    return true;
  }

  async export({
    format = "json",
    version = 1,
  }: { format?: string; version?: number } = {}): Promise<Export> {
    return await TopLevel.Flipper!.Exporter.build({ format, version }).call(this);
  }

  defaultConfig(): GatesHash {
    return (this.constructor as typeof this.constructor & AdapterClassMethods).defaultConfig();
  }

  async syncVersion(): Promise<SyncVersion | null> {
    const wrapped = rbObjRespondTo(this, "adapter") ? this.adapter : null;
    return rbObjRespondTo(wrapped, "syncVersion") ? await wrapped!.syncVersion() : null;
  }

  async setSyncVersion(version: SyncVersion | null): Promise<void> {
    const wrapped = rbObjRespondTo(this, "adapter") ? this.adapter : null;
    if (rbObjRespondTo(wrapped, "setSyncVersion")) await wrapped!.setSyncVersion(version);
  }

  get name(): string {
    return (this._name ??= rbModName(this.constructor)!
      .split("::")
      .at(-1)!
      .split(/(?=[A-Z])/)
      .join("_")
      .toLowerCase());
  }

  adapterStack(): string {
    if (rbObjRespondTo(this, "adapter") && this.adapter) {
      return `${this.name} -> ${this.adapter.adapterStack()}`;
    } else {
      return this.name;
    }
  }

  /** @internal */
  ensureNotReservedKeyBang(feature: AdapterFeature): void {
    if (TopLevel.Flipper!.isReservedKey(feature.key)) throw new ReservedKeyError(feature.key);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Adapter, null, "Flipper::Adapter"],
  [() => Adapter, "ClassMethods", "Flipper::Adapter::ClassMethods"],
]);
