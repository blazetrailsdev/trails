import { once } from "node:events";
import { KeyError } from "@blazetrails/ruby-compat/key-error";
import { Command, Redis as IORedis, ReplyError, type RedisOptions } from "ioredis";
import { Decoder, RESP_TYPES } from "ioredis/built/resp/decoder.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { eachSlice } from "@blazetrails/ruby-compat/enumerable";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { File } from "@blazetrails/ruby-compat/file";
import { getHttpAsync } from "@blazetrails/ruby-compat/http-adapter";
import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { Mutex } from "@blazetrails/ruby-compat/mutex";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { rbInspect, rbModName, rbObjClass } from "@blazetrails/ruby-compat/object";
import { OpenSSL, verifyCertificateIdentity } from "@blazetrails/ruby-compat/openssl";
import { Queue } from "@blazetrails/ruby-compat/queue";
import { Resolv } from "@blazetrails/ruby-compat/resolv";
import { b } from "@blazetrails/ruby-compat/string/b";
import { strNew } from "@blazetrails/ruby-compat/string/bytes";
import { rbFSleep } from "@blazetrails/ruby-compat/thread";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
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

/** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
export type Block = ((reply: unknown) => unknown) | null | undefined;

/** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
export class RedisClientError extends Error {
  /** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
  constructor(
    /** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
    readonly klass: string,
    message: string,
    /** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
    readonly command: unknown[] | null = null,
  ) {
    super(message);
  }
}

/** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
export class RedisClientConnectionError extends RedisClientError {}

const CONNECTION_ERRORS = new Set([
  "RedisClient::ConnectionError",
  "RedisClient::CannotConnectError",
  "RedisClient::FailoverError",
  "RedisClient::ReadTimeoutError",
  "RedisClient::ReadOnlyError",
]);

const RETRYABLE_ERRORS = new Set([...CONNECTION_ERRORS, "RedisClient::ProtocolError"]);

const CONNECTION_ERROR = "RedisClient::ConnectionError";
const SENTINEL_DELAY = 0.25;
const DEFAULT_RECONNECT_ATTEMPTS = 2;

const COMMAND_ERRORS: Record<string, string> = {
  WRONGPASS: "RedisClient::AuthenticationError",
  NOPERM: "RedisClient::PermissionError",
  READONLY: "RedisClient::ReadOnlyError",
  MASTERDOWN: "RedisClient::ConnectionError",
  WRONGTYPE: "RedisClient::WrongTypeError",
  OOM: "RedisClient::OutOfMemoryError",
  NOSCRIPT: "RedisClient::NoScriptError",
};

/** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
function _redisClientError(
  error: unknown,
  command: unknown[] | null,
  config: Config | null = null,
): RedisClientError | null {
  if (error instanceof RedisClientError) return error;
  if (!(error instanceof Error)) return null;
  if (error instanceof ReplyError) {
    const code = error.message.split(" ", 1)[0];
    const klass = COMMAND_ERRORS[code] ?? "RedisClient::CommandError";
    return CONNECTION_ERRORS.has(klass)
      ? new RedisClientConnectionError(klass, error.message, command)
      : new RedisClientError(klass, error.message, command);
  }
  const sigil = /^Unknown RESP type (\d+) /.exec(error.message)?.[1];
  if (sigil != null) {
    return new RedisClientError(
      "RedisClient::ProtocolError",
      `Unknown sigil type: ${rbInspect(String.fromCharCode(Number(sigil)))}${config ? ` (${config.serverUrl})` : ""}`,
      command,
    );
  }
  if (error.message === "Command timed out") {
    return new RedisClientConnectionError("RedisClient::ReadTimeoutError", error.message, command);
  }
  if (
    error.name === "MaxRetriesPerRequestError" ||
    error.name === "AbortError" ||
    error.message === "Connection is closed." ||
    (typeof (error as { code?: unknown }).code === "string" &&
      typeof (error as { syscall?: unknown }).syscall === "string")
  ) {
    return new RedisClientConnectionError("RedisClient::ConnectionError", error.message, command);
  }
  return null;
}

/** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
function _generate(args: unknown[]): (string | Buffer)[] {
  const command = args.flatMap((element) =>
    element instanceof Map
      ? [...element].flat()
      : Array.isArray(element)
        ? element
        : element !== null &&
            typeof element === "object" &&
            Object.getPrototypeOf(element) === Object.prototype
          ? Object.entries(element).flat()
          : [element],
  );
  const generated = command.map((element) => {
    if (typeof element === "string") {
      return /\p{Cs}/u.test(element) ? Buffer.from(b(element)) : element;
    } else if (element instanceof Uint8Array) {
      return Buffer.from(element.buffer, element.byteOffset, element.length);
    } else if (typeof element === "number" || typeof element === "bigint") {
      return String(element);
    } else {
      throw new TypeError(
        `Unsupported command argument type: ${rbModName(rbObjClass(element)) as string}`,
      );
    }
  });
  if (generated.length === 0) throw new ArgumentError("can't issue an empty redis command");
  return generated;
}

/** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
async function _close(raw: IORedis): Promise<void> {
  if (raw.status === "end" || raw.status === "wait") return;
  const ended = once(raw, "end");
  raw.disconnect();
  (raw as unknown as { stream?: { destroy(): void } }).stream?.destroy();
  await ended;
}

/** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
function _decode(reply: unknown, command: unknown[] | null): unknown {
  if (Buffer.isBuffer(reply)) return strNew(reply);
  if (Array.isArray(reply)) return reply.map((element) => _decode(element, command));
  if (reply instanceof Error) return _redisClientError(reply, command) ?? reply;
  if (reply != null && Object.getPrototypeOf(reply) === Object.prototype) {
    return Object.fromEntries(
      Object.entries(reply).map(([key, value]) => [key, _decode(value, command)]),
    );
  }
  return reply;
}

/** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
class _RawCommand extends Command {
  override transformReply(result: Buffer | Buffer[]): Buffer | Buffer[] {
    return result;
  }
}

type SSLContext = InstanceType<typeof OpenSSL.SSL.SSLContext>;
type TlsOptions = Exclude<NonNullable<RedisOptions["tls"]>, string>;
type Pem = { toPem(): string };

/** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
async function _tlsOptions(config: Config, context: SSLContext): Promise<Partial<RedisOptions>> {
  const { ca, defaultPaths, minVersion, maxVersion } = await context._setup();
  const roots = defaultPaths ? ((await getHttpAsync()).rootCertificates ?? []) : [];
  const chain = [context.cert ?? [], context.extraChainCert ?? []].flat() as Pem[];
  const tls: TlsOptions = {
    ca: [...roots, ...(ca ?? [])],
    cert: context.cert != null ? chain.map((cert) => cert.toPem()).join("") : undefined,
    key: (context.key as Pem | null)?.toPem(),
    ciphers: context.ciphers ?? undefined,
    minVersion,
    maxVersion,
    secureOptions: context.options,
    rejectUnauthorized: context.verifyMode !== OpenSSL.SSL.VERIFY_NONE,
    checkServerIdentity: (hostname, cert) =>
      !context.verifyHostname ||
      config.path != null ||
      verifyCertificateIdentity(new OpenSSL.X509.Certificate(cert.raw), hostname)
        ? undefined
        : new Error("certificate verify failed (hostname mismatch)"),
  };
  return { tls: { ...tls, ..._servername(config.host) } };
}

/** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
function _servername(host: string | null | undefined): { servername?: string } {
  if (host == null || Resolv.IPv4.Regex.test(host) || Resolv.IPv6.Regex.test(host)) return {};
  return { servername: host };
}

/** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
export class Config {
  readonly id: string | null;
  /** @internal */
  private _host: string | null;
  /** @internal */
  private _port: number | null;
  /** @internal */
  private _path: string | null;
  readonly db: number;
  readonly username: string | null;
  readonly password: string | null;
  readonly protocol: number;
  /** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
  readonly connectTimeout: number;
  /** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
  readonly readTimeout: number;
  /** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
  readonly writeTimeout: number;
  /** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
  readonly reconnectAttempts: number[] | false;
  /** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
  readonly ssl: boolean;
  /** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
  readonly sslParams: Record<string, unknown> | null;
  /** @internal */
  private _sslContext: SSLContext | null = null;

  /** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
  constructor(options: Record<string, unknown> = {}) {
    let host = (options.host as string | undefined) ?? "localhost";
    let port = Number(options.port ?? 6379);
    let path = (options.path as string | undefined) ?? null;
    let db = Number(options.db ?? 0);
    let username = (options.username as string | undefined) ?? null;
    let password = (options.password as string | undefined) ?? null;
    let ssl = Boolean(options.ssl);
    const url = options.url as string | undefined;
    if (url != null) {
      const uri = new URL(url);
      if (uri.protocol === "unix:") {
        path = uri.pathname;
      } else if (uri.protocol === "redis:" || uri.protocol === "rediss:") {
        if (!Object.hasOwn(options, "ssl")) ssl = uri.protocol === "rediss:";
        if (uri.hostname && options.host == null) host = uri.hostname.replace(/^\[|\]$/g, "");
        if (uri.port && options.port == null) port = Number(uri.port);
        if (uri.username && options.username == null) username = decodeURIComponent(uri.username);
        if (uri.password && options.password == null) password = decodeURIComponent(uri.password);
        const dbPath = uri.pathname.replace(/^\//, "");
        if (dbPath && !Object.hasOwn(options, "db")) db = Number(dbPath);
      } else {
        throw new ArgumentError(`Invalid URL: ${JSON.stringify(url)}`);
      }
    }
    const timeout = Number(options.timeout ?? 1.0);
    this.id = (options.id as string | undefined) ?? null;
    this._host = path == null ? host : null;
    this._port = path == null ? port : null;
    this._path = path;
    this.db = db;
    this.username = username;
    this.password = password;
    this.ssl = ssl;
    this.sslParams = (options.sslParams as Config["sslParams"]) ?? null;
    this.protocol = Number(options.protocol ?? 3);
    this.connectTimeout = Number(options.connectTimeout ?? timeout);
    this.readTimeout = Number(options.readTimeout ?? timeout);
    this.writeTimeout = Number(options.writeTimeout ?? timeout);
    const reconnectAttempts = options.reconnectAttempts ?? false;
    this.reconnectAttempts =
      typeof reconnectAttempts === "number"
        ? new Array<number>(reconnectAttempts).fill(0)
        : (reconnectAttempts as number[] | false);
  }

  get host(): string | null {
    return this._host;
  }

  get port(): number | null {
    return this._port;
  }

  get path(): string | null {
    return this._path;
  }

  /** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
  isResolved(): boolean {
    return true;
  }

  /** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
  isSentinel(): this is SentinelConfig {
    return false;
  }

  /** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
  async isRetryConnecting(attempt: number, _error: RedisClientError): Promise<boolean> {
    if (this.reconnectAttempts) {
      const pause = this.reconnectAttempts[attempt];
      if (pause != null) {
        if (pause > 0) await this.sleep(pause);
        return true;
      }
    }
    return false;
  }

  /** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
  sleep(duration: number): Promise<number> {
    return rbFSleep(duration);
  }

  /** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
  async sslContext(): Promise<SSLContext | null> {
    if (this.ssl) {
      if (this._sslContext == null) {
        const params = { ...this.sslParams };

        let cert = params.cert;
        if (typeof cert === "string") {
          if (await File.isExistAsync(cert)) cert = await File.binreadAsync(cert);
          params.cert = new OpenSSL.X509.Certificate(cert as string | Uint8Array);
        }

        let key = params.key;
        if (typeof key === "string") {
          if (await File.isExistAsync(key)) key = await File.binreadAsync(key);
          params.key = OpenSSL.PKey.read(key as string | Uint8Array);
        }

        const context = new OpenSSL.SSL.SSLContext();
        context.setParams(params);
        const { caPath, certStore: store, verifyCallback, verifyDepth } = context;
        if (
          [caPath, verifyCallback, verifyDepth].some((param) => param != null) ||
          (store != null && (store.flags !== 0 || store.purpose !== 0 || store.time != null))
        ) {
          throw new NotImplementedError("ssl_params: node:tls cannot apply a verify setting");
        }
        this._sslContext = context;
      }
      return this._sslContext;
    }
    return null;
  }

  get serverUrl(): string {
    if (this.path != null) return `unix://${this.path}${this.db === 0 ? "" : `?db=${this.db}`}`;
    const host = this.host!.includes(":") ? `[${this.host}]` : this.host;
    return `${this.ssl ? "rediss" : "redis"}://${host}:${this.port}${this.db === 0 ? "" : `/${this.db}`}`;
  }

  /** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
  newClient(): Client {
    return new Client(this);
  }

  /** @internal */
  ioredisOptions(): RedisOptions {
    return {
      ...(this.path != null ? { path: this.path } : { host: this.host!, port: this.port! }),
      db: this.db,
      username: this.username ?? undefined,
      password: this.password ?? undefined,
      connectionName: this.id ?? undefined,
      protocol: this.protocol === 2 ? 2 : 3,
      replyMapping: this.protocol === 2 ? undefined : "resp3",
      tls: this.ssl ? {} : undefined,
      connectTimeout: Math.ceil(this.connectTimeout * 1000),
      lazyConnect: true,
      retryStrategy: () => null,
      maxRetriesPerRequest: 0,
      enableOfflineQueue: true,
    };
  }
}

type Reply = Record<string, string>;

/** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
export class SentinelConfig extends Config {
  /** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
  readonly name: string;
  /** @internal */
  private _role: string;
  /** @internal */
  private _clientConfig: Record<string, unknown>;
  /** @internal */
  private _extraConfig: Record<string, unknown>;
  /** @internal */
  private _toListOfHash: ((reply: unknown) => Reply[]) | null = null;
  /** @internal */
  private _mutex = new Mutex();
  /** @internal */
  private _sentinels = new Map<Config, Client>();
  /** @internal */
  private _sentinelConfigs: Config[];
  /** @internal */
  private _config: Config | null = null;

  /** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
  constructor({
    sentinels,
    sentinelPassword = null,
    sentinelUsername = null,
    role = "master",
    name = null,
    url = null,
    ...clientConfig
  }: Record<string, unknown>) {
    if (!["master", "replica", "slave"].includes(role as string)) {
      throw new ArgumentError(
        `Expected role to be either :master or :replica, got: ${rbInspect(role)}`,
      );
    }

    if (url != null) {
      const { username, password, db, host } = new Config({ url });
      clientConfig = { username, password, db, ...clientConfig };
      if (new URL(url as string).hostname) name ??= host;
    }

    if (name == null) {
      throw new ArgumentError(
        "RedisClient::SentinelConfig requires either a name or an url with a host",
      );
    }

    if (clientConfig.reconnectAttempts == null || clientConfig.reconnectAttempts === false) {
      clientConfig.reconnectAttempts = DEFAULT_RECONNECT_ATTEMPTS;
    }
    super(clientConfig);
    this.name = name as string;
    this._role = role as string;
    this._clientConfig = clientConfig;
    this._extraConfig = { username: sentinelUsername, password: sentinelPassword, db: null };
    if (clientConfig.protocol === 2) {
      this._toListOfHash = (reply) =>
        Array.isArray(reply)
          ? reply.map((l: string[]) => Object.fromEntries(eachSlice(l, 2)))
          : (reply as Reply[]);
    }
    this._sentinelConfigs = this.sentinelsToConfigs(sentinels as unknown[]);
  }

  /** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
  get sentinels(): Config[] {
    return [...this._sentinelConfigs];
  }

  /** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
  async reset(): Promise<void> {
    await this._mutex.synchronize(() => {
      this._config = null;
    });
  }

  override get host(): string | null {
    return this._config != null ? this._config.host : this.name;
  }

  override get port(): number | null {
    return this._config != null ? this._config.port : super.port;
  }

  override get path(): string | null {
    return null;
  }

  /** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
  override async isRetryConnecting(attempt: number, error: RedisClientError): Promise<boolean> {
    if (error.klass !== "RedisClient::ReadTimeoutError") await this.reset();
    return super.isRetryConnecting(attempt, error);
  }

  /** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
  override isSentinel(): this is SentinelConfig {
    return true;
  }

  /** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
  async checkRoleBang(role: unknown): Promise<void> {
    if (this._role === "master") {
      if (role !== "master") {
        await this.sleep(SENTINEL_DELAY);
        throw new RedisClientConnectionError(
          "RedisClient::FailoverError",
          "Expected to connect to a master, but the server is a replica",
        );
      }
    } else if (role !== "slave") {
      await this.sleep(SENTINEL_DELAY);
      throw new RedisClientConnectionError(
        "RedisClient::FailoverError",
        "Expected to connect to a replica, but the server is a master",
      );
    }
  }

  /** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
  override isResolved(): boolean {
    return this._config != null;
  }

  config(): Promise<Config> {
    return this._mutex.synchronize(
      async () =>
        (this._config ??= await (this._role === "master"
          ? this.resolveMaster()
          : this.resolveReplica())),
    );
  }

  /**
   * @internal
   * @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it
   */
  sentinelsToConfigs(sentinels: unknown[]): Config[] {
    return sentinels.map((sentinel) =>
      typeof sentinel === "string"
        ? new Config({ ...this._clientConfig, ...this._extraConfig, url: sentinel })
        : new Config({ ...this._clientConfig, ...this._extraConfig, ...(sentinel as object) }),
    );
  }

  /**
   * @internal
   * @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it
   */
  async resolveMaster(): Promise<Config> {
    try {
      const config = await this.eachSentinel(async (sentinelClient) => {
        const [host, port] =
          ((await sentinelClient.call("SENTINEL", "get-master-addr-by-name", this.name)) as
            string[] | null) ?? [];
        if (host == null || port == null) return null;

        await this.refreshSentinels(sentinelClient);

        return new Config({ host, port: kernelInteger(port), ...this._clientConfig });
      });
      if (config != null) return config;
    } catch (error) {
      if (!(error instanceof RedisClientConnectionError)) throw error;
      throw new RedisClientConnectionError(CONNECTION_ERROR, "No sentinels available");
    }
    throw new RedisClientConnectionError(
      CONNECTION_ERROR,
      `Couldn't locate a replica for role: ${this.name}`,
    );
  }

  /**
   * @internal
   * @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it
   */
  sentinelClient(sentinelConfig: Config): Client {
    const client = this._sentinels.get(sentinelConfig) ?? sentinelConfig.newClient();
    this._sentinels.set(sentinelConfig, client);
    return client;
  }

  /**
   * @internal
   * @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it
   */
  async resolveReplica(): Promise<Config> {
    try {
      const config = await this.eachSentinel(async (sentinelClient) => {
        const reply = await sentinelClient.call("SENTINEL", "replicas", this.name);
        const replicas = (this._toListOfHash?.(reply) ?? (reply as Reply[])).filter((r) => {
          const flags = String(r.flags ?? "").split(",");
          return !(flags.includes("s_down") || flags.includes("o_down"));
        });
        if (replicas.length === 0) return null;

        const replica = replicas[Math.floor(Math.random() * replicas.length)];
        return new Config({
          host: replica.ip,
          port: kernelInteger(replica.port),
          ...this._clientConfig,
        });
      });
      if (config != null) return config;
    } catch (error) {
      if (!(error instanceof RedisClientConnectionError)) throw error;
      throw new RedisClientConnectionError(CONNECTION_ERROR, "No sentinels available");
    }
    throw new RedisClientConnectionError(
      CONNECTION_ERROR,
      `Couldn't locate a replica for role: ${this.name}`,
    );
  }

  /**
   * @internal
   * @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it
   */
  async eachSentinel(
    block: (sentinelClient: Client) => Promise<Config | null>,
  ): Promise<Config | null> {
    let lastError: RedisClientError | null = null;

    for (const sentinelConfig of [...this._sentinelConfigs]) {
      const sentinelClient = this.sentinelClient(sentinelConfig);
      let success = true;
      try {
        const config = await block(sentinelClient);
        if (config != null) return config;
      } catch (error) {
        if (!(error instanceof RedisClientError)) throw error;
        lastError = error;
        success = false;
        await this.sleep(SENTINEL_DELAY);
      } finally {
        if (success) {
          const others = this._sentinelConfigs.filter((other) => other !== sentinelConfig);
          this._sentinelConfigs = [sentinelConfig, ...others];
        }
        sentinelClient.close();
      }
    }

    if (lastError != null) throw lastError;
    return null;
  }

  /**
   * @internal
   * @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it
   */
  async refreshSentinels(sentinelClient: Client): Promise<void> {
    const reply = await sentinelClient.call("SENTINEL", "sentinels", this.name);
    const sentinels = (this._toListOfHash?.(reply) ?? (reply as Reply[])).map((sentinel) => ({
      host: fetch(sentinel, "ip"),
      port: kernelInteger(fetch(sentinel, "port")),
    }));
    const newSentinels = sentinels.filter(
      ({ host, port }) =>
        !this._sentinelConfigs.some((config) => config.host === host && config.port === port),
    );

    this._sentinelConfigs.push(...this.sentinelsToConfigs(newSentinels));
  }
}

/** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
export class Pipeline {
  /**
   * @internal
   * @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it
   */
  readonly _calls: [command: unknown[], block: Block, timeout: number | null][] = [];

  callV(command: unknown[], block?: Block): void {
    this._calls.push([command, block, null]);
  }

  blockingCallV(timeout: number | null, command: unknown[], block?: Block): void {
    this._calls.push([command, block, timeout]);
  }
}

/** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
export class PubSub {
  /** @internal */
  private _raw: IORedis;
  /** @internal */
  private _config: Config;
  /** @internal */
  private _stream: NodeJS.ReadWriteStream;
  /** @internal */
  private _events = new Queue<unknown[] | RedisClientError>();
  /** @internal */
  private _error: RedisClientError | null = null;

  /** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
  constructor(raw: IORedis, config: Config) {
    this._raw = raw;
    this._config = config;
    this._stream = (raw as unknown as { stream: NodeJS.ReadWriteStream }).stream;
    const push = (reply: unknown) =>
      this._events.push(_decode(reply, null) as unknown[] | RedisClientError);
    const decoder = new Decoder({
      onReply: push,
      onErrorReply: push,
      onPush: push,
      getTypeMapping: () => ({
        [RESP_TYPES.SIMPLE_STRING]: Buffer,
        [RESP_TYPES.BLOB_STRING]: Buffer,
      }),
    });
    this._stream.removeAllListeners("data");
    this._stream.on("data", (chunk: Buffer) => {
      try {
        decoder.write(chunk);
      } catch (error) {
        const redisError = _redisClientError(error, null, this._config);
        if (redisError == null) throw error;
        this._stream.removeAllListeners("data");
        this._error = redisError;
        this._events.close();
        this._raw.disconnect();
      }
    });
    raw.on("end", () => {
      this._error ??= new RedisClientConnectionError(
        "RedisClient::ConnectionError",
        "Connection was closed or lost",
      );
      this._events.close();
    });
  }

  callV(command: unknown[]): null {
    const [name, ...args] = _generate(command);
    if (!this._stream.writable) {
      throw new RedisClientConnectionError(
        "RedisClient::ConnectionError",
        "Connection was closed or lost",
        command,
      );
    }
    this._stream.write(new _RawCommand(String(name), args).toWritable(this._stream));
    return null;
  }

  /** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
  async nextEvent(timeout: number | null = null): Promise<unknown[] | RedisClientError | null> {
    const event =
      timeout != null && timeout > 0
        ? await this._events.pop(false, { timeout })
        : await this._events.pop();
    if (event == null && this._error != null) throw this._error;
    return event;
  }

  /** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
  close(): void {
    this._raw.disconnect();
  }
}

export class Client {
  static readonly ERROR_MAPPING: Map<string, typeof BaseError> = new Map([
    ["RedisClient::ConnectionError", ConnectionError],
    ["RedisClient::CommandError", CommandError],
    ["RedisClient::ReadTimeoutError", TimeoutError],
    ["RedisClient::CannotConnectError", CannotConnectError],
    ["RedisClient::AuthenticationError", CannotConnectError],
    ["RedisClient::FailoverError", CannotConnectError],
    ["RedisClient::PermissionError", PermissionError],
    ["RedisClient::WrongTypeError", WrongTypeError],
    ["RedisClient::ReadOnlyError", ReadOnlyError],
    ["RedisClient::ProtocolError", ProtocolError],
    ["RedisClient::OutOfMemoryError", OutOfMemoryError],
    ["RedisClient::NoScriptError", NoScriptError],
  ]);

  static config({ protocol = 3, ...kwargs }: Record<string, unknown> = {}): Config {
    return new Config({ protocol, ...kwargs });
  }

  static sentinel({ protocol = 3, ...kwargs }: Record<string, unknown> = {}): SentinelConfig {
    return new SentinelConfig({ protocol, ...kwargs });
  }

  /** @missingRailsName class — PERMANENT */
  static translateErrorBang(
    error: RedisClientError,
    { mapping = Client.ERROR_MAPPING }: { mapping?: Map<string, typeof BaseError> } = {},
  ): never {
    const redisError = this.translateErrorClass(error.klass, { mapping });
    const translated = new redisError(error.message);
    translated.stack = error.stack;
    translated.cause = error;
    throw translated;
  }

  static isResp3Unsupported(error: RedisClientError): boolean {
    if (error.klass === "RedisClient::UnsupportedServer") return true;
    if (error.klass === "RedisClient::CommandError") {
      return (
        String(error.command?.[0] ?? "").toUpperCase() === "HELLO" &&
        /^NOPROTO(?: |$)/.test(error.message)
      );
    }
    return false;
  }

  /** @internal */
  private static translateErrorClass(
    errorClass: string,
    { mapping = Client.ERROR_MAPPING }: { mapping?: Map<string, typeof BaseError> } = {},
  ): typeof BaseError {
    const redisError = mapping.get(errorClass);
    if (redisError === undefined) throw new KeyError(`key not found: ${errorClass}`);
    return redisError;
  }

  readonly config: Config;
  /** @internal */
  private _raw: IORedis;
  /** @internal */
  private _inheritSocket = false;
  /** @internal */
  private _closing = false;
  /** @internal */
  private _disableReconnection = false;

  /** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
  constructor(config: Config) {
    this.config = config;
    this._raw = new IORedis(config.ioredisOptions());
    this._raw.on("error", () => {});
  }

  get id(): string | null {
    return this.config.id;
  }

  get serverUrl(): string {
    return this.config.serverUrl;
  }

  get timeout(): number {
    return this.config.readTimeout;
  }

  get db(): number {
    return this.config.db;
  }

  get protocol(): number {
    return this.config.protocol;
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

  get username(): string | null {
    return this.config.username;
  }

  get password(): string | null {
    return this.config.password;
  }

  /**
   * @internal
   * @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it
   */
  call(...command: unknown[]): Promise<unknown> {
    return this.ensureConnected(() =>
      this.send(command, Math.ceil(this.config.readTimeout * 1000)),
    );
  }

  async callV(command: unknown[], block?: Block): Promise<unknown> {
    try {
      const reply = await this.call(...command);
      return block ? block(reply) : reply;
    } catch (rawError) {
      if (!(rawError instanceof RedisClientError)) throw rawError;
      const error = rawError;
      if (Client.isResp3Unsupported(error)) throw error;

      Client.translateErrorBang(error);
    }
  }

  async blockingCallV(timeout: number | null, command: unknown[], block?: Block): Promise<unknown> {
    if (timeout != null && timeout > 0) {
      timeout += this.config.readTimeout;
    }

    try {
      const reply = await this.ensureConnected(
        () =>
          this.send(command, timeout == null || timeout === 0 ? null : Math.ceil(timeout * 1000)),
        (error) => error.klass !== "RedisClient::ReadTimeoutError",
      );
      return block ? block(reply) : reply;
    } catch (rawError) {
      if (!(rawError instanceof RedisClientError)) throw rawError;
      const error = rawError;
      if (Client.isResp3Unsupported(error)) throw error;

      Client.translateErrorBang(error);
    }
  }

  async pipelined(
    { exception = true }: { exception?: boolean } = {},
    block: (pipeline: Pipeline) => unknown,
  ): Promise<unknown[] | null> {
    try {
      const pipeline = new Pipeline();
      await block(pipeline);
      return await this.ensureConnected(() => this.execPipeline(pipeline, exception, false));
    } catch (rawError) {
      if (!(rawError instanceof RedisClientError)) throw rawError;
      const error = rawError;
      if (Client.isResp3Unsupported(error)) throw error;

      Client.translateErrorBang(error);
    }
  }

  async multi(
    { watch = null }: { watch?: unknown[] | null } = {},
    block: (transaction: Pipeline) => unknown,
  ): Promise<unknown[] | null> {
    try {
      if (watch != null) {
        return await this.ensureConnected(async () => {
          await this.call("watch", ...watch);
          try {
            const transaction = new Pipeline();
            await block(transaction);
            return await this.execPipeline(transaction, true, true);
          } catch (error) {
            if (this.isConnected()) await this.call("unwatch");
            throw error;
          }
        }, false);
      } else {
        const transaction = new Pipeline();
        await block(transaction);
        if (transaction._calls.length === 0) return [];
        return await this.ensureConnected(() => this.execPipeline(transaction, true, true));
      }
    } catch (rawError) {
      if (!(rawError instanceof RedisClientError)) throw rawError;
      const error = rawError;
      if (Client.isResp3Unsupported(error)) throw error;

      Client.translateErrorBang(error);
    }
  }

  /** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
  async disableReconnection<T>(block: () => T | Promise<T>): Promise<T> {
    return await this.ensureConnected(block, false);
  }

  /** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
  isConnected(): boolean {
    return (
      this._raw.status === "ready" &&
      (this._raw as unknown as { stream?: { writable: boolean } }).stream?.writable === true
    );
  }

  /** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
  async pubsub(): Promise<PubSub> {
    const sub = new PubSub(await this.ensureConnected(() => this._raw), this.config);
    this._raw = this._raw.duplicate();
    this._raw.on("error", () => {});
    return sub;
  }

  /** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
  close(): void {
    if (this._raw.status !== "wait" && this._raw.status !== "end") {
      this._closing = true;
      this._raw.disconnect();
    }
  }

  inheritSocketBang(): void {
    this._inheritSocket = true;
  }

  /**
   * @internal
   * @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it
   */
  private async connect(): Promise<void> {
    const condition = (this._raw as unknown as { condition?: { select?: number } }).condition;
    if (condition != null) condition.select = this.config.db;
    const context = await this.config.sslContext();
    if (this.config.isSentinel()) {
      try {
        const { host, port } = await this.config.config();
        Object.assign(this._raw.options, { host, port });
      } catch (error) {
        if (!(error instanceof RedisClientConnectionError)) throw error;
        throw new RedisClientConnectionError("RedisClient::CannotConnectError", error.message);
      }
    }
    try {
      if (context != null)
        Object.assign(this._raw.options, await _tlsOptions(this.config, context));
      await this._raw.connect();
      if (this.config.isSentinel()) {
        const reply = await this.send(["ROLE"], Math.ceil(this.config.readTimeout * 1000));
        await this.config.checkRoleBang(Array.isArray(reply) ? reply[0] : reply);
      }
    } catch (error) {
      if (this._raw.status !== "end") this._raw.disconnect();
      if (
        error instanceof RedisClientError &&
        (!(error instanceof RedisClientConnectionError) ||
          error.klass === "RedisClient::FailoverError")
      ) {
        throw error;
      }
      throw new RedisClientConnectionError(
        "RedisClient::CannotConnectError",
        (error as Error).message,
      );
    }
    const negotiated = (this._raw as unknown as { condition?: { protocol?: number } }).condition
      ?.protocol;
    if (this.config.protocol === 3 && negotiated === 2) {
      this._raw.disconnect();
      throw new RedisClientError(
        "RedisClient::UnsupportedServer",
        `redis-client requires Redis 6+ with HELLO command available (${this.serverUrl})`,
      );
    }
  }

  /** @internal */
  private async ensureConnected<T>(
    block: () => T | Promise<T>,
    retryable: boolean | ((error: RedisClientError) => boolean) = true,
  ): Promise<T> {
    if (this._disableReconnection) {
      return await block();
    } else if (retryable !== false) {
      for (let attempt = 0; ; attempt++) {
        try {
          if (this._closing) await _close(this._raw);
          this._closing = false;
          if (this._raw.status === "wait" || this._raw.status === "end") await this.connect();
          return await block();
        } catch (error) {
          if (!(error instanceof RedisClientError) || !RETRYABLE_ERRORS.has(error.klass)) {
            throw error;
          }
          await _close(this._raw);
          if (
            (typeof retryable === "function" && !retryable(error)) ||
            this._disableReconnection ||
            !(await this.config.isRetryConnecting(attempt, error))
          ) {
            throw error;
          }
        }
      }
    } else {
      const previousDisableReconnection = this._disableReconnection;
      await this.ensureConnected(() => null);
      try {
        this._disableReconnection = true;
        return await block();
      } catch (error) {
        if (error instanceof RedisClientError && RETRYABLE_ERRORS.has(error.klass)) {
          await _close(this._raw);
        }
        throw error;
      } finally {
        this._disableReconnection = previousDisableReconnection;
      }
    }
  }

  /** @internal */
  private async send(command: unknown[], timeoutMs: number | null): Promise<unknown> {
    const [name, ...args] = _generate(command);
    const cmd = new _RawCommand(String(name).toLowerCase(), args, { replyEncoding: null });
    if (timeoutMs != null) cmd.setTimeout(timeoutMs);
    this._raw.sendCommand(cmd);
    let reply: unknown;
    try {
      reply = await cmd.promise;
    } catch (error) {
      throw _redisClientError(error, command, this.config) ?? error;
    }
    return _decode(reply, command);
  }

  /** @internal */
  private async execPipeline(
    pipeline: Pipeline,
    exception: boolean,
    transaction: boolean,
  ): Promise<unknown[] | null> {
    if (!transaction && pipeline._calls.length === 0) return [];
    const raw = (transaction ? this._raw.multi() : this._raw.pipeline()) as ReturnType<
      IORedis["pipeline"]
    > & { sendCommand(command: Command): unknown };
    const cmds: Command[] = [];
    for (const [command] of pipeline._calls) {
      const [name, ...args] = _generate(command);
      const cmd = new _RawCommand(String(name).toLowerCase(), args, { replyEncoding: null });
      cmds.push(cmd);
      raw.sendCommand(cmd);
    }
    const deadline = (timeouts: (number | null)[]) =>
      timeouts.includes(0)
        ? null
        : (Math.max(0, ...timeouts.map((timeout) => timeout ?? 0)) + this.config.readTimeout) *
          1000;
    const exec = raw.exec();
    const reads = transaction
      ? [
          {
            promise: exec,
            timeoutMs: deadline(pipeline._calls.map(([, , timeout]) => timeout)),
          },
        ]
      : cmds.map((cmd, i) => ({
          promise: cmd.promise,
          timeoutMs: deadline([pipeline._calls[i][2]]),
        }));
    const watchdog = async () => {
      for (const read of reads) {
        if (read.timeoutMs == null) {
          await read.promise.catch(() => null);
          continue;
        }
        let timer: ReturnType<typeof setTimeout> | undefined;
        const replied = await Promise.race([
          (async () => {
            await read.promise.catch(() => null);
            return true;
          })(),
          new Promise<boolean>((resolve) => {
            timer = setTimeout(() => resolve(false), Math.ceil(read.timeoutMs!));
          }),
        ]);
        clearTimeout(timer);
        if (!replied) {
          await _close(this._raw);
          throw new Error("Command timed out");
        }
      }
    };
    let replies: Awaited<ReturnType<typeof raw.exec>>;
    try {
      [replies] = await Promise.all([exec, watchdog()]);
    } catch (error) {
      const previous = (error as { previousErrors?: unknown[] }).previousErrors?.[0];
      throw _redisClientError(previous ?? error, null, this.config) ?? error;
    }
    if (replies == null) return null;
    const results: unknown[] = [];
    for (const [i, [error, reply]] of replies.entries()) {
      const [command, block] = pipeline._calls[i];
      const result =
        error != null
          ? (_redisClientError(error, command, this.config) ?? error)
          : _decode(reply, command);
      if (
        result instanceof RedisClientError &&
        (exception || (RETRYABLE_ERRORS.has(result.klass) && !(error instanceof ReplyError)))
      ) {
        throw result;
      }
      results.push(block ? block(result) : result);
    }
    return results;
  }
}
