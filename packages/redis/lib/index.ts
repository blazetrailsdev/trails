export { Redis, Deprecated, type RedisOptions } from "./redis.js";
export { Client, Config, RedisClientConnectionError, RedisClientError } from "./client.js";
export { Commands } from "./commands.js";
export { Distributed, CannotDistribute } from "./distributed.js";
export {
  BaseConnectionError,
  BaseError,
  CannotConnectError,
  CommandError,
  ConnectionError,
  InheritedError,
  InvalidClientOptionError,
  NoScriptError,
  OutOfMemoryError,
  PermissionError,
  ProtocolError,
  ReadOnlyError,
  SubscriptionError,
  TimeoutError,
  WrongTypeError,
} from "./errors.js";
export { HashRing } from "./hash-ring.js";
export {
  Future,
  FutureNotReady,
  MultiConnection,
  MultiFuture,
  PipelinedConnection,
} from "./pipeline.js";
export { SubscribedClient, Subscription } from "./subscribe.js";
export { VERSION } from "./version.js";
export * as XXH3 from "./xxh3.js";

import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Redis } from "./redis.js";
import "./constants.generated.js";
import "./keyspace-notifications.js";
import "./keyspace-notifications/channels.js";
import "./keyspace-notifications/notification.js";
import "./keyspace-notifications/parser.js";
import "./keyspace-notifications/manager.js";

TopLevel.Redis = Redis;

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    Redis?: typeof Redis;
  }
}
