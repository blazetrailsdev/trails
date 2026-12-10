import type { CommandHost } from "../commands.js";

type SubscriptionBlock = (on: import("../subscribe.js").Subscription) => unknown;

type PubsubHost = CommandHost & {
  _subscriptionClient: unknown;
  _subscription(
    method: string,
    timeout: number,
    channels: string[],
    block: SubscriptionBlock | null,
  ): Promise<unknown>;
};

/** @noRailsEquivalent PERMANENT */
function _splitBlock(channels: unknown[]): [string[], SubscriptionBlock | null] {
  const block =
    typeof channels.at(-1) === "function" ? (channels.pop() as SubscriptionBlock) : null;
  return [channels as string[], block];
}

export const Pubsub = {
  publish(this: CommandHost, channel: string, message: unknown): Promise<number> {
    return this.sendCommand(["publish", channel, message]);
  },

  isSubscribed(this: PubsubHost): boolean {
    return this._subscriptionClient != null;
  },

  subscribe(this: PubsubHost, ...channels: unknown[]): Promise<unknown> {
    const [names, block] = _splitBlock(channels);
    return this._subscription("subscribe", 0, names, block);
  },

  subscribeWithTimeout(
    this: PubsubHost,
    timeout: number,
    ...channels: unknown[]
  ): Promise<unknown> {
    const [names, block] = _splitBlock(channels);
    return this._subscription("subscribe_with_timeout", timeout, names, block);
  },

  unsubscribe(this: PubsubHost, ...channels: string[]): Promise<unknown> {
    return this._subscription("unsubscribe", 0, channels, null);
  },

  psubscribe(this: PubsubHost, ...channels: unknown[]): Promise<unknown> {
    const [names, block] = _splitBlock(channels);
    return this._subscription("psubscribe", 0, names, block);
  },

  psubscribeWithTimeout(
    this: PubsubHost,
    timeout: number,
    ...channels: unknown[]
  ): Promise<unknown> {
    const [names, block] = _splitBlock(channels);
    return this._subscription("psubscribe_with_timeout", timeout, names, block);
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
    const [names, block] = _splitBlock(channels);
    return this._subscription("ssubscribe", 0, names, block);
  },

  ssubscribeWithTimeout(
    this: PubsubHost,
    timeout: number,
    ...channels: unknown[]
  ): Promise<unknown> {
    const [names, block] = _splitBlock(channels);
    return this._subscription("ssubscribe_with_timeout", timeout, names, block);
  },

  sunsubscribe(this: PubsubHost, ...channels: string[]): Promise<unknown> {
    return this._subscription("sunsubscribe", 0, channels, null);
  },
};
