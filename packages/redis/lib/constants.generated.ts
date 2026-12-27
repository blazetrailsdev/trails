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
import * as m12 from "./commands/modules/json.js";
import * as m13 from "./commands/modules/search/aggregation.js";
import * as m14 from "./commands/modules/search/field.js";
import * as m15 from "./commands/modules/search/hybrid.js";
import * as m16 from "./commands/modules/search/index-definition.js";
import * as m17 from "./commands/modules/search/index.js";
import * as m18 from "./commands/modules/search/miscellaneous.js";
import * as m19 from "./commands/modules/search/query.js";
import * as m20 from "./commands/modules/search/result.js";
import * as m21 from "./commands/modules/search/schema.js";
import * as m22 from "./commands/pubsub.js";
import * as m23 from "./commands/scripting.js";
import * as m24 from "./commands/server.js";
import * as m25 from "./commands/sets.js";
import * as m26 from "./commands/sorted-sets.js";
import * as m27 from "./commands/streams.js";
import * as m28 from "./commands/strings.js";
import * as m29 from "./commands/transactions.js";
import * as m30 from "./commands/vector-sets.js";
import * as m31 from "./distributed.js";
import * as m32 from "./errors.js";
import * as m33 from "./hash-ring.js";
import * as m34 from "./keyspace-notifications.js";
import * as m35 from "./keyspace-notifications/channels.js";
import * as m36 from "./keyspace-notifications/manager.js";
import * as m37 from "./keyspace-notifications/notification.js";
import * as m38 from "./keyspace-notifications/parser.js";
import * as m39 from "./lib-identity.js";
import * as m40 from "./pipeline.js";
import * as m41 from "./redis.js";
import * as m42 from "./subscribe.js";

defineConstants([
  [() => m32, "BaseConnectionError", "Redis::BaseConnectionError"],
  [() => m32, "BaseError", "Redis::BaseError"],
  [() => m32, "CannotConnectError", "Redis::CannotConnectError"],
  [() => m0, "Client", "Redis::Client"],
  [() => m32, "CommandError", "Redis::CommandError"],
  [() => m1, "Commands", "Redis::Commands"],
  [() => m2, "Arrays", "Redis::Commands::Arrays"],
  [() => m3, "Bitmaps", "Redis::Commands::Bitmaps"],
  [() => m4, "Bless", "Redis::Commands::Bless"],
  [() => m5, "Cluster", "Redis::Commands::Cluster"],
  [() => m6, "Connection", "Redis::Commands::Connection"],
  [() => m7, "Geo", "Redis::Commands::Geo"],
  [() => m8, "Hashes", "Redis::Commands::Hashes"],
  [() => m9, "HyperLogLog", "Redis::Commands::HyperLogLog"],
  [() => m12, "Json", "Redis::Commands::Json"],
  [() => m10, "Keys", "Redis::Commands::Keys"],
  [() => m11, "Lists", "Redis::Commands::Lists"],
  [() => m22, "Pubsub", "Redis::Commands::Pubsub"],
  [() => m23, "Scripting", "Redis::Commands::Scripting"],
  [() => m18, "Search", "Redis::Commands::Search"],
  [() => m13, "AggregateRequest", "Redis::Commands::Search::AggregateRequest"],
  [() => m20, "AggregateResult", "Redis::Commands::Search::AggregateResult"],
  [() => m13, "Asc", "Redis::Commands::Search::Asc"],
  [() => m15, "CombinationMethods", "Redis::Commands::Search::CombinationMethods"],
  [() => m15, "CombineResultsMethod", "Redis::Commands::Search::CombineResultsMethod"],
  [() => m13, "Cursor", "Redis::Commands::Search::Cursor"],
  [() => m13, "Desc", "Redis::Commands::Search::Desc"],
  [() => m20, "Document", "Redis::Commands::Search::Document"],
  [() => m14, "Field", "Redis::Commands::Search::Field"],
  [() => m14, "GeoField", "Redis::Commands::Search::GeoField"],
  [() => m14, "GeoShapeField", "Redis::Commands::Search::GeoShapeField"],
  [() => m15, "HybridCursorQuery", "Redis::Commands::Search::HybridCursorQuery"],
  [() => m15, "HybridFilter", "Redis::Commands::Search::HybridFilter"],
  [() => m15, "HybridPostProcessingConfig", "Redis::Commands::Search::HybridPostProcessingConfig"],
  [() => m15, "HybridQuery", "Redis::Commands::Search::HybridQuery"],
  [() => m20, "HybridResult", "Redis::Commands::Search::HybridResult"],
  [() => m15, "HybridSearchQuery", "Redis::Commands::Search::HybridSearchQuery"],
  [() => m15, "HybridVsimQuery", "Redis::Commands::Search::HybridVsimQuery"],
  [() => m17, "Index", "Redis::Commands::Search::Index"],
  [() => m16, "IndexDefinition", "Redis::Commands::Search::IndexDefinition"],
  [() => m16, "IndexType", "Redis::Commands::Search::IndexType"],
  [() => m14, "NumericField", "Redis::Commands::Search::NumericField"],
  [() => m19, "Predicate", "Redis::Commands::Search::Predicate"],
  [() => m19, "PredicateCollection", "Redis::Commands::Search::PredicateCollection"],
  [() => m19, "Query", "Redis::Commands::Search::Query"],
  [() => m19, "RangePredicate", "Redis::Commands::Search::RangePredicate"],
  [() => m13, "Reducers", "Redis::Commands::Search::Reducers"],
  [() => m20, "ResultParser", "Redis::Commands::Search::ResultParser"],
  [() => m21, "Schema", "Redis::Commands::Search::Schema"],
  [() => m21, "SchemaDefinition", "Redis::Commands::Search::SchemaDefinition"],
  [() => m20, "SearchResult", "Redis::Commands::Search::SearchResult"],
  [() => m15, "SortbyField", "Redis::Commands::Search::SortbyField"],
  [() => m19, "TagEqualityPredicate", "Redis::Commands::Search::TagEqualityPredicate"],
  [() => m14, "TagField", "Redis::Commands::Search::TagField"],
  [() => m14, "TextField", "Redis::Commands::Search::TextField"],
  [() => m19, "TextMatchPredicate", "Redis::Commands::Search::TextMatchPredicate"],
  [() => m14, "VectorField", "Redis::Commands::Search::VectorField"],
  [() => m21, "VectorFieldDefinition", "Redis::Commands::Search::VectorFieldDefinition"],
  [() => m15, "VectorSearchMethods", "Redis::Commands::Search::VectorSearchMethods"],
  [() => m24, "Server", "Redis::Commands::Server"],
  [() => m25, "Sets", "Redis::Commands::Sets"],
  [() => m26, "SortedSets", "Redis::Commands::SortedSets"],
  [() => m27, "Streams", "Redis::Commands::Streams"],
  [() => m28, "Strings", "Redis::Commands::Strings"],
  [() => m29, "Transactions", "Redis::Commands::Transactions"],
  [() => m30, "VectorSets", "Redis::Commands::VectorSets"],
  [() => m41, "Connection", "Redis::Connection"],
  [() => m32, "ConnectionError", "Redis::ConnectionError"],
  [() => m41, "Deprecated", "Redis::Deprecated"],
  [() => m31, "Distributed", "Redis::Distributed"],
  [() => m31, "CannotDistribute", "Redis::Distributed::CannotDistribute"],
  [() => m40, "Future", "Redis::Future"],
  [() => m40, "FutureNotReady", "Redis::FutureNotReady"],
  [() => m33, "HashRing", "Redis::HashRing"],
  [() => m32, "InheritedError", "Redis::InheritedError"],
  [() => m32, "InvalidClientOptionError", "Redis::InvalidClientOptionError"],
  [() => m34, "KeyspaceNotifications", "Redis::KeyspaceNotifications"],
  [() => m35, null, "Redis::KeyspaceNotifications::Channels"],
  [() => m36, "Manager", "Redis::KeyspaceNotifications::Manager"],
  [() => m36, "Registration", "Redis::KeyspaceNotifications::Manager::Registration"],
  [() => m37, "Notification", "Redis::KeyspaceNotifications::Notification"],
  [() => m34, "ParseError", "Redis::KeyspaceNotifications::ParseError"],
  [() => m38, null, "Redis::KeyspaceNotifications::Parser"],
  [() => m39, "LibIdentity", "Redis::LibIdentity"],
  [() => m40, "MultiConnection", "Redis::MultiConnection"],
  [() => m40, "MultiFuture", "Redis::MultiFuture"],
  [() => m32, "NoScriptError", "Redis::NoScriptError"],
  [() => m32, "OutOfMemoryError", "Redis::OutOfMemoryError"],
  [() => m32, "PermissionError", "Redis::PermissionError"],
  [() => m40, "PipelinedConnection", "Redis::PipelinedConnection"],
  [() => m32, "ProtocolError", "Redis::ProtocolError"],
  [() => m32, "ReadOnlyError", "Redis::ReadOnlyError"],
  [() => m42, "SubscribedClient", "Redis::SubscribedClient"],
  [() => m42, "Subscription", "Redis::Subscription"],
  [() => m32, "SubscriptionError", "Redis::SubscriptionError"],
  [() => m32, "TimeoutError", "Redis::TimeoutError"],
  [() => m32, "WrongTypeError", "Redis::WrongTypeError"],
]);
