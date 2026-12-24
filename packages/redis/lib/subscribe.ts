import { Client, RedisClientConnectionError, RedisClientError, type PubSub } from "./client.js";
import { SubscriptionError } from "./errors.js";
import { KeyError } from "@blazetrails/ruby-compat/key-error";
import { LocalJumpError } from "@blazetrails/ruby-compat/local-jump-error";

type Callback = (...args: unknown[]) => unknown;

export class SubscribedClient {
  /** @internal */
  private _client: PubSub;
  /** @internal */
  private _closed: boolean;

  constructor(client: PubSub) {
    this._client = client;
    this._closed = false;
  }

  async callV(command: unknown[]): Promise<unknown> {
    if (this._closed) throw new SubscriptionError("This client is closed");

    return this._client.callV(command);
  }

  subscribe(...channels: unknown[]): Promise<void> {
    const block = channels.pop() as (on: Subscription) => unknown;
    return this.subscription("subscribe", "unsubscribe", channels, block);
  }

  subscribeWithTimeout(timeout: number, ...channels: unknown[]): Promise<void> {
    const block = channels.pop() as (on: Subscription) => unknown;
    return this.subscription("subscribe", "unsubscribe", channels, block, timeout);
  }

  psubscribe(...channels: unknown[]): Promise<void> {
    const block = channels.pop() as (on: Subscription) => unknown;
    return this.subscription("psubscribe", "punsubscribe", channels, block);
  }

  psubscribeWithTimeout(timeout: number, ...channels: unknown[]): Promise<void> {
    const block = channels.pop() as (on: Subscription) => unknown;
    return this.subscription("psubscribe", "punsubscribe", channels, block, timeout);
  }

  ssubscribe(...channels: unknown[]): Promise<void> {
    const block = channels.pop() as (on: Subscription) => unknown;
    return this.subscription("ssubscribe", "sunsubscribe", channels, block);
  }

  ssubscribeWithTimeout(timeout: number, ...channels: unknown[]): Promise<void> {
    const block = channels.pop() as (on: Subscription) => unknown;
    return this.subscription("ssubscribe", "sunsubscribe", channels, block, timeout);
  }

  unsubscribe(...channels: unknown[]): Promise<unknown> {
    return this.callV(["unsubscribe", ...channels]);
  }

  punsubscribe(...channels: unknown[]): Promise<unknown> {
    return this.callV(["punsubscribe", ...channels]);
  }

  sunsubscribe(...channels: unknown[]): Promise<unknown> {
    return this.callV(["sunsubscribe", ...channels]);
  }

  close(): void {
    this._closed = true;
    this._client.close();
  }

  /** @internal */
  protected async subscription(
    start: string,
    stop: string,
    channels: unknown[],
    block: (on: Subscription) => unknown,
    timeout: number = 0,
  ): Promise<void> {
    const sub = new Subscription(block);

    if (start === "ssubscribe") {
      for (const c of channels) await this.callV([start, c]);
    } else {
      await this.callV([start, ...channels]);
    }

    let event: unknown[] | RedisClientError | null;
    while ((event = await this.nextEvent(timeout)) != null) {
      if (event instanceof RedisClientError && !(event instanceof RedisClientConnectionError)) {
        const redisError = Client.ERROR_MAPPING.get(event.klass);
        if (redisError === undefined) throw new KeyError(`key not found: ${event.klass}`);
        throw new redisError(event.message);
      }

      const [type, ...rest] = [event].flat() as [string, ...unknown[]];
      const callback = sub.callbacks[type];
      if (callback) await callback(...rest);
      if (type === stop && rest.at(-1) === 0) break;
    }
  }

  /** @internal */
  protected async nextEvent(timeout: number): Promise<unknown[] | RedisClientError | null> {
    if (this._closed) throw new SubscriptionError("This client is closed");
    try {
      return await this._client.nextEvent(timeout > 0 ? timeout : null);
    } catch (error) {
      if (this._closed) throw new SubscriptionError("This client is closed");
      throw error;
    }
  }
}

export class Subscription {
  readonly callbacks: Record<string, Callback>;

  constructor(block?: (on: Subscription) => unknown) {
    this.callbacks = {};
    if (typeof block !== "function") throw new LocalJumpError("no block given (yield)");
    block(this);
  }

  subscribe(block: Callback): void {
    this.callbacks["subscribe"] = block;
  }

  unsubscribe(block: Callback): void {
    this.callbacks["unsubscribe"] = block;
  }

  message(block: Callback): void {
    this.callbacks["message"] = block;
  }

  psubscribe(block: Callback): void {
    this.callbacks["psubscribe"] = block;
  }

  punsubscribe(block: Callback): void {
    this.callbacks["punsubscribe"] = block;
  }

  pmessage(block: Callback): void {
    this.callbacks["pmessage"] = block;
  }

  ssubscribe(block: Callback): void {
    this.callbacks["ssubscribe"] = block;
  }

  sunsubscribe(block: Callback): void {
    this.callbacks["sunsubscribe"] = block;
  }

  smessage(block: Callback): void {
    this.callbacks["smessage"] = block;
  }
}
