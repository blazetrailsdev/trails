import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./client.js";
import * as m1 from "./compressor.js";
import * as m2 from "./dalli.js";
import * as m3 from "./flags.js";
import * as m4 from "./json-serializer.js";
import * as m5 from "./key-manager.js";
import * as m6 from "./options.js";
import * as m7 from "./protocol/base.js";
import * as m8 from "./protocol/connection-manager.js";
import * as m9 from "./protocol/key-regularizer.js";
import * as m10 from "./protocol/server-config-parser.js";
import * as m11 from "./protocol/string-marshaller.js";
import * as m12 from "./protocol/ttl-sanitizer.js";
import * as m13 from "./protocol/value-compressor.js";
import * as m14 from "./protocol/value-marshaller.js";
import * as m15 from "./protocol/value-serializer.js";
import * as m16 from "./ring.js";
import * as m17 from "./servers-arg-normalizer.js";

defineConstants([
  [() => m0, "Client", "Dalli::Client"],
  [() => m1, "Compressor", "Dalli::Compressor"],
  [() => m2, "DalliError", "Dalli::DalliError"],
  [() => m2, "DeadlineExceededError", "Dalli::DeadlineExceededError"],
  [() => m3, "Flags", "Dalli::Flags"],
  [() => m1, "GzipCompressor", "Dalli::GzipCompressor"],
  [() => m4, "JSONSerializer", "Dalli::JSONSerializer"],
  [() => m5, "KeyManager", "Dalli::KeyManager"],
  [() => m2, "MarshalError", "Dalli::MarshalError"],
  [() => m2, "NetworkError", "Dalli::NetworkError"],
  [() => m2, "NilObject", "Dalli::NilObject"],
  [() => m2, "NotPermittedMultiOpError", "Dalli::NotPermittedMultiOpError"],
  [() => m7, "Base", "Dalli::Protocol::Base"],
  [() => m8, "ConnectionManager", "Dalli::Protocol::ConnectionManager"],
  [() => m9, "KeyRegularizer", "Dalli::Protocol::Meta::KeyRegularizer"],
  [() => m10, "ServerConfigParser", "Dalli::Protocol::ServerConfigParser"],
  [() => m11, "StringMarshaller", "Dalli::Protocol::StringMarshaller"],
  [() => m12, "TtlSanitizer", "Dalli::Protocol::TtlSanitizer"],
  [() => m13, "ValueCompressor", "Dalli::Protocol::ValueCompressor"],
  [() => m14, "ValueMarshaller", "Dalli::Protocol::ValueMarshaller"],
  [() => m15, "ValueSerializer", "Dalli::Protocol::ValueSerializer"],
  [() => m2, "RetryableNetworkError", "Dalli::RetryableNetworkError"],
  [() => m16, "Ring", "Dalli::Ring"],
  [() => m2, "RingError", "Dalli::RingError"],
  [() => m2, "ServerError", "Dalli::ServerError"],
  [() => m17, "ServersArgNormalizer", "Dalli::ServersArgNormalizer"],
  [() => m6, "Threadsafe", "Dalli::Threadsafe"],
  [() => m2, "UnexpectedReplyKeyError", "Dalli::UnexpectedReplyKeyError"],
  [() => m2, "UnmarshalError", "Dalli::UnmarshalError"],
  [() => m2, "ValueOverMaxSize", "Dalli::ValueOverMaxSize"],
]);
