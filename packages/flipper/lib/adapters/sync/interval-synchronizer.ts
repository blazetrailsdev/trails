import { Process } from "@blazetrails/ruby-compat/process";

export type SynchronizerCallable = (() => unknown) | { call(): unknown };

export class IntervalSynchronizer {
  static readonly DEFAULT_INTERVAL = 10;

  readonly interval: number;

  /** @internal */
  private _synchronizer: SynchronizerCallable;
  /** @internal */
  private _lastSyncAt: number;

  constructor(
    synchronizer: SynchronizerCallable,
    { interval = null }: { interval?: number | null } = {},
  ) {
    this._synchronizer = synchronizer;
    this.interval = interval ?? IntervalSynchronizer.DEFAULT_INTERVAL;
    this._lastSyncAt = -this.interval;
  }

  async call(): Promise<null> {
    if (!this.isTimeToSync()) return null;

    this._lastSyncAt = this.now();
    await (this._synchronizer as { call(): unknown }).call();

    return null;
  }

  /** @internal */
  private isTimeToSync(): boolean {
    const secondsSinceLastSync = this.now() - this._lastSyncAt;
    return secondsSinceLastSync >= this.interval;
  }

  /** @internal */
  private now(): number {
    return Process.clockGettime(Process.CLOCK_MONOTONIC, ":second");
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => IntervalSynchronizer, null, "Flipper::Adapters::Sync::IntervalSynchronizer"],
]);
