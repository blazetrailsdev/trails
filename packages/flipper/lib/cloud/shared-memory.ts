import "../constants.shared-memory.generated.js";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { Process } from "@blazetrails/ruby-compat/process";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import type { Adapter, AdapterSource, FeaturesHash } from "../adapter.js";
import { Memory } from "../adapters/memory.js";
import type { SyncVersion } from "../sync-version.js";

export class SharedMemory extends Memory {
  static readonly RECOPY_INTERVAL = 1;

  /** @internal */
  private _syncing: Hash<SyncVersion | null, number>;
  /** @internal */
  private _overlaps: number;
  /** @internal */
  private _recopy: boolean;
  /** @internal */
  private _changedAt: number;
  /** @internal */
  private _syncedVersion: SyncVersion | null = null;
  /** @internal */
  private _storeCheckedAt: number | null = null;

  constructor(
    source: FeaturesHash | null = null,
    { threadsafe = true }: { threadsafe?: boolean } = {},
  ) {
    super(source, { threadsafe });
    this._syncing = new Hash(0);
    this._overlaps = 0;
    this._recopy = false;
    this._changedAt = 0;
  }

  override async import(
    source: AdapterSource,
    { recopy = false }: { recopy?: boolean; keepNewer?: undefined } = {},
  ): Promise<boolean> {
    return await super.import(source, { keepNewer: true }, (features, version) => {
      if (recopy && (!rbEqual(version, this._syncVersion) || !rbEqual(features, this._source))) {
        this._changedAt = this.now();
      }
      this._recopy = recopy && this.now() - this._changedAt < SharedMemory.RECOPY_INTERVAL;
    });
  }

  async reload(store: Adapter): Promise<void> {
    const version = await store.syncVersion();
    if (version == null) return;

    if (!rbEqual(version, await this.syncVersion()) || (await this.isRecopyDue())) {
      await this.import(store, { recopy: true });
    }
  }

  async recopy(store: Adapter): Promise<void> {
    if (await this.isRecopyDue()) await this.import(store, { recopy: true });
  }

  async isSynced(version: SyncVersion | null): Promise<boolean> {
    return version != null && (await this.synchronize(() => rbEqual(this._syncedVersion, version)));
  }

  async claimStoreCheck(polledAt: number): Promise<boolean> {
    return await this.synchronize(() => {
      if (this._storeCheckedAt != null && polledAt <= this._storeCheckedAt) return false;
      this._storeCheckedAt = polledAt;
      return true;
    });
  }

  async releaseStoreCheck(polledAt: number): Promise<void> {
    await this.synchronize(() => {
      if (this._storeCheckedAt === polledAt) this._storeCheckedAt = null;
    });
  }

  async sync(version: SyncVersion | null, block: () => unknown): Promise<void> {
    let alone = false;
    let overlaps = 0;
    let finished = false;
    try {
      [alone, overlaps] = await this.synchronize(() => {
        const otherVersion = [...this._syncing.keys()].some(
          (syncingVersion) => !rbEqual(syncingVersion, version),
        );
        if (otherVersion) this._overlaps += 1;
        this._syncing.set(version, this._syncing.get(version)! + 1);
        return [!otherVersion, this._overlaps];
      });
      await block();
      finished = true;
    } finally {
      await this.synchronize(() => {
        this._syncing.set(version, this._syncing.get(version)! - 1);
        if (this._syncing.get(version)! <= 0) this._syncing.delete(version);
        if (finished) {
          if (alone && overlaps === this._overlaps) this._syncedVersion = version;
        } else {
          this._overlaps += 1;
          this._syncedVersion = null;
        }
      });
    }
  }

  /** @internal */
  private async isRecopyDue(): Promise<boolean> {
    return await this.synchronize(
      () => this._recopy && this.now() - this._changedAt >= SharedMemory.RECOPY_INTERVAL,
    );
  }

  /** @internal */
  private now(): number {
    return Process.clockGettime(Process.CLOCK_MONOTONIC, ":float_second");
  }
}
