import { constSet, include, type Included } from "@blazetrails/ruby-compat/include";
import type { CommandArgs } from "./command-builder.js";
import type { Pooled } from "./pooled.js";
import {
  type Block,
  type ClientConfig,
  type Multi as ClientMulti,
  type Pipeline as ClientPipeline,
  type PubSub,
  RedisClient,
  type Timeout,
  type WithOptions,
} from "./redis-client.js";

/** @noRailsEquivalent PERMANENT */
export interface CommandsMixinHost {
  /** @internal */
  _client: Pick<
    RedisClient,
    "call" | "callV" | "callOnce" | "callOnceV" | "blockingCall" | "blockingCallV"
  >;
}

type ScanHost = Record<"scan" | "hscan" | "sscan" | "zscan", (...args: unknown[]) => unknown>;

export const CommandsMixin = {
  call(this: CommandsMixinHost, ...args: unknown[]): Promise<unknown> {
    return this._client.call(...args);
  },

  callV(this: CommandsMixinHost, command: CommandArgs, block?: Block): Promise<unknown> {
    return this._client.callV(command, block);
  },

  callOnce(this: CommandsMixinHost, ...args: unknown[]): Promise<unknown> {
    return this._client.callOnce(...args);
  },

  callOnceV(this: CommandsMixinHost, command: CommandArgs, block?: Block): Promise<unknown> {
    return this._client.callOnceV(command, block);
  },

  blockingCall(this: CommandsMixinHost, timeout: Timeout, ...args: unknown[]): Promise<unknown> {
    return this._client.blockingCall(timeout, ...args);
  },

  blockingCallV(
    this: CommandsMixinHost,
    timeout: Timeout,
    command: CommandArgs,
    block?: Block,
  ): Promise<unknown> {
    return this._client.blockingCallV(timeout, command, block);
  },
};

export class Pipeline {
  /** @internal */
  _client: ClientPipeline;

  constructor(client: ClientPipeline | ClientMulti) {
    this._client = client as ClientPipeline;
  }
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Pipeline extends Included<typeof CommandsMixin> {}

include(Pipeline, CommandsMixin);

export class Client {
  static Pipeline: new (client: ClientPipeline | ClientMulti) => Pipeline = Pipeline;

  /** @internal */
  _client: RedisClient | Pooled;
  /** @internal */
  private _pipelineClass: new (client: ClientPipeline | ClientMulti) => Pipeline;

  constructor(client: RedisClient | Pooled) {
    this._client = client;
    this._pipelineClass = (this.constructor as typeof Client).Pipeline;
  }

  with<T>(options: WithOptions | ((client: this) => T) | null, block?: (client: this) => T) {
    if (typeof options === "function") {
      block = options;
      options = null;
    }
    const klass = this.constructor as new (client: RedisClient | Pooled) => this;
    return this._client.with(options, (c: RedisClient) => block!(new klass(c)));
  }

  pipelined(
    kwargs: { exception?: boolean } | ((pipeline: Pipeline) => unknown),
    block?: (pipeline: Pipeline) => unknown,
  ): Promise<unknown[]> {
    if (typeof kwargs === "function") {
      block = kwargs;
      kwargs = {};
    }
    const { exception = true } = kwargs;
    return this._client.pipelined({ exception }, (p) => block!(new this._pipelineClass(p)));
  }

  multi(
    kwargs: { watch?: unknown[] | null } | ((transaction: Pipeline) => unknown),
    block?: (transaction: Pipeline) => unknown,
  ): Promise<unknown[] | null> {
    if (typeof kwargs === "function") {
      block = kwargs;
      kwargs = {};
    }
    return this._client.multi(kwargs, (p) => block!(new this._pipelineClass(p)));
  }

  close(): unknown {
    return this._client.close();
  }

  scan(...args: unknown[]): unknown {
    return (this._client as ScanHost).scan(...args);
  }

  hscan(key: unknown, ...args: unknown[]): unknown {
    return (this._client as ScanHost).hscan(key, ...args);
  }

  sscan(key: unknown, ...args: unknown[]): unknown {
    return (this._client as ScanHost).sscan(key, ...args);
  }

  zscan(key: unknown, ...args: unknown[]): unknown {
    return (this._client as ScanHost).zscan(key, ...args);
  }

  get id(): string | null {
    return this._client.id;
  }

  get config(): ClientConfig {
    return this._client.config;
  }

  get size(): number {
    return this._client.size;
  }

  pubsub(): Promise<PubSub> {
    return this._client.pubsub();
  }

  set timeout(value: Timeout) {
    this._client.timeout = value;
  }

  get connectTimeout(): Timeout {
    return this._client.connectTimeout;
  }

  set connectTimeout(value: Timeout) {
    this._client.connectTimeout = value;
  }

  get readTimeout(): Timeout {
    return this._client.readTimeout;
  }

  set readTimeout(value: Timeout) {
    this._client.readTimeout = value;
  }

  get writeTimeout(): Timeout {
    return this._client.writeTimeout;
  }

  set writeTimeout(value: Timeout) {
    this._client.writeTimeout = value;
  }
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Client extends Included<typeof CommandsMixin> {}

include(Client, CommandsMixin);

export const Decorator = {
  CommandsMixin,
  Pipeline,
  Client,

  create<M extends object>(
    commandsMixin: M,
  ): (new (client: RedisClient | Pooled) => Client & Included<M>) &
    Pick<typeof Client, keyof typeof Client> {
    const clientDecorator = class extends Client {};
    include(clientDecorator, commandsMixin);

    const pipelineDecorator = class extends Pipeline {};
    include(pipelineDecorator, commandsMixin);
    constSet(clientDecorator, "Pipeline", pipelineDecorator);

    return clientDecorator as never;
  },
};

RedisClient.Decorator = Decorator;
