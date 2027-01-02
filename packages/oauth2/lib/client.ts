import { isEmpty } from "@blazetrails/ruby-compat/ruby-empty";
import {
  Hash,
  deleteIf,
  eachPair,
  fetch,
  hashAref,
  hashAset,
  hashDelete,
  merge,
  update,
} from "@blazetrails/ruby-compat/hash";
import { Exception } from "@blazetrails/ruby-compat/exception";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { include, rbObjDup, rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { JSON } from "@blazetrails/ruby-compat/json";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { Logger } from "@blazetrails/ruby-compat/logger";
import {
  TopLevel,
  camelized,
  rbObjAsString,
  rbObjRespondTo,
  rbProcCall,
  rtest,
} from "@blazetrails/ruby-compat/object";
import { toI } from "@blazetrails/ruby-compat/numeric";
import { stdout as $stdout } from "@blazetrails/ruby-compat/process-adapter";
import { casecmp } from "@blazetrails/ruby-compat/string/case-mapping";
import { URI, type Generic } from "@blazetrails/ruby-compat/uri";
import { AccessToken } from "./access-token.js";
import { AUTH_SANITIZER } from "./auth-sanitizer.js";
import { Authenticator } from "./authenticator.js";
import {
  Connection,
  ConnectionFailed,
  TimeoutError as ConnectionTimeoutError,
  type ConnectionOptions,
  type ConnectionRequest,
} from "./connection.js";
import { Error } from "./error.js";
import { FilteredAttributes } from "./filtered-attributes.js";
import type { LoggerOptions } from "./logging-formatter.js";
import { Response } from "./response.js";
import { Assertion } from "./strategy/assertion.js";
import { AuthCode } from "./strategy/auth-code.js";
import { ClientCredentials } from "./strategy/client-credentials.js";
import { Implicit } from "./strategy/implicit.js";
import { Password } from "./strategy/password.js";

export class ConnectionError extends ConnectionFailed {}
export class TimeoutError extends ConnectionTimeoutError {}

/** @noRailsEquivalent PERMANENT */
export type Params = Record<string, unknown>;

/** @noRailsEquivalent PERMANENT */
export type AccessTokenOptions = Record<string, unknown>;

/** @noRailsEquivalent PERMANENT */
export type RequestBlock = (req: ConnectionRequest) => unknown;

/** @noRailsEquivalent PERMANENT */
export type ExtractAccessToken = {
  call(client: Client, hash: Params): unknown;
}["call"];

/** @noRailsEquivalent PERMANENT */
export interface AccessTokenClass {
  fromHash(client: Client, hash: object): unknown;
}

/** @noRailsEquivalent PERMANENT */
export interface RequestOptions {
  headers?: object | null;
  params?: object | null;
  body?: unknown;
  redirectCount?: number | null;
  raiseErrors?: boolean | null;
  parse?: unknown;
  snaky?: unknown;
  [option: string]: unknown;
}

/** @noRailsEquivalent PERMANENT */
export interface ClientOptions {
  authorizeUrl: string;
  revokeUrl: string;
  tokenUrl: string;
  tokenMethod: string;
  authScheme: string;
  connectionOpts: ConnectionOptions;
  connectionBuild: ((builder: Connection) => void) | null;
  maxRedirects: number;
  raiseErrors: boolean;
  logger: unknown;
  accessTokenClass: AccessTokenClass;
  allowCrossOriginRedirects: boolean;
  redirectUri?: string | null;
  extractAccessToken?: ExtractAccessToken | null;
  [option: string]: unknown;
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Client extends FilteredAttributes {}

export class Client {
  static readonly RESERVED_REQ_KEYS: readonly string[] = Object.freeze([
    "body",
    "headers",
    "params",
    "redirectCount",
  ]);
  static readonly RESERVED_PARAM_KEYS: readonly string[] = Object.freeze([
    ...Client.RESERVED_REQ_KEYS,
    "parse",
    "snaky",
    "snakyHashKlass",
    "tokenMethod",
  ]);

  /** @noRailsEquivalent PERMANENT */
  declare static filteredAttributes: (...attributes: string[]) => void;
  /** @noRailsEquivalent PERMANENT */
  declare static filteredAttributeNames: () => string[];

  readonly id: string | null;
  readonly secret: string | null;
  options: ClientOptions;
  private _site: string | null;
  private _connection: Connection | null = null;
  private _authCode?: AuthCode;
  private _implicit?: Implicit;
  private _password?: Password;
  private _clientCredentials?: ClientCredentials;
  private _assertion?: Assertion;

  /** @inlinedFrom Auth::Sanitizer::FilteredAttributes::InitializerMethods#initialize auth-sanitizer/v0.2.7/lib/auth/sanitizer/filtered_attributes.rb:34-40 */
  constructor(
    clientId: string | null,
    clientSecret: string | null,
    options: Partial<ClientOptions> & {
      site?: string | null;
      ssl?: Record<string, unknown> | null;
    } = {},
    block: ((builder: Connection) => void) | null = null,
  ) {
    const opts = rbObjDup(options) as Params;
    this.id = clientId;
    this.secret = clientSecret;
    this._site = hashDelete(opts, "site") as string | null;
    const ssl = hashDelete(opts, "ssl") as Record<string, unknown> | null;
    if (rtest(hashAref(opts, "extractAccessToken"))) {
      warn(
        "OAuth2::Client#initialize argument `extract_access_token` will be removed in oauth2 v3. Refactor to use `access_token_class`.",
      );
    }
    const defaults: ClientOptions = {
      authorizeUrl: "oauth/authorize",
      revokeUrl: "oauth/revoke",
      tokenUrl: "oauth/token",
      tokenMethod: "post",
      authScheme: "basicAuth",
      connectionOpts: {},
      connectionBuild: block,
      maxRedirects: 5,
      raiseErrors: true,
      logger: new Logger($stdout),
      accessTokenClass: AccessToken,
      allowCrossOriginRedirects: false,
    };
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- opts may be a Hash or Mash (Map), which merge dispatches
    this.options = merge(defaults, opts) as ClientOptions;
    if (ssl != null) hashAset(this.options.connectionOpts, "ssl", ssl);
    this._thingFilter = new AUTH_SANITIZER.ThingFilter(new.target.filteredAttributeNames(), {
      label: AUTH_SANITIZER.filteredLabel(),
    });
  }

  get site(): string | null {
    return this._site;
  }

  set site(value: string | null) {
    this._connection = null;
    this._site = value;
  }

  get connection(): Connection {
    return (this._connection ??= new Connection(
      this.site,
      this.options.connectionOpts,
      (builder) => {
        this.oauthDebugLogging(builder);
        const connectionBuild = this.options.connectionBuild;
        if (connectionBuild != null) {
          connectionBuild(builder);
        } else {
          builder.request("urlEncoded");
        }
      },
    ));
  }

  set connection(connection: Connection) {
    this._connection = connection;
  }

  authorizeUrl(params: Params | null = {}): string {
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- params may be a Hash or Mash (Map), which merge dispatches
    params = merge(params ?? {}, this.redirectionParams());
    return this.connection.buildUrl(this.options.authorizeUrl, params).toString();
  }

  tokenUrl(params: Params | null = null): string {
    return this.connection.buildUrl(this.options.tokenUrl, params).toString();
  }

  revokeUrl(params: Params | null = null): string {
    return this.connection.buildUrl(this.options.revokeUrl, params).toString();
  }

  async request(
    verb: string,
    url: string | Generic,
    reqOpts: RequestOptions = {},
    block?: RequestBlock,
  ): Promise<Response> {
    const response = await this.executeRequest(verb, url, reqOpts, block);
    const status = response.status();

    switch (true) {
      case status === 301 || status === 302 || status === 303 || status === 307: {
        const redirectCount = Number(toI(hashAref(reqOpts, "redirectCount") ?? 0)) + 1;
        hashAset(reqOpts, "redirectCount", redirectCount);
        if (redirectCount > this.options.maxRedirects) return response;

        if (status === 303) {
          verb = "get";
          // eslint-disable-next-line blazetrails/ruby-compat-native-required -- reqOpts may be a Hash or Mash (Map)
          hashDelete(reqOpts, "body");
        }
        const location = hashAref(response.headers(), "location") as string | null;
        if (location != null) {
          const currentLocation = (response.response as unknown as { env: { url: Generic } }).env
            .url;
          const fullLocation = this.resolveRedirectLocation(currentLocation, location);
          return this.request(
            verb,
            fullLocation,
            this.sanitizeRedirectOptions(reqOpts, currentLocation, fullLocation),
          );
        } else {
          const error = new Error(response);
          error.message = `Got ${status} status code, but no Location header was present`;
          throw error;
        }
      }
      case (status >= 200 && status <= 299) || (status >= 300 && status <= 399):
        return response;
      case status >= 400 && status <= 599: {
        if (rtest(fetch(reqOpts, "raiseErrors", this.options.raiseErrors))) {
          const error = new Error(response);
          throw error;
        }

        return response;
      }
      default: {
        const error = new Error(response);
        error.message = `Unhandled status code value of ${status}`;
        throw error;
      }
    }
  }

  async getToken<T = AccessToken>(
    params: Params,
    accessTokenOpts: AccessTokenOptions = {},
    extractAccessToken: ExtractAccessToken | null = null,
    block?: RequestBlock,
  ): Promise<T | null> {
    if (extractAccessToken != null) {
      warn(
        "OAuth2::Client#get_token argument `extract_access_token` will be removed in oauth2 v3. Refactor to use `access_token_class` on #initialize.",
      );
    }
    extractAccessToken ??= this.options.extractAccessToken ?? null;
    const reqOpts = this.paramsToReqOpts(params);
    const response = await this.request(this.httpMethod(), this.tokenUrl(), reqOpts, block);

    if (extractAccessToken != null) {
      return (await this.parseResponseLegacy(
        response,
        accessTokenOpts,
        extractAccessToken,
      )) as T | null;
    } else {
      return this.parseResponse(response, accessTokenOpts) as T | null;
    }
  }

  async revokeToken(
    token: string,
    tokenTypeHint: string | null = null,
    params: Params = {},
    block?: RequestBlock,
  ): Promise<Response> {
    if (!rtest(hashAref(params, "tokenMethod"))) {
      hashAset(params, "tokenMethod", "postWithQueryString");
    }
    hashAset(params, "token", token);
    if (tokenTypeHint != null) hashAset(params, "token_type_hint", tokenTypeHint);

    const reqOpts = this.paramsToReqOpts(params);

    return this.request(this.httpMethod(), this.revokeUrl(), reqOpts, block);
  }

  httpMethod(): string {
    const httpMeth = this.options.tokenMethod;
    if (httpMeth === "postWithQueryString") return "post";

    return httpMeth;
  }

  authCode(): AuthCode {
    return (this._authCode ??= new AuthCode(this));
  }

  implicit(): Implicit {
    return (this._implicit ??= new Implicit(this));
  }

  password(): Password {
    return (this._password ??= new Password(this));
  }

  clientCredentials(): ClientCredentials {
    return (this._clientCredentials ??= new ClientCredentials(this));
  }

  assertion(): Assertion {
    return (this._assertion ??= new Assertion(this));
  }

  redirectionParams(): Record<string, string> {
    const redirectUri = this.options.redirectUri;
    if (redirectUri != null) {
      return { redirect_uri: redirectUri };
    } else {
      return {};
    }
  }

  /** @internal */
  private paramsToReqOpts(params: Params): RequestOptions {
    const [parse, snaky, snakyHashKlass, tokenMethod, wireParams, headers] =
      this.parseSnakyParamsHeaders(params);
    const reqOpts: RequestOptions = {
      raiseErrors: this.options.raiseErrors,
      tokenMethod: tokenMethod ?? this.options.tokenMethod,
      parse: parse,
      snaky: snaky,
      snakyHashKlass: snakyHashKlass,
    };
    if (reqOpts.tokenMethod === "post") {
      reqOpts.body =
        hashAref(headers, "Content-Type") === "application/json"
          ? JSON.generate(wireParams)
          : wireParams;

      reqOpts.headers = { "Content-Type": "application/x-www-form-urlencoded" };
    } else {
      reqOpts.params = wireParams;
      reqOpts.headers = {};
    }
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- either side may be a Hash (Map), which update dispatches
    update(reqOpts.headers as Params, headers as Params);
    return reqOpts;
  }

  /** @internal */
  private parseSnakyParamsHeaders(
    params: Params,
  ): [unknown, unknown, unknown, unknown, Params, object] {
    const pairs: [string, unknown][] = [];
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- params may be a Hash or Mash (Map), which eachPair dispatches
    eachPair(params, (key, value) => {
      if (Client.RESERVED_PARAM_KEYS.includes(camelized(key))) {
        pairs.push([camelized(key), value]);
      } else {
        pairs.push([key, value]);
      }
    });
    params = Object.fromEntries(pairs);
    const parse = Object.hasOwn(params, "parse")
      ? hashDelete(params, "parse")
      : Response.DEFAULT_OPTIONS.parse;
    const snaky = Object.hasOwn(params, "snaky")
      ? hashDelete(params, "snaky")
      : Response.DEFAULT_OPTIONS.snaky;
    const snakyHashKlass = Object.hasOwn(params, "snakyHashKlass")
      ? hashDelete(params, "snakyHashKlass")
      : Response.DEFAULT_OPTIONS.snakyHashKlass;
    const tokenMethod = Object.hasOwn(params, "tokenMethod")
      ? hashDelete(params, "tokenMethod")
      : null;
    params = this.authenticator().apply(params);
    const headers = hashDelete(params, "headers") ?? {};
    return [parse, snaky, snakyHashKlass, tokenMethod, params, headers];
  }

  /** @internal */
  private async executeRequest(
    verb: string,
    url: string | Generic,
    opts: RequestOptions = {},
    block?: RequestBlock,
  ): Promise<Response> {
    url = this.connection.buildUrl(url).toString();
    const reqOpts: RequestOptions = {};
    const oauthOpts: RequestOptions = {};
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- opts may be a Hash or Mash (Map), which eachPair dispatches
    eachPair(opts, (key, value) => {
      (Client.RESERVED_REQ_KEYS.includes(key) ? reqOpts : oauthOpts)[key] = value;
    });

    let response;
    try {
      response = await this.connection.runRequest(
        verb,
        url,
        reqOpts.body,
        reqOpts.headers ?? null,
        (req) => {
          // eslint-disable-next-line blazetrails/ruby-compat-native-required -- either side may be a Hash (Map), which update dispatches
          if (reqOpts.params != null) update(req.params, reqOpts.params as Params);
          if (block) block(req);
        },
      );
    } catch (exception) {
      if (exception instanceof ConnectionFailed) throw new ConnectionError(exception);
      if (exception instanceof ConnectionTimeoutError) throw new TimeoutError(exception);
      throw exception;
    }

    const parse = Object.hasOwn(oauthOpts, "parse")
      ? oauthOpts.parse
      : Response.DEFAULT_OPTIONS.parse;
    const snaky = Object.hasOwn(oauthOpts, "snaky")
      ? oauthOpts.snaky
      : Response.DEFAULT_OPTIONS.snaky;

    return new Response(response, { parse: parse, snaky: snaky });
  }

  /** @internal */
  private resolveRedirectLocation(currentLocation: Generic, location: string): Generic {
    if (typeof location === "string" && location.startsWith("//")) {
      return this.protocolRelativeRedirectLocation(currentLocation, location);
    }

    return currentLocation.merge(location);
  }

  /** @internal */
  private protocolRelativeRedirectLocation(currentLocation: Generic, location: string): Generic {
    const protocolRelativeLocation = URI.parse(location);
    let authority = "";
    if (protocolRelativeLocation.userinfo != null) {
      authority += `${protocolRelativeLocation.userinfo}@`;
    }
    authority += protocolRelativeLocation.host ?? "";
    if (protocolRelativeLocation.port != null) authority += `:${protocolRelativeLocation.port}`;

    const safeLocation = rbObjDup(currentLocation);
    safeLocation.path = `///${authority}${protocolRelativeLocation.path}`;
    if (rbObjRespondTo(safeLocation, "query=")) safeLocation.query = protocolRelativeLocation.query;
    if (rbObjRespondTo(safeLocation, "fragment="))
      safeLocation.fragment = protocolRelativeLocation.fragment;
    return safeLocation;
  }

  /** @internal */
  private sanitizeRedirectOptions(
    reqOpts: RequestOptions,
    currentLocation: Generic,
    nextLocation: Generic,
  ): RequestOptions {
    if (!this.isCrossOriginRedirect(currentLocation, nextLocation)) return reqOpts;

    if (!this.options.allowCrossOriginRedirects) {
      throw new Error({
        error: "cross_origin_redirect_blocked",
        error_description:
          `Cross-origin redirect blocked: ${currentLocation.scheme}://${currentLocation.host} -> ${nextLocation.scheme}://${nextLocation.host}. ` +
          "Set allow_cross_origin_redirects: true to allow (deprecated).",
      });
    }

    const safeOpts = rbObjDup(reqOpts);

    for (const key of ["headers"]) {
      const headers = hashAref(safeOpts, key) as Params | null | undefined;
      if (
        headers == null ||
        !(headers instanceof Map ? [...headers.keys()] : Object.keys(headers)).some((header) =>
          this.isAuthorizationHeader(header),
        )
      )
        continue;

      const safeHeaders = rbObjDup(headers);
      deleteIf(safeHeaders, (header: string) => this.isAuthorizationHeader(header));
      hashAset(safeOpts, key, safeHeaders);
    }

    /* eslint-disable blazetrails/ruby-compat-native-required -- safeOpts may be a Hash or Mash (Map) */
    hashDelete(safeOpts, "body");
    hashDelete(safeOpts, "params");
    /* eslint-enable blazetrails/ruby-compat-native-required */
    return safeOpts;
  }

  /**
   * @internal
   * @missingRailsArgs casecmp — PERMANENT
   */
  private isAuthorizationHeader(key: unknown): boolean {
    return casecmp(rbObjAsString(key), "Authorization") === 0;
  }

  /** @internal */
  private isCrossOriginRedirect(currentLocation: Generic, nextLocation: Generic): boolean {
    return (
      currentLocation.scheme !== nextLocation.scheme ||
      currentLocation.host !== nextLocation.host ||
      currentLocation.port !== nextLocation.port
    );
  }

  /** @internal */
  private authenticator(): Authenticator {
    return new Authenticator(this.id, this.secret, this.options.authScheme);
  }

  /** @internal */
  private async parseResponseLegacy(
    response: Response,
    accessTokenOpts: AccessTokenOptions,
    extractAccessToken: ExtractAccessToken,
  ): Promise<unknown> {
    const accessToken = await this.buildAccessTokenLegacy(
      response,
      accessTokenOpts,
      extractAccessToken,
    );

    if (rtest(accessToken)) return accessToken;

    if (this.options.raiseErrors) {
      const error = new Error(response);
      throw error;
    }

    return null;
  }

  /** @internal */
  private parseResponse(response: Response, accessTokenOpts: AccessTokenOptions): unknown {
    const accessTokenClass = this.options.accessTokenClass;
    const data = response.parsed();

    if (!(rbObjIsKindOf(data, Hash) && !isEmpty(data as object))) {
      if (!this.options.raiseErrors) return null;

      const error = new Error(response);
      throw error;
    }

    return this.buildAccessToken(response, accessTokenOpts, accessTokenClass);
  }

  /** @internal */
  private buildAccessToken(
    response: Response,
    accessTokenOpts: AccessTokenOptions,
    accessTokenClass: AccessTokenClass,
  ): unknown {
    const accessToken = accessTokenClass.fromHash(
      this,
      // eslint-disable-next-line blazetrails/ruby-compat-native-required -- either side may be a Hash or Mash (Map), which merge dispatches
      merge(response.parsed() as Params, accessTokenOpts),
    );
    if (rbObjRespondTo(accessToken, "response=")) {
      (accessToken as { response: Response }).response = response;
    }
    return accessToken;
  }

  /** @internal */
  private async buildAccessTokenLegacy(
    response: Response,
    accessTokenOpts: AccessTokenOptions,
    extractAccessToken: ExtractAccessToken,
  ): Promise<unknown> {
    const parsed = response.parsed();
    try {
      // eslint-disable-next-line blazetrails/ruby-compat-native-required -- either side may be a Hash or Mash (Map), which merge dispatches
      return await rbProcCall(extractAccessToken, this, merge(parsed as Params, accessTokenOpts));
    } catch (e) {
      if (e instanceof Exception && !(e instanceof StandardError)) throw e;
      return null;
    }
  }

  /** @internal */
  private oauthDebugLogging(builder: Connection): void {
    const OAuth2 = TopLevel.OAuth2!;
    if (OAuth2.OAUTH_DEBUG) {
      const config = OAuth2.config();
      const loggerOptions: LoggerOptions = { bodies: true };
      if (OAuth2.SanitizedLogFormatter) {
        loggerOptions.formatter = OAuth2.SanitizedLogFormatter;
      }
      builder.response(
        "logger",
        new OAuth2.AUTH_SANITIZER.SanitizedLogger(this.options.logger as Logger, {
          filteredKeys: config.get("filteredDebugKeys"),
          label: config.get("filteredLabel"),
        }),
        loggerOptions,
      );
    }
  }
}

include(Client, FilteredAttributes);
Client.filteredAttributes("secret");

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Client, null, "OAuth2::Client"],
  [() => ConnectionError, null, "OAuth2::ConnectionError"],
  [() => TimeoutError, null, "OAuth2::TimeoutError"],
]);
