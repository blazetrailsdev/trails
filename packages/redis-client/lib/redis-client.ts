import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { toEnum, type Enumerator } from "@blazetrails/ruby-compat/enumerator";
import {
  include,
  rbCallSuper,
  rbObjIsKindOf,
  type Included,
} from "@blazetrails/ruby-compat/include";
import { kernelCatch, kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { rbScanArgs } from "@blazetrails/ruby-compat/keyword-splat";
import { LoadError } from "@blazetrails/ruby-compat/load-error";
import { rbInspect, rbModName } from "@blazetrails/ruby-compat/object";
import { Process } from "@blazetrails/ruby-compat/process";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { strip } from "@blazetrails/ruby-compat/string/method-table";
import type { CircuitBreaker } from "./circuit-breaker.js";
import type { Command, CommandArgs, CommandBuilder, CommandGenerator } from "./command-builder.js";
import type { Config, ConfigOptions } from "./config.js";
import type { ConnectionMixin } from "./connection-mixin.js";
import type { Decorator } from "./decorator.js";
import type { HashRing, HashRingNode, HashRingOptions } from "./hash-ring.js";
import type { BasicMiddleware, Middlewares } from "./middlewares.js";
import type { PIDCache } from "./pid-cache.js";
import type { Pooled } from "./pooled.js";
import type { RESP3 } from "./ruby-connection/resp3.js";
import type { RubyConnection } from "./ruby-connection.js";
import type { SentinelConfig, SentinelConfigOptions } from "./sentinel-config.js";
import type { URLConfig } from "./url-config.js";
import { VERSION } from "./version.js";

/** @noRailsEquivalent PERMANENT */
export type Timeout = number | false | null;

/** @noRailsEquivalent PERMANENT */
export type Block<T = unknown> = { block(result: T): unknown }["block"];

type CommandSplat = unknown[] | [...command: unknown[], block: Block];

/** @noRailsEquivalent PERMANENT */
export type MiddlewareBlock<T> = (command?: unknown) => T | Promise<T>;

/** @noRailsEquivalent PERMANENT */
export type ClientConfig = Config | SentinelConfig;

/** @noRailsEquivalent PERMANENT */
export interface WithOptions {
  deadline?: number | null;
  timeout?: number;
  [option: string]: unknown;
}

/** @noRailsEquivalent PERMANENT */
export interface RawConnection {
  retryAttempt: number | null;
  set readTimeout(timeout: Timeout);
  set writeTimeout(timeout: Timeout);
  revalidate(): Promise<boolean>;
  reconnect(deadline?: number | null): Promise<unknown>;
  close(): unknown;
  write(command: Command, deadline?: number | null): Promise<unknown>;
  read(timeout?: Timeout, deadline?: number | null): Promise<unknown>;
  call(command: Command, timeout: Timeout, deadline?: number | null): Promise<unknown>;
  callPipelined(
    commands: Command[],
    timeouts: Timeout[] | null,
    deadline?: number | null,
    kwargs?: { exception?: boolean },
  ): Promise<unknown[]>;
  measureRoundTripDelay(): Promise<number>;
}

/** @noRailsEquivalent PERMANENT */
export interface ConnectionTimeouts {
  connectTimeout: Timeout;
  readTimeout: Timeout;
  writeTimeout: Timeout;
  deadline?: number | null;
}

/** @noRailsEquivalent PERMANENT */
export interface Driver {
  prototype: object;
  new: (config: ClientConfig, timeouts: ConnectionTimeouts) => Promise<RawConnection>;
  sslContext(sslParams: Record<string, unknown>): unknown;
}

/** @noRailsEquivalent PERMANENT */
export interface ClientOptions {
  id?: string | null;
  connectTimeout?: Timeout;
  readTimeout?: Timeout;
  writeTimeout?: Timeout;
}

/** @noRailsEquivalent PERMANENT */
export interface CommonHost {
  /** @internal */
  _config: ClientConfig;
  /** @internal */
  _id: string | null;
  /** @internal */
  _nodes: readonly object[];
  /** @internal */
  _connectTimeout: Timeout;
  /** @internal */
  _readTimeout: Timeout;
  /** @internal */
  _writeTimeout: Timeout;
}

/** @noRailsEquivalent PERMANENT */
export interface CommonAttributes {
  readonly config: ClientConfig;
  readonly id: string | null;
  readonly nodes: readonly this[];
  connectTimeout: Timeout;
  readTimeout: Timeout;
  writeTimeout: Timeout;
}

const _host = (self: object): CommonHost => self as CommonHost;

export const Common = {
  get config(): ClientConfig {
    return _host(this)._config;
  },

  get id(): string | null {
    return _host(this)._id;
  },

  get nodes(): readonly object[] {
    return _host(this)._nodes;
  },

  get connectTimeout(): Timeout {
    return _host(this)._connectTimeout;
  },

  set connectTimeout(connectTimeout: Timeout) {
    _host(this)._connectTimeout = connectTimeout;
  },

  get readTimeout(): Timeout {
    return _host(this)._readTimeout;
  },

  set readTimeout(readTimeout: Timeout) {
    _host(this)._readTimeout = readTimeout;
  },

  get writeTimeout(): Timeout {
    return _host(this)._writeTimeout;
  },

  set writeTimeout(writeTimeout: Timeout) {
    _host(this)._writeTimeout = writeTimeout;
  },

  set timeout(timeout: Timeout) {
    _host(this)._connectTimeout = _host(this)._readTimeout = _host(this)._writeTimeout = timeout;
  },

  nodeFor(_key: unknown): object {
    return this;
  },

  nodesFor(...keys: unknown[]): Map<object, unknown[]> {
    return new Map([[this, keys.flat(Infinity)]]);
  },
};

export const HasConfig = {
  get config(): ClientConfig | null {
    return (this as unknown as Error)._config;
  },

  _setConfig(this: Error, config: ClientConfig | null): void {
    Object.defineProperty(this, "_config", { value: config, enumerable: false, writable: true });
  },

  get message(): string {
    const error = this as unknown as Error;
    const message = rbCallSuper(this, _message) as string;
    if (!error._config?.isResolved()) return message;

    return `${message} (${error._config.serverUrl})`;
  },
};

const _message = Object.getOwnPropertyDescriptor(HasConfig, "message")!.get!;

export const Retriable = {
  _setRetryAttempt(this: Error, retryAttempt: number | null): void {
    this._retryAttempt = retryAttempt;
  },

  get retryAttempt(): number {
    return (this as unknown as Error)._retryAttempt ?? 0;
  },

  isRetriable(this: Error): boolean {
    return this._retryAttempt != null;
  },

  isFinal(this: Error): boolean {
    return this._retryAttempt == null;
  },
};

export const Final = {
  _setRetryAttempt(_retryAttempt: number | null): void {},

  get retryAttempt(): number {
    return 0;
  },

  isRetriable(): boolean {
    return false;
  },

  isFinal(): boolean {
    return true;
  },
};

export class Error extends StandardError {
  static withConfig<T extends Error>(
    this: new (message: string) => T,
    message: string,
    config: ClientConfig | null = null,
  ): T {
    const error = new this(message);
    error._setConfig(config);
    return error;
  }

  /** @internal */
  _config: ClientConfig | null = null;
  /** @internal */
  _retryAttempt: number | null = null;
  /** @internal */
  private _nextError: Error | null = null;

  get nextError(): Error | null {
    return this._nextError;
  }

  /** @internal */
  _setNextError(error: Error): void {
    this._nextError = error;
  }
}

export interface Error extends Included<typeof HasConfig>, Included<typeof Retriable> {
  readonly config: ClientConfig | null;
  readonly retryAttempt: number;
}

include(Error, HasConfig);
include(Error, Retriable);

export class ProtocolError extends Error {}
export class UnsupportedServer extends Error {}
export class DeadlineExceededError extends Error {}

export class ConnectionError extends Error {}
export class CannotConnectError extends ConnectionError {}

export class FailoverError extends ConnectionError {}

export class TimeoutError extends ConnectionError {}
export class ReadTimeoutError extends TimeoutError {}
export class WriteTimeoutError extends TimeoutError {}
export class CheckoutTimeoutError extends TimeoutError {}

export const HasCommand = {
  get command(): unknown[] | null {
    return (this as unknown as { _command?: unknown[] | null })._command ?? null;
  },

  _setCommand(this: object, command: unknown[] | null): void {
    (this as { _command?: unknown[] | null })._command = command;
  },
};

export const HasCode = {
  get code(): string | null {
    return (this as unknown as { _code: string | null })._code;
  },
};

/** @noRailsEquivalent PERMANENT */
export type HasCommandAndCode = Included<typeof HasCommand> & {
  readonly command: unknown[] | null;
  readonly code: string | null;
};

type CommandErrorClass = new (
  message?: string | null,
  code?: string | null,
) => Error & HasCommandAndCode;

export class CommandError extends Error {
  static ERRORS: Readonly<Record<string, CommandErrorClass>>;

  static parse(errorMessage: string): Error & HasCommandAndCode {
    let code: string | null | undefined;
    if (errorMessage.startsWith("ERR Error running script")) {
      const match = /:\s-([A-Z]+) /.exec(errorMessage);
      if (match) {
        code = match[1];
      }
    }
    code ??= /\S+/.exec(errorMessage)?.[0] ?? null;
    const klass =
      code !== null && Object.hasOwn(CommandError.ERRORS, code) ? CommandError.ERRORS[code] : this;
    return new klass(strip(errorMessage), Object.freeze(code));
  }

  /** @internal */
  private _code: string | null;

  constructor(message: string | null = null, code: string | null = null) {
    super(message ?? undefined);
    this._code = code;
  }
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface CommandError extends HasCommandAndCode {}

include(CommandError, HasCommand);
include(CommandError, HasCode);
include(CommandError, Final);

export class AuthenticationError extends CommandError {}
export class PermissionError extends CommandError {}
export class WrongTypeError extends CommandError {}
export class OutOfMemoryError extends CommandError {}
export class NoScriptError extends CommandError {}

export class ReadOnlyError extends ConnectionError {
  /** @internal */
  private _code: string | null;

  constructor(message: string | null = null, code: string | null = null) {
    super(message ?? undefined);
    this._code = code;
  }
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ReadOnlyError extends HasCommandAndCode {}

include(ReadOnlyError, HasCommand);
include(ReadOnlyError, HasCode);

export class MasterDownError extends ConnectionError {
  /** @internal */
  private _code: string | null;

  constructor(message: string | null = null, code: string | null = null) {
    super(message ?? undefined);
    this._code = code;
  }
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface MasterDownError extends HasCommandAndCode {}

include(MasterDownError, HasCommand);
include(MasterDownError, HasCode);

CommandError.ERRORS = Object.freeze({
  WRONGPASS: AuthenticationError,
  NOPERM: PermissionError,
  READONLY: ReadOnlyError,
  MASTERDOWN: MasterDownError,
  WRONGTYPE: WrongTypeError,
  OOM: OutOfMemoryError,
  NOSCRIPT: NoScriptError,
});

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _scanArgs(argv: unknown[]): [Record<string, unknown>, Block | null] {
  const block = typeof argv.at(-1) === "function" ? (argv.pop() as Block) : null;
  const [args, kwargs] = rbScanArgs(argv);
  argv.length = args.length;
  return [kwargs, block];
}

export class PubSub {
  /** @internal */
  private _rawConnection: RawConnection | null;
  /** @internal */
  private _commandBuilder: CommandGenerator;

  constructor(rawConnection: RawConnection, commandBuilder: CommandGenerator) {
    this._rawConnection = rawConnection;
    this._commandBuilder = commandBuilder;
  }

  async call(...command: unknown[]): Promise<null> {
    const [kwargs] = _scanArgs(command);
    await this.rawConnection!.write(this._commandBuilder.generate(command, kwargs));
    return null;
  }

  async callV(command: CommandArgs): Promise<null> {
    await this.rawConnection!.write(this._commandBuilder.generate(command));
    return null;
  }

  close(): this {
    this._rawConnection?.close();
    this._rawConnection = null;
    return this;
  }

  async nextEvent(timeout: Timeout = null): Promise<unknown> {
    try {
      if (!this.rawConnection) {
        throw new ConnectionError("Connection was closed or lost");
      }

      return await this.rawConnection.read(timeout);
    } catch (error) {
      if (!(error instanceof ReadTimeoutError)) throw error;
      return null;
    }
  }

  /** @internal */
  private get rawConnection(): RawConnection | null {
    return this._rawConnection;
  }
}

export class Multi {
  /** @internal */
  protected _commandBuilder: CommandGenerator;
  /** @internal */
  protected _commandList: Command[];
  /** @internal */
  protected _blockList: (Block | undefined)[] | null;
  /** @internal */
  protected _retryable: boolean;

  constructor(commandBuilder: CommandGenerator) {
    this._commandBuilder = commandBuilder;
    this._commandList = [];
    this._blockList = null;
    this._retryable = true;
  }

  call(...command: CommandSplat): null {
    const [kwargs, block] = _scanArgs(command);
    command = this._commandBuilder.generate(command, kwargs);
    if (block) (this._blockList ??= [])[this._commandList.length] = block;
    this._commandList.push(command as Command);
    return null;
  }

  callV(command: CommandArgs, block: Block | null = null): null {
    command = this._commandBuilder.generate(command);
    if (block) (this._blockList ??= [])[this._commandList.length] = block;
    this._commandList.push(command as Command);
    return null;
  }

  callOnce(...command: CommandSplat): null {
    const [kwargs, block] = _scanArgs(command);
    command = this._commandBuilder.generate(command, kwargs);
    this._retryable = false;
    if (block) (this._blockList ??= [])[this._commandList.length] = block;
    this._commandList.push(command as Command);
    return null;
  }

  callOnceV(command: CommandArgs, block: Block | null = null): null {
    command = this._commandBuilder.generate(command);
    this._retryable = false;
    if (block) (this._blockList ??= [])[this._commandList.length] = block;
    this._commandList.push(command as Command);
    return null;
  }

  /** @internal */
  _commands(): Command[] {
    return this._commandList;
  }

  /** @internal */
  _blocks(): (Block | undefined)[] | null {
    return this._blockList;
  }

  /** @internal */
  _size(): number {
    return this._commandList.length;
  }

  /** @internal */
  _isEmpty(): boolean {
    return this._commandList.length <= 2;
  }

  /** @internal */
  _timeouts(): Timeout[] | null {
    return null;
  }

  /** @internal */
  _isRetryable(): boolean {
    return this._retryable;
  }

  /** @internal */
  _coerceBang(results: unknown[] | null): unknown[] | null {
    results?.forEach((result, index) => {
      if (result instanceof CommandError) {
        result._setCommand(this._commandList[index + 1]);
        throw result;
      }

      const block = this._blockList?.[index + 1];
      if (block) {
        results[index] = block(result);
      }
    });

    return results;
  }
}

export class Pipeline extends Multi {
  /** @internal */
  private _timeoutList: Timeout[] | null;

  constructor(commandBuilder: CommandGenerator) {
    super(commandBuilder);
    this._timeoutList = null;
  }

  blockingCall(timeout: Timeout, ...command: CommandSplat): null {
    const [kwargs, block] = _scanArgs(command);
    command = this._commandBuilder.generate(command, kwargs);
    this._timeoutList ??= [];
    this._timeoutList[this._commandList.length] = timeout;
    if (block) (this._blockList ??= [])[this._commandList.length] = block;
    this._commandList.push(command as Command);
    return null;
  }

  blockingCallV(timeout: Timeout, command: CommandArgs, block: Block | null = null): null {
    command = this._commandBuilder.generate(command);
    this._timeoutList ??= [];
    this._timeoutList[this._commandList.length] = timeout;
    if (block) (this._blockList ??= [])[this._commandList.length] = block;
    this._commandList.push(command as Command);
    return null;
  }

  /** @internal */
  override _timeouts(): Timeout[] | null {
    return this._timeoutList;
  }

  /** @internal */
  override _isEmpty(): boolean {
    return this._commandList.length === 0;
  }

  /** @internal */
  override _coerceBang(results: unknown[] | null): unknown[] | null {
    if (!results) return results;

    this._blockList?.forEach((block, index) => {
      if (block) {
        results[index] = block(results[index]);
      }
    });

    return results;
  }
}

export class RedisClient {
  /** @noRailsEquivalent PERMANENT */
  static readonly VERSION = VERSION;
  static readonly Common = Common;
  static readonly HasConfig = HasConfig;
  static readonly Retriable = Retriable;
  static readonly Final = Final;
  static readonly HasCommand = HasCommand;
  static readonly HasCode = HasCode;
  static readonly Error = Error;
  static readonly ProtocolError = ProtocolError;
  static readonly UnsupportedServer = UnsupportedServer;
  static readonly DeadlineExceededError = DeadlineExceededError;
  static readonly ConnectionError = ConnectionError;
  static readonly CannotConnectError = CannotConnectError;
  static readonly FailoverError = FailoverError;
  static readonly TimeoutError = TimeoutError;
  static readonly ReadTimeoutError = ReadTimeoutError;
  static readonly WriteTimeoutError = WriteTimeoutError;
  static readonly CheckoutTimeoutError = CheckoutTimeoutError;
  static readonly CommandError = CommandError;
  static readonly AuthenticationError = AuthenticationError;
  static readonly PermissionError = PermissionError;
  static readonly WrongTypeError = WrongTypeError;
  static readonly OutOfMemoryError = OutOfMemoryError;
  static readonly NoScriptError = NoScriptError;
  static readonly ReadOnlyError = ReadOnlyError;
  static readonly MasterDownError = MasterDownError;
  static readonly PubSub = PubSub;
  static readonly Multi = Multi;
  static readonly Pipeline = Pipeline;
  static BasicMiddleware: typeof BasicMiddleware;
  static CircuitBreaker: typeof CircuitBreaker;
  static CommandBuilder: typeof CommandBuilder;
  static Config: typeof Config;
  static ConnectionMixin: typeof ConnectionMixin;
  static Decorator: typeof Decorator;
  static HashRing: typeof HashRing;
  static Middlewares: typeof Middlewares;
  static PIDCache: typeof PIDCache;
  static Pooled: typeof Pooled;
  static RESP3: typeof RESP3;
  static RubyConnection: typeof RubyConnection;
  static SentinelConfig: typeof SentinelConfig;
  static URLConfig: typeof URLConfig;

  /** @internal */
  private static readonly _driverDefinitions = new Map<string, () => Driver>();
  /** @internal */
  private static readonly _drivers = new Map<string, Driver>();
  /** @internal */
  private static _defaultDriver: Driver | null = null;

  static registerDriver(name: string, block: () => Driver): void {
    RedisClient._driverDefinitions.set(name, block);
  }

  /** @missingRailsCall call — PERMANENT */
  static driver(name: string | Driver): Driver {
    if (typeof name === "function") return name;

    if (!RedisClient._driverDefinitions.has(name as string)) {
      throw new ArgumentError(
        `Unknown driver ${rbInspect(`:${name as string}`)}, expected one of: \`${rbInspect(
          [...RedisClient._driverDefinitions.keys()].map((key) => `:${key}`),
        )}\``,
      );
    }

    if (!RedisClient._drivers.has(name as string)) {
      RedisClient._drivers.set(
        name as string,
        RedisClient._driverDefinitions.get(name as string)!(),
      );
    }
    return RedisClient._drivers.get(name as string)!;
  }

  static get defaultDriver(): Driver {
    if (!RedisClient._defaultDriver) {
      for (const name of RedisClient._driverDefinitions.keys()) {
        try {
          if ((RedisClient._defaultDriver = RedisClient.driver(name))) {
            break;
          }
        } catch (error) {
          if (!(error instanceof LoadError)) throw error;
        }
      }
    }
    return RedisClient._defaultDriver!;
  }

  static set defaultDriver(name: string | Driver) {
    RedisClient._defaultDriver = RedisClient.driver(name);
  }

  static now(): number {
    return Process.clockGettime(Process.CLOCK_MONOTONIC);
  }

  static nowMs(): number {
    return Process.clockGettime(Process.CLOCK_MONOTONIC, ":float_millisecond");
  }

  static config(kwargs: ConfigOptions = {}): Config {
    return new RedisClient.Config({ clientImplementation: this, ...kwargs });
  }

  static sentinel(kwargs: SentinelConfigOptions): SentinelConfig {
    return new RedisClient.SentinelConfig({ clientImplementation: this, ...kwargs });
  }

  static ring<N extends HashRingNode>(
    ...clients: (N | N[] | HashRingOptions)[]
  ): HashRing<N> | Promise<HashRing<N>> {
    const [nodes, options] = rbScanArgs<HashRingOptions>(clients);
    return RedisClient.HashRing.new((nodes as (N | N[])[]).flat() as N[], options);
  }

  static register(middleware: object): void {
    include(RedisClient.Middlewares, middleware);
  }

  /** @internal */
  _config: ClientConfig;
  /** @internal */
  _id: string | null;
  /** @internal */
  _nodes: readonly this[];
  /** @internal */
  _connectTimeout: Timeout;
  /** @internal */
  _readTimeout: Timeout;
  /** @internal */
  _writeTimeout: Timeout;
  /** @internal */
  private _deadline: number | null;
  /** @internal */
  private _commandBuilder: CommandGenerator;
  /** @internal */
  private _pid: number;
  /** @internal */
  private _middlewares: Middlewares;
  /** @internal */
  _rawConnection: RawConnection | null;
  /** @internal */
  private _disableReconnection: boolean;
  /** @internal */
  private _retryAttempt: number | null;
  /** @internal */
  private _lastUsedAt: number | null = null;

  constructor(arg: ClientConfig | ConfigOptions | null = null, kwargs: ConfigOptions = {}) {
    let config: ClientConfig;
    if (rbObjIsKindOf(arg, RedisClient.Config.Common)) {
      config = arg as ClientConfig;
    } else {
      config = new.target.config({ ...(arg as ConfigOptions | null), ...kwargs });
      kwargs = {};
    }
    const {
      id = config.id,
      connectTimeout = config.connectTimeout,
      readTimeout = config.readTimeout,
      writeTimeout = config.writeTimeout,
    } = kwargs as ClientOptions;
    this._config = config;
    this._id = id != null ? String(id) : null;
    this._connectTimeout = connectTimeout;
    this._readTimeout = readTimeout;
    this._writeTimeout = writeTimeout;
    this._deadline = null;
    this._commandBuilder = config.commandBuilder;
    this._pid = RedisClient.PIDCache.pid;
    this._nodes = Object.freeze([this]);
    this._middlewares = new config.middlewaresStack(this);
    this._rawConnection = null;
    this._disableReconnection = false;
    this._retryAttempt = null;
  }

  inspect(): string {
    const idString = this.id != null ? ` id=${this.id}` : "";
    return `#<${rbModName(this.constructor) as string} ${this.config.serverUrl}${idString}>`;
  }

  get serverUrl(): string {
    return this.config.serverUrl;
  }

  get id(): string | null {
    return this.config.id;
  }

  get timeout(): Timeout {
    return this.config.readTimeout;
  }

  get idleTimeout(): Timeout {
    return this.config.idleTimeout;
  }

  get db(): number {
    return this.config.db;
  }

  get host(): string | null {
    return this.config.path == null ? this.config.host : null;
  }

  get port(): number | null {
    return this.config.path == null ? this.config.port : null;
  }

  get path(): string | null {
    return this.config.path;
  }

  get username(): string {
    return this.config.username;
  }

  get password(): string | null {
    return this.config.password;
  }

  get size(): number {
    return 1;
  }

  async with<T>(
    options: WithOptions | ((client: this) => T | Promise<T>) | null,
    block?: (client: this) => T | Promise<T>,
  ): Promise<T> {
    if (typeof options === "function") {
      block = options;
      options = null;
    }
    const seconds = options?.deadline;
    if (seconds != null) {
      return await this.withDeadlineAt(RedisClient.now() + seconds, () => block!(this));
    } else {
      return await block!(this);
    }
  }

  set timeout(timeout: Timeout) {
    this._connectTimeout = this._readTimeout = this._writeTimeout = timeout;
    if (this._rawConnection) this._rawConnection.readTimeout = timeout;
    if (this._rawConnection) this._rawConnection.writeTimeout = timeout;
  }

  get readTimeout(): Timeout {
    return this._readTimeout;
  }

  set readTimeout(timeout: Timeout) {
    this._readTimeout = timeout;
    if (this._rawConnection) this._rawConnection.readTimeout = timeout;
  }

  get writeTimeout(): Timeout {
    return this._writeTimeout;
  }

  set writeTimeout(timeout: Timeout) {
    this._writeTimeout = timeout;
    if (this._rawConnection) this._rawConnection.writeTimeout = timeout;
  }

  async pubsub(): Promise<PubSub> {
    const sub = new PubSub(await this.ensureConnected(), this._commandBuilder);
    this._rawConnection = null;
    return sub;
  }

  async measureRoundTripDelay(): Promise<number> {
    return await this.ensureConnected({}, (connection) =>
      this._middlewares.call(["PING"], this.config, () => connection.measureRoundTripDelay()),
    );
  }

  async call<T = unknown>(...command: CommandSplat): Promise<T> {
    const [kwargs, block] = _scanArgs(command);
    command = this._commandBuilder.generate(command, kwargs);
    const result = await this.ensureConnected({}, (connection) =>
      this._middlewares.call(command as Command, this.config, () =>
        connection.call(command as Command, null, this._deadline),
      ),
    );

    if (block) {
      return block(result) as T;
    } else {
      return result as T;
    }
  }

  async callV<T = unknown>(command: CommandArgs, block: Block | null = null): Promise<T> {
    command = this._commandBuilder.generate(command);
    const result = await this.ensureConnected({}, (connection) =>
      this._middlewares.call(command as Command, this.config, () =>
        connection.call(command as Command, null, this._deadline),
      ),
    );

    if (block) {
      return block(result) as T;
    } else {
      return result as T;
    }
  }

  async callOnce<T = unknown>(...command: CommandSplat): Promise<T> {
    const [kwargs, block] = _scanArgs(command);
    command = this._commandBuilder.generate(command, kwargs);
    const result = await this.ensureConnected({ retryable: false }, (connection) =>
      this._middlewares.call(command as Command, this.config, () =>
        connection.call(command as Command, null, this._deadline),
      ),
    );

    if (block) {
      return block(result) as T;
    } else {
      return result as T;
    }
  }

  async callOnceV<T = unknown>(command: CommandArgs, block: Block | null = null): Promise<T> {
    command = this._commandBuilder.generate(command);
    const result = await this.ensureConnected({ retryable: false }, (connection) =>
      this._middlewares.call(command as Command, this.config, () =>
        connection.call(command as Command, null, this._deadline),
      ),
    );

    if (block) {
      return block(result) as T;
    } else {
      return result as T;
    }
  }

  async blockingCall<T = unknown>(timeout: Timeout, ...command: CommandSplat): Promise<T> {
    const [kwargs, block] = _scanArgs(command);
    command = this._commandBuilder.generate(command, kwargs);
    let error: ReadTimeoutError | null = null;
    const result = await kernelCatch((tag) =>
      this.ensureConnected({}, async (connection) => {
        try {
          return await this._middlewares.call(command as Command, this.config, () =>
            connection.call(command as Command, timeout, this._deadline),
          );
        } catch (e) {
          if (!(e instanceof ReadTimeoutError)) throw e;
          error = e;
          kernelThrow(tag);
        }
      }),
    );

    if (error) {
      throw error as ReadTimeoutError;
    } else if (block) {
      return block(result) as T;
    } else {
      return result as T;
    }
  }

  async blockingCallV<T = unknown>(
    timeout: Timeout,
    command: CommandArgs,
    block: Block | null = null,
  ): Promise<T> {
    command = this._commandBuilder.generate(command);
    let error: ReadTimeoutError | null = null;
    const result = await kernelCatch((tag) =>
      this.ensureConnected({}, async (connection) => {
        try {
          return await this._middlewares.call(command as Command, this.config, () =>
            connection.call(command as Command, timeout, this._deadline),
          );
        } catch (e) {
          if (!(e instanceof ReadTimeoutError)) throw e;
          error = e;
          kernelThrow(tag);
        }
      }),
    );

    if (error) {
      throw error as ReadTimeoutError;
    } else if (block) {
      return block(result) as T;
    } else {
      return result as T;
    }
  }

  scan(...args: [...args: unknown[], block: Block<string>]): Promise<null>;
  scan(...args: unknown[]): Enumerator<string, Promise<null>>;
  scan(...args: unknown[]): Promise<null> | Enumerator<string, Promise<null>> {
    const [kwargs, block] = _scanArgs(args);
    if (!block) {
      return toEnum<string>(this, "scan", ...args, kwargs) as Enumerator<string, Promise<null>>;
    }

    args = this._commandBuilder.generate(["SCAN", 0, ...args], kwargs);
    return this.scanList(1, args, block);
  }

  sscan(key: unknown, ...args: [...args: unknown[], block: Block<string>]): Promise<null>;
  sscan(key: unknown, ...args: unknown[]): Enumerator<string, Promise<null>>;
  sscan(key: unknown, ...args: unknown[]): Promise<null> | Enumerator<string, Promise<null>> {
    const [kwargs, block] = _scanArgs(args);
    if (!block) {
      return toEnum<string>(this, "sscan", key, ...args, kwargs) as Enumerator<
        string,
        Promise<null>
      >;
    }

    args = this._commandBuilder.generate(["SSCAN", key, 0, ...args], kwargs);
    return this.scanList(2, args, block);
  }

  hscan(
    key: unknown,
    ...args: [...args: unknown[], block: (field: string, value: string) => unknown]
  ): Promise<null>;
  hscan(key: unknown, ...args: unknown[]): Enumerator<[string, string], Promise<null>>;
  hscan(
    key: unknown,
    ...args: unknown[]
  ): Promise<null> | Enumerator<[string, string], Promise<null>> {
    const [kwargs, block] = _scanArgs(args);
    if (!block) {
      return toEnum<[string, string]>(this, "hscan", key, ...args, kwargs) as Enumerator<
        [string, string],
        Promise<null>
      >;
    }

    args = this._commandBuilder.generate(["HSCAN", key, 0, ...args], kwargs);
    return this.scanPairs(2, args, block);
  }

  zscan(
    key: unknown,
    ...args: [...args: unknown[], block: (member: string, score: string) => unknown]
  ): Promise<null>;
  zscan(key: unknown, ...args: unknown[]): Enumerator<[string, string], Promise<null>>;
  zscan(
    key: unknown,
    ...args: unknown[]
  ): Promise<null> | Enumerator<[string, string], Promise<null>> {
    const [kwargs, block] = _scanArgs(args);
    if (!block) {
      return toEnum<[string, string]>(this, "zscan", key, ...args, kwargs) as Enumerator<
        [string, string],
        Promise<null>
      >;
    }

    args = this._commandBuilder.generate(["ZSCAN", key, 0, ...args], kwargs);
    return this.scanPairs(2, args, block);
  }

  async isConnected(): Promise<boolean | null> {
    return (await this._rawConnection?.revalidate()) ?? null;
  }

  close(): this {
    this._rawConnection?.close();
    return this;
  }

  async disableReconnection<T>(block: (connection: RawConnection) => T | Promise<T>): Promise<T> {
    return await this.ensureConnected({ retryable: false }, block);
  }

  async pipelined(
    kwargs: { exception?: boolean } | ((pipeline: Pipeline) => unknown),
    block?: (pipeline: Pipeline) => unknown,
  ): Promise<unknown[]> {
    if (typeof kwargs === "function") {
      block = kwargs;
      kwargs = {};
    }
    const { exception = true } = kwargs;
    const pipeline = new Pipeline(this._commandBuilder);
    await block!(pipeline);

    if (pipeline._size() === 0) {
      return [];
    } else {
      const results = await this.ensureConnected(
        { retryable: pipeline._isRetryable() },
        (connection) => {
          const commands = pipeline._commands();
          return this._middlewares.callPipelined(commands, this.config, () =>
            connection.callPipelined(commands, pipeline._timeouts(), this._deadline, {
              exception,
            }),
          );
        },
      );

      return pipeline._coerceBang(results)!;
    }
  }

  async multi(
    kwargs: { watch?: unknown } | ((transaction: Multi) => unknown),
    block?: (transaction: Multi) => unknown,
  ): Promise<unknown[] | null> {
    if (typeof kwargs === "function") {
      block = kwargs;
      kwargs = {};
    }
    const { watch = null } = kwargs;
    let transaction: Multi | null = null;

    let results: unknown[] | null;
    if (watch != null && watch !== false) {
      results = await this.ensureConnected({ retryable: false }, async (connection) => {
        await this.call("WATCH", ...[watch].flat());
        try {
          if ((transaction = await this.buildTransaction(block!))) {
            const commands = transaction._commands();
            return (
              await this._middlewares.callPipelined(commands, this.config, () =>
                connection.callPipelined(commands, null, this._deadline),
              )
            ).at(-1) as unknown[] | null;
          } else {
            await this.call("UNWATCH");
            return [];
          }
        } catch (error) {
          if ((await this.isConnected()) && watch) await this.call("UNWATCH");
          throw error;
        }
      });
    } else {
      const tx = (transaction = await this.buildTransaction(block!));
      if (tx._isEmpty()) {
        results = [];
      } else {
        results = await this.ensureConnected(
          { retryable: tx._isRetryable() },
          async (connection) => {
            const commands = tx._commands();
            return (
              await this._middlewares.callPipelined(commands, this.config, () =>
                connection.callPipelined(commands, null, this._deadline),
              )
            ).at(-1) as unknown[] | null;
          },
        );
      }
    }

    if (transaction) {
      return transaction._coerceBang(results);
    } else {
      return results;
    }
  }

  /** @internal */
  private async buildTransaction(block: (transaction: Multi) => unknown): Promise<Multi> {
    const transaction = new Multi(this._commandBuilder);
    transaction.call("MULTI");
    await block(transaction);
    transaction.call("EXEC");
    return transaction;
  }

  /** @internal */
  private async scanList(cursorIndex: number, command: unknown[], block: Block): Promise<null> {
    let cursor: string | number = 0;
    while (cursor !== "0") {
      command[cursorIndex] = cursor;
      let elements: unknown[];
      [cursor, elements] = (await this.call(...command)) as [string, unknown[]];
      for (const element of elements) await block(element);
    }
    return null;
  }

  /** @internal */
  private async scanPairs(
    cursorIndex: number,
    command: unknown[],
    block: (...pair: [unknown, unknown]) => unknown,
  ): Promise<null> {
    let cursor: string | number = 0;
    while (cursor !== "0") {
      command[cursorIndex] = cursor;
      let elements: unknown[];
      [cursor, elements] = (await this.call(...command)) as [string, unknown[]];

      let index = 0;
      const size = elements.length;
      while (index < size) {
        await block(elements[index], elements[index + 1]);
        index += 2;
      }
    }
    return null;
  }

  /** @internal */
  private ensureConnected(kwargs?: { retryable?: boolean }): Promise<RawConnection>;
  /** @internal */
  private ensureConnected<T>(
    kwargs: { retryable?: boolean },
    block: (connection: RawConnection) => T | Promise<T>,
  ): Promise<T>;
  private async ensureConnected(
    { retryable = true }: { retryable?: boolean } = {},
    block: ((connection: RawConnection) => unknown) | null = null,
  ): Promise<unknown> {
    if (!this.config.inheritSocket && this._pid !== RedisClient.PIDCache.pid) this.close();

    if (this._disableReconnection) {
      this._rawConnection!.retryAttempt = null;
      if (block) {
        return await block(this._rawConnection!);
      } else {
        return this._rawConnection;
      }
    } else if (retryable) {
      let tries = 0;
      let preferredError: Error | null = null;
      for (;;) {
        try {
          const pause = this.config.isRetriable(tries);
          this._retryAttempt = pause != null && pause !== false ? tries : null;
          const connection = await this.rawConnection();
          if (block) {
            const result = await block(connection);
            this._lastUsedAt = RedisClient.now();
            return result;
          } else {
            return connection;
          }
        } catch (error) {
          if (!(error instanceof ConnectionError || error instanceof ProtocolError)) throw error;
          preferredError ??= error;
          this.close();

          if (error instanceof RedisClient.CircuitBreaker.OpenCircuitError) {
            throw preferredError;
          } else {
            preferredError = error;
          }

          if (
            !this._disableReconnection &&
            this.isRetryBeforeDeadline(tries) &&
            (await this.config.isRetryConnecting(tries, error))
          ) {
            tries += 1;
          } else {
            throw preferredError;
          }
        }
      }
    } else {
      const previousDisableReconnection = this._disableReconnection;
      const connection = await this.ensureConnected();
      try {
        this._disableReconnection = true;
        this._rawConnection!.retryAttempt = null;
        const result = await block!(connection);
        this._lastUsedAt = RedisClient.now();
        return result;
      } catch (error) {
        if (error instanceof ConnectionError || error instanceof ProtocolError) this.close();
        throw error;
      } finally {
        this._disableReconnection = previousDisableReconnection;
      }
    }
  }

  /** @internal */
  private async rawConnection(): Promise<RawConnection> {
    if (this._rawConnection === null || !(await this._rawConnection.revalidate())) {
      await this.connect();
    }

    const { idleTimeout } = this.config;
    if (
      idleTimeout != null &&
      idleTimeout !== false &&
      this._lastUsedAt! + idleTimeout < RedisClient.now()
    ) {
      await this._middlewares.call(["PING"], this.config, async () => {
        try {
          await this._rawConnection!.call(["PING"], null, this._deadline);
        } catch (error) {
          if (!(error instanceof ConnectionError || error instanceof ProtocolError)) throw error;
          this.close();
          await this.connect();
        }
      });
    }

    this._rawConnection!.retryAttempt = this._retryAttempt;
    return this._rawConnection!;
  }

  /** @internal */
  private async withDeadlineAt<T>(deadline: number, block: () => T | Promise<T>): Promise<T> {
    const previousDeadline = this._deadline;
    try {
      this._deadline =
        previousDeadline !== null && previousDeadline < deadline ? previousDeadline : deadline;
      return await block();
    } finally {
      this._deadline = previousDeadline;
    }
  }

  /** @internal */
  private isRetryBeforeDeadline(tries: number): boolean {
    if (this._deadline === null) return true;

    const pause = this.config.isRetriable(tries);
    return pause == null || pause === false || RedisClient.now() + pause < this._deadline;
  }

  /**
   * @internal
   * @inventedArm loop — PERMANENT
   */
  private async connect(): Promise<void> {
    try {
      this._pid = RedisClient.PIDCache.pid;

      if (this._deadline !== null && RedisClient.now() >= this._deadline) {
        throw new DeadlineExceededError("Deadline exceeded");
      }

      if (this.config.isSentinel()) await this.config.resolve(this._deadline);

      if (await this._rawConnection?.revalidate()) {
        await this._middlewares.connect(this.config, () =>
          this._rawConnection!.reconnect(this._deadline),
        );
      } else {
        this._rawConnection = await this._middlewares.connect(this.config, () =>
          this.config.driver.new(this.config, {
            connectTimeout: this.connectTimeout,
            readTimeout: this.readTimeout,
            writeTimeout: this.writeTimeout,
            deadline: this._deadline,
          }),
        );
      }
      this._lastUsedAt = RedisClient.now();
      this._rawConnection!.retryAttempt = this._retryAttempt;

      const prelude = [...this.config.connectionPrelude()] as Command[];

      if (this.id != null) {
        prelude.push(["CLIENT", "SETNAME", this.id]);
      }

      if (this.config.isSentinel()) {
        prelude.push(["ROLE"]);
      }

      if (prelude.length > 0) {
        const results = await this._middlewares.callPipelined(prelude, this.config, () =>
          this._rawConnection!.callPipelined(prelude, null, this._deadline, { exception: false }),
        );

        for (const result of results) {
          if (
            result instanceof CommandError &&
            !(result.command![0] === "CLIENT" && result.command![1] === "SETINFO")
          ) {
            throw result;
          }
        }

        if (this.config.isSentinel()) {
          await this.config.checkRoleBang((results.at(-1) as unknown[])[0], this._deadline);
        }
      }
    } catch (error) {
      if (
        error instanceof FailoverError ||
        error instanceof CannotConnectError ||
        error instanceof DeadlineExceededError
      ) {
        this._rawConnection?.close();
        error._setConfig(this.config);
        throw error;
      } else if (error instanceof ConnectionError) {
        this._rawConnection?.close();
        const connectError = CannotConnectError.withConfig(error.message, this.config);
        connectError.stack = error.stack;
        connectError.cause = error;
        throw connectError;
      } else if (error instanceof CommandError) {
        this._rawConnection?.close();

        if (error.command?.[0] === "HELLO" && /ERR unknown command/.test(error.message)) {
          while (!this.config.isResolved()) await this.config.serverKey;
          throw new UnsupportedServer(
            `redis-client requires Redis 6+ with HELLO command available (${this.config.serverUrl})`,
            { cause: error },
          );
        }
      }
      throw error;
    }
  }
}

export interface RedisClient extends Pick<CommonAttributes, "config" | "connectTimeout"> {
  readonly nodes: readonly this[];
  nodeFor(key: unknown): this;
  nodesFor(...keys: unknown[]): Map<this, unknown[]>;
}

include(RedisClient, Common);

RedisClient.registerDriver("ruby", () => RedisClient.RubyConnection);
