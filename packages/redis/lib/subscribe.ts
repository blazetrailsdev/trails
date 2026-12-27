import { type PubSub, RedisClient, type RubyConnection } from "@blazetrails/redis-client";
import { Client } from "./client.js";
import { type BaseError, SubscriptionError } from "./errors.js";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { IOError } from "@blazetrails/ruby-compat/io-error";
import { LocalJumpError } from "@blazetrails/ruby-compat/local-jump-error";
import { Monitor } from "@blazetrails/ruby-compat/monitor";
import { Mutex } from "@blazetrails/ruby-compat/mutex";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Process } from "@blazetrails/ruby-compat/process";
import { rbFSleep } from "@blazetrails/ruby-compat/thread";

const READ_SLICE = 0.05;

type Callback = (...args: unknown[]) => unknown;

export class SubscribedClient {
  /** @internal */
  private _client: PubSub;
  /** @internal */
  private _writeMonitor: Monitor;
  /** @internal */
  private _pendingWrites: number;
  /** @internal */
  private _pendingWritesLock: Mutex;
  /** @internal */
  private _closed: boolean;

  constructor(client: PubSub) {
    this._client = client;
    this._writeMonitor = new Monitor();
    this._pendingWrites = 0;
    this._pendingWritesLock = new Mutex();
    this._closed = false;
  }

  async callV(command: unknown[]): Promise<unknown> {
    try {
      await this._pendingWritesLock.synchronize(() => (this._pendingWrites += 1));
      return await this._writeMonitor.synchronize(() => {
        if (this._closed) throw new SubscriptionError("This client is closed");

        return this._client.callV(command);
      });
    } finally {
      await this._pendingWritesLock.synchronize(() => (this._pendingWrites -= 1));
    }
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

  async close(): Promise<void> {
    try {
      await this._pendingWritesLock.synchronize(() => (this._pendingWrites += 1));
      await this._writeMonitor.synchronize(() => {
        this._closed = true;
        this._client.close();
      });
    } finally {
      await this._pendingWritesLock.synchronize(() => (this._pendingWrites -= 1));
    }
  }

  /**
   * @internal
   * @missingRailsName class — PERMANENT
   */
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

    let event: unknown;
    while ((event = await this.nextEvent(timeout)) != null) {
      if (event instanceof RedisClient.CommandError) {
        throw new (fetch(Client.ERROR_MAPPING, event.constructor) as typeof BaseError)(
          event.message,
        );
      }

      const [type, ...rest] = [event].flat() as [string, ...unknown[]];
      const callback = sub.callbacks[type];
      if (callback) await callback(...rest);
      if (type === stop && rest.at(-1) === 0) break;
    }
  }

  /** @internal */
  protected async nextEvent(timeout: number): Promise<unknown> {
    let deadline: number | null = null;
    if (timeout > 0) deadline = Process.clockGettime(Process.CLOCK_MONOTONIC) + timeout;
    for (;;) {
      await this.writerPriorityWait();
      let remaining = 0;
      if (deadline !== null) {
        remaining = deadline - Process.clockGettime(Process.CLOCK_MONOTONIC);
        if (remaining <= 0) return null;
      }

      const event = await this.guardedRead(remaining);
      if (event != null && event !== false) return event;
    }
  }

  /** @internal */
  protected async guardedRead(timeout: number): Promise<unknown> {
    const slice = timeout > 0 ? Math.min(timeout, READ_SLICE) : READ_SLICE;
    return await this._writeMonitor.synchronize(async () => {
      if (this._closed) throw new SubscriptionError("This client is closed");

      switch (await this.isDataReady(slice)) {
        case true:
          return await this._client.nextEvent(timeout);
        case null:
          return await this._client.nextEvent(slice);
      }
    });
  }

  /** @internal */
  protected async isDataReady(slice: number): Promise<boolean | null> {
    try {
      const io = (this._client["_rawConnection"] as RubyConnection | null)?.["_io"];
      if (!(io instanceof RedisClient.RubyConnection.BufferedIO)) return null;
      if (io["_offset"] < io["_bytesize"]) return true;

      const socket = io["_io"];
      if (
        rbObjRespondTo(socket, "pending") &&
        (socket as unknown as { pending(): number }).pending() > 0
      ) {
        return true;
      }

      return (await socket.toIo().waitReadable(slice)) !== null;
    } catch (error) {
      if (!(error instanceof IOError)) throw error;
      return null;
    }
  }

  /** @internal */
  protected async writerPriorityWait(): Promise<void> {
    for (let i = 0; i < 50; i++) {
      if (this._pendingWrites === 0) break;

      await rbFSleep(0.001);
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
