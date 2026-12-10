import { TopLevel } from "@blazetrails/ruby-compat/object";
import { include, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { Monitor } from "@blazetrails/ruby-compat/monitor";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { type Block, Client, RedisClientError } from "./client.js";
import { Commands, type AllCommands, type Key } from "./commands.js";
import { CommandError, SubscriptionError } from "./errors.js";
import { PipelinedConnection } from "./pipeline.js";
import { SubscribedClient, type Subscription } from "./subscribe.js";
import { VERSION } from "./version.js";

export class Deprecated extends StandardError {}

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
  name?: string;
  sentinels?: { host?: string; port?: number }[];
};

const SERVER_URL_OPTIONS = Object.freeze(["url", "host", "port", "path"]);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging, @typescript-eslint/no-empty-object-type
export interface Redis extends AllCommands {}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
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

  /** @internal */
  private _monitor: Monitor;
  /** @internal */
  private _options: RedisOptions;
  /** @internal */
  private _inheritSocket: boolean | undefined;
  /** @internal */
  private _himportAutoPrepare: boolean;
  /** @internal */
  private _himportFieldsets: Record<string, readonly unknown[]>;
  /** @internal */
  _subscriptionClient: SubscribedClient | null;
  /** @internal */
  _client: Client;

  constructor(options: RedisOptions = {}) {
    this._monitor = new Monitor();
    this._options = { ...options };
    if (!Object.hasOwn(this._options, "reconnectAttempts")) this._options.reconnectAttempts = 1;
    if (process.env.REDIS_URL && !SERVER_URL_OPTIONS.some((o) => Object.hasOwn(this._options, o))) {
      this._options.url = process.env.REDIS_URL;
    }
    this._inheritSocket = this._options.inheritSocket;
    delete this._options.inheritSocket;
    this._himportAutoPrepare = this._options.himportAutoPrepare !== false;
    delete this._options.himportAutoPrepare;
    this._himportFieldsets = {};
    this._subscriptionClient = null;

    this._client = this.buildClient();
  }

  async withoutReconnect<T>(block: () => T | Promise<T>): Promise<T> {
    return await this.synchronize((client) => client.disableReconnection(block));
  }

  isConnected(): boolean {
    return this._client.isConnected() || this._subscriptionClient != null;
  }

  close(): void {
    this._client.close();
    this._subscriptionClient?.close();
  }

  disconnectBang(): void {
    this.close();
  }

  with<T>(block: (redis: this) => T): T {
    return block(this);
  }

  async pipelined(
    blockOrOptions: ((pipeline: PipelinedConnection) => unknown) | { exception?: boolean },
    maybeBlock?: (pipeline: PipelinedConnection) => unknown,
  ): Promise<unknown[]> {
    const { exception = true } = typeof blockOrOptions === "function" ? {} : blockOrOptions;
    const block = (typeof blockOrOptions === "function" ? blockOrOptions : maybeBlock)!;
    try {
      return (await this.synchronize((client) =>
        client.pipelined({ exception }, (rawPipeline) =>
          block(new PipelinedConnection(rawPipeline, [], { client, exception })),
        ),
      )) as unknown[];
    } catch (error) {
      if (!(error instanceof RedisClientError)) throw error;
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

  /** @missingRailsCall send_command — PERMANENT */
  himportPrepare(fieldsetName: string, ...fields: unknown[]): Promise<string> {
    fields = fields.flat(1);
    fields = fields.map((field) => Object.freeze(field));
    return this._monitor.synchronize(async () => {
      const reply = await (rbCallSuper(
        this,
        Redis.prototype.himportPrepare,
        fieldsetName,
        fields,
      ) as Promise<string>);
      this._himportFieldsets[String(fieldsetName)] = Object.freeze(fields);
      return reply;
    }) as Promise<string>;
  }

  /** @missingRailsCall send_command — PERMANENT */
  himportSet(key: Key, fieldsetName: string, ...values: unknown[]): Promise<number> {
    return this._monitor.synchronize(async () => {
      try {
        return await (rbCallSuper(
          this,
          Redis.prototype.himportSet,
          key,
          fieldsetName,
          ...values,
        ) as Promise<number>);
      } catch (error) {
        if (!(error instanceof CommandError)) throw error;
        const fields = this._himportFieldsets[String(fieldsetName)];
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
        ) as Promise<number>);
      }
    }) as Promise<number>;
  }

  /** @missingRailsCall send_command — PERMANENT */
  himportDiscard(fieldsetName: string): Promise<number> {
    return this._monitor.synchronize(async () => {
      const reply = await (rbCallSuper(
        this,
        Redis.prototype.himportDiscard,
        fieldsetName,
      ) as Promise<number>);
      delete this._himportFieldsets[String(fieldsetName)];
      return reply;
    }) as Promise<number>;
  }

  /** @missingRailsCall send_command — PERMANENT */
  himportDiscardAll(): Promise<number> {
    return this._monitor.synchronize(async () => {
      const reply = await (rbCallSuper(this, Redis.prototype.himportDiscardAll) as Promise<number>);
      this._himportFieldsets = {};
      return reply;
    }) as Promise<number>;
  }

  /** @internal */
  private buildClient(): Client {
    const client = this.initializeClient(this._options);
    if (this._inheritSocket) client.inheritSocketBang();
    return client;
  }

  /** @internal */
  private initializeClient(options: RedisOptions): Client {
    if (Object.hasOwn(options, "cluster")) {
      throw new RuntimeError("Redis Cluster support was moved to the `redis-clustering` gem.");
    }

    if (Object.hasOwn(options, "sentinels")) {
      return Client.sentinel(options).newClient();
    } else {
      return Client.config(options).newClient();
    }
  }

  /** @internal */
  synchronize<T>(block: (client: Client) => T | Promise<T>): Promise<T> {
    return Promise.resolve(
      this._monitor.synchronize(() => this.withProtocolFallback(() => block(this._client))),
    );
  }

  /** @internal */
  async sendCommand<T = unknown>(command: unknown[], block?: Block): Promise<T> {
    try {
      return (await this.synchronize((client) => client.callV(command, block))) as T;
    } catch (error) {
      if (!(error instanceof RedisClientError)) throw error;
      Client.translateErrorBang(error);
    }
  }

  /** @internal */
  async sendBlockingCommand<T = unknown>(
    command: unknown[],
    timeout: number | null,
    block?: Block,
  ): Promise<T> {
    try {
      return (await this.synchronize((client) =>
        client.blockingCallV(timeout, command, block),
      )) as T;
    } catch (error) {
      if (!(error instanceof RedisClientError)) throw error;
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
          error instanceof RedisClientError &&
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
    method: string,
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
          string,
          (...args: unknown[]) => Promise<unknown>
        >;
        const name = method.replace(/_(\w)/g, (_, c: string) => c.toUpperCase());
        if (timeout > 0) {
          return await subscriptionClient[name](timeout, ...channels, block);
        } else {
          return await subscriptionClient[name](...channels, block);
        }
      } catch (error) {
        if (error instanceof RedisClientError) Client.translateErrorBang(error);
        throw error;
      } finally {
        this._subscriptionClient?.close();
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
import "./constants.generated.js";

TopLevel.Redis = Redis;

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    Redis?: typeof Redis;
  }
}
