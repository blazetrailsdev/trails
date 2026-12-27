import {
  type Block,
  type Driver,
  RedisClient,
  type SentinelConfigOptions,
} from "@blazetrails/redis-client";
import { include, rbCallSuper, rbObjDup } from "@blazetrails/ruby-compat/include";
import { methodMissingPrototype } from "@blazetrails/ruby-compat/method-missing-proxy";
import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { LocalJumpError } from "@blazetrails/ruby-compat/local-jump-error";
import { Monitor } from "@blazetrails/ruby-compat/monitor";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { Client } from "./client.js";
import { Commands, type AllCommands, type Key } from "./commands.js";
import { CommandError, SubscriptionError } from "./errors.js";
import { PipelinedConnection } from "./pipeline.js";
import { SubscribedClient, type Subscription } from "./subscribe.js";
import { VERSION } from "./version.js";

export class Deprecated extends StandardError {}

export const Connection = {
  drivers(): Driver[] {
    return [RedisClient.defaultDriver];
  },
};

/** @noRailsEquivalent PERMANENT */
export type RedisOptions = Record<string, unknown> & {
  url?: string;
  host?: string;
  port?: number;
  path?: string;
  db?: number;
  username?: string;
  password?: string;
  timeout?: number;
  connectTimeout?: number;
  readTimeout?: number;
  writeTimeout?: number;
  id?: string;
  protocol?: number;
  reconnectAttempts?: number | number[];
  inheritSocket?: boolean;
  himportAutoPrepare?: boolean;
  driverInfo?: string | string[] | false;
  name?: string;
  ssl?: boolean;
  sslParams?: Record<string, unknown>;
  role?: string;
  sentinels?: (string | { host?: string; port?: number })[];
  sentinelUsername?: string;
  sentinelPassword?: string;
};

const SERVER_URL_OPTIONS = Object.freeze(["url", "host", "port", "path"]);

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Redis extends AllCommands {}

export class Redis {
  static readonly SERVER_URL_OPTIONS = SERVER_URL_OPTIONS;

  static silenceDeprecations: boolean | null = null;
  static raiseDeprecations: boolean | null = null;

  static deprecateBang(message: string): void {
    if (!this.silenceDeprecations) {
      if (this.raiseDeprecations) {
        throw new Deprecated(message);
      } else {
        warn(message);
      }
    }
  }

  static readonly Connection = Connection;
  static Commands: typeof Commands;

  /** @internal */
  private _monitor: Monitor;
  /** @internal */
  private _options: RedisOptions;
  /** @internal */
  private _inheritSocket: boolean | undefined;
  /** @internal */
  private _himportAutoPrepare: boolean;
  /** @internal */
  _himportFieldsets: Map<string, readonly unknown[]>;
  /** @internal */
  _subscriptionClient: SubscribedClient | null;
  /** @internal */
  _client: RedisClient;

  constructor(options: RedisOptions = {}) {
    this._monitor = new Monitor();
    this._options = { ...options };
    if (!Object.hasOwn(this._options, "reconnectAttempts")) this._options.reconnectAttempts = 1;
    if (
      process.env.REDIS_URL != null &&
      !SERVER_URL_OPTIONS.some((o) => Object.hasOwn(this._options, o))
    ) {
      this._options.url = process.env.REDIS_URL;
    }
    this._inheritSocket = this._options.inheritSocket;
    delete this._options.inheritSocket;
    this._himportAutoPrepare = this._options.himportAutoPrepare !== false;
    delete this._options.himportAutoPrepare;
    this._himportFieldsets = new Map();
    this._subscriptionClient = null;

    this._client = this.buildClient();
  }

  async withoutReconnect<T>(block: () => T | Promise<T>): Promise<T> {
    return await this.synchronize((client) => client.disableReconnection(block));
  }

  async isConnected(): Promise<boolean> {
    return (await this._client.isConnected()) || this._subscriptionClient != null;
  }

  async close(): Promise<void> {
    this._client.close();
    await this._subscriptionClient?.close();
  }

  disconnectBang(): Promise<void> {
    return this.close();
  }

  with<T>(block?: (redis: this) => T): T {
    if (typeof block !== "function") throw new LocalJumpError("no block given (yield)");
    return block(this);
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  async pipelined(
    blockOrOptions: ((pipeline: PipelinedConnection) => unknown) | { exception?: boolean } = {},
    maybeBlock?: (pipeline: PipelinedConnection) => unknown,
  ): Promise<unknown[]> {
    const { exception = true, ...rest } =
      typeof blockOrOptions === "function" ? {} : blockOrOptions;
    rbGetKwargs(rest, []);
    const block = typeof blockOrOptions === "function" ? blockOrOptions : maybeBlock;
    try {
      return await this.synchronize((client) =>
        client.pipelined({ exception }, (rawPipeline) => {
          const pipeline = new PipelinedConnection(rawPipeline, [], { client, exception });
          if (typeof block !== "function") throw new LocalJumpError("no block given (yield)");
          return block(pipeline);
        }),
      );
    } catch (error) {
      if (!(error instanceof RedisClient.Error)) throw error;
      Client.translateErrorBang(error);
    }
  }

  get id(): string {
    return this._client.id ?? this._client.serverUrl;
  }

  inspect(): string {
    return `#<Redis client v${VERSION} for ${this.id}>`;
  }

  dup(optionOverrides: RedisOptions = {}): Redis {
    return new (this.constructor as typeof Redis)({
      ...this._options,
      inheritSocket: this._inheritSocket,
      himportAutoPrepare: this._himportAutoPrepare,
      ...optionOverrides,
    });
  }

  get connection(): Record<string, unknown> {
    return {
      host: this._client.host,
      port: this._client.port,
      db: this._client.db,
      id: this.id,
      location: `${this._client.host}:${this._client.port}`,
    };
  }

  himportPrepare(fieldsetName: string, ...fields: unknown[]): Promise<string> {
    fields = fields.flat(1);
    fields = fields.map((field) => rbObjDup(field));
    return this._monitor.synchronize(async () => {
      const reply = await (rbCallSuper(
        this,
        Redis.prototype.himportPrepare,
        fieldsetName,
        fields,
      ) as Promise<string>);
      this._himportFieldsets.set(String(fieldsetName), Object.freeze(fields));
      return reply;
    }) as Promise<string>;
  }

  himportSet(key: Key, fieldsetName: string, ...values: unknown[]): Promise<string> {
    return this._monitor.synchronize(async () => {
      try {
        return await (rbCallSuper(
          this,
          Redis.prototype.himportSet,
          key,
          fieldsetName,
          ...values,
        ) as Promise<string>);
      } catch (error) {
        if (!(error instanceof CommandError)) throw error;
        const fields = this._himportFieldsets.get(String(fieldsetName));
        if (!(this._himportAutoPrepare && fields && error.message.includes("no such fieldset"))) {
          throw error;
        }

        await this.himportPrepare(fieldsetName, fields);
        return await (rbCallSuper(
          this,
          Redis.prototype.himportSet,
          key,
          fieldsetName,
          ...values,
        ) as Promise<string>);
      }
    }) as Promise<string>;
  }

  himportDiscard(fieldsetName: string): Promise<number> {
    return this._monitor.synchronize(async () => {
      const reply = await (rbCallSuper(
        this,
        Redis.prototype.himportDiscard,
        fieldsetName,
      ) as Promise<number>);
      this._himportFieldsets.delete(String(fieldsetName));
      return reply;
    }) as Promise<number>;
  }

  himportDiscardAll(): Promise<number> {
    return this._monitor.synchronize(async () => {
      const reply = await (rbCallSuper(this, Redis.prototype.himportDiscardAll) as Promise<number>);
      this._himportFieldsets.clear();
      return reply;
    }) as Promise<number>;
  }

  /** @internal */
  private buildClient(): RedisClient {
    const client = this.initializeClient(this._options);
    if (this._inheritSocket) (client as Client).inheritSocketBang();
    return client;
  }

  /** @internal */
  private initializeClient(options: RedisOptions): RedisClient {
    if (Object.hasOwn(options, "cluster")) {
      throw new RuntimeError("Redis Cluster support was moved to the `redis-clustering` gem.");
    }

    if (Object.hasOwn(options, "sentinels")) {
      return Client.sentinel(options as SentinelConfigOptions).newClient();
    } else {
      return Client.config(options).newClient();
    }
  }

  /** @internal */
  synchronize<T>(block: (client: RedisClient) => T | Promise<T>): Promise<T> {
    return Promise.resolve(
      this._monitor.synchronize(() => this.withProtocolFallback(() => block(this._client))),
    );
  }

  /** @internal */
  async sendCommand<T = unknown>(command: unknown[], block?: Block | null): Promise<T> {
    try {
      return await this.synchronize((client) => client.callV(command, block));
    } catch (error) {
      if (!(error instanceof RedisClient.Error)) throw error;
      Client.translateErrorBang(error);
    }
  }

  /** @internal */
  async sendBlockingCommand<T = unknown>(
    command: unknown[],
    timeout: number | null,
    block?: Block | null,
  ): Promise<T> {
    try {
      return await this.synchronize((client) => client.blockingCallV(timeout, command, block));
    } catch (error) {
      if (!(error instanceof RedisClient.Error)) throw error;
      Client.translateErrorBang(error);
    }
  }

  /** @internal */
  private async withProtocolFallback<T>(block: () => T | Promise<T>): Promise<T> {
    for (;;) {
      try {
        return await block();
      } catch (error) {
        if (
          error instanceof RedisClient.Error &&
          Number(this._options.protocol ?? 3) === 3 &&
          Client.isResp3Unsupported(error)
        ) {
          this._options = { ...this._options, protocol: 2 };
          this._client.close();
          this._client = this.buildClient();
          warn(
            "Redis: the server does not support RESP3 (the HELLO 3 handshake failed); falling back " +
              "to RESP2. Pass `protocol: 2` to select RESP2 explicitly and silence this warning.",
          );
          continue;
        }

        throw error;
      }
    }
  }

  /** @internal */
  async _subscription(
    method:
      | "subscribe"
      | "subscribeWithTimeout"
      | "psubscribe"
      | "psubscribeWithTimeout"
      | "ssubscribe"
      | "ssubscribeWithTimeout"
      | "unsubscribe"
      | "punsubscribe"
      | "sunsubscribe",
    timeout: number,
    channels: unknown[],
    block: ((on: Subscription) => unknown) | null,
  ): Promise<unknown> {
    if (block) {
      if (this._subscriptionClient) {
        throw new SubscriptionError("This client is already subscribed");
      }

      try {
        this._subscriptionClient = new SubscribedClient(
          await this.synchronize((client) => client.pubsub()),
        );
        const subscriptionClient = this._subscriptionClient as unknown as Record<
          typeof method,
          (...args: unknown[]) => Promise<unknown>
        >;
        if (timeout > 0) {
          return await subscriptionClient[method](timeout, ...channels, block);
        } else {
          return await subscriptionClient[method](...channels, block);
        }
      } finally {
        await this._subscriptionClient?.close();
        this._subscriptionClient = null;
      }
    } else {
      const client = this._subscriptionClient;
      if (!client) {
        throw new SubscriptionError("This client is not subscribed");
      }

      return await client.callV([method, ...channels]);
    }
  }
}

include(Redis, Commands);
methodMissingPrototype(Redis, { delegate: () => null });
Redis.Commands = Commands;
