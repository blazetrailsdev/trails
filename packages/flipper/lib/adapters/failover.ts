import "../constants.failover.generated.js";
import { Exception } from "@blazetrails/ruby-compat/exception";
import { include } from "@blazetrails/ruby-compat/include";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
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

type ErrorClass = { [Symbol.hasInstance](error: unknown): boolean };

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `include`; the class/interface merge surfaces the mixin. */
export interface Failover extends Adapter {}

export class Failover {
  declare static defaultConfig: AdapterClassMethods["defaultConfig"];

  static {
    include(this, Adapter);
  }

  readonly primary: Adapter;
  readonly secondary: Adapter;
  /** @internal */
  private _dualWrite: boolean;
  /** @internal */
  private _errors: readonly ErrorClass[];

  constructor(
    primary: Adapter,
    secondary: Adapter,
    options: { dualWrite?: boolean; errors?: readonly ErrorClass[] } = {},
  ) {
    this.primary = primary;
    this.secondary = secondary;

    this._dualWrite = Object.hasOwn(options, "dualWrite") ? options.dualWrite! : false;
    this._errors = Object.hasOwn(options, "errors")
      ? options.errors!
      : [
          {
            [Symbol.hasInstance]: (error) =>
              error instanceof Error &&
              !(error instanceof Exception && !(error instanceof StandardError)),
          },
        ];
  }

  adapterStack(): string {
    return `${this.name}(primary: ${this.primary.adapterStack()}, secondary: ${this.secondary.adapterStack()})`;
  }

  isReadOnly(): boolean {
    return this.primary.isReadOnly() || (this._dualWrite && this.secondary.isReadOnly());
  }

  async features(): Promise<Set<string>> {
    try {
      return await this.primary.features();
    } catch (error) {
      if (!this._errors.some((klass) => error instanceof klass)) throw error;
      return await this.secondary.features();
    }
  }

  async get(feature: AdapterFeature): Promise<GatesHash> {
    try {
      return await this.primary.get(feature);
    } catch (error) {
      if (!this._errors.some((klass) => error instanceof klass)) throw error;
      return await this.secondary.get(feature);
    }
  }

  async getMulti(features: readonly AdapterFeature[]): Promise<Record<string, GatesHash>> {
    try {
      return await this.primary.getMulti(features);
    } catch (error) {
      if (!this._errors.some((klass) => error instanceof klass)) throw error;
      return await this.secondary.getMulti(features);
    }
  }

  async getAll(kwargs: Record<string, unknown> = {}): Promise<FeaturesHash> {
    try {
      return await this.primary.getAll(kwargs);
    } catch (error) {
      if (!this._errors.some((klass) => error instanceof klass)) throw error;
      return await this.secondary.getAll(kwargs);
    }
  }

  async syncVersion(): Promise<SyncVersion | null> {
    try {
      return await this.primary.syncVersion();
    } catch (error) {
      if (!this._errors.some((klass) => error instanceof klass)) throw error;
      return await this.secondary.syncVersion();
    }
  }

  async setSyncVersion(version: SyncVersion | null): Promise<void> {
    await this.primary.setSyncVersion(version);
    if (this._dualWrite) await this.secondary.setSyncVersion(version);
  }

  async add(feature: AdapterFeature): Promise<boolean> {
    const result = await this.primary.add(feature);
    if (this._dualWrite) await this.secondary.add(feature);
    return result;
  }

  async remove(feature: AdapterFeature): Promise<boolean> {
    const result = await this.primary.remove(feature);
    if (this._dualWrite) await this.secondary.remove(feature);
    return result;
  }

  async clear(feature: AdapterFeature): Promise<boolean> {
    const result = await this.primary.clear(feature);
    if (this._dualWrite) await this.secondary.clear(feature);
    return result;
  }

  async enable(feature: AdapterFeature, gate: AdapterGate, thing: AdapterThing): Promise<boolean> {
    const result = await this.primary.enable(feature, gate, thing);
    if (this._dualWrite) await this.secondary.enable(feature, gate, thing);
    return result;
  }

  async disable(feature: AdapterFeature, gate: AdapterGate, thing: AdapterThing): Promise<boolean> {
    const result = await this.primary.disable(feature, gate, thing);
    if (this._dualWrite) await this.secondary.disable(feature, gate, thing);
    return result;
  }
}
