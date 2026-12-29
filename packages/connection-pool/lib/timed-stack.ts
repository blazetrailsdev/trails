import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { ConditionVariable, Mutex } from "@blazetrails/ruby-compat/mutex";
import { rbCNumeric } from "@blazetrails/ruby-compat/numeric-class";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { Process } from "@blazetrails/ruby-compat/process";
import { ConnectionPool } from "./connection-pool.js";

type Kwargs = Record<string, unknown>;

export class TimedStack<C = unknown> {
  readonly max: number;

  protected _createBlock: () => C;

  protected _created: number;

  protected _que: Array<[C, number]>;

  protected _mutex: Mutex;

  protected _resource: ConditionVariable;

  protected _shutdownBlock: ((conn: C) => unknown) | null;

  constructor(kwargs: { size?: number } | (() => C) = {}, block?: () => C) {
    if (typeof kwargs === "function") {
      block = kwargs;
      kwargs = {};
    }
    const { size = 0 } = kwargs;
    this._createBlock = block!;
    this._created = 0;
    this._que = [];
    this.max = size;
    this._mutex = new Mutex();
    this._resource = new ConditionVariable();
    this._shutdownBlock = null;
  }

  async push(obj: C, kwargs: Kwargs = {}): Promise<this> {
    await this._mutex.synchronize(
      async () => {
        if (this._shutdownBlock) {
          if (this._created !== 0) this._created -= 1;
          await rbProcCall(this._shutdownBlock, obj);
        } else {
          this.storeConnection(obj, kwargs);
        }

        this._resource.broadcast();
      },
      () => !this._shutdownBlock,
    );
    return this;
  }

  async pop({
    timeout = 0.5,
    exception = ConnectionPool.TimeoutError,
    ...kwargs
  }: {
    timeout?: number;
    exception?: (new (message: string) => Error) | false | null;
    [key: string]: unknown;
  } = {}): Promise<C | null> {
    const deadline = this.currentTime() + timeout;
    return await this._mutex.synchronize(
      async () => {
        for (;;) {
          if (this._shutdownBlock) throw new ConnectionPool.PoolShuttingDownError();
          const conn = this.tryFetchConnection(kwargs);
          if (conn != null && conn !== false) {
            return conn;
          }

          const connection = await this.tryCreate(kwargs);
          if (connection != null && connection !== false) return connection;

          const toWait = deadline - this.currentTime();
          if (toWait <= 0) {
            if (exception) {
              throw new exception(`Waited ${timeout} sec, ${this.length()}/${this.max} available`);
            } else {
              return null;
            }
          }
          await this._resource.wait(this._mutex, toWait);
        }
      },
      () => !this._shutdownBlock && this.isConnectionStored(kwargs),
    );
  }

  async shutdown(
    kwargs: { reload?: boolean } | ((conn: C) => unknown) = {},
    block?: (conn: C) => unknown,
  ): Promise<void> {
    if (typeof kwargs === "function") {
      block = kwargs;
      kwargs = {};
    }
    const { reload = false } = kwargs;
    if (!block) throw new ArgumentError("shutdown must receive a block");

    await this._mutex.synchronize(async () => {
      this._shutdownBlock = block;
      this._resource.broadcast();

      await this.shutdownConnections();
      if (reload) this._shutdownBlock = null;
    });
  }

  async reap(
    { idleSeconds }: { idleSeconds: unknown },
    block?: (conn: C) => unknown,
  ): Promise<void> {
    if (!block) throw new ArgumentError("reap must receive a block");
    if (!(rbObjIsKindOf(idleSeconds, rbCNumeric) || idleSeconds instanceof rbCNumeric)) {
      throw new ArgumentError("idle_seconds must be a number");
    }
    if (this._shutdownBlock) throw new ConnectionPool.PoolShuttingDownError();

    const count = this.idle();
    for (let i = 0; i < count; i++) {
      const conn = await this._mutex.synchronize(() => {
        if (this._shutdownBlock) throw new ConnectionPool.PoolShuttingDownError();
        return this.reserveIdleConnection(idleSeconds as number);
      });
      if (conn == null || (conn as unknown) === false) break;

      await block(conn);
    }
  }

  isEmpty(): boolean {
    return this._created - this._que.length >= this.max;
  }

  length(): number {
    return this.max - this._created + this._que.length;
  }

  idle(): number {
    return this._que.length;
  }

  async decrementCreated(): Promise<void> {
    await this._mutex.synchronize(() => {
      if (this._created !== 0) this._created -= 1;
      this._resource.broadcast();
    });
  }

  protected currentTime(): number {
    return Process.clockGettime(Process.CLOCK_MONOTONIC);
  }

  /** @internal */
  protected tryFetchConnection(kwargs: Kwargs = {}): C | null | false {
    return this.isConnectionStored(kwargs) && this.fetchConnection(kwargs);
  }

  /** @internal */
  protected isConnectionStored(_kwargs: Kwargs = {}): boolean {
    return this._que.length !== 0;
  }

  /** @internal */
  protected fetchConnection(_kwargs: Kwargs = {}): C | null {
    return this._que.pop()?.[0] ?? null;
  }

  /** @internal */
  protected async shutdownConnections(kwargs: Kwargs = {}): Promise<void> {
    let conn;
    while ((conn = this.tryFetchConnection(kwargs)) != null && conn !== false) {
      if (this._created !== 0) this._created -= 1;
      await rbProcCall(this._shutdownBlock, conn);
    }
  }

  /** @internal */
  protected reserveIdleConnection(idleSeconds: number): C | null {
    if (!this.isIdleConnections(idleSeconds)) return null;

    if (this._created !== 0) this._created -= 1;

    return this._que.shift()![0];
  }

  /** @internal */
  protected isIdleConnections(idleSeconds: number): boolean | null {
    if (!this.isConnectionStored()) return null;
    const age = this.currentTime() - this._que[0][1];
    return age > idleSeconds;
  }

  /** @internal */
  protected storeConnection(obj: C, _kwargs: Kwargs = {}): void {
    this._que.push([obj, this.currentTime()]);
  }

  /** @internal */
  protected async tryCreate(_kwargs: Kwargs = {}): Promise<C | null> {
    if (this._created !== this.max) {
      const object = (await rbProcCall(this._createBlock)) as C;
      this._created += 1;
      return object;
    }
    return null;
  }
}

ConnectionPool.TimedStack = TimedStack;
