import { include } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import {
  Adapter,
  type AdapterClassMethods,
  type AdapterSource,
  type AdapterThing,
  type FeaturesHash,
  type GatesHash,
} from "../adapter.js";
import type { Export } from "../export.js";
import type { Feature, Instrumenter } from "../feature.js";
import type { Gate } from "../gate.js";
import { Noop } from "../instrumenters/noop.js";
import type { SyncVersion } from "../sync-version.js";

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `include`; the class/interface merge surfaces the mixin. */
export interface Instrumented extends Adapter {}

export class Instrumented {
  declare static defaultConfig: AdapterClassMethods["defaultConfig"];

  static {
    include(this, Adapter);
  }

  static get InstrumentationName(): string {
    return `adapter_operation.${TopLevel.Flipper!.InstrumentationNamespace}`;
  }

  readonly instrumenter: Instrumenter;

  /** @internal */
  private _adapter: Adapter;

  constructor(adapter: Adapter, options: { instrumenter?: Instrumenter } = {}) {
    this._adapter = adapter;
    this.instrumenter = Object.hasOwn(options, "instrumenter") ? options.instrumenter! : Noop;
  }

  isReadOnly(): boolean {
    return this._adapter.isReadOnly();
  }

  async features(): Promise<Set<string>> {
    const defaultPayload = {
      operation: "features",
      adapter_name: this._adapter.name,
    };

    return (await this.instrumenter.instrument(
      Instrumented.InstrumentationName,
      defaultPayload,
      async (payload) => (payload.result = await this._adapter.features()),
    )) as Set<string>;
  }

  async add(feature: Feature): Promise<boolean> {
    const defaultPayload = {
      operation: "add",
      adapter_name: this._adapter.name,
      feature_name: feature.name,
    };

    return (await this.instrumenter.instrument(
      Instrumented.InstrumentationName,
      defaultPayload,
      async (payload) => (payload.result = await this._adapter.add(feature)),
    )) as boolean;
  }

  async remove(feature: Feature): Promise<boolean> {
    const defaultPayload = {
      operation: "remove",
      adapter_name: this._adapter.name,
      feature_name: feature.name,
    };

    return (await this.instrumenter.instrument(
      Instrumented.InstrumentationName,
      defaultPayload,
      async (payload) => (payload.result = await this._adapter.remove(feature)),
    )) as boolean;
  }

  async clear(feature: Feature): Promise<boolean> {
    const defaultPayload = {
      operation: "clear",
      adapter_name: this._adapter.name,
      feature_name: feature.name,
    };

    return (await this.instrumenter.instrument(
      Instrumented.InstrumentationName,
      defaultPayload,
      async (payload) => (payload.result = await this._adapter.clear(feature)),
    )) as boolean;
  }

  async get(feature: Feature): Promise<GatesHash> {
    const defaultPayload = {
      operation: "get",
      adapter_name: this._adapter.name,
      feature_name: feature.name,
    };

    return (await this.instrumenter.instrument(
      Instrumented.InstrumentationName,
      defaultPayload,
      async (payload) => (payload.result = await this._adapter.get(feature)),
    )) as GatesHash;
  }

  async getMulti(features: readonly Feature[]): Promise<Record<string, GatesHash>> {
    const defaultPayload = {
      operation: "get_multi",
      adapter_name: this._adapter.name,
      feature_names: features.map((feature) => feature.name),
    };

    return (await this.instrumenter.instrument(
      Instrumented.InstrumentationName,
      defaultPayload,
      async (payload) => (payload.result = await this._adapter.getMulti(features)),
    )) as Record<string, GatesHash>;
  }

  async getAll(kwargs: Record<string, unknown> = {}): Promise<FeaturesHash> {
    const defaultPayload = {
      operation: "get_all",
      adapter_name: this._adapter.name,
    };

    return (await this.instrumenter.instrument(
      Instrumented.InstrumentationName,
      defaultPayload,
      async (payload) => (payload.result = await this._adapter.getAll(kwargs)),
    )) as FeaturesHash;
  }

  async enable(feature: Feature, gate: Gate, thing: AdapterThing): Promise<boolean> {
    const defaultPayload = {
      operation: "enable",
      adapter_name: this._adapter.name,
      feature_name: feature.name,
      gate_name: gate.name,
      thing_value: thing.value,
    };

    return (await this.instrumenter.instrument(
      Instrumented.InstrumentationName,
      defaultPayload,
      async (payload) => (payload.result = await this._adapter.enable(feature, gate, thing)),
    )) as boolean;
  }

  async disable(feature: Feature, gate: Gate, thing: AdapterThing): Promise<boolean> {
    const defaultPayload = {
      operation: "disable",
      adapter_name: this._adapter.name,
      feature_name: feature.name,
      gate_name: gate.name,
      thing_value: thing.value,
    };

    return (await this.instrumenter.instrument(
      Instrumented.InstrumentationName,
      defaultPayload,
      async (payload) => (payload.result = await this._adapter.disable(feature, gate, thing)),
    )) as boolean;
  }

  async syncVersion(): Promise<SyncVersion | null> {
    const defaultPayload = {
      operation: "sync_version",
      adapter_name: this._adapter.name,
    };

    return (await this.instrumenter.instrument(
      Instrumented.InstrumentationName,
      defaultPayload,
      async (payload) => (payload.result = await this._adapter.syncVersion()),
    )) as SyncVersion | null;
  }

  async setSyncVersion(version: SyncVersion | null): Promise<void> {
    const defaultPayload = {
      operation: "set_sync_version",
      adapter_name: this._adapter.name,
      version,
    };

    await this.instrumenter.instrument(
      Instrumented.InstrumentationName,
      defaultPayload,
      async (payload) => {
        await this._adapter.setSyncVersion(version);
        return (payload.result = version);
      },
    );
  }

  async import(source: AdapterSource): Promise<boolean> {
    const defaultPayload = {
      operation: "import",
      adapter_name: this._adapter.name,
    };

    return (await this.instrumenter.instrument(
      Instrumented.InstrumentationName,
      defaultPayload,
      async (payload) => (payload.result = await this._adapter.import(source)),
    )) as boolean;
  }

  async export({
    format = "json",
    version = 1,
  }: { format?: string; version?: number } = {}): Promise<Export> {
    const defaultPayload = {
      operation: "export",
      adapter_name: this._adapter.name,
      format,
      version,
    };

    return (await this.instrumenter.instrument(
      Instrumented.InstrumentationName,
      defaultPayload,
      async (payload) => (payload.result = await this._adapter.export({ format, version })),
    )) as Export;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Instrumented, null, "Flipper::Adapters::Instrumented"]]);
