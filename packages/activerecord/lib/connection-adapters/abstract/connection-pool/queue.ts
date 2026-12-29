import type { AbstractAdapter as DatabaseAdapter } from "../../abstract-adapter.js";
import { ConnectionTimeoutError } from "../../../errors.js";
import { include, type Included } from "@blazetrails/activesupport";
import { aryDelete } from "@blazetrails/ruby-compat/array";
import { monitorWaitForCond, monSynchronize } from "@blazetrails/ruby-compat/monitor";
import { Process } from "@blazetrails/ruby-compat/process";
import { rbEnsure } from "@blazetrails/ruby-compat/ensure";

interface Waiter {
  resolve: () => void;
  timer: ReturnType<typeof setTimeout> | null;
}

interface Cond {
  wait(timeout: number): Promise<void>;
  signal(): void;
  broadcast(): void;
}

class ConditionVariable implements Cond {
  private _waiters: Waiter[] = [];
  private _lock: object | null;

  constructor(lock: object | null) {
    this._lock = lock;
  }

  wait(timeout: number): Promise<void> {
    const wait = () =>
      new Promise<void>((resolve) => {
        const waiter: Waiter = { resolve, timer: null };
        waiter.timer = setTimeout(() => this._wake(waiter), Math.max(timeout, 0) * 1000);
        this._waiters.push(waiter);
      });
    return this._lock ? monitorWaitForCond.call(this._lock, wait) : wait();
  }

  signal(): void {
    const waiter = this._waiters.shift();
    if (waiter) this._wake(waiter);
  }

  broadcast(): void {
    while (this._waiters.length > 0) {
      this._wake(this._waiters.shift()!);
    }
  }

  private _wake(waiter: Waiter): void {
    const idx = this._waiters.indexOf(waiter);
    if (idx >= 0) this._waiters.splice(idx, 1);
    if (waiter.timer != null) {
      clearTimeout(waiter.timer);
      waiter.timer = null;
    }
    waiter.resolve();
  }
}

export class BiasedConditionVariable implements Cond {
  private _realCond: Cond;
  private _otherCond: Cond;
  private _preferredThread: unknown;
  private _numWaitingOnRealCond = 0;

  constructor(lock: object | null, otherCond: Cond, preferredThread: unknown) {
    this._realCond = new ConditionVariable(lock);
    this._otherCond = otherCond;
    this._preferredThread = preferredThread;
  }

  broadcast(): void {
    this.broadcastOnBiased();
    this._otherCond.broadcast();
  }

  broadcastOnBiased(): void {
    this._numWaitingOnRealCond = 0;
    this._realCond.broadcast();
  }

  signal(): void {
    let cond: Cond;
    if (this._numWaitingOnRealCond > 0) {
      this._numWaitingOnRealCond -= 1;
      cond = this._realCond;
    } else {
      cond = this._otherCond;
    }
    cond.signal();
  }

  wait(timeout: number): Promise<void> {
    let cond: Cond;
    if (this._preferredThread != null) {
      this._numWaitingOnRealCond += 1;
      cond = this._realCond;
    } else {
      cond = this._otherCond;
    }
    return cond.wait(timeout);
  }
}

interface BiasableQueueHost {
  /** @internal */
  _lock: object | null;
  /** @internal */
  _cond: Cond;
}

export function withABiasFor<T>(this: BiasableQueueHost, thread: unknown, fn: () => T): T {
  let previousCond: Cond | null = null;
  let newCond: BiasedConditionVariable | null = null;
  synchronize(this, () => {
    previousCond = this._cond;
    this._cond = newCond = new BiasedConditionVariable(this._lock, this._cond, thread);
  });
  return rbEnsure(fn, () => {
    synchronize(this, () => {
      if (previousCond) this._cond = previousCond;
      if (newCond) newCond.broadcastOnBiased();
    });
  });
}

export const BiasableQueue = {
  BiasedConditionVariable,
  withABiasFor,
};

export class Queue {
  private _queue: DatabaseAdapter[] = [];
  protected _lock: object | null;
  protected _cond: Cond;
  private _numWaiting = 0;

  constructor(lock: object | null = null) {
    this._lock = lock;
    this._cond = new ConditionVariable(lock);
  }

  isAnyWaiting(): boolean {
    return synchronize(this, () => {
      return this._numWaiting > 0;
    });
  }

  numWaiting(): number {
    return synchronize(this, () => {
      return this._numWaiting;
    });
  }

  add(element: DatabaseAdapter): void {
    synchronize(this, () => {
      this._queue.push(element);
      this._cond.signal();
    });
  }

  addBack(element: DatabaseAdapter): void {
    synchronize(this, () => {
      this._queue.unshift(element);
      this._cond.signal();
    });
  }

  delete(element: DatabaseAdapter): DatabaseAdapter | undefined {
    return synchronize(this, () => {
      return aryDelete(this._queue, element);
    });
  }

  clear(): void {
    synchronize(this, () => {
      this._queue = [];
    });
  }

  size(): number {
    return synchronize(this, () => {
      return this._queue.length;
    });
  }

  poll(): DatabaseAdapter | undefined;
  poll(timeout: number): Promise<DatabaseAdapter> | DatabaseAdapter;
  poll(timeout?: number): Promise<DatabaseAdapter> | DatabaseAdapter | undefined {
    if (timeout == null || this._lock === null) return this.internalPoll(timeout);
    return monSynchronize.call(this._lock, () =>
      this.internalPoll(timeout),
    ) as Promise<DatabaseAdapter>;
  }

  protected internalPoll(timeout?: number): Promise<DatabaseAdapter> | DatabaseAdapter | undefined {
    const conn = this.noWaitPoll();
    if (conn) return conn;
    if (timeout != null) return this.waitPoll(timeout);
    return undefined;
  }

  /** @internal */
  isAny(): boolean {
    return this._queue.length > 0;
  }

  private canRemoveNoWait(): boolean {
    return this._queue.length > this._numWaiting;
  }

  private remove(): DatabaseAdapter | undefined {
    return this._queue.pop();
  }

  private noWaitPoll(): DatabaseAdapter | undefined {
    if (this.canRemoveNoWait()) {
      return this.remove();
    }
    return undefined;
  }

  private async waitPoll(timeout: number): Promise<DatabaseAdapter> {
    this._numWaiting += 1;

    const t0 = Process.clockGettime(Process.CLOCK_MONOTONIC);
    let elapsed = 0;
    try {
      for (;;) {
        await this._cond.wait(timeout - elapsed);

        if (this.isAny()) return this.remove()!;

        elapsed = Process.clockGettime(Process.CLOCK_MONOTONIC) - t0;
        if (elapsed >= timeout) {
          const msg =
            `could not obtain a connection from the pool within ${timeout.toFixed(3)} seconds ` +
            `(waited ${elapsed.toFixed(3)} seconds); all pooled connections were in use`;
          throw new ConnectionTimeoutError(msg);
        }
      }
    } finally {
      this._numWaiting -= 1;
    }
  }
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ConnectionLeasingQueue extends Included<typeof BiasableQueue> {}
export class ConnectionLeasingQueue extends Queue {
  /** @inventedArm if — PERMANENT */
  protected override internalPoll(
    timeout?: number,
  ): Promise<DatabaseAdapter> | DatabaseAdapter | undefined {
    const conn = super.internalPoll(timeout);
    if (conn && typeof (conn as { then?: unknown }).then === "function") {
      return (conn as Promise<DatabaseAdapter>).then((conn) => {
        conn.lease();
        return conn;
      });
    }
    if (conn) (conn as DatabaseAdapter).lease();
    return conn;
  }
}

include(ConnectionLeasingQueue, BiasableQueue);

/** @internal */
function synchronize<R>(_queue: unknown, block: () => R): R {
  return block();
}
