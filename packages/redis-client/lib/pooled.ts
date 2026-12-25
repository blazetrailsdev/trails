import type { CommandArgs } from "./command-builder.js";
import { ConnectionPool } from "@blazetrails/connection-pool";
import { toEnum, type Enumerator } from "@blazetrails/ruby-compat/enumerator";
import { include } from "@blazetrails/ruby-compat/include";
import { Mutex } from "@blazetrails/ruby-compat/mutex";
import type { CommandGenerator } from "./command-builder.js";
import {
  type Block,
  CheckoutTimeoutError,
  type ClientConfig,
  type ClientOptions,
  Common,
  type CommonAttributes,
  DeadlineExceededError,
  type Multi,
  type Pipeline,
  type PubSub,
  RedisClient,
  type Timeout,
  type WithOptions,
} from "./redis-client.js";

/** @noRailsEquivalent PERMANENT */
export interface PooledOptions extends ClientOptions {
  size?: number;
  timeout?: number;
  [option: string]: unknown;
}

export class Pooled {
  static readonly EMPTY_HASH: WithOptions = Object.freeze({});
  static readonly POOL_DEFAULT_TIMEOUT = 5;

  /** @internal */
  _config: ClientConfig;
  /** @internal */
  _id: string | null;
  /** @internal */
  _nodes: readonly this[];
  /** @internal */
  _connectTimeout: Timeout;
  /** @internal */
  _readTimeout: Timeout;
  /** @internal */
  _writeTimeout: Timeout;
  /** @internal */
  protected _deadline: number | null;
  /** @internal */
  protected _commandBuilder: CommandGenerator;
  /** @internal */
  protected _pid: number;
  /** @internal */
  private _poolKwargs: { timeout?: number };
  /** @internal */
  private _pool: ConnectionPool<RedisClient> | null;
  /** @internal */
  private _mutex: Mutex;

  /** @inlinedFrom RedisClient::Common#initialize redis-client/v0.32.0/lib/redis_client.rb:67-83 */
  constructor(
    config: ClientConfig,
    {
      id = config.id,
      connectTimeout = config.connectTimeout,
      readTimeout = config.readTimeout,
      writeTimeout = config.writeTimeout,
      ...kwargs
    }: PooledOptions = {},
  ) {
    this._config = config;
    this._id = id != null ? String(id) : null;
    this._connectTimeout = connectTimeout;
    this._readTimeout = readTimeout;
    this._writeTimeout = writeTimeout;
    this._deadline = null;
    this._commandBuilder = config.commandBuilder;
    this._pid = RedisClient.PIDCache.pid;
    this._nodes = Object.freeze([this]);
    this._poolKwargs = kwargs;
    this._pool = this.newPool();
    this._mutex = new Mutex();
  }

  async with<T>(
    options: WithOptions | ((client: RedisClient) => T | Promise<T>) | null,
    block?: (client: RedisClient) => T | Promise<T>,
  ): Promise<T> {
    if (typeof options === "function") {
      block = options;
      options = null;
    }
    options ??= Pooled.EMPTY_HASH;
    let deadline: number | null = null;
    let checkoutCapped = false;
    const { deadline: seconds } = options;
    try {
      if (seconds != null) {
        deadline = RedisClient.now() + seconds;
        const checkoutTimeout =
          options.timeout ??
          (Object.hasOwn(this._poolKwargs, "timeout")
            ? this._poolKwargs.timeout!
            : Pooled.POOL_DEFAULT_TIMEOUT);
        options = { ...options };
        delete options.deadline;
        if (seconds < checkoutTimeout) {
          checkoutCapped = true;
          options.timeout = seconds;
        }
      }

      return await this.pool.with({ ...options }, async (client) => {
        client.connectTimeout = this.connectTimeout;
        client.readTimeout = this.readTimeout;
        client.writeTimeout = this.writeTimeout;
        if (deadline !== null) {
          return await client.with({ deadline: deadline - RedisClient.now() }, () =>
            block!(client),
          );
        } else {
          return await block!(client);
        }
      });
    } catch (error) {
      if (!(error instanceof ConnectionPool.TimeoutError)) throw error;
      if (checkoutCapped) {
        const deadlineError = DeadlineExceededError.withConfig("Deadline exceeded", this.config);
        deadlineError.cause = error;
        throw deadlineError;
      }

      throw new CheckoutTimeoutError(`Couldn't checkout a connection in time: ${error.message}`, {
        cause: error,
      });
    }
  }

  async close(): Promise<null> {
    if (this._pool) {
      await this._mutex.synchronize(async () => {
        const pool = this._pool;
        this._pool = null;
        await pool?.shutdown((client) => client.close());
      });
    }
    return null;
  }

  get size(): number {
    return this.pool.size;
  }

  /** @noRailsEquivalent PERMANENT */
  pipelined(
    kwargs: { exception?: boolean } | ((pipeline: Pipeline) => unknown),
    block?: (pipeline: Pipeline) => unknown,
  ): Promise<unknown[]> {
    return this.with((r) => r.pipelined(kwargs, block));
  }

  /** @noRailsEquivalent PERMANENT */
  multi(
    kwargs: { watch?: unknown[] | null } | ((transaction: Multi) => unknown),
    block?: (transaction: Multi) => unknown,
  ): Promise<unknown[] | null> {
    return this.with((r) => r.multi(kwargs, block));
  }

  /** @noRailsEquivalent PERMANENT */
  pubsub(): Promise<PubSub> {
    return this.with((r) => r.pubsub());
  }

  /** @noRailsEquivalent PERMANENT */
  call<T = unknown>(...args: unknown[]): Promise<T> {
    return this.with((r) => r.call(...args));
  }

  /** @noRailsEquivalent PERMANENT */
  callV<T = unknown>(command: CommandArgs, block: Block | null = null): Promise<T> {
    return this.with((r) => r.callV(command, block));
  }

  /** @noRailsEquivalent PERMANENT */
  callOnce<T = unknown>(...args: unknown[]): Promise<T> {
    return this.with((r) => r.callOnce(...args));
  }

  /** @noRailsEquivalent PERMANENT */
  callOnceV<T = unknown>(command: CommandArgs, block: Block | null = null): Promise<T> {
    return this.with((r) => r.callOnceV(command, block));
  }

  /** @noRailsEquivalent PERMANENT */
  blockingCall<T = unknown>(timeout: Timeout, ...args: unknown[]): Promise<T> {
    return this.with((r) => r.blockingCall(timeout, ...args));
  }

  /** @noRailsEquivalent PERMANENT */
  blockingCallV<T = unknown>(
    timeout: Timeout,
    command: CommandArgs,
    block: Block | null = null,
  ): Promise<T> {
    return this.with((r) => r.blockingCallV(timeout, command, block));
  }

  /** @noRailsEquivalent PERMANENT */
  scan(...args: [...args: unknown[], block: Block<string>]): Promise<null>;
  scan(...args: unknown[]): Enumerator<string, Promise<null>>;
  scan(...args: unknown[]): Promise<null> | Enumerator<string, Promise<null>> {
    if (typeof args.at(-1) !== "function") {
      return toEnum<string>(this, "scan", ...args) as Enumerator<string, Promise<null>>;
    }

    return this.with((r) => r.scan(...(args as [Block<string>])));
  }

  /** @noRailsEquivalent PERMANENT */
  sscan(key: unknown, ...args: [...args: unknown[], block: Block<string>]): Promise<null>;
  sscan(key: unknown, ...args: unknown[]): Enumerator<string, Promise<null>>;
  sscan(key: unknown, ...args: unknown[]): Promise<null> | Enumerator<string, Promise<null>> {
    if (typeof args.at(-1) !== "function") {
      return toEnum<string>(this, "sscan", key, ...args) as Enumerator<string, Promise<null>>;
    }

    return this.with((r) => r.sscan(key, ...(args as [Block<string>])));
  }

  /** @noRailsEquivalent PERMANENT */
  hscan(
    key: unknown,
    ...args: [...args: unknown[], block: (field: string, value: string) => unknown]
  ): Promise<null>;
  hscan(key: unknown, ...args: unknown[]): Enumerator<[string, string], Promise<null>>;
  hscan(
    key: unknown,
    ...args: unknown[]
  ): Promise<null> | Enumerator<[string, string], Promise<null>> {
    if (typeof args.at(-1) !== "function") {
      return toEnum<[string, string]>(this, "hscan", key, ...args) as Enumerator<
        [string, string],
        Promise<null>
      >;
    }

    return this.with((r) => r.hscan(key, ...(args as [Block])));
  }

  /** @noRailsEquivalent PERMANENT */
  zscan(
    key: unknown,
    ...args: [...args: unknown[], block: (member: string, score: string) => unknown]
  ): Promise<null>;
  zscan(key: unknown, ...args: unknown[]): Enumerator<[string, string], Promise<null>>;
  zscan(
    key: unknown,
    ...args: unknown[]
  ): Promise<null> | Enumerator<[string, string], Promise<null>> {
    if (typeof args.at(-1) !== "function") {
      return toEnum<[string, string]>(this, "zscan", key, ...args) as Enumerator<
        [string, string],
        Promise<null>
      >;
    }

    return this.with((r) => r.zscan(key, ...(args as [Block])));
  }

  /** @internal */
  private get pool(): ConnectionPool<RedisClient> {
    return (this._pool ??= this.newPool());
  }

  /** @internal */
  private newPool(): ConnectionPool<RedisClient> {
    return new ConnectionPool<RedisClient>(this._poolKwargs, () => this.config.newClient());
  }
}

export interface Pooled extends CommonAttributes {
  timeout: Timeout;
  nodeFor(key: unknown): this;
  nodesFor(...keys: unknown[]): Map<this, unknown[]>;
}

include(Pooled, Common);

RedisClient.Pooled = Pooled;
