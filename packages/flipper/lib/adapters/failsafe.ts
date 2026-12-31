import "../constants.failsafe.generated.js";
import { Exception } from "@blazetrails/ruby-compat/exception";
import { include } from "@blazetrails/ruby-compat/include";
import { Set } from "@blazetrails/ruby-compat/set";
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
export interface Failsafe extends Adapter {}

export class Failsafe {
  declare static defaultConfig: AdapterClassMethods["defaultConfig"];

  static {
    include(this, Adapter);
  }

  /** @internal */
  private _adapter: Adapter;
  /** @internal */
  private _errors: readonly ErrorClass[];

  constructor(adapter: Adapter, options: { errors?: readonly ErrorClass[] } = {}) {
    this._adapter = adapter;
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

  isReadOnly(): boolean {
    return this._adapter.isReadOnly();
  }

  async features(): Promise<globalThis.Set<string>> {
    try {
      return await this._adapter.features();
    } catch (error) {
      if (!this._errors.some((klass) => error instanceof klass)) throw error;
      return new Set();
    }
  }

  async syncVersion(): Promise<SyncVersion | null> {
    try {
      return await this._adapter.syncVersion();
    } catch (error) {
      if (!this._errors.some((klass) => error instanceof klass)) throw error;
      return null;
    }
  }

  async setSyncVersion(version: SyncVersion | null): Promise<void> {
    try {
      await this._adapter.setSyncVersion(version);
    } catch (error) {
      if (!this._errors.some((klass) => error instanceof klass)) throw error;
    }
  }

  async add(feature: AdapterFeature): Promise<boolean> {
    try {
      return await this._adapter.add(feature);
    } catch (error) {
      if (!this._errors.some((klass) => error instanceof klass)) throw error;
      return false;
    }
  }

  async remove(feature: AdapterFeature): Promise<boolean> {
    try {
      return await this._adapter.remove(feature);
    } catch (error) {
      if (!this._errors.some((klass) => error instanceof klass)) throw error;
      return false;
    }
  }

  async clear(feature: AdapterFeature): Promise<boolean> {
    try {
      return await this._adapter.clear(feature);
    } catch (error) {
      if (!this._errors.some((klass) => error instanceof klass)) throw error;
      return false;
    }
  }

  async get(feature: AdapterFeature): Promise<GatesHash> {
    try {
      return await this._adapter.get(feature);
    } catch (error) {
      if (!this._errors.some((klass) => error instanceof klass)) throw error;
      return {};
    }
  }

  async getMulti(features: readonly AdapterFeature[]): Promise<Record<string, GatesHash>> {
    try {
      return await this._adapter.getMulti(features);
    } catch (error) {
      if (!this._errors.some((klass) => error instanceof klass)) throw error;
      return {};
    }
  }

  async getAll(kwargs: Record<string, unknown> = {}): Promise<FeaturesHash> {
    try {
      return await this._adapter.getAll(kwargs);
    } catch (error) {
      if (!this._errors.some((klass) => error instanceof klass)) throw error;
      return {};
    }
  }

  async enable(feature: AdapterFeature, gate: AdapterGate, thing: AdapterThing): Promise<boolean> {
    try {
      return await this._adapter.enable(feature, gate, thing);
    } catch (error) {
      if (!this._errors.some((klass) => error instanceof klass)) throw error;
      return false;
    }
  }

  async disable(feature: AdapterFeature, gate: AdapterGate, thing: AdapterThing): Promise<boolean> {
    try {
      return await this._adapter.disable(feature, gate, thing);
    } catch (error) {
      if (!this._errors.some((klass) => error instanceof klass)) throw error;
      return false;
    }
  }
}
