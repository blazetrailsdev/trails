import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import { BaseError } from "./errors.js";
import type * as Channels from "./keyspace-notifications/channels.js";
import type { Manager } from "./keyspace-notifications/manager.js";
import type * as Parser from "./keyspace-notifications/parser.js";
import { Redis } from "./redis.js";

export class ParseError extends BaseError {
  readonly channel: string | null;
  readonly payload: string | null;

  /** @inventedArm rbGetKwargs — PERMANENT */
  constructor(
    message: string,
    {
      channel = null,
      payload = null,
      ...rest
    }: { channel?: string | null; payload?: string | null } = {},
  ) {
    rbGetKwargs(rest, []);
    super(message);
    this.channel = channel;
    this.payload = payload;
  }
}

export const KeyspaceNotifications = { ParseError } as {
  ParseError: typeof ParseError;
  Channels: typeof Channels;
  Parser: typeof Parser;
  Manager: typeof Manager;
};

declare module "./redis.js" {
  interface Redis {
    keyspaceNotifications: typeof keyspaceNotifications;
  }
}

/** @inventedArm rbGetKwargs — PERMANENT */
export function keyspaceNotifications(
  this: Redis,
  {
    errorHandler = null,
    reconnectAttempts = KeyspaceNotifications.Manager.DEFAULT_RECONNECT_ATTEMPTS,
    ...rest
  }: {
    errorHandler?: ((error: unknown) => unknown) | null;
    reconnectAttempts?: number | readonly number[];
  } = {},
): Manager {
  rbGetKwargs(rest, []);
  return new KeyspaceNotifications.Manager({
    redis: this.dup({ reconnectAttempts: 0 }),
    errorHandler,
    reconnectAttempts,
  });
}

Redis.prototype.keyspaceNotifications = keyspaceNotifications;
