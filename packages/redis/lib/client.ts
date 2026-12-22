import { once } from "node:events";
import { KeyError } from "@blazetrails/ruby-compat/key-error";
import {
  Command,
  Redis as IORedis,
  ReplyError,
  SentinelConnector,
  type RedisOptions,
} from "ioredis";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { File } from "@blazetrails/ruby-compat/file";
import { getHttpAsync } from "@blazetrails/ruby-compat/http-adapter";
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
  "RedisClient::ReadTimeoutError",
  "RedisClient::ReadOnlyError",
]);

const RETRYABLE_ERRORS = new Set([...CONNECTION_ERRORS, "RedisClient::ProtocolError"]);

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
  if (config.sentinels != null) return { tls, sentinelTLS: tls };
  return { tls: { ...tls, ..._servername(config.host) } };
}

/** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
function _servername(host: string | null | undefined): { servername?: string } {
  if (host == null || Resolv.IPv4.Regex.test(host) || Resolv.IPv6.Regex.test(host)) return {};
  return { servername: host };
}

type Endpoint = { host?: string; port?: number };

/** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
class _SentinelConnector extends (SentinelConnector as unknown as new (options: unknown) => {
  options: RedisOptions;
  connectToSentinel(endpoint: Endpoint, options?: RedisOptions): unknown;
  sentinelNatResolve(item: Endpoint | null): Endpoint | null;
}) {
  override connectToSentinel(endpoint: Endpoint, options?: RedisOptions): unknown {
    const { sentinelTLS } = this.options;
    const tls = sentinelTLS && { ...sentinelTLS, ..._servername(endpoint.host) };
    return super.connectToSentinel(endpoint, { ...options, tls });
  }

  override sentinelNatResolve(item: Endpoint | null): Endpoint | null {
    const resolved = super.sentinelNatResolve(item);
    return resolved && { ...resolved, ..._servername(resolved.host) };
  }
}

/** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
export class Config {
  readonly id: string | null;
  readonly host: string | null;
  readonly port: number | null;
  readonly path: string | null;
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
  readonly sentinels: { host?: string; port?: number }[] | null;
  /** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
  readonly name: string | null;
  /** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
  readonly ssl: boolean;
  /** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
  readonly sslParams: Record<string, unknown> | null;
  /** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
  readonly role: string;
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
    let name = (options.name as string | undefined) ?? null;
    if (options.sentinels != null) {
      const role = options.role ?? "master";
      if (!["master", "replica", "slave"].includes(role as string)) {
        throw new ArgumentError(
          `Expected role to be either :master or :replica, got: ${rbInspect(role)}`,
        );
      }
    }
    const url = options.url as string | undefined;
    if (url != null) {
      const uri = new URL(url);
      if (uri.protocol === "unix:") {
        path = uri.pathname;
      } else if (uri.protocol === "redis:" || uri.protocol === "rediss:") {
        if (!Object.hasOwn(options, "ssl") && options.sentinels == null) {
          ssl = uri.protocol === "rediss:";
        }
        if (uri.hostname && options.host == null) host = uri.hostname.replace(/^\[|\]$/g, "");
        if (uri.hostname && options.sentinels != null) name ??= uri.hostname;
        if (uri.port && options.port == null) port = Number(uri.port);
        if (uri.username && options.username == null) username = decodeURIComponent(uri.username);
        if (uri.password && options.password == null) password = decodeURIComponent(uri.password);
        const dbPath = uri.pathname.replace(/^\//, "");
        if (dbPath && !Object.hasOwn(options, "db")) db = Number(dbPath);
      } else {
        throw new ArgumentError(`Invalid URL: ${JSON.stringify(url)}`);
      }
    }
    if (options.sentinels != null && name == null) {
      throw new ArgumentError(
        "RedisClient::SentinelConfig requires either a name or an url with a host",
      );
    }
    const timeout = Number(options.timeout ?? 1.0);
    this.id = (options.id as string | undefined) ?? null;
    this.host = path == null ? host : null;
    this.port = path == null ? port : null;
    this.path = path;
    this.db = db;
    this.username = username;
    this.password = password;
    this.ssl = ssl;
    this.sslParams = (options.sslParams as Config["sslParams"]) ?? null;
    this.role = (options.role as string | undefined) ?? "master";
    this.protocol = Number(options.protocol ?? 3);
    this.connectTimeout = Number(options.connectTimeout ?? timeout);
    this.readTimeout = Number(options.readTimeout ?? timeout);
    this.writeTimeout = Number(options.writeTimeout ?? timeout);
    let reconnectAttempts = options.reconnectAttempts ?? false;
    if (options.sentinels != null && reconnectAttempts === false) {
      reconnectAttempts = DEFAULT_RECONNECT_ATTEMPTS;
    }
    this.reconnectAttempts =
      typeof reconnectAttempts === "number"
        ? new Array<number>(reconnectAttempts).fill(0)
        : (reconnectAttempts as number[] | false);
    this.sentinels = (options.sentinels as Config["sentinels"]) ?? null;
    this.name = name;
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
      ...(this.sentinels
        ? {
            sentinels: this.sentinels,
            name: this.name ?? undefined,
            role: this.role === "master" ? "master" : "slave",
            Connector: _SentinelConnector as unknown as RedisOptions["Connector"],
          }
        : this.path != null
          ? { path: this.path }
          : { host: this.host!, port: this.port! }),
      db: this.db,
      username: this.username ?? undefined,
      password: this.password ?? undefined,
      connectionName: this.id ?? undefined,
      protocol: this.protocol === 2 ? 2 : 3,
      replyMapping: this.protocol === 2 ? undefined : "resp3",
      tls: this.ssl ? {} : undefined,
      enableTLSForSentinelMode: this.ssl,
      connectTimeout: Math.ceil(this.connectTimeout * 1000),
      lazyConnect: true,
      retryStrategy: () => null,
      maxRetriesPerRequest: 0,
      enableOfflineQueue: true,
    };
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
  private _events = new Queue<unknown[] | RedisClientError>();
  /** @internal */
  private _channels: Record<string, Set<string>> = {
    subscribe: new Set(),
    psubscribe: new Set(),
    ssubscribe: new Set(),
  };

  /** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
  constructor(raw: IORedis, config: Config) {
    this._raw = raw;
    this._config = config;
    raw.on("message", (channel: string, message: string) =>
      this._events.push(["message", channel, message]),
    );
    raw.on("pmessage", (pattern: string, channel: string, message: string) =>
      this._events.push(["pmessage", pattern, channel, message]),
    );
    raw.on("smessage", (channel: string, message: string) =>
      this._events.push(["smessage", channel, message]),
    );
    raw.on("end", () =>
      this._events.push(
        new RedisClientConnectionError("RedisClient::ConnectionError", "Connection lost"),
      ),
    );
  }

  async callV(command: unknown[]): Promise<void> {
    const [name, ...channels] = _generate(command).map(String);
    const type = name.toLowerCase();
    const set = this._channels[type.replace(/^(p|s)?un/, "$1")];
    try {
      if (this._raw.status === "wait") await this._raw.connect();
      await this._raw.call(type, ...channels);
    } catch (error) {
      const redisError = _redisClientError(error, command, this._config);
      if (redisError && !(redisError instanceof RedisClientConnectionError)) {
        this._events.push(redisError);
        return;
      }
      throw redisError ?? error;
    }
    const count = () =>
      set === this._channels.ssubscribe
        ? set.size
        : this._channels.subscribe.size + this._channels.psubscribe.size;
    if (type.includes("unsubscribe")) {
      const targets = channels.length === 0 ? [...set] : channels;
      if (targets.length === 0) this._events.push([type, null, count()]);
      for (const channel of targets) {
        set.delete(channel);
        this._events.push([type, channel, count()]);
      }
    } else {
      for (const channel of channels) {
        set.add(channel);
        this._events.push([type, channel, count()]);
      }
    }
  }

  /** @noRailsEquivalent CONVERGEABLE port-redis-client-and-rebase-redis-on-it */
  async nextEvent(timeout: number | null = null): Promise<unknown[] | null> {
    const event =
      timeout != null && timeout > 0
        ? await this._events.pop(false, { timeout })
        : await this._events.pop();
    if (event instanceof RedisClientError) throw event;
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

  static sentinel({ protocol = 3, ...kwargs }: Record<string, unknown> = {}): Config {
    return new Config({ protocol, ...kwargs });
  }

  /** @missingRailsName class — PERMANENT */
  static translateErrorBang(
    error: RedisClientError,
    { mapping = Client.ERROR_MAPPING }: { mapping?: Map<string, typeof BaseError> } = {},
  ): never {
    const redisError = this.translateErrorClass(error.klass, { mapping });
    const translated = new redisError(error.message);
    translated.stack = error.stack;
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

  async callV(command: unknown[], block?: Block): Promise<unknown> {
    try {
      const reply = await this.ensureConnected(() =>
        this.send(command, Math.ceil(this.config.readTimeout * 1000)),
      );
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
        const call = (command: unknown[]) =>
          this.ensureConnected(() => this.send(command, Math.ceil(this.config.readTimeout * 1000)));
        return await this.ensureConnected(async () => {
          await call(["watch", ...watch]);
          try {
            const transaction = new Pipeline();
            await block(transaction);
            return await this.execPipeline(transaction, true, true);
          } catch (error) {
            if (this.isConnected()) await call(["unwatch"]);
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
    if (this._raw.status !== "wait" && this._raw.status !== "end") this._raw.disconnect();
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
    try {
      if (context != null)
        Object.assign(this._raw.options, await _tlsOptions(this.config, context));
      await this._raw.connect();
    } catch (error) {
      if (this._raw.status !== "end") this._raw.disconnect();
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
