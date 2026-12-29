import { methodMissingPrototype } from "@blazetrails/ruby-compat/method-missing-proxy";
import { rbFSend, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { ConnectionPool } from "./connection-pool.js";

type Kwargs = Record<string, unknown>;

export class Wrapper<C = unknown> {
  static readonly METHODS = ["with", "poolShutdown", "poolSize", "poolAvailable", "wrappedPool"];

  /** @internal */
  _pool: ConnectionPool<C>;

  constructor(options: Kwargs | (() => C) = {}, block?: () => C) {
    if (typeof options === "function") {
      block = options;
      options = {};
    }
    this._pool = Object.hasOwn(options, "pool")
      ? (options.pool as ConnectionPool<C>)
      : new ConnectionPool(options, block!);
  }

  wrappedPool(): ConnectionPool<C> {
    return this._pool;
  }

  with<T>(
    kwargs: Kwargs | ((conn: C) => T | Promise<T>) = {},
    block?: (conn: C) => T | Promise<T>,
  ): Promise<T> {
    if (typeof kwargs === "function") {
      block = kwargs;
      kwargs = {};
    }
    return this._pool.with(kwargs, block);
  }

  poolShutdown(block?: (conn: C) => unknown): Promise<void> {
    return this._pool.shutdown(block);
  }

  poolSize(): number {
    return this._pool.size;
  }

  poolAvailable(): number {
    return this._pool.available();
  }

  isRespondTo(id: string, ..._args: unknown[]): boolean | Promise<boolean> {
    return Wrapper.METHODS.includes(id) || this.with((c) => rbObjRespondTo(c, id));
  }

  respondToMissing(id: string, ..._args: unknown[]): Promise<boolean> {
    return this.with((c) => rbObjRespondTo(c, id));
  }

  methodMissing(
    name: string,
    ...args: unknown[] | [...unknown[], () => unknown]
  ): Promise<unknown> {
    return this.with((connection) => rbFSend(connection, name, ...args));
  }
}

methodMissingPrototype(Wrapper, {
  delegate: () => null,
});

ConnectionPool.Wrapper = Wrapper;
