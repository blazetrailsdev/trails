import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./client.js";
import * as m1 from "./compressor.js";
import * as m2 from "./dalli.js";
import * as m3 from "./flags.js";
import * as m4 from "./key-manager.js";
import * as m5 from "./protocol/base.js";
import * as m6 from "./protocol/ttl-sanitizer.js";
import * as m7 from "./protocol/value-compressor.js";
import * as m8 from "./protocol/value-marshaller.js";
import * as m9 from "./protocol/value-serializer.js";
import * as m10 from "./ring.js";
import * as m11 from "./servers-arg-normalizer.js";

defineConstants([
  [() => m0, "Client", "Dalli::Client"],
  [() => m1, "Compressor", "Dalli::Compressor"],
  [() => m2, "DalliError", "Dalli::DalliError"],
  [() => m2, "DeadlineExceededError", "Dalli::DeadlineExceededError"],
  [() => m3, "Flags", "Dalli::Flags"],
  [() => m4, "KeyManager", "Dalli::KeyManager"],
  [() => m2, "MarshalError", "Dalli::MarshalError"],
  [() => m2, "NetworkError", "Dalli::NetworkError"],
  [() => m2, "NilObject", "Dalli::NilObject"],
  [() => m2, "NotPermittedMultiOpError", "Dalli::NotPermittedMultiOpError"],
  [() => m5, "Base", "Dalli::Protocol::Base"],
  [() => m6, "TtlSanitizer", "Dalli::Protocol::TtlSanitizer"],
  [() => m7, "ValueCompressor", "Dalli::Protocol::ValueCompressor"],
  [() => m8, "ValueMarshaller", "Dalli::Protocol::ValueMarshaller"],
  [() => m9, "ValueSerializer", "Dalli::Protocol::ValueSerializer"],
  [() => m2, "RetryableNetworkError", "Dalli::RetryableNetworkError"],
  [() => m10, "Ring", "Dalli::Ring"],
  [() => m2, "RingError", "Dalli::RingError"],
  [() => m2, "ServerError", "Dalli::ServerError"],
  [() => m11, "ServersArgNormalizer", "Dalli::ServersArgNormalizer"],
  [() => m2, "UnexpectedReplyKeyError", "Dalli::UnexpectedReplyKeyError"],
  [() => m2, "UnmarshalError", "Dalli::UnmarshalError"],
  [() => m2, "ValueOverMaxSize", "Dalli::ValueOverMaxSize"],
]);
