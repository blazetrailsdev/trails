import "../constants.poll.generated.js";
import { Exception } from "@blazetrails/ruby-compat/exception";
import { include } from "@blazetrails/ruby-compat/include";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { Thread } from "@blazetrails/ruby-compat/thread";
import {
  Adapter,
  type AdapterClassMethods,
  type AdapterFeature,
  type AdapterGate,
  type AdapterThing,
  type FeaturesHash,
  type GatesHash,
} from "../adapter.js";
import { Poller } from "../poller.js";
import { Memory } from "./memory.js";
import type { SynchronizerCallable } from "./sync/interval-synchronizer.js";
import { Synchronizer } from "./sync/synchronizer.js";

type PollerLike = Pick<Poller, "start" | "sync"> & {
  readonly adapter: Adapter;
  readonly lastSyncedAt: { readonly value: number };
  syncedAt?(): number;
};

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `include`; the class/interface merge surfaces the mixin. */
export interface Poll extends Adapter {}

export class Poll {
  declare static defaultConfig: AdapterClassMethods["defaultConfig"];

  static {
    include(this, Adapter);
  }

  static readonly Poller: typeof Poller = Poller;

  readonly adapter: Adapter;
  readonly poller: PollerLike;

  /** @internal */
  private _synchronizer: SynchronizerCallable;
  /** @internal */
  private _lastSyncedAt: number;
  /** @internal */
  private _pollerHasSyncedAt: boolean;
  /** @internal */
  private _startInitialSync: () => Thread<Promise<void>>;
  /** @internal */
  private _initialSync: Thread<Promise<void>>;
  /** @internal */
  private _initiallySynced: boolean;

  /**
   * @inventedArm if — PERMANENT
   * @inventedArm throw — PERMANENT
   */
  constructor(
    poller: PollerLike,
    adapter: Adapter,
    options: { synchronizer?: SynchronizerCallable; after?: Thread<Promise<void>> } = {},
  ) {
    this.adapter = adapter;
    this.poller = poller;
    this._synchronizer = Object.hasOwn(options, "synchronizer")
      ? options.synchronizer!
      : async () => await new Synchronizer(this.adapter, await this.pollerSnapshot()).call();
    this._lastSyncedAt = 0;
    this._pollerHasSyncedAt = rbObjRespondTo(poller, "syncedAt");
    this._initiallySynced = false;
    this._startInitialSync = () => {
      const thread = new Thread(async () => {
        await options.after?.join();
        if ((await adapter.features()).size === 0) {
          try {
            await this.poller.sync();
          } catch (error) {
            if (error instanceof Exception && !(error instanceof StandardError)) throw error;
          }
        }

        await this.poller.start();
        this._initiallySynced = true;
      });
      thread.reportOnException = false;
      return thread;
    };
    this._initialSync = this._startInitialSync();
  }

  async features(): Promise<Set<string>> {
    return await (await this.syncedAdapter()).features();
  }

  async get(feature: AdapterFeature): Promise<GatesHash> {
    return await (await this.syncedAdapter()).get(feature);
  }

  async getMulti(features: readonly AdapterFeature[]): Promise<Record<string, GatesHash>> {
    return await (await this.syncedAdapter()).getMulti(features);
  }

  async getAll(kwargs: Record<string, unknown> = {}): Promise<FeaturesHash> {
    return await (await this.syncedAdapter()).getAll(kwargs);
  }

  async add(feature: AdapterFeature): Promise<boolean> {
    return await (await this.syncedAdapter()).add(feature);
  }

  async remove(feature: AdapterFeature): Promise<boolean> {
    return await (await this.syncedAdapter()).remove(feature);
  }

  async clear(feature: AdapterFeature): Promise<boolean> {
    return await (await this.syncedAdapter()).clear(feature);
  }

  async enable(feature: AdapterFeature, gate: AdapterGate, thing: AdapterThing): Promise<boolean> {
    return await (await this.syncedAdapter()).enable(feature, gate, thing);
  }

  async disable(feature: AdapterFeature, gate: AdapterGate, thing: AdapterThing): Promise<boolean> {
    return await (await this.syncedAdapter()).disable(feature, gate, thing);
  }

  /** @internal */
  private async pollerSnapshot(): Promise<Adapter> {
    const adapter = this.poller.adapter;
    return adapter instanceof Memory ? await adapter.snapshot() : adapter;
  }

  /**
   * @internal
   * @inventedArm if — PERMANENT
   * @inventedArm if — PERMANENT
   */
  private async syncedAdapter(): Promise<Adapter> {
    if (!this._initiallySynced) {
      if (!this._initialSync.isAlive()) this._initialSync = this._startInitialSync();
      await this._initialSync.join();
    }
    await this.poller.start();
    const pollerLastSyncedAt = this._pollerHasSyncedAt
      ? this.poller.syncedAt!()
      : this.poller.lastSyncedAt.value;
    if (pollerLastSyncedAt > this._lastSyncedAt) {
      await (this._synchronizer as { call(): unknown }).call();
      this._lastSyncedAt = pollerLastSyncedAt;
    }
    return this.adapter;
  }
}
