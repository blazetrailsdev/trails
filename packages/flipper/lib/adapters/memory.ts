import { hashAref, hashAset, hashReplace } from "@blazetrails/ruby-compat/hash";
import { include } from "@blazetrails/ruby-compat/include";
import { Mutex } from "@blazetrails/ruby-compat/mutex";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import {
  nameErrMesgReceiver,
  rbInspect,
  rbModName,
  rbObjAsString,
  rbObjId,
} from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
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
import type { SyncVersion } from "../sync-version.js";
import { Typecast } from "../typecast.js";

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `include`; the class/interface merge surfaces the mixin. */
export interface Memory extends Adapter {}

export class Memory {
  declare static defaultConfig: AdapterClassMethods["defaultConfig"];

  static {
    include(this, Adapter);
  }

  static readonly DEFAULT_CONFIG: Readonly<GatesHash> = Object.freeze(
    Object.fromEntries(
      Object.entries(Adapter.ClassMethods.defaultConfig()).map(([key, value]) => [
        key,
        value instanceof Set ? value.freeze() : value,
      ]),
    ),
  );

  /** @internal */
  private _source: Record<string, GatesHash>;
  /** @internal */
  private _lock?: Mutex;
  /** @internal */
  private _syncVersion: SyncVersion | null;
  /** @internal */
  private _features: Set<string> | null = null;

  constructor(
    source: FeaturesHash | null = null,
    { threadsafe = true }: { threadsafe?: boolean } = {},
  ) {
    this._source = Typecast.featuresHash(source);
    if (threadsafe) this._lock = new Mutex();
    this._syncVersion = null;
  }

  async syncVersion(): Promise<SyncVersion | null> {
    return await this.synchronize(() => this._syncVersion);
  }

  async setSyncVersion(version: SyncVersion | null): Promise<void> {
    await this.synchronize(() => {
      this._syncVersion = version;
    });
  }

  /** @missingRailsCall to_set — PERMANENT */
  async features(): Promise<globalThis.Set<string>> {
    return await this.synchronize(
      () => (this._features ??= new Set(Object.keys(this._source)).freeze()),
    );
  }

  async add(feature: AdapterFeature): Promise<boolean> {
    await this.synchronize(() => {
      this._features = null;
      hashAset(
        this._source,
        feature.key,
        hashAref(this._source, feature.key) ?? this.defaultConfig(),
      );
    });
    return true;
  }

  async remove(feature: AdapterFeature): Promise<boolean> {
    await this.synchronize(() => {
      this._features = null;
      delete this._source[feature.key];
    });
    return true;
  }

  async clear(feature: AdapterFeature): Promise<boolean> {
    await this.synchronize(() => {
      this._features = null;
      hashAset(this._source, feature.key, this.defaultConfig());
    });
    return true;
  }

  async get(feature: AdapterFeature): Promise<GatesHash> {
    return (
      (await this.synchronize(() => hashAref(this._source, feature.key) as GatesHash | null)) ??
      Memory.DEFAULT_CONFIG
    );
  }

  async getMulti(features: readonly AdapterFeature[]): Promise<Record<string, GatesHash>> {
    return await this.synchronize(() => {
      const result: Record<string, GatesHash> = {};
      for (const feature of features) {
        hashAset(result, feature.key, hashAref(this._source, feature.key) ?? Memory.DEFAULT_CONFIG);
      }
      return result;
    });
  }

  async getAll(_kwargs: Record<string, unknown> = {}): Promise<Record<string, GatesHash>> {
    return await this.synchronize(() => Typecast.featuresHash(this._source));
  }

  /**
   * @inventedArm if — PERMANENT
   * @inventedArm throw — PERMANENT
   */
  async enable(feature: AdapterFeature, gate: AdapterGate, thing: AdapterThing): Promise<boolean> {
    return await this.synchronize(() => {
      let gates = {
        ...((hashAref(this._source, feature.key) as GatesHash | null) ?? this.defaultConfig()),
      };

      switch (gate.dataType) {
        case "boolean":
          gates = this.defaultConfig();
          gates[gate.key] = rbObjAsString(thing.value);
          break;
        case "integer":
          gates[gate.key] = rbObjAsString(thing.value);
          break;
        case "set":
          if (!(gates[gate.key] instanceof globalThis.Set)) {
            throw new NoMethodError(
              `undefined method '|' for ${nameErrMesgReceiver(gates[gate.key])}`,
            );
          }
          gates[gate.key] = new globalThis.Set([
            ...(gates[gate.key] as globalThis.Set<string>),
            rbObjAsString(thing.value),
          ]);
          break;
        case "json":
          gates[gate.key] = thing.value;
          break;
        default:
          throw new RuntimeError(`${rbObjAsString(gate)} is not supported by this adapter yet`);
      }

      this._features = null;
      hashAset(this._source, feature.key, gates);
      return true;
    });
  }

  /**
   * @inventedArm if — PERMANENT
   * @inventedArm throw — PERMANENT
   */
  async disable(feature: AdapterFeature, gate: AdapterGate, thing: AdapterThing): Promise<boolean> {
    return await this.synchronize(() => {
      let gates = {
        ...((hashAref(this._source, feature.key) as GatesHash | null) ?? this.defaultConfig()),
      };

      switch (gate.dataType) {
        case "boolean":
          gates = this.defaultConfig();
          break;
        case "integer":
          gates[gate.key] = rbObjAsString(thing.value);
          break;
        case "set":
          if (!(gates[gate.key] instanceof globalThis.Set)) {
            throw new NoMethodError(
              `undefined method '-' for ${nameErrMesgReceiver(gates[gate.key])}`,
            );
          }
          gates[gate.key] = new globalThis.Set(
            [...(gates[gate.key] as globalThis.Set<string>)].filter(
              (value) => value !== rbObjAsString(thing.value),
            ),
          );
          break;
        case "json":
          delete gates[gate.key];
          break;
        default:
          throw new RuntimeError(`${rbObjAsString(gate)} is not supported by this adapter yet`);
      }

      this._features = null;
      hashAset(this._source, feature.key, gates);
      return true;
    });
  }

  inspect(): string {
    const source = Object.fromEntries(
      Object.entries(this._source).map(([featureKey, gates]) => [
        featureKey,
        Object.fromEntries(Object.entries(gates).map(([key, value]) => [`:${key}`, value])),
      ]),
    );
    const attributes = ["name=:memory", `source=${rbInspect(source)}`];
    return `#<${rbModName(this.constructor)}:${rbObjId(this)} ${attributes.join(", ")}>`;
  }

  async snapshot(): Promise<Memory> {
    const copy = new Memory(null, { threadsafe: false });
    await this.synchronize(() => copy.restore({ ...this._source }, this._syncVersion));
    return copy;
  }

  async import(
    source: AdapterSource,
    { keepNewer = false }: { keepNewer?: boolean } = {},
    block?: (getAll: Record<string, GatesHash>, version: SyncVersion | null) => unknown,
  ): Promise<boolean> {
    const adapter = (this.constructor as typeof this.constructor & AdapterClassMethods).from(
      source,
    );
    const getAll = Typecast.featuresHash(await adapter.getAll());
    const version = await adapter.syncVersion();

    await this.synchronize(async () => {
      const older = version?.isOlderThan(this._syncVersion);
      if (!(older && keepNewer)) {
        if (block) await block(getAll, version);
        this._features = null;
        hashReplace(this._source, getAll);
        if (version && !older) this._syncVersion = version;
      }
    });

    return true;
  }

  /** @internal */
  protected restore(source: Record<string, GatesHash>, version: SyncVersion | null): void {
    this._source = source;
    this._syncVersion = version;
  }

  /** @internal */
  private async synchronize<T>(block: () => T | Promise<T>): Promise<T> {
    if (this._lock) {
      return await this._lock.synchronize(block);
    } else {
      return await block();
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Memory, null, "Flipper::Adapters::Memory"]]);
