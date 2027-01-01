import "./constants.generated.js";
export {
  Dalli,
  DalliError,
  DeadlineExceededError,
  MarshalError,
  NetworkError,
  NilObject,
  NOT_FOUND,
  NotPermittedMultiOpError,
  QUIET,
  RetryableNetworkError,
  RingError,
  ServerError,
  UnexpectedReplyKeyError,
  UnmarshalError,
  ValueOverMaxSize,
} from "./dalli.js";
export { CacheResult } from "./cache-result.js";
export {
  Client,
  type ClientOptions,
  type DeleteOptions,
  type MetadataOptions,
  type ReadOptions,
  type RoutingOptions,
  type WriteOptions,
} from "./client.js";
export { Compressor, GzipCompressor } from "./compressor.js";
export { Deadline } from "./deadline.js";
export { Flags } from "./flags.js";
export { Instrumentation } from "./instrumentation.js";
export { KeyGrouping } from "./key-grouping.js";
export { JSONSerializer } from "./json-serializer.js";
export { KeyManager } from "./key-manager.js";
export { Ring } from "./ring.js";
export { Threadsafe } from "./options.js";
export { ServersArgNormalizer } from "./servers-arg-normalizer.js";
export { Base } from "./protocol/base.js";
export { ConnectionManager, type MemjsServer } from "./protocol/connection-manager.js";
export { HeldReplies } from "./protocol/held-replies.js";
export { ServerConfigParser } from "./protocol/server-config-parser.js";
export { StringMarshaller } from "./protocol/string-marshaller.js";
export { TtlSanitizer } from "./protocol/ttl-sanitizer.js";
export { ValueCompressor } from "./protocol/value-compressor.js";
export { ValueMarshaller } from "./protocol/value-marshaller.js";
export { ValueSerializer } from "./protocol/value-serializer.js";
export { VERSION, MIN_SUPPORTED_MEMCACHED_VERSION } from "./version.js";

import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Dalli } from "./dalli.js";

TopLevel.Dalli = Dalli;

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    Dalli?: typeof Dalli;
  }
}
