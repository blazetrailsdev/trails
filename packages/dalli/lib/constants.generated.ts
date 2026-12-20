import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./cache-result.js";
import * as m1 from "./client.js";
import * as m2 from "./compressor.js";
import * as m3 from "./dalli.js";
import * as m4 from "./deadline.js";
import * as m5 from "./flags.js";
import * as m6 from "./instrumentation.js";
import * as m7 from "./json-serializer.js";
import * as m8 from "./key-grouping.js";
import * as m9 from "./key-manager.js";
import * as m10 from "./options.js";
import * as m11 from "./protocol/base.js";
import * as m12 from "./protocol/connection-manager.js";
import * as m13 from "./protocol/held-replies.js";
import * as m14 from "./protocol/key-regularizer.js";
import * as m15 from "./protocol/server-config-parser.js";
import * as m16 from "./protocol/string-marshaller.js";
import * as m17 from "./protocol/ttl-sanitizer.js";
import * as m18 from "./protocol/value-compressor.js";
import * as m19 from "./protocol/value-marshaller.js";
import * as m20 from "./protocol/value-serializer.js";
import * as m21 from "./ring.js";
import * as m22 from "./servers-arg-normalizer.js";

defineConstants([
  [() => m0, "CacheResult", "Dalli::CacheResult"],
  [() => m1, "Client", "Dalli::Client"],
  [() => m2, "Compressor", "Dalli::Compressor"],
  [() => m3, "DalliError", "Dalli::DalliError"],
  [() => m4, "Deadline", "Dalli::Deadline"],
  [() => m3, "DeadlineExceededError", "Dalli::DeadlineExceededError"],
  [() => m5, "Flags", "Dalli::Flags"],
  [() => m2, "GzipCompressor", "Dalli::GzipCompressor"],
  [() => m6, "Instrumentation", "Dalli::Instrumentation"],
  [() => m7, "JSONSerializer", "Dalli::JSONSerializer"],
  [() => m8, "KeyGrouping", "Dalli::KeyGrouping"],
  [() => m9, "KeyManager", "Dalli::KeyManager"],
  [() => m3, "MarshalError", "Dalli::MarshalError"],
  [() => m3, "NetworkError", "Dalli::NetworkError"],
  [() => m3, "NilObject", "Dalli::NilObject"],
  [() => m3, "NotPermittedMultiOpError", "Dalli::NotPermittedMultiOpError"],
  [() => m11, "Base", "Dalli::Protocol::Base"],
  [() => m12, "ConnectionManager", "Dalli::Protocol::ConnectionManager"],
  [() => m13, "HeldReplies", "Dalli::Protocol::HeldReplies"],
  [() => m13, "HeldReplies.Invalid", "Dalli::Protocol::HeldReplies::Invalid"],
  [() => m14, "KeyRegularizer", "Dalli::Protocol::Meta::KeyRegularizer"],
  [() => m15, "ServerConfigParser", "Dalli::Protocol::ServerConfigParser"],
  [() => m16, "StringMarshaller", "Dalli::Protocol::StringMarshaller"],
  [() => m17, "TtlSanitizer", "Dalli::Protocol::TtlSanitizer"],
  [() => m18, "ValueCompressor", "Dalli::Protocol::ValueCompressor"],
  [() => m19, "ValueMarshaller", "Dalli::Protocol::ValueMarshaller"],
  [() => m20, "ValueSerializer", "Dalli::Protocol::ValueSerializer"],
  [() => m3, "RetryableNetworkError", "Dalli::RetryableNetworkError"],
  [() => m21, "Ring", "Dalli::Ring"],
  [() => m3, "RingError", "Dalli::RingError"],
  [() => m3, "ServerError", "Dalli::ServerError"],
  [() => m22, "ServersArgNormalizer", "Dalli::ServersArgNormalizer"],
  [() => m10, "Threadsafe", "Dalli::Threadsafe"],
  [() => m3, "UnexpectedReplyKeyError", "Dalli::UnexpectedReplyKeyError"],
  [() => m3, "UnmarshalError", "Dalli::UnmarshalError"],
  [() => m3, "ValueOverMaxSize", "Dalli::ValueOverMaxSize"],
]);
