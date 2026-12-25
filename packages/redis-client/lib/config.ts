import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { rbFSleep } from "@blazetrails/ruby-compat/thread";
import type { CircuitBreaker, CircuitBreakerOptions } from "./circuit-breaker.js";
import type { CommandGenerator } from "./command-builder.js";
import type { Middlewares } from "./middlewares.js";
import type { Pooled, PooledOptions } from "./pooled.js";
import {
  type ClientConfig,
  type ClientOptions,
  type Driver,
  type Error,
  RedisClient,
  type Timeout,
} from "./redis-client.js";
import { URLConfig } from "./url-config.js";
import { VERSION } from "./version.js";

const DEFAULT_TIMEOUT = 1.0;
const DEFAULT_HOST = "localhost";
const DEFAULT_PORT = 6379;
const DEFAULT_USERNAME = "default";
const DEFAULT_DB = 0;
const DEFAULT_IDLE_TIMEOUT = 30.0;

/** @noRailsEquivalent PERMANENT */
export type Password = string | ((username: string) => string) | null;

/** @noRailsEquivalent PERMANENT */
export interface CommonOptions {
  username?: string | null;
  password?: Password;
  db?: number | string | null;
  id?: string | null;
  timeout?: Timeout;
  readTimeout?: Timeout;
  writeTimeout?: Timeout;
  connectTimeout?: Timeout;
  idleTimeout?: Timeout;
  ssl?: boolean | null;
  custom?: Record<string, unknown>;
  sslParams?: Record<string, unknown> | null;
  driver?: string | Driver | null;
  protocol?: number;
  clientImplementation?: new (config: never, kwargs?: never) => unknown;
  commandBuilder?: CommandGenerator;
  inheritSocket?: boolean;
  reconnectAttempts?: number | number[] | false | null;
  middlewares?: object[] | false | null;
  circuitBreaker?: CircuitBreaker | CircuitBreakerOptions | null;
  driverInfo?: string | string[] | false | null;
}

/** @noRailsEquivalent PERMANENT */
export interface ConfigOptions extends CommonOptions {
  url?: unknown;
  host?: string | null;
  port?: number | string | null;
  path?: string | null;
}

/** @noRailsEquivalent PERMANENT */
export interface CommonConfigHost {
  readonly host: string | null;
  readonly port: number | null;
  readonly path: string | null;
  readonly password: string | null;
  readonly username: string;
  /** @internal */
  _username: string | null;
  /** @internal */
  _password: ((username: string) => string) | null;
  /** @internal */
  _db: number;
  /** @internal */
  _id: string | null;
  /** @internal */
  _ssl: boolean;
  /** @internal */
  _sslParams: Record<string, unknown> | null;
  /** @internal */
  _connectTimeout: Timeout;
  /** @internal */
  _readTimeout: Timeout;
  /** @internal */
  _writeTimeout: Timeout;
  /** @internal */
  _idleTimeout: Timeout;
  /** @internal */
  _driver: Driver;
  /** @internal */
  _custom: Record<string, unknown>;
  /** @internal */
  _clientImplementation: NonNullable<CommonOptions["clientImplementation"]>;
  /** @internal */
  _protocol: number;
  /** @internal */
  _commandBuilder: CommandGenerator;
  /** @internal */
  _inheritSocket: boolean;
  /** @internal */
  _reconnectAttempts: readonly number[] | false | null;
  /** @internal */
  _circuitBreaker: CircuitBreaker | null;
  /** @internal */
  _middlewaresStack: typeof Middlewares;
  /** @internal */
  _driverInfo: unknown;
}

const _host = (self: object): CommonConfigHost => self as CommonConfigHost;

export const Common = {
  get db(): number {
    return _host(this)._db;
  },

  get id(): string | null {
    return _host(this)._id;
  },

  get ssl(): boolean {
    return _host(this)._ssl;
  },

  get sslParams(): Record<string, unknown> | null {
    return _host(this)._sslParams;
  },

  get commandBuilder(): CommandGenerator {
    return _host(this)._commandBuilder;
  },

  get inheritSocket(): boolean {
    return _host(this)._inheritSocket;
  },

  get connectTimeout(): Timeout {
    return _host(this)._connectTimeout;
  },

  get readTimeout(): Timeout {
    return _host(this)._readTimeout;
  },

  get writeTimeout(): Timeout {
    return _host(this)._writeTimeout;
  },

  get driver(): Driver {
    return _host(this)._driver;
  },

  get protocol(): number {
    return _host(this)._protocol;
  },

  get middlewaresStack(): typeof Middlewares {
    return _host(this)._middlewaresStack;
  },

  get custom(): Record<string, unknown> {
    return _host(this)._custom;
  },

  get circuitBreaker(): CircuitBreaker | null {
    return _host(this)._circuitBreaker;
  },

  get driverInfo(): unknown {
    return _host(this)._driverInfo;
  },

  get idleTimeout(): Timeout {
    return _host(this)._idleTimeout;
  },

  isSsl(this: CommonConfigHost): boolean {
    return this._ssl;
  },

  connectionPrelude(this: Config): readonly (readonly string[])[] {
    const prelude: string[][] = [];
    const pass = this.password;
    if (this.protocol === 3) {
      prelude.push(pass !== null ? ["HELLO", "3", "AUTH", this.username, pass] : ["HELLO", "3"]);
    } else if (pass !== null) {
      prelude.push(
        this._username != null && this._username !== ""
          ? ["AUTH", this._username, pass]
          : ["AUTH", pass],
      );
    }

    if (this._db !== 0) {
      prelude.push(["SELECT", String(this._db)]);
    }

    if (this._driverInfo != null && this._driverInfo !== false) {
      prelude.push(["CLIENT", "SETINFO", "LIB-NAME", this.buildLibName()]);
      prelude.push(["CLIENT", "SETINFO", "LIB-VER", VERSION]);
    }

    return Object.freeze(prelude.map((commands) => Object.freeze(commands)));
  },

  get password(): string | null {
    const { _password, username } = _host(this);
    return _password?.(username) ?? null;
  },

  get username(): string {
    return _host(this)._username ?? DEFAULT_USERNAME;
  },

  buildLibName(this: CommonConfigHost): string {
    if (this._driverInfo == null) return "redis-client";

    let info: string;
    if (typeof this._driverInfo === "string") info = this._driverInfo;
    else if (Array.isArray(this._driverInfo)) info = this._driverInfo.join(";");
    else throw new ArgumentError("driver_info must be a String or Array of Strings");

    if (info === "") return "redis-client";

    return `redis-client(${info})`;
  },

  isResolved(): boolean {
    return true;
  },

  isSentinel(): boolean {
    return false;
  },

  newPool(this: ClientConfig, kwargs: PooledOptions = {}): Pooled {
    return new RedisClient.Pooled(this, { ...kwargs, timeout: kwargs.timeout ?? DEFAULT_TIMEOUT });
  },

  newClient(this: Config, kwargs: ClientOptions = {}): RedisClient {
    return new this._clientImplementation(this as never, kwargs as never) as RedisClient;
  },

  isRetriable(this: CommonConfigHost, attempt: number): number | false | null {
    return this._reconnectAttempts && (this._reconnectAttempts[attempt] ?? null);
  },

  async isRetryConnecting(this: Config, attempt: number, _error: Error): Promise<boolean> {
    if (this._reconnectAttempts) {
      const pause = this._reconnectAttempts[attempt];
      if (pause != null) {
        if (pause > 0) {
          await this.sleep(pause);
        }
        return true;
      }
    }
    return false;
  },

  /** @noRailsEquivalent PERMANENT */
  sleep(duration: number): Promise<number> {
    return rbFSleep(duration);
  },

  sslContext(this: CommonConfigHost): unknown {
    if (this._ssl) {
      return this._driver.sslContext(this._sslParams ?? {});
    }
    return null;
  },

  get serverUrl(): string {
    const { path, host, port, _db: db } = _host(this);
    let url: string;
    if (path != null) {
      url = `unix://${path}`;
      if (db !== 0) {
        url = `${url}?db=${db}`;
      }
    } else {
      const redisHost = host!.split(":").length - 1 >= 2 ? `[${host}]` : host;
      url = `redis${Common.isSsl.call(_host(this)) ? "s" : ""}://${redisHost}:${port}`;
      if (db !== 0) {
        url = `${url}/${db}`;
      }
    }
    return url;
  },
};

/** @noRailsEquivalent PERMANENT */
export interface CommonAttributes {
  readonly db: number;
  readonly id: string | null;
  readonly ssl: boolean;
  readonly sslParams: Record<string, unknown> | null;
  readonly commandBuilder: CommandGenerator;
  readonly inheritSocket: boolean;
  readonly connectTimeout: Timeout;
  readonly readTimeout: Timeout;
  readonly writeTimeout: Timeout;
  readonly driver: Driver;
  readonly protocol: number;
  readonly middlewaresStack: typeof Middlewares;
  readonly custom: Record<string, unknown>;
  readonly circuitBreaker: CircuitBreaker | null;
  readonly driverInfo: unknown;
  readonly idleTimeout: Timeout;
  readonly password: string | null;
  readonly username: string;
  readonly serverUrl: string;
}

export class Config {
  static readonly DEFAULT_TIMEOUT = DEFAULT_TIMEOUT;
  static readonly DEFAULT_HOST = DEFAULT_HOST;
  static readonly DEFAULT_PORT = DEFAULT_PORT;
  static readonly DEFAULT_USERNAME = DEFAULT_USERNAME;
  static readonly DEFAULT_DB = DEFAULT_DB;
  static readonly DEFAULT_IDLE_TIMEOUT = DEFAULT_IDLE_TIMEOUT;
  static readonly Common = Common;

  /** @internal */
  _username: string | null;
  /** @internal */
  _password: CommonConfigHost["_password"];
  /** @internal */
  _db: number;
  /** @internal */
  _id: string | null;
  /** @internal */
  _ssl: boolean;
  /** @internal */
  _sslParams: Record<string, unknown> | null;
  /** @internal */
  _connectTimeout: Timeout;
  /** @internal */
  _readTimeout: Timeout;
  /** @internal */
  _writeTimeout: Timeout;
  /** @internal */
  _idleTimeout: Timeout;
  /** @internal */
  _driver: Driver;
  /** @internal */
  _custom: Record<string, unknown>;
  /** @internal */
  _clientImplementation: CommonConfigHost["_clientImplementation"];
  /** @internal */
  _protocol: number;
  /** @internal */
  _commandBuilder: CommandGenerator;
  /** @internal */
  _inheritSocket: boolean;
  /** @internal */
  _reconnectAttempts: readonly number[] | false | null;
  /** @internal */
  _circuitBreaker: CircuitBreaker | null;
  /** @internal */
  _middlewaresStack: typeof Middlewares;
  /** @internal */
  _driverInfo: unknown;
  readonly host: string | null;
  readonly port: number | null;
  readonly path: string | null;
  readonly serverKey: readonly unknown[];

  /** @missingRailsArgs new — PERMANENT */
  constructor({
    url = null,
    host = null,
    port = null,
    path = null,
    username = null,
    password = null,
    db = null,
    ...kwargs
  }: ConfigOptions = {}) {
    if (url != null) {
      const urlConfig = new URLConfig(url);
      kwargs = { ssl: urlConfig.isSsl(), ...kwargs };
      db ??= urlConfig.db;
      host ??= urlConfig.host;
      port ??= urlConfig.port;
      path ??= urlConfig.path;
      username ??= urlConfig.username;
      password ??= urlConfig.password;
    }

    const {
      id = null,
      timeout = DEFAULT_TIMEOUT,
      readTimeout = timeout,
      writeTimeout = timeout,
      connectTimeout = timeout,
      idleTimeout = DEFAULT_IDLE_TIMEOUT,
      ssl = null,
      custom = {},
      sslParams = null,
      driver = null,
      protocol = 3,
      clientImplementation = RedisClient,
      commandBuilder = RedisClient.CommandBuilder,
      inheritSocket = false,
      reconnectAttempts = false,
      circuitBreaker = null,
      driverInfo = null,
      middlewares: _middlewares = false,
      ...rest
    } = kwargs;
    rbGetKwargs(rest, []);
    let middlewares = _middlewares;
    this._username = username;
    this._password =
      password !== null && typeof password !== "function" ? () => password : password;
    try {
      this._db = kernelInteger(db ?? DEFAULT_DB) as number;
    } catch (error) {
      if (!(error instanceof ArgumentError)) throw error;
      throw new ArgumentError(`db: must be an Integer, got: ${rbInspect(db)}`, { cause: error });
    }

    this._id = id;
    this._ssl = ssl ?? false;

    this._sslParams = sslParams;
    this._connectTimeout = connectTimeout;
    this._readTimeout = readTimeout;
    this._writeTimeout = writeTimeout;
    this._idleTimeout = idleTimeout;

    this._driver = driver !== null ? RedisClient.driver(driver) : RedisClient.defaultDriver;

    this._custom = custom;

    this._clientImplementation = clientImplementation;
    this._protocol = protocol;
    if (!(protocol === 2 || protocol === 3)) {
      throw new ArgumentError(`Unknown protocol version ${rbInspect(protocol)}, expected 2 or 3`);
    }

    this._commandBuilder = commandBuilder;
    this._inheritSocket = inheritSocket;

    this._reconnectAttempts =
      typeof reconnectAttempts === "number"
        ? Object.freeze(new Array<number>(reconnectAttempts).fill(0))
        : reconnectAttempts;

    this._circuitBreaker =
      circuitBreaker !== null && Object.getPrototypeOf(circuitBreaker) === Object.prototype
        ? new RedisClient.CircuitBreaker(circuitBreaker)
        : (circuitBreaker as CircuitBreaker | null);
    if (this._circuitBreaker !== null) {
      middlewares = [RedisClient.CircuitBreaker.Middleware, ...(middlewares || [])];
    }

    let middlewaresStack = RedisClient.Middlewares;
    if (middlewares && middlewares.length > 0) {
      middlewaresStack = class extends RedisClient.Middlewares {};
      for (const mod of middlewares) {
        include(middlewaresStack, mod);
      }
    }
    this._middlewaresStack = middlewaresStack;

    this._driverInfo = driverInfo;

    if ((this.path = path) != null) {
      this.host = null;
      this.port = null;
    } else {
      this.host = host ?? DEFAULT_HOST;
      this.port = kernelInteger(port ?? DEFAULT_PORT) as number;
    }

    this.serverKey = Object.freeze([this.path, this.host, this.port]);
  }
}

export interface Config extends CommonAttributes, Omit<Included<typeof Common>, "isSentinel"> {
  isSentinel(): this is import("./sentinel-config.js").SentinelConfig;
}

include(Config, Common);

RedisClient.Config = Config;
