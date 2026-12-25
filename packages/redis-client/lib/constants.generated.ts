import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./circuit-breaker.js";
import * as m1 from "./command-builder.js";
import * as m2 from "./config.js";
import * as m3 from "./connection-mixin.js";
import * as m4 from "./decorator.js";
import * as m5 from "./hash-ring.js";
import * as m6 from "./middlewares.js";
import * as m7 from "./pid-cache.js";
import * as m8 from "./pooled.js";
import * as m9 from "./redis-client.js";
import * as m10 from "./ruby-connection.js";
import * as m11 from "./ruby-connection/buffered-io.js";
import * as m12 from "./ruby-connection/resp3.js";
import * as m13 from "./sentinel-config.js";
import * as m14 from "./url-config.js";

defineConstants([
  [() => m9, "AuthenticationError", "RedisClient::AuthenticationError"],
  [() => m6, "BasicMiddleware", "RedisClient::BasicMiddleware"],
  [() => m9, "CannotConnectError", "RedisClient::CannotConnectError"],
  [() => m9, "CheckoutTimeoutError", "RedisClient::CheckoutTimeoutError"],
  [() => m0, "CircuitBreaker", "RedisClient::CircuitBreaker"],
  [() => m0, "Middleware", "RedisClient::CircuitBreaker::Middleware"],
  [() => m0, "OpenCircuitError", "RedisClient::CircuitBreaker::OpenCircuitError"],
  [() => m1, "CommandBuilder", "RedisClient::CommandBuilder"],
  [() => m9, "CommandError", "RedisClient::CommandError"],
  [() => m9, "Common", "RedisClient::Common"],
  [() => m2, "Config", "RedisClient::Config"],
  [() => m2, "Common", "RedisClient::Config::Common"],
  [() => m9, "ConnectionError", "RedisClient::ConnectionError"],
  [() => m3, "ConnectionMixin", "RedisClient::ConnectionMixin"],
  [() => m9, "DeadlineExceededError", "RedisClient::DeadlineExceededError"],
  [() => m4, "Decorator", "RedisClient::Decorator"],
  [() => m4, "Client", "RedisClient::Decorator::Client"],
  [() => m4, "CommandsMixin", "RedisClient::Decorator::CommandsMixin"],
  [() => m4, "Pipeline", "RedisClient::Decorator::Pipeline"],
  [() => m9, "Error", "RedisClient::Error"],
  [() => m9, "FailoverError", "RedisClient::FailoverError"],
  [() => m9, "Final", "RedisClient::Final"],
  [() => m9, "HasCode", "RedisClient::HasCode"],
  [() => m9, "HasCommand", "RedisClient::HasCommand"],
  [() => m9, "HasConfig", "RedisClient::HasConfig"],
  [() => m5, "HashRing", "RedisClient::HashRing"],
  [() => m9, "MasterDownError", "RedisClient::MasterDownError"],
  [() => m6, "Middlewares", "RedisClient::Middlewares"],
  [() => m9, "Multi", "RedisClient::Multi"],
  [() => m9, "NoScriptError", "RedisClient::NoScriptError"],
  [() => m9, "OutOfMemoryError", "RedisClient::OutOfMemoryError"],
  [() => m9, "PermissionError", "RedisClient::PermissionError"],
  [() => m7, "PIDCache", "RedisClient::PIDCache"],
  [() => m9, "Pipeline", "RedisClient::Pipeline"],
  [() => m8, "Pooled", "RedisClient::Pooled"],
  [() => m9, "ProtocolError", "RedisClient::ProtocolError"],
  [() => m9, "PubSub", "RedisClient::PubSub"],
  [() => m9, "ReadOnlyError", "RedisClient::ReadOnlyError"],
  [() => m9, "ReadTimeoutError", "RedisClient::ReadTimeoutError"],
  [() => m12, "RESP3", "RedisClient::RESP3"],
  [() => m12, "Error", "RedisClient::RESP3::Error"],
  [() => m12, "SyntaxError", "RedisClient::RESP3::SyntaxError"],
  [() => m12, "UnknownType", "RedisClient::RESP3::UnknownType"],
  [() => m9, "Retriable", "RedisClient::Retriable"],
  [() => m10, "RubyConnection", "RedisClient::RubyConnection"],
  [() => m11, "BufferedIO", "RedisClient::RubyConnection::BufferedIO"],
  [() => m13, "SentinelConfig", "RedisClient::SentinelConfig"],
  [() => m9, "TimeoutError", "RedisClient::TimeoutError"],
  [() => m9, "UnsupportedServer", "RedisClient::UnsupportedServer"],
  [() => m14, "URLConfig", "RedisClient::URLConfig"],
  [() => m9, "WriteTimeoutError", "RedisClient::WriteTimeoutError"],
  [() => m9, "WrongTypeError", "RedisClient::WrongTypeError"],
]);
