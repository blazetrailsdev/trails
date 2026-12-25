import type { ConfigOptions, SentinelConfigOptions, Timeout } from "@blazetrails/redis-client";
import {
  type Block,
  type CommandArgs,
  type Config,
  type Multi,
  type Pipeline,
  RedisClient,
  type SentinelConfig,
} from "@blazetrails/redis-client";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { rbModAncestors } from "@blazetrails/ruby-compat/include";
import { IndexError } from "@blazetrails/ruby-compat/index-error";
import { rbModUndefMethod } from "@blazetrails/ruby-compat/object";
import {
  type BaseError,
  CannotConnectError,
  CommandError,
  ConnectionError,
  NoScriptError,
  OutOfMemoryError,
  PermissionError,
  ProtocolError,
  ReadOnlyError,
  TimeoutError,
  WrongTypeError,
} from "./errors.js";
import { LibIdentity } from "./lib-identity.js";

type ErrorMapping = Map<object, typeof BaseError>;

const ERROR_MAPPING: ErrorMapping = new Map<object, typeof BaseError>([
  [RedisClient.ConnectionError, ConnectionError],
  [RedisClient.CommandError, CommandError],
  [RedisClient.ReadTimeoutError, TimeoutError],
  [RedisClient.CannotConnectError, CannotConnectError],
  [RedisClient.AuthenticationError, CannotConnectError],
  [RedisClient.FailoverError, CannotConnectError],
  [RedisClient.PermissionError, PermissionError],
  [RedisClient.WrongTypeError, WrongTypeError],
  [RedisClient.ReadOnlyError, ReadOnlyError],
  [RedisClient.ProtocolError, ProtocolError],
  [RedisClient.OutOfMemoryError, OutOfMemoryError],
  [RedisClient.NoScriptError, NoScriptError],
]);

export class Client extends RedisClient {
  static readonly ERROR_MAPPING = ERROR_MAPPING;

  static override config({ protocol = 3, ...kwargs }: ConfigOptions = {}): Config {
    return super.config({
      protocol,
      ...kwargs,
      driverInfo: LibIdentity.driverInfo(kwargs.driverInfo),
    });
  }

  static override sentinel({ protocol = 3, ...kwargs }: SentinelConfigOptions): SentinelConfig {
    return super.sentinel({
      protocol,
      ...kwargs,
      driverInfo: LibIdentity.driverInfo(kwargs.driverInfo),
      clientImplementation: RedisClient,
    });
  }

  /** @missingRailsName class — PERMANENT */
  static translateErrorBang(
    error: Error,
    { mapping = ERROR_MAPPING }: { mapping?: ErrorMapping } = {},
  ): never {
    const redisError = this.translateErrorClass(error.constructor, { mapping });
    const translated = new redisError(error.message);
    translated.stack = error.stack;
    translated.cause = error;
    throw translated;
  }

  static isResp3Unsupported(error: Error): boolean {
    if (error instanceof RedisClient.UnsupportedServer) return true;
    if (error instanceof RedisClient.CommandError) {
      return (
        String(error.command?.[0] ?? "").toUpperCase() === "HELLO" &&
        /^NOPROTO(?: |$)/.test(error.message)
      );
    }
    return false;
  }

  /** @internal */
  private static translateErrorClass(
    errorClass: object,
    { mapping = ERROR_MAPPING }: { mapping?: ErrorMapping } = {},
  ): typeof BaseError {
    try {
      return fetch(mapping, errorClass) as typeof BaseError;
    } catch (error) {
      if (!(error instanceof IndexError)) throw error;
      const clientError = rbModAncestors(errorClass).find((a) => mapping.get(a));
      if (clientError) {
        if (Object.isFrozen(mapping)) return mapping.get(clientError)!;

        mapping.set(errorClass, mapping.get(clientError)!);
        return mapping.get(errorClass)!;
      } else {
        throw error;
      }
    }
  }

  /** @internal */
  _inheritSocket?: boolean;

  override get id(): string | null {
    return this.config.id;
  }

  override get serverUrl(): string {
    return this.config.serverUrl;
  }

  override get timeout(): Timeout {
    return this.config.readTimeout;
  }

  override set timeout(timeout: Timeout) {
    super.timeout = timeout;
  }

  override get db(): number {
    return this.config.db;
  }

  get protocol(): number {
    return this.config.protocol;
  }

  override get host(): string | null {
    return this.config.path == null ? this.config.host : null;
  }

  override get port(): number | null {
    return this.config.path == null ? this.config.port : null;
  }

  override get path(): string | null {
    return this.config.path;
  }

  override get username(): string {
    return this.config.username;
  }

  override get password(): string | null {
    return this.config.password;
  }

  override async callV<T = unknown>(command: CommandArgs, block: Block | null = null): Promise<T> {
    try {
      return await super.callV(command, block);
    } catch (error) {
      if (!(error instanceof RedisClient.Error)) throw error;
      if (Client.isResp3Unsupported(error)) throw error;

      Client.translateErrorBang(error);
    }
  }

  override async blockingCallV<T = unknown>(
    timeout: Timeout,
    command: CommandArgs,
    block: Block | null = null,
  ): Promise<T> {
    try {
      if (timeout && timeout > 0) {
        timeout += this.config.readTimeout as number;
      }

      return await super.blockingCallV(timeout, command, block);
    } catch (error) {
      if (!(error instanceof RedisClient.Error)) throw error;
      if (Client.isResp3Unsupported(error)) throw error;

      Client.translateErrorBang(error);
    }
  }

  override async pipelined(
    kwargs: { exception?: boolean } | ((pipeline: Pipeline) => unknown),
    block?: (pipeline: Pipeline) => unknown,
  ): Promise<unknown[]> {
    try {
      return await super.pipelined(kwargs, block);
    } catch (error) {
      if (!(error instanceof RedisClient.Error)) throw error;
      if (Client.isResp3Unsupported(error)) throw error;

      Client.translateErrorBang(error);
    }
  }

  override async multi(
    kwargs: { watch?: unknown[] | null } | ((transaction: Multi) => unknown),
    block?: (transaction: Multi) => unknown,
  ): Promise<unknown[] | null> {
    try {
      return await super.multi(kwargs, block);
    } catch (error) {
      if (!(error instanceof RedisClient.Error)) throw error;
      if (Client.isResp3Unsupported(error)) throw error;

      Client.translateErrorBang(error);
    }
  }

  inheritSocketBang(): void {
    this._inheritSocket = true;
  }
}

rbModUndefMethod(Client, "call");
rbModUndefMethod(Client, "callOnce");
rbModUndefMethod(Client, "callOnceV");
rbModUndefMethod(Client, "blockingCall");
