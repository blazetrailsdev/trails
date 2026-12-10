import { rbBlockGivenP } from "@blazetrails/ruby-compat/hash";
import type { CommandHost } from "../commands.js";

type SubscriptionBlock = (on: import("../subscribe.js").Subscription) => unknown;

type PubsubHost = CommandHost & {
  _subscriptionClient: unknown;
  _subscription(
    method: Parameters<import("../redis.js").Redis["_subscription"]>[0],
    timeout: number,
    channels: string[],
    block: SubscriptionBlock | null,
  ): Promise<unknown>;
};

export const Pubsub = {
  publish(this: CommandHost, channel: string, message: unknown): Promise<number> {
    return this.sendCommand(["publish", channel, message]);
  },

  isSubscribed(this: PubsubHost): boolean {
    return this._subscriptionClient != null;
  },

  subscribe(this: PubsubHost, ...channels: unknown[]): Promise<unknown> {
    const block = rbBlockGivenP(channels.at(-1)) ? (channels.pop() as SubscriptionBlock) : null;
    return this._subscription("subscribe", 0, channels as string[], block);
  },

  subscribeWithTimeout(
    this: PubsubHost,
    timeout: number,
    ...channels: unknown[]
  ): Promise<unknown> {
    const block = rbBlockGivenP(channels.at(-1)) ? (channels.pop() as SubscriptionBlock) : null;
    return this._subscription("subscribeWithTimeout", timeout, channels as string[], block);
  },

  unsubscribe(this: PubsubHost, ...channels: string[]): Promise<unknown> {
    return this._subscription("unsubscribe", 0, channels, null);
  },

  psubscribe(this: PubsubHost, ...channels: unknown[]): Promise<unknown> {
    const block = rbBlockGivenP(channels.at(-1)) ? (channels.pop() as SubscriptionBlock) : null;
    return this._subscription("psubscribe", 0, channels as string[], block);
  },

  psubscribeWithTimeout(
    this: PubsubHost,
    timeout: number,
    ...channels: unknown[]
  ): Promise<unknown> {
    const block = rbBlockGivenP(channels.at(-1)) ? (channels.pop() as SubscriptionBlock) : null;
    return this._subscription("psubscribeWithTimeout", timeout, channels as string[], block);
  },

  punsubscribe(this: PubsubHost, ...channels: string[]): Promise<unknown> {
    return this._subscription("punsubscribe", 0, channels, null);
  },

  pubsub(this: CommandHost, subcommand: string, ...args: unknown[]): Promise<unknown> {
    return this.sendCommand(["pubsub", subcommand, ...args]);
  },

  spublish(this: CommandHost, channel: string, message: unknown): Promise<number> {
    return this.sendCommand(["spublish", channel, message]);
  },

  ssubscribe(this: PubsubHost, ...channels: unknown[]): Promise<unknown> {
    const block = rbBlockGivenP(channels.at(-1)) ? (channels.pop() as SubscriptionBlock) : null;
    return this._subscription("ssubscribe", 0, channels as string[], block);
  },

  ssubscribeWithTimeout(
    this: PubsubHost,
    timeout: number,
    ...channels: unknown[]
  ): Promise<unknown> {
    const block = rbBlockGivenP(channels.at(-1)) ? (channels.pop() as SubscriptionBlock) : null;
    return this._subscription("ssubscribeWithTimeout", timeout, channels as string[], block);
  },

  sunsubscribe(this: PubsubHost, ...channels: string[]): Promise<unknown> {
    return this._subscription("sunsubscribe", 0, channels, null);
  },
};
