import { presence } from "@blazetrails/activesupport";
import { OmniAuth, Strategies } from "@blazetrails/omniauth";
import { AuthHash } from "@blazetrails/omniauth/auth-hash.js";
import { Strategy, type Options, type StrategyHost } from "@blazetrails/omniauth/strategy.js";
import type {
  ClassMethods,
  ClassMethodsHost,
} from "@blazetrails/omniauth/strategy/class-methods.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { unpack1 } from "@blazetrails/ruby-compat/array";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { CGI } from "@blazetrails/ruby-compat/cgi";
import { Digest } from "@blazetrails/ruby-compat/digest";
import { Errno } from "@blazetrails/ruby-compat/errno";
import {
  Hash,
  fetch,
  hasKey,
  hashAref,
  hashAset,
  hashDelete,
  reject,
  update,
} from "@blazetrails/ruby-compat/hash";
import { include, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { JSON } from "@blazetrails/ruby-compat/json";
import { rbProcArity } from "@blazetrails/ruby-compat/method";
import {
  isPlainHash,
  rbInspect,
  rbModToS,
  rbObjAsString,
  rbObjIsProc,
  rbObjRespondTo,
  rbProcCall,
  rtest,
} from "@blazetrails/ruby-compat/object";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { regexpEscape } from "@blazetrails/ruby-compat/regexp";
import { isEmpty } from "@blazetrails/ruby-compat/ruby-empty";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { SocketError } from "@blazetrails/ruby-compat/socket";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { rbStrToI } from "@blazetrails/ruby-compat/string/convert";
import { Timeout } from "@blazetrails/ruby-compat/timeout";
import { DEFAULT_PARSER, URI } from "@blazetrails/ruby-compat/uri";
import { JWK, Set as JWKSet, KidNotFound, UnknownAlgorithm } from "../../json-jwt/jwk.js";
import { JsonJWT, UnexpectedAlgorithm, VerificationFailed } from "../../json-jwt/jwt.js";
import type { AccessToken } from "../../openid-connect/access-token.js";
import { Client } from "../../openid-connect/client.js";
import { Config, type ConfigResponse } from "../../openid-connect/config.js";
import { httpClient } from "../../openid-connect/http-client.js";
import { IdToken, type Expected } from "../../openid-connect/id-token.js";
import { Provider } from "../../openid-connect/provider.js";
import { UserInfo } from "../../openid-connect/user-info.js";
import { MissingCodeError, MissingIdTokenError } from "../openid-connect/errors.js";

type OpenIDConnectClass = ClassMethodsHost & typeof ClassMethods;
type Params = Record<string, unknown>;

export class CallbackError extends StandardError {
  error: unknown;
  errorReason: unknown;
  errorUri: unknown;

  constructor(data: { error?: unknown; reason?: unknown; uri?: unknown }) {
    super();
    this.error = data.error ?? null;
    this.errorReason = data.reason ?? null;
    this.errorUri = data.uri ?? null;
  }

  override get message(): string {
    return [this.error, this.errorReason, this.errorUri].filter((x) => x != null).join(" | ");
  }
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface OpenIDConnect extends StrategyHost {}

export class OpenIDConnect {
  static readonly RESPONSE_TYPE_EXCEPTIONS: Readonly<
    Record<
      string,
      Readonly<{ exceptionClass: new (message?: string) => StandardError; key: string }>
    >
  > = Object.freeze({
    id_token: Object.freeze({ exceptionClass: MissingIdTokenError, key: "missing-id-token" }),
    code: Object.freeze({ exceptionClass: MissingCodeError, key: "missing-code" }),
  });
  static readonly CallbackError: typeof CallbackError = CallbackError;

  /** @internal */
  _client?: Client;
  /** @internal */
  _config?: Promise<ConfigResponse> | null;
  /** @internal */
  _publicKey?: Promise<unknown> | null;
  /** @internal */
  _fetchKey?: Promise<JWK | JWKSet> | null;
  /** @internal */
  _userInfo?: Promise<UserInfo> | null;
  /** @internal */
  _accessToken?: Promise<AccessToken> | null;
  /** @internal */
  _configuredPublicKey?: unknown;
  /** @internal */
  _logoutPathPattern?: RegExp;
  /** @internal */
  _configuredResponseType?: string;

  /** @inlinedFrom OmniAuth::Strategy#initialize omniauth/v2.4.2/lib/omniauth/strategy.rb:50-68 */
  constructor(app: unknown, ...args: unknown[]) {
    const block = rbObjIsProc(args.at(-1)) ? (args.pop() as (o: Options) => unknown) : null;
    const klass = this.constructor as unknown as OpenIDConnectClass;
    this.app = app;
    this.env = null!;
    this.options = klass.defaultOptions().dup();

    if (isPlainHash(args.at(-1)) || args.at(-1) instanceof Hash)
      this.options.deepMergeBang(args.pop());
    if (!rtest(this.options.get("name"))) {
      this.options.set(
        "name",
        rbModToS(klass as never)
          .split("::")
          .at(-1)!
          .toLowerCase(),
      );
    }

    for (const arg of klass.args()!) {
      if (args.length === 0) break;

      this.options.set(arg, args.shift());
    }

    if (args.length !== 0)
      throw new ArgumentError(`Received wrong number of arguments. ${rbInspect(args)}`);

    if (block != null) block(this.options);
  }

  params(): Params {
    return this.request().params as Params;
  }

  async uid(): Promise<unknown> {
    const uid = (await this.userInfo()).rawAttributes[rbObjAsString(this.options.uidField)];
    return rtest(uid) ? uid : (await this.userInfo()).sub;
  }

  client(): Client {
    return (this._client ??= new Client(this.clientOptions()));
  }

  async config(): Promise<ConfigResponse> {
    this._config ??= Config.discoverBang(this.options.issuer as string);
    try {
      return await this._config;
    } catch (e) {
      this._config = null;
      throw e;
    }
  }

  async requestPhase(): Promise<unknown> {
    if (rbObjAsString(this.options.issuer) === "") this.options.issuer = await this.issuer();
    await this.discoverBang();
    return await this.redirect(await this.authorizeUri());
  }

  async callbackPhase(): Promise<unknown> {
    try {
      const error = this.params()["error_reason"] ?? this.params()["error"];
      const errorDescription = this.params()["error_description"] ?? this.params()["error_reason"];
      const invalidState = rtest(this.options.sendState)
        ? (rtest(this.options.requireState) && rbObjAsString(this.params()["state"]) === "") ||
          (this.params()["state"] ?? null) !== (await this.storedState())
        : false;

      if (error != null)
        throw new CallbackError({
          error: this.params()["error"],
          reason: errorDescription,
          uri: this.params()["error_uri"],
        });
      if (invalidState)
        throw new CallbackError({ error: "csrf-detected", reason: "Invalid 'state' parameter" });

      const validResponseType = await this.isValidResponseType();
      if (validResponseType !== true) return validResponseType;

      if (this.options.issuer == null || isEmpty(this.options.issuer as string))
        this.options.issuer = await this.issuer();

      if (this.configuredResponseType() === "id_token")
        await this.verifyIdTokenBang(this.params()["id_token"]);
      await this.discoverBang();
      this.client().redirectUri = this.redirectUri();

      if (this.configuredResponseType() === "id_token") return await this.idTokenCallbackPhase();

      this.client().authorizationCode = this.authorizationCode();
      await this.accessToken();
      return await rbCallSuper(this, OpenIDConnect.prototype.callbackPhase);
    } catch (e) {
      if (e instanceof CallbackError) {
        return await this.failBang(e.error as string, e);
      } else if (e instanceof Client.Error) {
        return await this.failBang(e.response["error"] as string, e);
      } else if (e instanceof Timeout.Error || e instanceof Errno.ETIMEDOUT) {
        return await this.failBang("timeout", e);
      } else if (e instanceof SocketError) {
        return await this.failBang("failed-to-connect", e);
      }
      throw e;
    }
  }

  async otherPhase(): Promise<unknown> {
    if (this.logoutPathPattern().test(this.currentPath())) {
      if (rbObjAsString(this.options.issuer) === "") this.options.issuer = await this.issuer();
      await this.discoverBang();
      if (this.endSessionUri() != null) return await this.redirect(this.endSessionUri());
    }
    return await this.callAppBang();
  }

  authorizationCode(): unknown {
    return this.params()["code"] ?? null;
  }

  endSessionUri(): string | null {
    if (!this.isEndSessionEndpointIsValid()) return null;

    const endSessionUri = URI.parse(this.clientOptions().endSessionEndpoint as string);
    endSessionUri.query = this.encodedPostLogoutRedirectUri();
    return endSessionUri.toString();
  }

  async authorizeUri(): Promise<string> {
    this.client().redirectUri = this.redirectUri();
    const opts: Params = {
      response_type: this.options.responseType,
      response_mode: this.options.responseMode,
      scope: this.options.scope,
      login_hint: this.params()["login_hint"],
      ui_locales: this.params()["ui_locales"],
      claims_locales: this.params()["claims_locales"],
      prompt: this.options.prompt,
      nonce: rtest(this.options.sendNonce) ? await this.newNonce() : null,
      hd: this.options.hd,
      acr_values: this.options.acrValues,
    };

    if (rtest(this.options.sendState)) opts["state"] = await this.newState();
    if (!isEmpty(this.options.extraAuthorizeParams as Options))
      update(opts, this.options.extraAuthorizeParams as Options);

    for (const key of this.options.allowAuthorizeParams as string[]) {
      if (!Object.hasOwn(opts, key)) opts[key] = this.request().params[key];
    }

    if (rtest(this.options.pkce)) {
      const verifier = rtest(this.options.pkceVerifier)
        ? await rbProcCall(this.options.pkceVerifier)
        : SecureRandom.hex(64);

      Object.assign(opts, await this.pkceAuthorizeParams(verifier));
      await hashAset(this.session(), "omniauth.pkce.verifier", verifier);
    }

    return this.client().authorizationUri(reject(opts, (_k, v) => v == null));
  }

  async publicKey(): Promise<unknown> {
    this._publicKey ??= (async () => {
      if (rtest(this.options.discovery)) {
        return await (await this.config()).jwks();
      } else if (this.configuredPublicKey() != null) {
        return this.configuredPublicKey();
      } else if (rtest(this.clientOptions().jwksUri)) {
        return await this.fetchKey();
      }
      return null;
    })();
    try {
      return await this._publicKey;
    } catch (e) {
      this._publicKey = null;
      throw e;
    }
  }

  secret(): unknown {
    return this.base64DecodedJwtSecret() ?? this.clientOptions().secret;
  }

  async pkceAuthorizeParams(verifier: unknown): Promise<Params> {
    const pkceOptions = this.options.pkceOptions as Options;
    return {
      code_challenge: await rbProcCall(pkceOptions.get("codeChallenge"), verifier),
      code_challenge_method: pkceOptions.get("codeChallengeMethod"),
    };
  }

  /** @internal */
  protected async fetchKey(): Promise<JWK | JWKSet> {
    this._fetchKey ??= (async () =>
      this.parseJwkKey((await httpClient.get(this.clientOptions().jwksUri as string)).body))();
    try {
      return await this._fetchKey;
    } catch (e) {
      this._fetchKey = null;
      throw e;
    }
  }

  /** @internal */
  protected base64DecodedJwtSecret(): Uint8Array | null {
    if (!rtest(this.options.jwtSecretBase64)) return null;

    return Base64.decode64(this.options.jwtSecretBase64 as string);
  }

  /** @internal */
  protected async issuer(): Promise<string> {
    let resource = `${rbObjAsString(this.clientOptions().scheme)}://${rbObjAsString(this.clientOptions().host)}`;
    if (rtest(this.clientOptions().port))
      resource = `${resource}:${rbObjAsString(this.clientOptions().port)}`;
    return (await Provider.discoverBang(resource)).issuer;
  }

  /** @internal */
  protected async discoverBang(): Promise<void> {
    if (!rtest(this.options.discovery)) return;

    const config = await this.config();
    this.clientOptions().authorizationEndpoint = config.authorizationEndpoint;
    this.clientOptions().tokenEndpoint = config.tokenEndpoint;
    this.clientOptions().userinfoEndpoint = config.userinfoEndpoint;
    this.clientOptions().jwksUri = config.jwksUri;
    if (rbObjRespondTo(config, "endSessionEndpoint"))
      this.clientOptions().endSessionEndpoint = config.endSessionEndpoint;
  }

  /** @internal */
  async userInfo(): Promise<UserInfo> {
    this._userInfo ??= (async () => {
      const accessToken = await this.accessToken();
      if (rtest(accessToken.idToken)) {
        const decoded = (await this.decodeIdToken(accessToken.idToken)).rawAttributes;

        return new UserInfo({ ...(await accessToken.userinfoBang()).rawAttributes, ...decoded });
      } else {
        return await accessToken.userinfoBang();
      }
    })();
    try {
      return await this._userInfo;
    } catch (e) {
      this._userInfo = null;
      throw e;
    }
  }

  /** @internal */
  async accessToken(): Promise<AccessToken> {
    this._accessToken ??= (async () => {
      const tokenRequestParams: Params = {
        scope: rtest(this.options.sendScopeToTokenEndpoint) ? this.options.scope : null,
        clientAuthMethod: this.options.clientAuthMethod,
      };

      if (rtest(this.options.pkce))
        tokenRequestParams["code_verifier"] =
          this.params()["code_verifier"] ??
          (await hashDelete(this.session(), "omniauth.pkce.verifier"));

      const accessToken = await this.client().accessTokenBang(tokenRequestParams);
      if (this.configuredResponseType() === "code")
        await this.verifyIdTokenBang(accessToken.idToken);

      return accessToken;
    })();
    try {
      return await this._accessToken;
    } catch (e) {
      this._accessToken = null;
      throw e;
    }
  }

  /** @internal */
  protected async decodeIdToken(idToken: unknown): Promise<IdToken> {
    let decoded: JsonJWT | null = null;
    let keyset: unknown = null;
    try {
      decoded = JsonJWT.decode(idToken, "skip_verification");
      const algorithm = rbObjAsString(decoded.algorithm);

      if (algorithm === "none")
        throw new CallbackError({
          error: "invalid-jwt-algorithm",
          reason: "Unsigned ID token is not allowed",
        });

      this.validateClientAlgorithmBang(algorithm);

      switch (algorithm) {
        case "HS256":
        case "HS384":
        case "HS512":
          keyset = this.secret();
          break;
        default:
          keyset = await this.publicKey();
      }

      if (keyset == null)
        throw new CallbackError({
          error: "invalid-jwt-key",
          reason: `No key available to verify ${algorithm} ID token`,
        });

      decoded.verifyBang(keyset, [algorithm]);
      return new IdToken(decoded);
    } catch (e) {
      if (!(e instanceof KidNotFound)) throw e;
      if (decoded != null && Object.hasOwn(decoded.header, "kid")) throw e;

      const idTokenObject = this.decodeWithEachKeyBang(idToken, keyset);

      if (idTokenObject == null) throw e;

      return idTokenObject;
    }
  }

  /** @internal */
  protected validateClientAlgorithmBang(algorithm: string): void {
    const clientSigningAlg = this.options.clientSigningAlg;

    if (!rtest(clientSigningAlg)) return;
    if (algorithm === clientSigningAlg) return;

    const reason = `Received JWT is signed with ${algorithm}, but client_singing_alg is configured for ${rbObjAsString(clientSigningAlg)}`;
    throw new CallbackError({
      error: "invalid-jwt-algorithm",
      reason,
      uri: this.params()["error_uri"],
    });
  }

  /** @internal */
  protected decodeBang(idToken: unknown, key: unknown): IdToken {
    return IdToken.decode(idToken, key);
  }

  /** @internal */
  protected decodeWithEachKeyBang(idToken: unknown, keyset: unknown): IdToken | null {
    if (!(keyset instanceof JWKSet)) return null;

    for (const key of keyset.keys) {
      let decoded: IdToken;
      try {
        decoded = this.decodeBang(idToken, key);
      } catch (e) {
        if (
          e instanceof VerificationFailed ||
          e instanceof UnexpectedAlgorithm ||
          e instanceof UnknownAlgorithm
        )
          continue;
        throw e;
      }

      if (decoded != null) return decoded;
    }

    return null;
  }

  /** @internal */
  protected clientOptions(): Options {
    return this.options.clientOptions as Options;
  }

  /** @internal */
  protected async newState(): Promise<unknown> {
    let state: unknown = null;
    if (rbObjRespondTo(this.options.state, "call")) {
      if (rbProcArity(this.options.state) === 1) {
        state = await rbProcCall(this.options.state, this.env);
      } else {
        state = await rbProcCall(this.options.state);
      }
    }
    return await hashAset(
      this.session(),
      "omniauth.state",
      rtest(state) ? state : SecureRandom.hex(16),
    );
  }

  /** @internal */
  protected async storedState(): Promise<unknown> {
    return await hashDelete(this.session(), "omniauth.state");
  }

  /** @internal */
  protected async newNonce(): Promise<unknown> {
    return await hashAset(this.session(), "omniauth.nonce", SecureRandom.hex(16));
  }

  /** @internal */
  protected async storedNonce(): Promise<unknown> {
    return await hashDelete(this.session(), "omniauth.nonce");
  }

  /** @internal */
  scriptName(): string {
    if (this.env == null) return "";

    return rbCallSuper(this, OpenIDConnect.prototype.scriptName) as string;
  }

  /** @internal */
  session(): object {
    if (this.env == null) return {};

    return rbCallSuper(this, OpenIDConnect.prototype.session) as object;
  }

  /** @internal */
  protected configuredPublicKey(): unknown {
    if (this._configuredPublicKey != null) return this._configuredPublicKey;
    if (rtest(this.options.clientJwkSigningKey)) {
      this._configuredPublicKey = this.parseJwkKey(this.options.clientJwkSigningKey);
    } else if (rtest(this.options.clientX509SigningKey)) {
      this._configuredPublicKey = this.parseX509Key(this.options.clientX509SigningKey as string);
    }
    return this._configuredPublicKey;
  }

  /** @internal */
  protected parseX509Key(key: string): unknown {
    return new OpenSSL.X509.Certificate(key).publicKey;
  }

  /** @internal */
  protected parseJwkKey(key: unknown): JWK | JWKSet {
    const json = (typeof key === "string" ? JSON.parse(key) : key) as object;
    if (hasKey(json, "keys")) return new JWKSet(hashAref(json, "keys"));

    return new JWK(json);
  }

  /** @internal */
  protected decode(str: string): string {
    return String(rbStrToI(unpack1(Base64.urlsafeDecode64(str), "B*") as unknown as string, 2));
  }

  /** @internal */
  protected redirectUri(): unknown {
    if (!rtest(this.params()["redirect_uri"])) return this.clientOptions().redirectUri;

    return `${rbObjAsString(this.clientOptions().redirectUri)}?redirect_uri=${CGI.escape(this.params()["redirect_uri"] as string)}`;
  }

  /** @internal */
  protected encodedPostLogoutRedirectUri(): string | null {
    if (!rtest(this.options.postLogoutRedirectUri)) return null;

    return URI.encodeWwwForm({ post_logout_redirect_uri: this.options.postLogoutRedirectUri });
  }

  /** @internal */
  protected isEndSessionEndpointIsValid(): boolean {
    return (
      rtest(this.clientOptions().endSessionEndpoint) &&
      DEFAULT_PARSER.makeRegexp().test(this.clientOptions().endSessionEndpoint as string)
    );
  }

  /** @internal */
  protected logoutPathPattern(): RegExp {
    return (this._logoutPathPattern ??= new RegExp(
      `^${regexpEscape(this.requestPath())}${rbObjAsString(this.options.logoutPath)}`,
    ));
  }

  /** @internal */
  protected async idTokenCallbackPhase(): Promise<unknown> {
    const userData = (await this.decodeIdToken(this.params()["id_token"])).rawAttributes;
    this.env["omniauth.auth"] = new AuthHash({
      provider: this.name(),
      uid: userData["sub"],
      info: { name: userData["name"], email: userData["email"] },
      extra: { rawInfo: userData },
    });
    return await this.callAppBang();
  }

  /** @internal */
  protected async isValidResponseType(): Promise<unknown> {
    const errorAttrs = fetch<(typeof OpenIDConnect.RESPONSE_TYPE_EXCEPTIONS)[string]>(
      OpenIDConnect.RESPONSE_TYPE_EXCEPTIONS,
      this.configuredResponseType(),
    );
    if (Object.hasOwn(this.params(), this.configuredResponseType())) return true;

    return await this.failBang(
      errorAttrs.key,
      new errorAttrs.exceptionClass((this.params()["error"] ?? undefined) as string | undefined),
    );
  }

  /** @internal */
  protected configuredResponseType(): string {
    return (this._configuredResponseType ??= rbObjAsString(this.options.responseType));
  }

  /** @internal */
  protected async verifyIdTokenBang(idToken: unknown): Promise<true | null> {
    if (!rtest(idToken)) return null;

    const verifyKwargs: Expected = {
      issuer: this.options.issuer,
      clientId: this.clientOptions().identifier,
      nonce: presence(await this.storedNonce()) ?? presence(this.params()["nonce"]),
    };
    if (rtest(this.clientOptions().audience))
      Object.assign(verifyKwargs, { audience: this.clientOptions().audience });

    return (await this.decodeIdToken(idToken)).verifyBang(verifyKwargs);
  }
}

include(OpenIDConnect, Strategy);
const klass = OpenIDConnect as unknown as OpenIDConnectClass;

klass.option("name", "openid_connect");
klass.option("clientOptions", {
  identifier: null,
  secret: null,
  redirectUri: null,
  scheme: "https",
  host: null,
  port: 443,
  audience: null,
  authorizationEndpoint: "/authorize",
  tokenEndpoint: "/token",
  userinfoEndpoint: "/userinfo",
  jwksUri: "/jwk",
  endSessionEndpoint: null,
});

klass.option("issuer");
klass.option("discovery", false);
klass.option("clientSigningAlg");
klass.option("jwtSecretBase64");
klass.option("clientJwkSigningKey");
klass.option("clientX509SigningKey");
klass.option("scope", ["openid"]);
klass.option("responseType", "code");
klass.option("sendState", true);
klass.option("requireState", true);
klass.option("state");
klass.option("responseMode");
klass.option("display", null);
klass.option("prompt", null);
klass.option("hd", null);
klass.option("maxAge");
klass.option("uiLocales");
klass.option("idTokenHint");
klass.option("acrValues");
klass.option("sendNonce", true);
klass.option("sendScopeToTokenEndpoint", true);
klass.option("clientAuthMethod");
klass.option("postLogoutRedirectUri");
klass.option("extraAuthorizeParams", {});
klass.option("allowAuthorizeParams", []);
klass.option("uidField", "sub");
klass.option("pkce", false);
klass.option("pkceVerifier", null);
klass.option("pkceOptions", {
  codeChallenge: (verifier: string) =>
    Base64.urlsafeEncode64(Digest.SHA2.digest(verifier), { padding: false }),
  codeChallengeMethod: "S256",
});

klass.option("logoutPath", "/logout");

klass.info(async function (this: object) {
  const userInfo = await (this as OpenIDConnect).userInfo();
  return {
    name: userInfo.name,
    email: userInfo.email,
    emailVerified: userInfo.emailVerified,
    nickname: userInfo.preferredUsername,
    firstName: userInfo.givenName,
    lastName: userInfo.familyName,
    gender: userInfo.gender,
    image: userInfo.picture,
    phone: userInfo.phoneNumber,
    urls: { website: userInfo.website },
  };
});

klass.extra(async function (this: object) {
  return { rawInfo: (await (this as OpenIDConnect).userInfo()).rawAttributes };
});

klass.credentials(async function (this: object) {
  const accessToken = await (this as OpenIDConnect).accessToken();
  return {
    idToken: accessToken.idToken,
    token: accessToken.accessToken,
    refreshToken: accessToken.refreshToken,
    expiresIn: accessToken.expiresIn,
    scope: accessToken.scope,
  };
});

type OpenIDConnectStrategy = typeof OpenIDConnect;

declare module "@blazetrails/omniauth/omniauth.js" {
  namespace Strategies {
    let OpenIDConnect: OpenIDConnectStrategy;
  }
}

Strategies.OpenIDConnect = OpenIDConnect;

OmniAuth.config().addCamelization("openid_connect", "OpenIDConnect");

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => OpenIDConnect, null, "OmniAuth::Strategies::OpenIDConnect"],
  [() => CallbackError, null, "OmniAuth::Strategies::OpenIDConnect::CallbackError"],
]);
