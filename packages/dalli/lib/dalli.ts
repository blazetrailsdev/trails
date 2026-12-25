import { constSet } from "@blazetrails/ruby-compat/include";
import { Logger } from "@blazetrails/ruby-compat/logger";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import type { CacheResult } from "./cache-result.js";
import type { Client } from "./client.js";
import type { Deadline } from "./deadline.js";
import type { Instrumentation } from "./instrumentation.js";
import type { KeyGrouping } from "./key-grouping.js";
import type { HeldReplies } from "./protocol/held-replies.js";
import type { Base } from "./protocol/base.js";
import type { JSONSerializer } from "./json-serializer.js";
import type { Threadsafe } from "./options.js";
import type { KeyRegularizer } from "./protocol/key-regularizer.js";
import type { ConnectionManager } from "./protocol/connection-manager.js";
import type { ServerConfigParser } from "./protocol/server-config-parser.js";
import type { StringMarshaller } from "./protocol/string-marshaller.js";
import type { TtlSanitizer } from "./protocol/ttl-sanitizer.js";
import type { ValueCompressor } from "./protocol/value-compressor.js";
import type { ValueMarshaller } from "./protocol/value-marshaller.js";
import type { ValueSerializer } from "./protocol/value-serializer.js";

export class DalliError extends RuntimeError {}

export class NetworkError extends DalliError {}

export class RingError extends DalliError {}

export class MarshalError extends DalliError {}

export class UnmarshalError extends DalliError {}

export class ValueOverMaxSize extends DalliError {}

export class NotPermittedMultiOpError extends DalliError {}

export class ServerError extends DalliError {}

export class RetryableNetworkError extends NetworkError {
  /** @internal */
  private _requestSent: boolean;

  constructor(
    message: string | null = null,
    { requestSent = false }: { requestSent?: boolean } = {},
  ) {
    super(message ?? undefined);
    this._requestSent = requestSent;
  }

  isRequestSent(): boolean {
    return this._requestSent;
  }
}

export class UnexpectedReplyKeyError extends DalliError {}

export class DeadlineExceededError extends DalliError {}

export class NilObject {}
export const NOT_FOUND = new NilObject();

export const QUIET = "dalli_multi";

type DalliLogger = Pick<Logger, "debug" | "info" | "warn" | "error">;

let _logger: DalliLogger | null = null;

const loadPath: Record<string, () => Promise<unknown>> = {
  "@opentelemetry/api": async () =>
    constSet(TopLevel, "OpenTelemetry", await import("@opentelemetry/api")),
};

export const Dalli = {
  /** @noRailsEquivalent PERMANENT */
  loadPath,
  DalliError,
  NetworkError,
  RingError,
  MarshalError,
  UnmarshalError,
  ValueOverMaxSize,
  NotPermittedMultiOpError,
  ServerError,
  RetryableNetworkError,
  UnexpectedReplyKeyError,
  DeadlineExceededError,
  NilObject,
  NOT_FOUND,
  QUIET,
  CacheResult: undefined as unknown as typeof CacheResult,
  Client: undefined as unknown as typeof Client,
  Deadline: undefined as unknown as typeof Deadline,
  Instrumentation: undefined as unknown as typeof Instrumentation,
  KeyGrouping: undefined as unknown as typeof KeyGrouping,
  JSONSerializer: undefined as unknown as typeof JSONSerializer,
  Threadsafe: undefined as unknown as typeof Threadsafe,
  Protocol: {
    NOT_FOUND,
    COMPACT_THRESHOLD: undefined as unknown as number,
    HeldReplies: undefined as unknown as typeof HeldReplies,
    Base: undefined as unknown as typeof Base,
    Meta: {
      KeyRegularizer: undefined as unknown as typeof KeyRegularizer,
    },
    ConnectionManager: undefined as unknown as typeof ConnectionManager,
    ServerConfigParser: undefined as unknown as typeof ServerConfigParser,
    StringMarshaller: undefined as unknown as typeof StringMarshaller,
    TtlSanitizer: undefined as unknown as typeof TtlSanitizer,
    ValueCompressor: undefined as unknown as typeof ValueCompressor,
    ValueMarshaller: undefined as unknown as typeof ValueMarshaller,
    ValueSerializer: undefined as unknown as typeof ValueSerializer,
  },

  logger(): DalliLogger {
    return (_logger ??= Dalli.trailsLogger() || Dalli.defaultLogger());
  },

  trailsLogger(): DalliLogger | null | false {
    const trails = (TopLevel as { Trails?: { logger?: DalliLogger | null } }).Trails;
    return (trails !== undefined && trails.logger) || null;
  },

  defaultLogger(): DalliLogger {
    const l = new Logger(process.stdout);
    l.level = Logger.INFO;
    return l;
  },

  setLogger(logger: DalliLogger | null): void {
    _logger = logger;
  },
};
