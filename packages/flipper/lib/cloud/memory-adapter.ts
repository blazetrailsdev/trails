import "../constants.memory-adapter.generated.js";
import { Exception } from "@blazetrails/ruby-compat/exception";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import type { Adapter } from "../adapter.js";
import { IntervalSynchronizer } from "../adapters/sync/interval-synchronizer.js";
import { Sync } from "../adapters/sync.js";
import type { SyncVersion } from "../sync-version.js";
import { SharedMemory } from "./shared-memory.js";

/** @ts-expect-error TS2417: docs/porting/override-arity.md, "Override signature on the static side". */
export class MemoryAdapter extends Sync {
  /** @noRailsEquivalent PERMANENT */
  declare static new: (
    adapter: Adapter,
    memory: SharedMemory,
    options?: { refreshInterval?: number | null },
  ) => Promise<MemoryAdapter>;

  /** @internal */
  private _reload: boolean;

  constructor(
    adapter: Adapter,
    memory: SharedMemory,
    { refreshInterval = null }: { refreshInterval?: number | null } = {},
  ) {
    const synchronizer = new IntervalSynchronizer(() => this.refresh(), {
      interval: refreshInterval ?? SharedMemory.RECOPY_INTERVAL,
    });
    super(memory, adapter, { synchronizer });
    this._reload = refreshInterval != null;
  }

  override async syncVersion(): Promise<SyncVersion | null> {
    return await this.remote.syncVersion();
  }

  override async setSyncVersion(version: SyncVersion | null): Promise<void> {
    await this.remote.setSyncVersion(version);
    await this.local.setSyncVersion(version);
  }

  /** @internal */
  private async refresh(): Promise<void> {
    try {
      const local = this.local as SharedMemory;
      if (this._reload) await local.reload(this.remote);
      else await local.recopy(this.remote);
    } catch (error) {
      if (error instanceof Exception && !(error instanceof StandardError)) throw error;
    }
  }
}
