import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./client.js";
import * as m1 from "./commands.js";
import * as m2 from "./commands/connection.js";
import * as m3 from "./commands/hashes.js";
import * as m4 from "./commands/keys.js";
import * as m5 from "./commands/lists.js";
import * as m6 from "./commands/pubsub.js";
import * as m7 from "./commands/scripting.js";
import * as m8 from "./commands/server.js";
import * as m9 from "./commands/sets.js";
import * as m10 from "./commands/sorted-sets.js";
import * as m11 from "./commands/strings.js";
import * as m12 from "./commands/transactions.js";
import * as m13 from "./distributed.js";
import * as m14 from "./errors.js";
import * as m15 from "./hash-ring.js";
import * as m16 from "./pipeline.js";
import * as m17 from "./redis.js";
import * as m18 from "./subscribe.js";

defineConstants([
  [() => m14, "BaseConnectionError", "Redis::BaseConnectionError"],
  [() => m14, "BaseError", "Redis::BaseError"],
  [() => m14, "CannotConnectError", "Redis::CannotConnectError"],
  [() => m0, "Client", "Redis::Client"],
  [() => m14, "CommandError", "Redis::CommandError"],
  [() => m1, "Commands", "Redis::Commands"],
  [() => m2, "Connection", "Redis::Commands::Connection"],
  [() => m3, "Hashes", "Redis::Commands::Hashes"],
  [() => m4, "Keys", "Redis::Commands::Keys"],
  [() => m5, "Lists", "Redis::Commands::Lists"],
  [() => m6, "Pubsub", "Redis::Commands::Pubsub"],
  [() => m7, "Scripting", "Redis::Commands::Scripting"],
  [() => m8, "Server", "Redis::Commands::Server"],
  [() => m9, "Sets", "Redis::Commands::Sets"],
  [() => m10, "SortedSets", "Redis::Commands::SortedSets"],
  [() => m11, "Strings", "Redis::Commands::Strings"],
  [() => m12, "Transactions", "Redis::Commands::Transactions"],
  [() => m14, "ConnectionError", "Redis::ConnectionError"],
  [() => m17, "Deprecated", "Redis::Deprecated"],
  [() => m13, "Distributed", "Redis::Distributed"],
  [() => m13, "CannotDistribute", "Redis::Distributed::CannotDistribute"],
  [() => m16, "Future", "Redis::Future"],
  [() => m16, "FutureNotReady", "Redis::FutureNotReady"],
  [() => m15, "HashRing", "Redis::HashRing"],
  [() => m14, "InheritedError", "Redis::InheritedError"],
  [() => m14, "InvalidClientOptionError", "Redis::InvalidClientOptionError"],
  [() => m16, "MultiConnection", "Redis::MultiConnection"],
  [() => m16, "MultiFuture", "Redis::MultiFuture"],
  [() => m14, "NoScriptError", "Redis::NoScriptError"],
  [() => m14, "OutOfMemoryError", "Redis::OutOfMemoryError"],
  [() => m14, "PermissionError", "Redis::PermissionError"],
  [() => m16, "PipelinedConnection", "Redis::PipelinedConnection"],
  [() => m14, "ProtocolError", "Redis::ProtocolError"],
  [() => m14, "ReadOnlyError", "Redis::ReadOnlyError"],
  [() => m18, "SubscribedClient", "Redis::SubscribedClient"],
  [() => m18, "Subscription", "Redis::Subscription"],
  [() => m14, "SubscriptionError", "Redis::SubscriptionError"],
  [() => m14, "TimeoutError", "Redis::TimeoutError"],
  [() => m14, "WrongTypeError", "Redis::WrongTypeError"],
]);
