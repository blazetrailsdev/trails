import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { kernelFloat } from "@blazetrails/ruby-compat/kernel-float";
import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { constSet } from "@blazetrails/ruby-compat/include";
import { rbObjId, rbProcCall, TopLevel } from "@blazetrails/ruby-compat/object";
import { Exception } from "@blazetrails/ruby-compat/exception";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import {
  getAsyncContext,
  type AsyncContext,
  type AsyncContextAdapter,
} from "@blazetrails/ruby-compat/async-context-adapter";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { Timeout } from "@blazetrails/ruby-compat/timeout";
import type { TimedStack } from "./timed-stack.js";
import type { Wrapper } from "./wrapper.js";

type Kwargs = Record<string, unknown>;
type Block<C, T> = (conn: C) => T | Promise<T>;
type Locals = Pick<Map<string, unknown>, "get" | "set">;

interface _Fork {
  thread: Thread;
  pool: object;
  state: Map<string, unknown>;
  parent: _Fork | null;
}

let _adapter: AsyncContextAdapter | null = null;
let _forks: AsyncContext<_Fork> | null = null;

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _forkContext(): AsyncContext<_Fork> {
  const adapter = getAsyncContext();
  if (!_forks || _adapter !== adapter) {
    _adapter = adapter;
    _forks = adapter.create<_Fork>();
  }
  return _forks;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _current(pool: object): Locals {
  const thread = Thread.current();
  for (let fork = _forkContext().getStore() ?? null; fork; fork = fork.parent) {
    if (fork.thread === thread && fork.pool === pool) return fork.state;
  }
  return thread as unknown as Locals;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _fork<R>(pool: object, key: string, block: () => R): R {
  if (_current(pool).get(key) != null) return block();
  const fork = {
    thread: Thread.current(),
    pool,
    state: new Map<string, unknown>(),
    parent: _forkContext().getStore() ?? null,
  };
  return _forkContext().run(fork, block);
}

export class ConnectionPool<C = unknown> {
  static readonly Error = class Error extends RuntimeError {};

  static readonly PoolShuttingDownError = class PoolShuttingDownError
    extends ConnectionPool.Error {};

  static readonly TimeoutError = class TimeoutError extends Timeout.Error {};

  static readonly DEFER_INTERRUPTS = Object.freeze({ Exception: "never" });

  static readonly IMMEDIATE_INTERRUPTS = Object.freeze({ Exception: "immediate" });

  static TimedStack: typeof TimedStack;
  static Wrapper: typeof Wrapper;

  static wrap<C>(kwargs: Kwargs | (() => C), block?: () => C): Wrapper<C> {
    return new ConnectionPool.Wrapper(kwargs, block);
  }

  declare then: ConnectionPool<C>["with"];

  readonly size: number;

  private _timeout: number;

  private _available: TimedStack<C>;

  private _key: string;

  private _keyCount: string;

  private _keyKwargs: string;

  private _discardKey: string;

  constructor(
    kwargs:
      | { timeout?: unknown; size?: unknown; autoReloadAfterFork?: unknown; name?: unknown }
      | (() => C) = {},
    block?: () => C,
  ) {
    if (typeof kwargs === "function") {
      block = kwargs;
      kwargs = {};
    }
    const { timeout = 5, size = 5, autoReloadAfterFork = true } = kwargs;
    if (!block) throw new ArgumentError("Connection pool requires a block");

    this.size = kernelInteger(size) as number;
    if (this.size < 0) throw new ArgumentError("Connection pool size cannot be negative");

    this._timeout = kernelFloat(timeout);
    this._available = new ConnectionPool.TimedStack({ size: this.size }, block);
    this._key = `pool-${rbObjId(this._available)}`;
    this._keyCount = `pool-${rbObjId(this._available)}-count`;
    this._keyKwargs = `pool-${rbObjId(this._available)}-kwargs`;
    this._discardKey = `pool-${rbObjId(this._available)}-discard`;
    if (autoReloadAfterFork != null && autoReloadAfterFork !== false && ConnectionPool.INSTANCES)
      ConnectionPool.INSTANCES.set(this as ConnectionPool, this as ConnectionPool);
  }

  async with<T>(kwargs: Kwargs | Block<C, T> = {}, block?: Block<C, T>): Promise<T> {
    if (typeof kwargs === "function") {
      /** @inventedArm if — PERMANENT */
      if (typeof block === "function") {
        return (await this.with(kwargs).then(
          undefined,
          block as (reason: unknown) => unknown,
        )) as T;
      }
      block = kwargs;
      kwargs = {};
    }
    /** @inventedArm fork — PERMANENT */
    return await _fork(this, this._key, () => this._withBody(kwargs as Kwargs, block!));
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  private async _withBody<T>(kwargs: Kwargs, block: Block<C, T>): Promise<T> {
    return await Thread.handleInterrupt(ConnectionPool.DEFER_INTERRUPTS, async () => {
      const conn = await this.checkout(kwargs);
      try {
        return await Thread.handleInterrupt(ConnectionPool.IMMEDIATE_INTERRUPTS, () => block(conn));
      } finally {
        await this.checkin();
      }
    });
  }

  discardCurrentConnection(block?: (conn: C) => unknown): unknown {
    return _current(this).set(this._discardKey, block ?? ((conn: C) => conn));
  }

  async checkout({ timeout = this._timeout, ...kwargs }: Kwargs = {}): Promise<C> {
    const thread = _current(this);
    if (thread.get(this._key) != null) {
      thread.set(this._keyCount, (thread.get(this._keyCount) as number) + 1);
      return thread.get(this._key) as C;
    } else {
      const conn = await this._available.pop({ timeout: timeout as number, ...kwargs });
      thread.set(this._key, conn);
      thread.set(this._keyCount, 1);
      thread.set(this._keyKwargs, kwargs);
      return conn as C;
    }
  }

  async checkin({ force = false }: { force?: boolean } = {}): Promise<null> {
    const thread = _current(this);
    if (thread.get(this._key) != null) {
      if (thread.get(this._keyCount) === 1 || force) {
        try {
          if (thread.get(this._discardKey) != null) {
            try {
              await this._available.decrementCreated();
              await rbProcCall(thread.get(this._discardKey), thread.get(this._key));
            } catch (error) {
              if (error instanceof Exception && !(error instanceof StandardError)) throw error;
            } finally {
              thread.set(this._discardKey, null);
            }
          } else {
            await this._available.push(
              thread.get(this._key) as C,
              (thread.get(this._keyKwargs) ?? {}) as Kwargs,
            );
          }
        } finally {
          thread.set(this._key, null);
          thread.set(this._keyCount, null);
          thread.set(this._keyKwargs, null);
        }
      } else {
        thread.set(this._keyCount, (thread.get(this._keyCount) as number) - 1);
      }
    } else if (!force) {
      throw new ConnectionPool.Error("no connections are checked out");
    }

    return null;
  }

  async shutdown(block?: (conn: C) => unknown): Promise<void> {
    await this._available.shutdown({}, block);
  }

  async reload(block?: (conn: C) => unknown): Promise<void> {
    await this._available.shutdown({ reload: true }, block);
  }

  async reap(
    kwargs: { idleSeconds?: unknown } | ((conn: C) => unknown) = {},
    block?: (conn: C) => unknown,
  ): Promise<void> {
    if (typeof kwargs === "function") {
      block = kwargs;
      kwargs = {};
    }
    const { idleSeconds = 60 } = kwargs;
    await this._available.reap({ idleSeconds }, block);
  }

  available(): number {
    return this._available.length();
  }

  idle(): number {
    return this._available.idle();
  }
}

ConnectionPool.prototype.then = ConnectionPool.prototype.with;

constSet(TopLevel, "ConnectionPool", ConnectionPool);

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    ConnectionPool?: typeof ConnectionPool;
  }
}
