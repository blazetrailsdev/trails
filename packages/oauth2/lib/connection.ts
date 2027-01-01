import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Errno } from "@blazetrails/ruby-compat/errno";
import { Hash, eachPair, merge } from "@blazetrails/ruby-compat/hash";
import { rbObjDup, rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { IOError } from "@blazetrails/ruby-compat/io-error";
import { HTTP, HTTPBadResponse, HTTPHeaderSyntaxError } from "@blazetrails/ruby-compat/net/http";
import { HTTPRequest } from "@blazetrails/ruby-compat/net/http/request";
import type { HTTPResponse } from "@blazetrails/ruby-compat/net/http/response";
import { ProtocolError } from "@blazetrails/ruby-compat/net/protocol";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { rbInspect, rbObjAsString, rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { SocketError } from "@blazetrails/ruby-compat/socket";
import { stringToSym } from "@blazetrails/ruby-compat/symbol";
import { Timeout } from "@blazetrails/ruby-compat/timeout";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { strNew } from "@blazetrails/ruby-compat/string/bytes";
import { DEFAULT_PARSER, URI, type Generic } from "@blazetrails/ruby-compat/uri";
import type { HTTP as URIHTTP } from "@blazetrails/ruby-compat/uri/http";
import { Zlib } from "@blazetrails/ruby-compat/zlib";
import { Formatter, type LoggerOptions } from "./logging-formatter.js";

/** @noRailsEquivalent PERMANENT */
export type Params = Record<string, unknown>;

/** @noRailsEquivalent PERMANENT */
export interface ParamsEncoder {
  encode(params: Params | null): string | null;
  decode(query: string | null): Params | null;
}

/** @noRailsEquivalent PERMANENT */
export interface RequestOptions {
  timeout?: number;
  openTimeout?: number;
  readTimeout?: number;
  writeTimeout?: number;
  paramsEncoder?: ParamsEncoder;
}

/** @noRailsEquivalent PERMANENT */
export interface ConnectionOptions {
  request?: RequestOptions;
  headers?: Record<string, string>;
  params?: Params;
  ssl?: Record<string, unknown>;
  proxy?: unknown;
}

/** @noRailsEquivalent PERMANENT */
export interface AdapterRequest {
  method: string;
  headers: Record<string, string>;
  body?: unknown;
  redirect: "manual";
  signal?: AbortSignal;
  openTimeout?: number;
}

/** @noRailsEquivalent PERMANENT */
export interface AdapterResponse {
  status: number;
  headers: Iterable<[string, string]>;
  arrayBuffer(): Promise<unknown>;
}

/** @noRailsEquivalent PERMANENT */
export type Adapter = (url: string, init: AdapterRequest) => Promise<AdapterResponse>;

/** @noRailsEquivalent PERMANENT */
export class ConnectionFailed extends StandardError {
  /** @noRailsEquivalent PERMANENT */
  readonly wrappedException: Error | null;

  /** @noRailsEquivalent PERMANENT */
  constructor(exc: Error | string) {
    super(typeof exc === "string" ? exc : exc.message);
    this.wrappedException = typeof exc === "string" ? null : exc;
  }
}

/** @noRailsEquivalent PERMANENT */
export class TimeoutError extends StandardError {
  /** @noRailsEquivalent PERMANENT */
  readonly wrappedException: Error | null;

  /** @noRailsEquivalent PERMANENT */
  constructor(exc: Error | string = "timeout") {
    super(typeof exc === "string" ? exc : exc.message);
    this.wrappedException = typeof exc === "string" ? null : exc;
  }
}

/** @noRailsEquivalent PERMANENT */
export class Headers extends Hash<string, string> {
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _names = new Map<string, string>();

  /** @noRailsEquivalent PERMANENT */
  constructor(hash: object | null = null) {
    super();
    if (hash != null) this.update(hash);
  }

  /** @noRailsEquivalent PERMANENT */
  override get(key: string): string | undefined {
    return super.get(this._names.get(key.toLowerCase()) ?? key);
  }

  /** @noRailsEquivalent PERMANENT */
  override set(key: string, val: unknown): this {
    const lower = key.toLowerCase();
    if (!this._names.has(lower)) this._names.set(lower, key);
    return super.set(
      this._names.get(lower)!,
      Array.isArray(val) ? val.join(", ") : (val as string),
    );
  }

  /** @noRailsEquivalent PERMANENT */
  override delete(key: string): string | null {
    const lower = key.toLowerCase();
    const name = this._names.get(lower);
    if (name === undefined) return null;
    this._names.delete(lower);
    return super.delete(name);
  }

  /** @noRailsEquivalent PERMANENT */
  override has(key: string): boolean {
    return this._names.has(key.toLowerCase());
  }

  /** @noRailsEquivalent PERMANENT */
  override isKey(key: string): boolean {
    return this.has(key);
  }

  /** @noRailsEquivalent PERMANENT */
  override update(other: object): this {
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- other may be a Hash (Map), which eachPair dispatches
    eachPair(other as Record<string, string>, (key, value) => {
      this.set(key, value);
    });
    return this;
  }

  /** @noRailsEquivalent PERMANENT */
  initializeCopy(orig: Headers): this {
    this._names = new Map();
    super.clear();
    return this.update(orig);
  }
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _escape(s: unknown): string {
  return encodeURIComponent(rbObjAsString(s)).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _unescape(s: string): string {
  return s.replaceAll("+", " ").replace(/(?:%[0-9a-f]{2})+/gi, (m) =>
    strNew(
      m
        .slice(1)
        .split("%")
        .map((hex) => Number.parseInt(hex, 16)),
    ),
  );
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _sortedPairs(params: object): [string, unknown][] {
  const pairs: [string, unknown][] = [];
  // eslint-disable-next-line blazetrails/ruby-compat-native-required -- params may be a Hash (Map), which eachPair dispatches
  eachPair(params as Params, (key, value) => pairs.push([key, value]));
  return pairs.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _encodePair(parent: string, value: unknown): string {
  if (rbObjIsKindOf(value, Hash)) {
    return _sortedPairs(value as object)
      .map(([key, val]) => _encodePair(`${parent}%5B${_escape(key)}%5D`, val))
      .join("&");
  } else if (Array.isArray(value)) {
    const newParent = `${parent}%5B%5D`;
    if (value.length === 0) return newParent;
    return value.map((val) => _encodePair(newParent, val)).join("&");
  } else if (value == null) {
    return parent;
  } else {
    return `${parent}=${_escape(value)}`;
  }
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _queryPairs(query: string): [string, string | null][] {
  return query
    .split("&")
    .filter((pair) => pair !== "")
    .map((pair) => {
      const index = pair.indexOf("=");
      return index === -1
        ? [_unescape(pair), null]
        : [_unescape(pair.slice(0, index)), _unescape(pair.slice(index + 1))];
    });
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _dehash(hash: Params, depth: number): unknown {
  for (const [key, value] of Object.entries(hash)) {
    if (rbObjIsKindOf(value, Hash)) hash[key] = _dehash(value as Params, depth + 1);
  }
  const keys = Object.keys(hash);
  return depth > 0 && keys.length > 0 && keys.every((k) => /^\d+$/.test(k))
    ? _sortedPairs(hash).map(([, value]) => value)
    : hash;
}

/** @noRailsEquivalent PERMANENT */
export const NestedParamsEncoder: ParamsEncoder = {
  encode(params) {
    if (params == null) return null;
    return _sortedPairs(params)
      .map(([key, value]) => _encodePair(_escape(key), value))
      .join("&");
  },

  decode(query) {
    if (query == null) return null;
    const params = Object.create(null) as Params;
    for (const [key, value] of _queryPairs(query)) {
      let context: Params | unknown[] = params;
      const subkeys = key.match(/[^[\]]+(?:\]?\[\])?/g) ?? [];
      for (const [i, match] of subkeys.entries()) {
        const isArray = /[[\]]+$/.test(match);
        const subkey = match.replace(/[[\]]+$/, "");
        const isLast = i === subkeys.length - 1;
        if (Array.isArray(context)) {
          const last: unknown = context.at(-1);
          if (!rbObjIsKindOf(last, Hash) || subkey in (last as Params)) {
            context.push(Object.create(null));
          }
          context = context.at(-1) as Params;
        }
        if (!isLast || isArray) {
          const current: unknown = context[subkey];
          if (current != null && Array.isArray(current) !== isArray) {
            throw new TypeError(
              `expected ${isArray ? "Array" : "Hash"} (got ${Array.isArray(current) ? "Array" : typeof current === "string" ? "String" : "Hash"}) for param \`${subkey}'`,
            );
          }
          context = (context[subkey] ??= isArray ? [] : Object.create(null)) as Params | unknown[];
        }
        if (isLast) {
          if (Array.isArray(context)) context.push(value);
          else context[subkey] = value;
        }
      }
    }
    return _dehash(params, 0) as Params;
  },
};

/** @noRailsEquivalent PERMANENT */
export const FlatParamsEncoder: ParamsEncoder = {
  encode(params) {
    if (params == null) return null;
    return _sortedPairs(params)
      .map(([key, value]) => {
        const encodedKey = _escape(key);
        if (value == null) return encodedKey;
        if (!Array.isArray(value)) return `${encodedKey}=${_escape(value)}`;
        if (value.length === 0) return `${encodedKey}=`;
        return value.map((subValue) => `${encodedKey}=${_escape(subValue)}`).join("&");
      })
      .join("&");
  },

  decode(query) {
    if (query == null) return null;
    const params = Object.create(null) as Params;
    for (const [key, pairValue] of _queryPairs(query)) {
      const value = pairValue ?? true;
      const current = params[key];
      if (Array.isArray(current)) current.push(value);
      else params[key] = current == null ? value : [current, value];
    }
    return params;
  },
};

const METHODS_WITH_BODY = new Set(["post", "put", "patch"]);

/** @noRailsEquivalent PERMANENT */
export class Env {
  method: string;
  /** @noRailsEquivalent PERMANENT */
  url: Generic;
  body: unknown;
  /** @noRailsEquivalent PERMANENT */
  requestHeaders: Headers;
  status: number | null = null;
  /** @noRailsEquivalent PERMANENT */
  responseHeaders: Headers | null = null;
  request: RequestOptions;

  /** @noRailsEquivalent PERMANENT */
  constructor(
    method: string,
    url: Generic,
    body: unknown,
    requestHeaders: Headers,
    request: RequestOptions,
  ) {
    this.method = method;
    this.url = url;
    this.body = body;
    this.requestHeaders = requestHeaders;
    this.request = request;
  }

  get params(): Params | null {
    return (this.request.paramsEncoder ?? NestedParamsEncoder).decode(this.url.query);
  }

  /** @noRailsEquivalent PERMANENT */
  isNeedsBody(): boolean {
    return !rtest(this.body) && METHODS_WITH_BODY.has(this.method.toLowerCase());
  }

  /** @noRailsEquivalent PERMANENT */
  clearBody(): void {
    this.requestHeaders.set("Content-Length", "0");
    this.body = "";
  }
}

/** @noRailsEquivalent PERMANENT */
export class ConnectionResponse {
  /** @noRailsEquivalent PERMANENT */
  readonly env: Env;

  /** @noRailsEquivalent PERMANENT */
  constructor(env: Env) {
    this.env = env;
  }

  get status(): number {
    return this.env.status!;
  }

  get headers(): Headers {
    return this.env.responseHeaders!;
  }

  get body(): unknown {
    return this.env.body;
  }
}

/** @noRailsEquivalent PERMANENT */
export class ConnectionRequest {
  readonly method: string;
  /** @noRailsEquivalent PERMANENT */
  path: string | null = null;
  params: Params;
  headers: Headers;
  /** @noRailsEquivalent PERMANENT */
  options: RequestOptions;
  body: unknown = null;

  /** @noRailsEquivalent PERMANENT */
  constructor(method: string, params: Params, headers: Headers, options: RequestOptions) {
    this.method = method;
    this.params = params;
    this.headers = headers;
    this.options = options;
  }

  /** @noRailsEquivalent PERMANENT */
  url(path: string, params: Params | null = null): void {
    const [target, query = null] = path.split("#", 1)[0].split(/\?(.*)/s, 2);
    this.path = target;
    Object.assign(
      this.params,
      (this.options.paramsEncoder ?? NestedParamsEncoder).decode(query),
      params,
    );
  }
}

/** @noRailsEquivalent PERMANENT */
export interface Handler {
  onRequest?(env: Env): void;
  onComplete?(env: Env): void;
}

/** @noRailsEquivalent PERMANENT */
export class UrlEncoded implements Handler {
  /** @noRailsEquivalent PERMANENT */
  static mimeType = "application/x-www-form-urlencoded";

  onRequest(env: Env): void {
    const type = (env.requestHeaders.get("Content-Type") ?? "").split(";", 1)[0];
    if (!rtest(env.body) || !(type === "" || type === UrlEncoded.mimeType)) return;

    if (!rtest(env.requestHeaders.get("Content-Type"))) {
      env.requestHeaders.set("Content-Type", UrlEncoded.mimeType);
    }
    if (typeof env.body === "string" || env.body instanceof Uint8Array) return;
    env.body = (env.request.paramsEncoder ?? NestedParamsEncoder).encode(env.body as Params);
  }
}

/** @noRailsEquivalent PERMANENT */
export class ResponseLogger implements Handler {
  #formatter: Formatter;

  /** @noRailsEquivalent PERMANENT */
  constructor(logger: unknown, options: LoggerOptions = {}) {
    const { formatter: formatterClass = Formatter, ...rest } = options;
    this.#formatter = new formatterClass({ logger, options: rest });
  }

  onRequest(env: Env): void {
    this.#formatter.request(env);
  }

  onComplete(env: Env): void {
    this.#formatter.response(env);
  }
}

const TIMEOUT_CODES = new Set([
  "ETIMEDOUT",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_BODY_TIMEOUT",
]);

const NET_HTTP_EXCEPTIONS = [
  IOError,
  Errno.EADDRNOTAVAIL,
  Errno.EALREADY,
  Errno.ECONNABORTED,
  Errno.ECONNREFUSED,
  Errno.ECONNRESET,
  Errno.EHOSTUNREACH,
  Errno.EINVAL,
  Errno.ENETUNREACH,
  Errno.EPIPE,
  HTTPBadResponse,
  HTTPHeaderSyntaxError,
  ProtocolError,
  SocketError,
  Zlib.Error,
];

const TLS_CODES =
  /^(?:CERT_|CRL_|UNABLE_TO_|ERR_TLS_|ERR_SSL_)|SELF_SIGNED|^(?:EPROTO|HOSTNAME_MISMATCH|INVALID_CA|INVALID_PURPOSE|PATH_LENGTH_EXCEEDED)$/;

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _wrapAdapterError(e: unknown): unknown {
  if (!(e instanceof globalThis.Error)) return e;
  if (e.name === "TimeoutError" && !(e instanceof StandardError)) return new TimeoutError(e);
  const cause = e.cause as { code?: string; message?: string; name?: string } | undefined;
  if (!(e instanceof TypeError) || cause == null) return e;
  if (cause.name === "TimeoutError" || TIMEOUT_CODES.has(cause.code ?? "")) {
    return new TimeoutError(new globalThis.Error(cause.message || cause.code, { cause: e }));
  }
  if (cause.code == null || TLS_CODES.test(cause.code)) return e;
  return new ConnectionFailed(new globalThis.Error(cause.message || cause.code, { cause: e }));
}

interface ProxyOptions {
  uri: Generic;
  user: string | null;
  password: string | null;
}

const TIMEOUT_KEYS = {
  read: "readTimeout",
  open: "openTimeout",
  write: "writeTimeout",
} as const;

const SSL_OPTIONS = new Set([
  "verify",
  "verifyHostname",
  "hostname",
  "verifyMode",
  "verifyDepth",
  "caFile",
  "caPath",
  "certStore",
  "clientCert",
  "clientKey",
  "certificate",
  "privateKey",
  "version",
  "minVersion",
  "maxVersion",
  "ciphers",
]);

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _proxyOptions(proxy: unknown): ProxyOptions | null {
  if (!rtest(proxy) || proxy === "") return null;
  if (typeof proxy === "string" && !proxy.includes("://")) proxy = `http://${proxy}`;
  const options = (rbObjIsKindOf(proxy, Hash) ? proxy : { uri: proxy }) as {
    uri?: unknown;
    user?: string | null;
    password?: string | null;
  };
  if (options.uri == null) throw new ArgumentError("proxy has no uri");
  const uri = URI.parse(String(options.uri));
  if (uri.scheme !== "http") {
    throw new NotImplementedError("The default adapter takes only an http:// proxy");
  }
  return {
    uri,
    user: options.user ?? (uri.user != null ? DEFAULT_PARSER.unescape(uri.user) : null),
    password:
      options.password ?? (uri.password != null ? DEFAULT_PARSER.unescape(uri.password) : null),
  };
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
class NetHttp {
  #ssl: Record<string, unknown>;
  #proxy: unknown;

  constructor(ssl: Record<string, unknown>, proxy: unknown) {
    for (const key of Object.keys(ssl)) {
      if (!SSL_OPTIONS.has(key)) throw new ArgumentError(`${key} is not an ssl option`);
    }
    this.#ssl = ssl;
    this.#proxy = proxy;
  }

  buildConnection(env: Env): HTTP {
    const http = this.netHttpConnection(env);
    if (env.url.scheme === "https") this.configureSsl(http, this.#ssl);
    this.configureRequest(http, env.request);
    return http;
  }

  netHttpConnection(env: Env): HTTP {
    const proxy = _proxyOptions(this.#proxy);
    const port = env.url.port ?? (env.url.scheme === "https" ? 443 : 80);
    if (proxy != null) {
      return new HTTP(
        env.url.hostname!,
        port,
        proxy.uri.hostname,
        proxy.uri.port as number,
        proxy.user,
        proxy.password,
      );
    } else {
      return new HTTP(env.url.hostname!, port, null);
    }
  }

  async call(env: Env): Promise<AdapterResponse> {
    if (env.isNeedsBody()) env.clearBody();
    const http = this.buildConnection(env);
    try {
      return await this.performRequest(http, env);
    } catch (e) {
      if (e instanceof Timeout.Error || e instanceof Errno.ETIMEDOUT) throw new TimeoutError(e);
      if (NET_HTTP_EXCEPTIONS.some((klass) => e instanceof klass)) {
        throw new ConnectionFailed(e as Error);
      }
      throw e;
    }
  }

  async createRequest(env: Env): Promise<HTTPRequest> {
    const method = env.method.toUpperCase();
    const hasBody = rtest(env.body);
    const request = new (class extends HTTPRequest {
      static override readonly METHOD = method;
      static override readonly REQUEST_HAS_BODY = hasBody;
      static override readonly RESPONSE_HAS_BODY = method !== "HEAD";
    })((env.url as URIHTTP).requestUri()!, env.requestHeaders.toJSON());
    if (hasBody && rbObjRespondTo(env.body, "read")) {
      request.bodyStream = env.body as HTTPRequest["bodyStream"];
    } else if (typeof env.body === "string" || env.body instanceof Uint8Array) {
      request.body = env.body;
    } else if (hasBody) {
      const body = new globalThis.Response(env.body as BodyInit);
      const contentType = body.headers.get("content-type");
      if (request.get("content-type") == null && contentType != null) {
        request.set("content-type", contentType);
      }
      request.body = new Uint8Array(await body.arrayBuffer());
    }
    return request;
  }

  async performRequest(http: HTTP, env: Env): Promise<AdapterResponse> {
    const httpResponse = await this.requestWithWrappedBlock(http, env);
    return this.saveHttpResponse(httpResponse);
  }

  async requestWithWrappedBlock(http: HTTP, env: Env): Promise<HTTPResponse> {
    return (await http.start(async (openedHttp) =>
      openedHttp.request(await this.createRequest(env)),
    )) as HTTPResponse;
  }

  saveHttpResponse(httpResponse: HTTPResponse): AdapterResponse {
    const headers: [string, string][] = [];
    httpResponse.eachHeader((key, value) => headers.push([key, value]));
    const body = httpResponse.body as Uint8Array | null;
    return {
      status: Number(httpResponse.code),
      headers,
      arrayBuffer: async () => new Uint8Array(body ?? []).buffer,
    };
  }

  configureSsl(http: HTTP, ssl: Record<string, unknown>): void {
    http.useSsl = true;

    http.verifyMode = this.sslVerifyMode(ssl);
    http.certStore = this.sslCertStore(ssl);

    const [cert = null, ...extraChainCert] = [ssl.clientCert].flat();
    if (cert != null) http.cert = cert;
    if (extraChainCert.length > 0) http.extraChainCert = extraChainCert;

    if (ssl.clientKey != null) http.key = ssl.clientKey;
    if (ssl.caFile != null) http.caFile = ssl.caFile as string;
    if (ssl.caPath != null) http.caPath = ssl.caPath as string;
    if (ssl.verifyDepth != null) http.verifyDepth = ssl.verifyDepth as number;
    if (ssl.version != null) http.sslVersion = ssl.version as string;
    if (ssl.minVersion != null) http.minVersion = ssl.minVersion as string | number;
    if (ssl.maxVersion != null) http.maxVersion = ssl.maxVersion as string | number;
    if (ssl.verifyHostname != null) http.verifyHostname = ssl.verifyHostname as boolean;
    if (ssl.ciphers != null) http.ciphers = ssl.ciphers as string;
  }

  configureRequest(http: HTTP, req: RequestOptions): void {
    let sec: number | null;
    if ((sec = this.requestTimeout("read", req)) != null) http.readTimeout = sec;
    if ((sec = this.requestTimeout("write", req)) != null) http.writeTimeout = sec;
    if ((sec = this.requestTimeout("open", req)) != null) http.openTimeout = sec;

    http.maxRetries = 0;
  }

  requestTimeout(type: string, options: RequestOptions): number | null {
    if (!Object.hasOwn(TIMEOUT_KEYS, type)) {
      throw new ArgumentError(
        `Expected :read, :write, :open. Got ${rbInspect(stringToSym(type))} :(`,
      );
    }
    return options[TIMEOUT_KEYS[type as keyof typeof TIMEOUT_KEYS]] ?? options.timeout ?? null;
  }

  sslCertStore(ssl: Record<string, unknown>): unknown {
    if (ssl.certStore != null) return ssl.certStore;

    const store = new OpenSSL.X509.Store();
    store.setDefaultPaths();
    return store;
  }

  sslVerifyMode(ssl: Record<string, unknown>): number {
    if (ssl.verifyMode != null) return ssl.verifyMode as number;
    return ssl.verify === false ? OpenSSL.SSL.VERIFY_NONE : OpenSSL.SSL.VERIFY_PEER;
  }
}

/** @noRailsEquivalent PERMANENT */
export class Connection {
  readonly headers: Headers = new Headers();
  readonly params: Params = Object.create(null) as Params;
  /** @noRailsEquivalent PERMANENT */
  readonly options: RequestOptions;
  readonly ssl: Record<string, unknown>;
  readonly proxy: unknown;
  /** @noRailsEquivalent PERMANENT */
  readonly handlers: Handler[] = [];
  #fetch: Adapter | null = null;
  private _urlPrefix!: Generic;

  /** @noRailsEquivalent PERMANENT */
  constructor(
    url: string | null = null,
    options: ConnectionOptions = {},
    block?: (builder: Connection) => void,
  ) {
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- options may be a Hash or Mash (Map), which merge dispatches
    options = merge({} as Params, options as Params);
    this.options = _mergeParams({}, options.request ?? {});
    this.ssl = _mergeParams({}, options.ssl ?? {});
    this.proxy = options.proxy ?? null;
    this.urlPrefix = url ?? "http:/";
    if (options.params != null) _mergeParams(this.params, options.params);
    if (options.headers != null) this.headers.update(options.headers);
    if (block) block(this);
  }

  /** @noRailsEquivalent PERMANENT */
  get urlPrefix(): Generic {
    return this._urlPrefix;
  }

  set urlPrefix(url: string | Generic) {
    const uri = URI.parse(String(url));
    Object.assign(this.params, this._paramsEncoder().decode(uri.query));
    uri.query = null;
    if (uri.user != null && uri.password != null) {
      const [user, password] = [_unescape(uri.user), _unescape(uri.password)];
      this.headers.set("Authorization", `Basic ${Base64.strictEncode64(`${user}:${password}`)}`);
      uri.userinfo = null;
    }
    this._urlPrefix = uri;
  }

  /** @noRailsEquivalent PERMANENT */
  get host(): string | null {
    return this.urlPrefix.host;
  }

  request(name: string): void {
    if (name !== "urlEncoded") throw new ArgumentError(`${name} is not a request middleware`);
    this.handlers.push(new UrlEncoded());
  }

  /** @noRailsEquivalent PERMANENT */
  response(name: string, logger: unknown = null, options: LoggerOptions = {}): void {
    if (name !== "logger") throw new ArgumentError(`${name} is not a response middleware`);
    this.handlers.push(new ResponseLogger(logger, options));
  }

  /** @noRailsEquivalent PERMANENT */
  adapter(fetch: Adapter): void {
    this.#fetch = fetch;
  }

  /** @noRailsEquivalent PERMANENT */
  buildUrl(url: string | Generic | null = null, extraParams: object | null = null): Generic {
    const uri = this._buildExclusiveUrl(url);
    const queryValues = Object.assign(
      Object.create(null) as Params,
      this.params,
      this._paramsEncoder().decode(uri.query),
    );
    if (extraParams != null) _mergeParams(queryValues, extraParams);
    uri.query =
      Object.keys(queryValues).length === 0 ? null : this._paramsEncoder().encode(queryValues);
    return uri;
  }

  /** @noRailsEquivalent PERMANENT */
  async runRequest(
    method: string,
    url: string,
    body: unknown,
    headers: object | null,
    block?: (req: ConnectionRequest) => void,
  ): Promise<ConnectionResponse> {
    const req = new ConnectionRequest(
      method,
      Object.assign(Object.create(null) as Params, this.params),
      rbObjDup(this.headers),
      { ...this.options },
    );
    req.url(url);
    if (headers != null) req.headers.update(headers);
    if (rtest(body)) req.body = body;
    if (block) block(req);

    const uri = this._buildExclusiveUrl(req.path);
    uri.query =
      (req.options.paramsEncoder ?? NestedParamsEncoder).encode(
        _mergeParams(Object.create(null) as Params, req.params),
      ) || null;
    const env = new Env(method, uri, req.body, req.headers, req.options);
    for (const handler of this.handlers) handler.onRequest?.(env);
    await this._perform(env);
    for (const handler of [...this.handlers].reverse()) handler.onComplete?.(env);
    return new ConnectionResponse(env);
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _paramsEncoder(): ParamsEncoder {
    return this.options.paramsEncoder ?? NestedParamsEncoder;
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _buildExclusiveUrl(url: string | Generic | null): Generic {
    if (url === "") url = null;
    const base = rbObjDup(this.urlPrefix);
    if (url != null && base.path != null && !base.path.endsWith("/")) base.path = `${base.path}/`;
    if (
      typeof url === "string" &&
      (url.startsWith("//") || !/^(?:https?:\/\/|\/|\.\/|\.\.\/)/.test(url))
    ) {
      url = `./${url}`;
    }
    const uri = url != null ? base.merge(url) : base;
    if (uri.query === "") uri.query = null;
    return uri;
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  async _proxyForRequest(url: Generic): Promise<unknown> {
    if (this.proxy != null) return this.proxy;

    return await url.findProxy();
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  async _perform(env: Env): Promise<void> {
    const proxy = this.#fetch === null ? await this._proxyForRequest(env.url) : null;
    const isNetHttp =
      Object.keys(this.ssl).length > 0 ||
      proxy != null ||
      Object.values(TIMEOUT_KEYS).some((key) => env.request[key] != null);
    const adapter: Adapter =
      this.#fetch ??
      (isNetHttp
        ? () => new NetHttp(this.ssl, proxy).call(env)
        : (globalThis.fetch as unknown as Adapter));
    const { timeout, openTimeout } = env.request;
    const init: AdapterRequest = {
      method: env.method.toUpperCase(),
      headers: env.requestHeaders.toJSON(),
      redirect: "manual",
    };
    if (rtest(env.body)) init.body = env.body;
    if (openTimeout != null) init.openTimeout = openTimeout;
    if (timeout != null) init.signal = AbortSignal.timeout(timeout * 1000);
    try {
      const response = await adapter(env.url.toString(), init);
      const data = await response.arrayBuffer();
      env.status = response.status;
      env.responseHeaders = new Headers();
      for (const [key, value] of response.headers) {
        const current = env.responseHeaders.get(key);
        env.responseHeaders.set(key, current == null ? value : `${current}, ${value}`);
      }
      env.body = data instanceof ArrayBuffer ? _decodeBody(new Uint8Array(data)) : data;
    } catch (e) {
      throw _wrapAdapterError(e);
    }
  }
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _mergeParams(params: Params, other: object): Params {
  // eslint-disable-next-line blazetrails/ruby-compat-native-required -- other may be a Hash (Map), which eachPair dispatches
  eachPair(other as Params, (key, value) => {
    params[key] = value;
  });
  return params;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _decodeBody(data: Uint8Array): string | Uint8Array {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(data);
  } catch {
    return data;
  }
}
