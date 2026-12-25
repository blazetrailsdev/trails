export {
  AuthenticationError,
  type Block,
  CannotConnectError,
  CheckoutTimeoutError,
  type ClientConfig,
  type ClientOptions,
  CommandError,
  Common,
  ConnectionError,
  type ConnectionTimeouts,
  DeadlineExceededError,
  type Driver,
  Error,
  FailoverError,
  Final,
  HasCode,
  HasCommand,
  HasConfig,
  MasterDownError,
  type MiddlewareBlock,
  Multi,
  NoScriptError,
  OutOfMemoryError,
  PermissionError,
  Pipeline,
  ProtocolError,
  PubSub,
  type RawConnection,
  ReadOnlyError,
  ReadTimeoutError,
  RedisClient,
  Retriable,
  type Timeout,
  TimeoutError,
  UnsupportedServer,
  type WithOptions,
  WriteTimeoutError,
  WrongTypeError,
} from "./redis-client.js";
export { VERSION } from "./version.js";
export {
  type Command,
  type CommandArgs,
  CommandBuilder,
  type CommandGenerator,
} from "./command-builder.js";
export { URLConfig } from "./url-config.js";
export { Config, type ConfigOptions } from "./config.js";
export { PIDCache } from "./pid-cache.js";
export { SentinelConfig, type SentinelConfigOptions } from "./sentinel-config.js";
export { BasicMiddleware, Middlewares } from "./middlewares.js";
export { Pooled, type PooledOptions } from "./pooled.js";
export { CircuitBreaker, type CircuitBreakerOptions } from "./circuit-breaker.js";
export { Decorator } from "./decorator.js";
export { HashRing, type HashRingNode, type HashRingOptions } from "./hash-ring.js";
export { ConnectionMixin } from "./connection-mixin.js";
export { RubyConnection } from "./ruby-connection.js";
export { RESP3 } from "./ruby-connection/resp3.js";

import { TopLevel } from "@blazetrails/ruby-compat/object";
import "./constants.generated.js";
import { RedisClient } from "./redis-client.js";

TopLevel.RedisClient = RedisClient;

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    RedisClient?: typeof RedisClient;
  }
}
