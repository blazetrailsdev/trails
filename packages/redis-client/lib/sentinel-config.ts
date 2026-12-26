import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { aryDelete } from "@blazetrails/ruby-compat/array";
import { eachSlice } from "@blazetrails/ruby-compat/enumerable";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { include, type Included, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import { Mutex } from "@blazetrails/ruby-compat/mutex";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import type { CircuitBreaker } from "./circuit-breaker.js";
import type { CommandGenerator } from "./command-builder.js";
import {
  Common,
  type CommonAttributes,
  type CommonConfigHost,
  type CommonOptions,
  Config,
  type ConfigOptions,
  type Password,
} from "./config.js";
import type { Middlewares } from "./middlewares.js";
import {
  ConnectionError,
  DeadlineExceededError,
  type Driver,
  Error,
  FailoverError,
  RedisClient,
  type Timeout,
  TimeoutError,
} from "./redis-client.js";
import { URLConfig } from "./url-config.js";

type Reply = Record<string, string>;

/** @noRailsEquivalent PERMANENT */
export interface SentinelConfigOptions extends CommonOptions {
  sentinels: (string | ConfigOptions)[];
  sentinelPassword?: Password;
  sentinelUsername?: string | null;
  role?: string;
  name?: string | null;
  url?: unknown;
}

export class SentinelConfig {
  static readonly SENTINEL_DELAY = 0.25;
  static readonly DEFAULT_RECONNECT_ATTEMPTS = 2;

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
  readonly name: string;
  /** @internal */
  private _toListOfHash: ((mayBeAList: unknown) => unknown) | null;
  /** @internal */
  private _extraConfig: ConfigOptions;
  /** @internal */
  private _sentinels: Map<Config, RedisClient>;
  /** @internal */
  private _role: string;
  /** @internal */
  private _mutex: Mutex;
  /** @internal */
  private _config: Config | null;
  /** @internal */
  private _resolvedConfig: Config | null = null;
  /** @internal */
  private _clientConfig: ConfigOptions;
  /** @internal */
  private _sentinelClientConfig: ConfigOptions;
  /** @internal */
  private _sentinelConfigs: Config[];

  /**
   * @inlinedFrom RedisClient::Config::Common#initialize redis-client/v0.32.0/lib/redis_client/config.rb:22-93
   * @missingRailsArgs new — PERMANENT
   */
  constructor({
    sentinels,
    sentinelPassword = null,
    sentinelUsername = null,
    role = "master",
    name = null,
    url = null,
    ...clientConfig
  }: SentinelConfigOptions) {
    if (!["master", "replica", "slave"].includes(role)) {
      throw new ArgumentError(
        `Expected role to be either :master or :replica, got: ${rbInspect(role)}`,
      );
    }

    const sslExplicitlySet = Object.hasOwn(clientConfig, "ssl");

    if (url != null) {
      const urlConfig = new URLConfig(url);
      clientConfig = {
        ...(urlConfig.username != null && { username: urlConfig.username }),
        ...(urlConfig.password != null && { password: urlConfig.password }),
        ...(urlConfig.db != null && { db: urlConfig.db }),
        ssl: urlConfig.isSsl(),
        ...clientConfig,
      };
      name ??= urlConfig.host;
    }

    this.name = name!;
    if (this.name == null) {
      throw new ArgumentError(
        "RedisClient::SentinelConfig requires either a name or an url with a host",
      );
    }

    this._toListOfHash = null;
    const sentinelPasswordProc =
      sentinelPassword !== null && typeof sentinelPassword !== "function"
        ? () => sentinelPassword
        : sentinelPassword;
    this._extraConfig = {
      username: sentinelUsername,
      password: sentinelPasswordProc,
      db: null,
    };
    if (clientConfig.protocol === 2) {
      this._extraConfig.protocol = clientConfig.protocol;
      this._toListOfHash = (mayBeAList) => {
        if (Array.isArray(mayBeAList)) {
          return mayBeAList.map((l: string[]) => Object.fromEntries(eachSlice(l, 2)) as Reply);
        } else {
          return mayBeAList;
        }
      };
    }

    this._sentinels = new Map();
    this._role = role;
    this._mutex = new Mutex();
    this._config = null;

    if (clientConfig.reconnectAttempts == null || clientConfig.reconnectAttempts === false) {
      clientConfig.reconnectAttempts = SentinelConfig.DEFAULT_RECONNECT_ATTEMPTS;
    }
    this._clientConfig = clientConfig;
    this._sentinelClientConfig = { ...this._clientConfig };
    if (!sslExplicitlySet) delete this._sentinelClientConfig.ssl;

    const { username = null, password = null, db = null, ...kwargs } = clientConfig;
    const {
      id = null,
      timeout = Config.DEFAULT_TIMEOUT,
      readTimeout = timeout,
      writeTimeout = timeout,
      connectTimeout = timeout,
      idleTimeout = Config.DEFAULT_IDLE_TIMEOUT,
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
      this._db = kernelInteger(db ?? Config.DEFAULT_DB) as number;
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

    this._sentinelConfigs = this.sentinelsToConfigs(sentinels);
  }

  get sentinels(): Config[] {
    return [...this._sentinelConfigs];
  }

  async reset(): Promise<void> {
    await this._mutex.synchronize(() => {
      this._config = null;
    });
  }

  get serverKey(): Promise<readonly unknown[]> {
    return this.config().then((config) => config.serverKey);
  }

  get host(): string | null {
    return this._resolvedConfig!.host;
  }

  get port(): number | null {
    return this._resolvedConfig!.port;
  }

  get path(): null {
    return null;
  }

  async isRetryConnecting(attempt: number, error: Error): Promise<boolean> {
    if (!(error instanceof TimeoutError)) await this.reset();
    return (await rbCallSuper(
      this,
      SentinelConfig.prototype.isRetryConnecting,
      attempt,
      error,
    )) as boolean;
  }

  isSentinel(): this is SentinelConfig {
    return true;
  }

  async checkRoleBang(role: unknown, deadline: number | null = null): Promise<void> {
    if (typeof role !== "string") {
      throw new TypeError(`Expected role to be a string, got: ${rbInspect(role)}`);
    }

    if (this._role === "master") {
      if (role !== "master") {
        await this.pauseBeforeDeadline(deadline);
        throw new FailoverError("Expected to connect to a master, but the server is a replica");
      }
    } else {
      if (role !== "slave") {
        await this.pauseBeforeDeadline(deadline);
        throw new FailoverError("Expected to connect to a replica, but the server is a master");
      }
    }
  }

  isResolved(): boolean {
    return this._config !== null;
  }

  async resolve(deadline: number | null = null): Promise<this> {
    await this.config(deadline);
    return this;
  }

  /** @internal */
  private sentinelsToConfigs(sentinels: (string | ConfigOptions)[]): Config[] {
    return sentinels.map((sentinel) => {
      if (typeof sentinel === "string") {
        return new Config({ ...this._sentinelClientConfig, ...this._extraConfig, url: sentinel });
      } else {
        return new Config({ ...this._sentinelClientConfig, ...this._extraConfig, ...sentinel });
      }
    });
  }

  /** @internal */
  private async config(deadline: number | null = null): Promise<Config> {
    return await this._mutex.synchronize(
      async () =>
        (this._config ??= this._resolvedConfig =
          this._role === "master"
            ? await this.resolveMaster(deadline)
            : await this.resolveReplica(deadline)),
    );
  }

  /** @internal */
  private async pauseBeforeDeadline(deadline: number | null): Promise<boolean> {
    if (deadline !== null && RedisClient.now() + SentinelConfig.SENTINEL_DELAY >= deadline) {
      return false;
    }

    await this.sleep(SentinelConfig.SENTINEL_DELAY);
    return true;
  }

  /** @internal */
  private async resolveMaster(deadline: number | null): Promise<Config> {
    try {
      const config = await this.eachSentinel(deadline, async (sentinelClient) => {
        const [host, port] =
          (await sentinelClient.callV<string[] | null>([
            "SENTINEL",
            "get-master-addr-by-name",
            this.name,
          ])) ?? [];
        if (!(host != null && port != null)) return null;

        await this.refreshSentinels(sentinelClient);

        return new Config({ host, port: kernelInteger(port) as number, ...this._clientConfig });
      });
      if (config !== null) return config;
    } catch (error) {
      if (!(error instanceof ConnectionError)) throw error;
      throw new ConnectionError("No sentinels available", { cause: error });
    }
    throw new ConnectionError(`Couldn't locate a replica for role: ${this.name}`);
  }

  /** @internal */
  private sentinelClient(sentinelConfig: Config): RedisClient {
    if (!this._sentinels.has(sentinelConfig)) {
      this._sentinels.set(sentinelConfig, sentinelConfig.newClient());
    }
    return this._sentinels.get(sentinelConfig)!;
  }

  /** @internal */
  private async resolveReplica(deadline: number | null): Promise<Config> {
    try {
      const config = await this.eachSentinel(deadline, async (sentinelClient) => {
        let replicas = (await sentinelClient.callV(
          ["SENTINEL", "replicas", this.name],
          this._toListOfHash,
        )) as Reply[];
        replicas = replicas.filter((r) => {
          const flags = (r["flags"] ?? "").split(",");
          return !(flags.includes("s_down") || flags.includes("o_down"));
        });
        if (replicas.length === 0) return null;

        const replica = replicas[Math.floor(Math.random() * replicas.length)];
        return new Config({
          host: replica["ip"],
          port: kernelInteger(replica["port"]) as number,
          ...this._clientConfig,
        });
      });
      if (config !== null) return config;
    } catch (error) {
      if (!(error instanceof ConnectionError)) throw error;
      throw new ConnectionError("No sentinels available", { cause: error });
    }
    throw new ConnectionError(`Couldn't locate a replica for role: ${this.name}`);
  }

  /** @internal */
  private async eachSentinel<T>(
    deadline: number | null,
    block: (sentinelClient: RedisClient) => Promise<T | null>,
  ): Promise<T | null> {
    let lastError: Error | null = null;

    for (const sentinelConfig of [...this._sentinelConfigs]) {
      const sentinelClient = this.sentinelClient(sentinelConfig);
      let success = true;
      try {
        const found =
          deadline !== null
            ? await sentinelClient.with({ deadline: deadline - RedisClient.now() }, () =>
                block(sentinelClient),
              )
            : await block(sentinelClient);
        if (found !== null) return found;
      } catch (error) {
        success = false;
        if (error instanceof DeadlineExceededError) throw error;
        if (!(error instanceof Error)) {
          success = true;
          throw error;
        }
        lastError = error;
        if (!(await this.pauseBeforeDeadline(deadline))) {
          throw new DeadlineExceededError("Deadline exceeded", { cause: error });
        }
      } finally {
        if (success) {
          this._sentinelConfigs.unshift(aryDelete(this._sentinelConfigs, sentinelConfig));
        }
        sentinelClient.close();
      }
    }

    if (lastError) throw lastError;
    return null;
  }

  /** @internal */
  private async refreshSentinels(sentinelClient: RedisClient): Promise<void> {
    const sentinelResponse = (await sentinelClient.callV(
      ["SENTINEL", "sentinels", this.name],
      this._toListOfHash,
    )) as Reply[];
    const sentinels = sentinelResponse.map((sentinel) => ({
      host: fetch(sentinel, "ip") as string,
      port: kernelInteger(fetch(sentinel, "port")),
    }));
    const newSentinels = sentinels.filter(
      (sentinel) =>
        !this._sentinelConfigs.some(
          (sentinelConfig) =>
            sentinelConfig.host === sentinel.host && sentinelConfig.port === sentinel.port,
        ),
    );

    this._sentinelConfigs.push(...this.sentinelsToConfigs(newSentinels));
  }
}

export interface SentinelConfig
  extends CommonAttributes, Omit<Included<typeof Common>, "isSentinel" | "isRetryConnecting"> {}

include(SentinelConfig, Common);

RedisClient.SentinelConfig = SentinelConfig;
