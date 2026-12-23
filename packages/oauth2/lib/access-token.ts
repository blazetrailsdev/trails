import { Utils } from "@blazetrails/rack";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import {
  Hash,
  dup,
  eachPair,
  hasKey,
  hashAref,
  hashAset,
  hashDelete,
  keys,
  update,
} from "@blazetrails/ruby-compat/hash";
import { include, rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { format } from "@blazetrails/ruby-compat/kernel-format";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { toI } from "@blazetrails/ruby-compat/numeric";
import {
  TopLevel,
  rbInspect,
  rbObjAsString,
  rbObjRespondTo,
  rbProcCall,
  rtest,
} from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import { AUTH_SANITIZER } from "./auth-sanitizer.js";
import type { AccessTokenOptions, Client, Params, RequestBlock, RequestOptions } from "./client.js";
import { Error } from "./error.js";
import { FilteredAttributes } from "./filtered-attributes.js";
import type { Response } from "./response.js";

/** @noRailsEquivalent PERMANENT */
export type Mode =
  string | ((verb: string) => string | null) | Record<string, string | null | undefined>;

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _iso8601(time: string): number {
  const match =
    /^\s*(-?\d+)-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)(?:\.\d+)?(Z|[+-]\d\d(?::?\d\d)?)?\s*$/i.exec(
      time,
    );
  if (match == null) throw new ArgumentError(`invalid xmlschema format: ${rbInspect(time)}`);
  const [year, mon, day, hour, min, sec] = match.slice(1, 7).map(Number);
  const zone = match[7]?.toUpperCase();
  const date = new Date(0);
  if (zone === undefined) {
    date.setFullYear(year, mon - 1, day);
    date.setHours(hour, min, sec);
    return Math.floor(date.getTime() / 1000);
  }
  date.setUTCFullYear(year, mon - 1, day);
  date.setUTCHours(hour, min, sec);
  const [, sign, hours, minutes = "0"] = /^([+-])(\d\d):?(\d\d)?$/.exec(zone) ?? ["", "+", "0"];
  const offset = (Number(hours) * 60 + Number(minutes)) * 60 * (sign === "-" ? -1 : 1);
  return Math.floor(date.getTime() / 1000) - offset;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const _now = () => Math.floor(Date.now() / 1000);

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface AccessToken extends FilteredAttributes {}

export class AccessToken {
  static readonly TOKEN_KEYS_STR: readonly string[] = Object.freeze([
    "access_token",
    "id_token",
    "token",
    "accessToken",
    "idToken",
  ]);
  static readonly TOKEN_KEYS_SYM: readonly string[] = Object.freeze([
    ":access_token",
    ":id_token",
    ":token",
    ":accessToken",
    ":idToken",
  ]);
  static readonly TOKEN_KEY_LOOKUP: readonly string[] = [
    ...AccessToken.TOKEN_KEYS_STR,
    ...AccessToken.TOKEN_KEYS_SYM,
  ];

  /** @noRailsEquivalent PERMANENT */
  declare static filteredAttributes: (...attributes: string[]) => void;
  /** @noRailsEquivalent PERMANENT */
  declare static filteredAttributeNames: () => string[];

  readonly client: Client;
  readonly token: string;
  readonly expiresIn: number | null = null;
  readonly expiresAt: number | null = null;
  readonly expiresLatency: number | null = null;
  readonly params: Params;
  options: Params;
  refreshToken: string | null = null;
  private _response: Response | null = null;

  get response(): Response | null {
    return this._response;
  }

  set response(response: Response | null) {
    this._response = response;
  }

  static fromHash(client: Client, hash: object): AccessToken {
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- hash may be a Hash or Mash (Map), which dup dispatches
    const fresh = dup(hash as Params);
    let tKey: string;
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- hash may be a Hash or Mash (Map), which hasKey dispatches
    if (hasKey(fresh, "tokenName")) {
      tKey = hashAref(fresh, "tokenName") as string;
      this.noTokensWarning(fresh, tKey);
    } else {
      // eslint-disable-next-line blazetrails/ruby-compat-native-required -- hash may be a Hash or Mash (Map), which keys dispatches
      const freshKeys = keys(fresh);
      const supportedKeys = this.TOKEN_KEY_LOOKUP.filter((key) => freshKeys.includes(key));
      tKey = supportedKeys[0];
      this.extraTokensWarning(supportedKeys, tKey);
    }
    const token = this.extractTokenValue(fresh, tKey);
    return new this(client, token, fresh);
  }

  static fromKvform(client: Client, kvform: string): AccessToken {
    return this.fromHash(client, Utils.parseQuery(kvform));
  }

  /** @internal */
  private static extraTokensWarning(supportedKeys: string[], key: string): void {
    if (rtest(TopLevel.OAuth2!.config().silenceExtraTokensWarning)) return;
    if (supportedKeys.length <= 1) return;

    warn(
      `OAuth2::AccessToken.from_hash: \`hash\` contained more than one 'token' key (${rbInspect(supportedKeys)}); using ${rbInspect(key)}.`,
    );
  }

  /** @internal */
  private static noTokensWarning(hash: Params, key: string | null): void {
    if (rtest(TopLevel.OAuth2!.config().silenceNoTokensWarning)) return;
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- hash may be a Hash or Mash (Map), which hasKey dispatches
    if (key != null && hasKey(hash, key)) return;

    /* eslint-disable blazetrails/ruby-compat-native-required -- hash may be a Hash or Mash (Map), which keys dispatches */
    warn(`
OAuth2::AccessToken#from_hash key mismatch.
Custom token_name (${key ?? ""}) is not found in (${rbInspect(keys(hash))})
You may need to set \`snaky: false\`. See inline documentation for more info.
        `);
    /* eslint-enable blazetrails/ruby-compat-native-required */
  }

  /** @internal */
  private static extractTokenValue(fresh: Params, key: string): unknown {
    const tokenValue = hashDelete(fresh, key);
    return rtest(tokenValue) ? tokenValue : "";
  }

  /** @inlinedFrom Auth::Sanitizer::FilteredAttributes::InitializerMethods#initialize auth-sanitizer/v0.2.7/lib/auth/sanitizer/filtered_attributes.rb:34-40 */
  constructor(client: Client, token: unknown, opts: object = {}) {
    this.client = client;
    this.token = rbObjAsString(token);
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- hash may be a Hash or Mash (Map), which dup dispatches
    const params = dup(opts as Params);
    const attributes = this as {
      -readonly [K in "refreshToken" | "expiresIn" | "expiresAt" | "expiresLatency"]: unknown;
    };
    for (const [arg, name] of [
      ["refreshToken", "refresh_token"],
      ["expiresIn", "expires_in"],
      ["expiresAt", "expires_at"],
      ["expiresLatency", "expires_latency"],
    ] as const) {
      const value = hashDelete(params, arg);
      attributes[arg] = rtest(value) ? value : hashDelete(params, name);
    }
    const noTokens = this.token === "" && (this.refreshToken == null || this.refreshToken === "");
    if (noTokens) {
      const OAuth2 = TopLevel.OAuth2!;
      if (rtest(this.client.options.raiseErrors)) {
        const sanitizedOpts = OAuth2.AUTH_SANITIZER.sanitize(params, {
          filteredKeys: OAuth2.config().get("filteredDebugKeys"),
          label: OAuth2.config().get("filteredLabel"),
        });
        throw new Error({
          ":error": "OAuth2::AccessToken has no token",
          ":error_description": `Options are: ${rbInspect(sanitizedOpts)}`,
        });
      } else if (!rtest(OAuth2.config().silenceNoTokensWarning)) {
        warn("OAuth2::AccessToken has no token");
      }
    }
    if (!rtest(this.expiresIn)) attributes.expiresIn = hashDelete(params, "expires");
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- the value may be a String, which toI parses
    if (rtest(this.expiresIn)) attributes.expiresIn = Number(toI(this.expiresIn));
    if (rtest(this.expiresAt)) attributes.expiresAt = this.convertExpiresAt(this.expiresAt);
    if (rtest(this.expiresLatency)) {
      // eslint-disable-next-line blazetrails/ruby-compat-native-required -- the value may be a String, which toI parses
      attributes.expiresLatency = Number(toI(this.expiresLatency));
    }
    if (rtest(this.expiresIn) && this.expiresIn !== 0 && !rtest(this.expiresAt)) {
      attributes.expiresAt = _now() + this.expiresIn;
    }
    if (rtest(this.expiresAt) && rtest(this.expiresLatency)) {
      attributes.expiresAt = this.expiresAt - this.expiresLatency;
    }
    const mode = hashDelete(params, "mode");
    const headerFormat = hashDelete(params, "headerFormat");
    const paramName = hashDelete(params, "paramName");
    this.options = {
      mode: rtest(mode) ? mode : "header",
      headerFormat: rtest(headerFormat) ? headerFormat : "Bearer %s",
      paramName: rtest(paramName) ? paramName : "access_token",
    };
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- hash may be a Hash or Mash (Map), which hasKey dispatches
    if (hasKey(params, "tokenName")) this.options.tokenName = hashDelete(params, "tokenName");

    this.params = params;
    this._thingFilter = new AUTH_SANITIZER.ThingFilter(new.target.filteredAttributeNames(), {
      label: AUTH_SANITIZER.filteredLabel(),
    });
  }

  /** @noRailsEquivalent PERMANENT */
  aref(key: string): unknown {
    return hashAref(this.params, key);
  }

  isExpires(): boolean {
    return rtest(this.expiresAt);
  }

  isExpired(): boolean {
    return this.isExpires() && this.expiresAt! <= _now();
  }

  async refresh(
    params: Params = {},
    accessTokenOpts: AccessTokenOptions = {},
    block?: RequestBlock,
  ): Promise<AccessToken> {
    if (!rtest(this.refreshToken)) {
      throw new Error({ ":error": "A refresh_token is not available" });
    }

    params.grant_type = "refresh_token";
    params.refresh_token = this.refreshToken;
    const newToken = (await this.client.getToken(params, accessTokenOpts, null, block))!;
    newToken.options = this.options;
    if (!rtest(newToken.refreshToken)) {
      newToken.refreshToken = this.refreshToken;
    }
    return newToken;
  }

  declare refreshBang: AccessToken["refresh"];

  async revoke(params: Params = {}, block?: RequestBlock): Promise<Response> {
    const tokenTypeHintOrig = hashDelete(params, "token_type_hint");
    let tokenTypeHint: string | null = null;
    let revokeToken: string | null = null;
    switch (tokenTypeHintOrig) {
      case "access_token":
        tokenTypeHint = "access_token";
        revokeToken = this.token;
        break;
      case "refresh_token":
        tokenTypeHint = "refresh_token";
        revokeToken = this.refreshToken;
        break;
      case null:
      case undefined:
        if (this.token != null) {
          tokenTypeHint = "access_token";
          revokeToken = this.token;
        } else if (this.refreshToken != null) {
          tokenTypeHint = "refresh_token";
          revokeToken = this.refreshToken;
        }
        break;
      default:
        throw new Error({
          ":error":
            "token_type_hint must be one of [nil, :refresh_token, :access_token], so if you need something else consider using a subclass or entirely custom AccessToken class.",
        });
    }
    if (revokeToken == null || revokeToken === "") {
      throw new Error({
        ":error": `${tokenTypeHint ?? "unknown token type"} is not available for revoking`,
      });
    }

    return this.client.revokeToken(revokeToken, tokenTypeHint, params, block);
  }

  declare revokeBang: AccessToken["revoke"];

  toHash(): Params {
    const hsh: Params = {
      access_token: this.token,
      refreshToken: this.refreshToken,
      expiresAt: this.expiresAt,
      mode: this.options.mode,
      headerFormat: this.options.headerFormat,
      paramName: this.options.paramName,
    };
    if (Object.hasOwn(this.options, "tokenName")) hsh.tokenName = this.options.tokenName;
    const sheesh: Params = {};
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- params may be a Hash (Map), which eachPair dispatches
    eachPair(this.params, (key, value) => {
      sheesh[isSymbol(key) ? symbolToS(key) : key] = value;
    });
    return { ...sheesh, ...hsh };
  }

  async request(
    verb: string,
    path: string,
    opts: RequestOptions = {},
    block?: RequestBlock,
  ): Promise<Response> {
    this.configureAuthenticationBang(opts, verb);
    return this.client.request(verb, path, opts, block);
  }

  async get(path: string, opts: RequestOptions = {}, block?: RequestBlock): Promise<Response> {
    return this.request("get", path, opts, block);
  }

  async post(path: string, opts: RequestOptions = {}, block?: RequestBlock): Promise<Response> {
    return this.request("post", path, opts, block);
  }

  async put(path: string, opts: RequestOptions = {}, block?: RequestBlock): Promise<Response> {
    return this.request("put", path, opts, block);
  }

  async patch(path: string, opts: RequestOptions = {}, block?: RequestBlock): Promise<Response> {
    return this.request("patch", path, opts, block);
  }

  async delete(path: string, opts: RequestOptions = {}, block?: RequestBlock): Promise<Response> {
    return this.request("delete", path, opts, block);
  }

  headers(): Record<string, string> {
    return { Authorization: format(this.options.headerFormat as string, this.token) };
  }

  /** @internal */
  private configureAuthenticationBang(opts: RequestOptions, verb: string): void {
    const modeOpt = this.options.mode as Mode;
    const paramName = this.options.paramName as string;
    let mode: unknown;
    if (typeof modeOpt === "function" || rbObjRespondTo(modeOpt, "call")) {
      mode = rbProcCall(modeOpt, verb);
    } else if (rbObjIsKindOf(modeOpt, Hash)) {
      mode = hashAref(modeOpt as object, verb) ?? "header";
    } else {
      mode = modeOpt;
    }

    switch (mode) {
      case "header": {
        const requestHeaders = (opts.headers ??= {});
        // eslint-disable-next-line blazetrails/ruby-compat-native-required -- either side may be a Hash (Map), which update dispatches
        update(requestHeaders as Record<string, string>, this.headers());
        break;
      }
      case "query": {
        const requestParams = (opts.params ??= {});
        hashAset(requestParams as Params, paramName, this.token);
        break;
      }
      case "body": {
        const requestBody = (opts.body ??= {});
        if (rbObjIsKindOf(requestBody, Hash)) {
          hashAset(requestBody as Params, paramName, this.token);
        } else {
          opts.body = `${rbObjAsString(requestBody)}&${paramName}=${this.token}`;
        }
        break;
      }
      default:
        throw new RuntimeError(`invalid :mode option of ${rbObjAsString(mode)}`);
    }
  }

  /** @internal */
  private convertExpiresAt(expiresAt: unknown): number {
    try {
      return _iso8601(rbObjAsString(expiresAt));
    } catch (e) {
      if (!(e instanceof ArgumentError)) throw e;
      return Number(toI(expiresAt));
    }
  }
}

AccessToken.prototype.refreshBang = AccessToken.prototype.refresh;
AccessToken.prototype.revokeBang = AccessToken.prototype.revoke;
include(AccessToken, FilteredAttributes);
AccessToken.filteredAttributes("token", "refreshToken");

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => AccessToken, null, "OAuth2::AccessToken"]]);
