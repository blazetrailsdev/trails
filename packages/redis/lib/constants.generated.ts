import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./client.js";
import * as m1 from "./commands.js";
import * as m2 from "./commands/arrays.js";
import * as m3 from "./commands/bitmaps.js";
import * as m4 from "./commands/bless.js";
import * as m5 from "./commands/cluster.js";
import * as m6 from "./commands/connection.js";
import * as m7 from "./commands/geo.js";
import * as m8 from "./commands/hashes.js";
import * as m9 from "./commands/hyper-log-log.js";
import * as m10 from "./commands/keys.js";
import * as m11 from "./commands/lists.js";
import * as m12 from "./commands/pubsub.js";
import * as m13 from "./commands/scripting.js";
import * as m14 from "./commands/server.js";
import * as m15 from "./commands/sets.js";
import * as m16 from "./commands/sorted-sets.js";
import * as m17 from "./commands/strings.js";
import * as m18 from "./commands/transactions.js";
import * as m19 from "./distributed.js";
import * as m20 from "./errors.js";
import * as m21 from "./hash-ring.js";
import * as m22 from "./keyspace-notifications.js";
import * as m23 from "./keyspace-notifications/channels.js";
import * as m24 from "./keyspace-notifications/manager.js";
import * as m25 from "./keyspace-notifications/notification.js";
import * as m26 from "./keyspace-notifications/parser.js";
import * as m27 from "./lib-identity.js";
import * as m28 from "./pipeline.js";
import * as m29 from "./redis.js";
import * as m30 from "./subscribe.js";

defineConstants([
  [() => m20, "BaseConnectionError", "Redis::BaseConnectionError"],
  [() => m20, "BaseError", "Redis::BaseError"],
  [() => m20, "CannotConnectError", "Redis::CannotConnectError"],
  [() => m0, "Client", "Redis::Client"],
  [() => m20, "CommandError", "Redis::CommandError"],
  [() => m1, "Commands", "Redis::Commands"],
  [() => m2, "Arrays", "Redis::Commands::Arrays"],
  [() => m3, "Bitmaps", "Redis::Commands::Bitmaps"],
  [() => m4, "Bless", "Redis::Commands::Bless"],
  [() => m5, "Cluster", "Redis::Commands::Cluster"],
  [() => m6, "Connection", "Redis::Commands::Connection"],
  [() => m7, "Geo", "Redis::Commands::Geo"],
  [() => m8, "Hashes", "Redis::Commands::Hashes"],
  [() => m9, "HyperLogLog", "Redis::Commands::HyperLogLog"],
  [() => m10, "Keys", "Redis::Commands::Keys"],
  [() => m11, "Lists", "Redis::Commands::Lists"],
  [() => m12, "Pubsub", "Redis::Commands::Pubsub"],
  [() => m13, "Scripting", "Redis::Commands::Scripting"],
  [() => m14, "Server", "Redis::Commands::Server"],
  [() => m15, "Sets", "Redis::Commands::Sets"],
  [() => m16, "SortedSets", "Redis::Commands::SortedSets"],
  [() => m17, "Strings", "Redis::Commands::Strings"],
  [() => m18, "Transactions", "Redis::Commands::Transactions"],
  [() => m29, "Connection", "Redis::Connection"],
  [() => m20, "ConnectionError", "Redis::ConnectionError"],
  [() => m29, "Deprecated", "Redis::Deprecated"],
  [() => m19, "Distributed", "Redis::Distributed"],
  [() => m19, "CannotDistribute", "Redis::Distributed::CannotDistribute"],
  [() => m28, "Future", "Redis::Future"],
  [() => m28, "FutureNotReady", "Redis::FutureNotReady"],
  [() => m21, "HashRing", "Redis::HashRing"],
  [() => m20, "InheritedError", "Redis::InheritedError"],
  [() => m20, "InvalidClientOptionError", "Redis::InvalidClientOptionError"],
  [() => m22, "KeyspaceNotifications", "Redis::KeyspaceNotifications"],
  [() => m23, null, "Redis::KeyspaceNotifications::Channels"],
  [() => m24, "Manager", "Redis::KeyspaceNotifications::Manager"],
  [() => m24, "Registration", "Redis::KeyspaceNotifications::Manager::Registration"],
  [() => m25, "Notification", "Redis::KeyspaceNotifications::Notification"],
  [() => m22, "ParseError", "Redis::KeyspaceNotifications::ParseError"],
  [() => m26, null, "Redis::KeyspaceNotifications::Parser"],
  [() => m27, "LibIdentity", "Redis::LibIdentity"],
  [() => m28, "MultiConnection", "Redis::MultiConnection"],
  [() => m28, "MultiFuture", "Redis::MultiFuture"],
  [() => m20, "NoScriptError", "Redis::NoScriptError"],
  [() => m20, "OutOfMemoryError", "Redis::OutOfMemoryError"],
  [() => m20, "PermissionError", "Redis::PermissionError"],
  [() => m28, "PipelinedConnection", "Redis::PipelinedConnection"],
  [() => m20, "ProtocolError", "Redis::ProtocolError"],
  [() => m20, "ReadOnlyError", "Redis::ReadOnlyError"],
  [() => m30, "SubscribedClient", "Redis::SubscribedClient"],
  [() => m30, "Subscription", "Redis::Subscription"],
  [() => m20, "SubscriptionError", "Redis::SubscriptionError"],
  [() => m20, "TimeoutError", "Redis::TimeoutError"],
  [() => m20, "WrongTypeError", "Redis::WrongTypeError"],
]);
