import { Time } from "@blazetrails/date";
import { JWT, Set as JWKSet } from "@blazetrails/jwt";
import { Claims } from "@blazetrails/jwt/claims.js";
import { OAuth2 as TopLevelOAuth2 } from "@blazetrails/oauth2";
import { Strategies } from "@blazetrails/omniauth";
import type { Options } from "@blazetrails/omniauth/strategy.js";
import { CallbackError, OAuth2 } from "@blazetrails/omniauth-oauth2";
import type { Request } from "@blazetrails/rack";
import { pack, rbFArray } from "@blazetrails/ruby-compat/array";
import { Exception } from "@blazetrails/ruby-compat/exception";
import { Hash, deleteIf, hashAref, hashAset, merge } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { JSON } from "@blazetrails/ruby-compat/json";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { Mutex } from "@blazetrails/ruby-compat/mutex";
import {
  rbModToS,
  rbObjAsString,
  rbObjRespondTo,
  rbProcCall,
  rtest,
} from "@blazetrails/ruby-compat/object";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { isEmpty } from "@blazetrails/ruby-compat/ruby-empty";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { stringSplit } from "@blazetrails/ruby-compat/string/split";
import { URI } from "@blazetrails/ruby-compat/uri";

type AccessToken = NonNullable<OAuth2["accessToken"]>;
type Params = Record<string, unknown>;

export class JwksUnavailable extends StandardError {}

export interface GoogleOauth2 {
  buildAccessToken(): Promise<AccessToken>;
}

export class GoogleOauth2 extends OAuth2 {
  static readonly ALLOWED_ISSUERS: readonly string[] = Object.freeze([
    "accounts.google.com",
    "https://accounts.google.com",
  ]);
  static readonly BASE_SCOPE_URL: string = "https://www.googleapis.com/auth/";
  static readonly BASE_SCOPES: readonly string[] = Object.freeze(["profile", "email", "openid"]);
  static readonly DEFAULT_SCOPE: string = "email,profile";
  static readonly USER_INFO_URL: string = "https://www.googleapis.com/oauth2/v3/userinfo";
  static readonly JWKS_URL: string = "https://www.googleapis.com/oauth2/v3/certs";
  static readonly JWKS_CACHE_TTL: number = 3600;
  static readonly JWKS_RETRY_INTERVAL: number = 60;
  static readonly LOG_MESSAGE_LIMIT: number = 200;
  static readonly REQUIRED_ID_TOKEN_CLAIMS: readonly string[] = Object.freeze([
    "iss",
    "aud",
    "exp",
    "sub",
  ]);
  static readonly AUTHORIZE_OPTIONS: string[] = [
    "access_type",
    "hd",
    "login_hint",
    "prompt",
    "request_visible_actions",
    "scope",
    "state",
    "redirect_uri",
    "include_granted_scopes",
    "enable_granular_consent",
    "openid_realm",
    "device_id",
    "device_name",
  ];
  static readonly JwksUnavailable: typeof JwksUnavailable = JwksUnavailable;

  /** @internal */
  static _jwksMutex: Mutex = new Mutex();
  /** @internal */
  static _jwks: unknown = null;
  /** @internal */
  static _jwksExpiresAt: number | null = null;
  /** @internal */
  static _jwksRetryAt: number | null = null;
  /** @internal */
  static _jwksForcedAt: number | null = null;

  /** @internal */
  _rawInfo?: Params | null;
  /** @internal */
  _tokenInfo?: Hash<string, unknown>;
  /** @internal */
  _idTokenClaimsToken: unknown = null;
  /** @internal */
  _idTokenClaims: Params | null = null;

  static async cachedJwks(
    { force = false }: { force?: unknown } = {},
    fetch: () => unknown,
  ): Promise<unknown> {
    if (this !== GoogleOauth2) return await GoogleOauth2.cachedJwks({ force }, fetch);

    return await this._jwksMutex.synchronize(async () => {
      const now = Time.now().toI();

      force =
        rtest(force) &&
        (this._jwksForcedAt == null || now >= this._jwksForcedAt + this.JWKS_RETRY_INTERVAL);

      if (force || this._jwks == null || now >= (this._jwksExpiresAt ?? 0)) {
        if (this._jwks == null && now < (this._jwksRetryAt ?? 0)) {
          throw new JwksUnavailable("within JWKS retry backoff");
        }

        if (force) this._jwksForcedAt = now;

        try {
          this._jwks = await fetch();
          this._jwksExpiresAt = Time.now().toI() + this.JWKS_CACHE_TTL;
        } catch (e) {
          if (e instanceof Exception && !(e instanceof StandardError)) throw e;
          const retryAt = Time.now().toI() + this.JWKS_RETRY_INTERVAL;
          this._jwksRetryAt = retryAt;
          if (this._jwks == null) throw e;

          this._jwksExpiresAt = retryAt;
        }
      }
      return this._jwks;
    });
  }

  static async resetJwksCacheBang(): Promise<void> {
    if (this !== GoogleOauth2) return await GoogleOauth2.resetJwksCacheBang();

    await this._jwksMutex.synchronize(() => {
      this._jwks = null;
      this._jwksExpiresAt = null;
      this._jwksRetryAt = null;
      this._jwksForcedAt = null;
    });
  }

  static {
    this.option("name", "google_oauth2");
    this.option("skipJwt", false);
    this.option("jwtLeeway", 60);
    this.option("authorizeOptions", this.AUTHORIZE_OPTIONS);
    this.option("overridableAuthorizeOptions", this.AUTHORIZE_OPTIONS);
    this.option("authorizedClientIds", []);

    this.option("clientOptions", {
      site: "https://oauth2.googleapis.com",
      authorizeUrl: "https://accounts.google.com/o/oauth2/auth",
      tokenUrl: "/token",
    });

    this.uid(async function () {
      return hashAref(await this.rawInfo(), "sub");
    });

    this.info(async function () {
      const rawInfo = await this.rawInfo();
      return this.pruneBang({
        name: hashAref(rawInfo, "name"),
        email: await this.verifiedEmail(),
        unverifiedEmail: hashAref(rawInfo, "email"),
        emailVerified: hashAref(rawInfo, "email_verified"),
        firstName: hashAref(rawInfo, "given_name"),
        lastName: hashAref(rawInfo, "family_name"),
        image: await this.imageUrl(),
        urls: {
          google: hashAref(rawInfo, "profile"),
        },
      });
    });

    this.credentials(async function () {
      return this.pruneBang({
        scope: hashAref((await this.tokenInfo(this.accessToken!.token)) as Params, "scope"),
      });
    });

    this.extra(async function () {
      const hash: Params = {};
      const token = this.accessToken!.aref("id_token");
      hash["idToken"] = token;
      if (!rtest(this.options.skipJwt) && !this.isNilOrEmpty(token)) {
        hash["idInfo"] = this.idTokenClaims(token);
      }
      if (!rtest(await this.isSkipInfo())) hash["rawInfo"] = await this.rawInfo();
      return this.pruneBang(hash);
    });
  }

  override async authorizeParams(): Promise<Options> {
    const params = await super.authorizeParams();
    const requestParams = this.request().params as Params;
    const overridable = this.options.overridableAuthorizeOptions as string[];
    for (const k of (this.options.authorizeOptions as string[]).filter((k) =>
      overridable.includes(k),
    )) {
      if (![null, ""].includes((requestParams[k] ?? null) as string | null)) {
        params.set(k, requestParams[k]);
      }
    }

    params.set("scope", this.getScope(params));
    if (params.get("access_type") == null) params.set("access_type", "offline");
    if (params.get("openid_realm") != null) {
      params.set("openid.realm", params.delete("openid_realm"));
    }

    if (rtest(params.get("state"))) {
      await hashAset(this.session(), "omniauth.state", params.get("state"));
    }
    return params;
  }

  async rawInfo(): Promise<Params> {
    return (this._rawInfo ??= (
      await this.accessToken!.get(GoogleOauth2.USER_INFO_URL)
    ).parsed() as Params);
  }

  async customBuildAccessToken(): Promise<AccessToken> {
    const accessToken = await this.getAccessToken(this.request());

    if (accessToken == null) {
      throw new CallbackError(
        "invalid-credentials",
        "No valid credentials were supplied in the callback request",
      );
    }

    await this.verifyHd(accessToken);
    return accessToken;
  }

  /** @internal */
  private isNilOrEmpty(obj: unknown): boolean {
    return typeof obj === "string" ? obj.length === 0 : obj == null;
  }

  /** @internal */
  private sanitizeForLog(message: unknown): string {
    return Array.from(rbObjAsString(message).replace(/\p{Cc}/gu, " "))
      .slice(0, GoogleOauth2.LOG_MESSAGE_LIMIT)
      .join("");
  }

  /** @internal */
  private trustedClientIds(): unknown[] {
    return [
      ...new Set(
        [this.options.clientId, ...rbFArray(this.options.authorizedClientIds)].filter(
          (id) => id != null,
        ),
      ),
    ];
  }

  /** @internal */
  private idTokenClaims(token: unknown): Params {
    if (token === this._idTokenClaimsToken && this._idTokenClaims != null) {
      return this._idTokenClaims;
    }

    this.clearIdTokenClaims();

    const claims = JWT.decode(token as string | null, null, false)[0] as Params;

    Claims.verifyPayloadBang(claims, {
      required: GoogleOauth2.REQUIRED_ID_TOKEN_CLAIMS,
      iss: GoogleOauth2.ALLOWED_ISSUERS,
      aud: this.trustedClientIds(),
      exp: { leeway: this.options.jwtLeeway },
      nbf: { leeway: this.options.jwtLeeway },
    });

    return this.cacheIdTokenClaims(token, claims);
  }

  /** @internal */
  private cacheIdTokenClaims(token: unknown, claims: Params): Params {
    this._idTokenClaimsToken = token;
    return (this._idTokenClaims = claims);
  }

  /** @internal */
  private clearIdTokenClaims(): void {
    this._idTokenClaimsToken = null;
    this._idTokenClaims = null;
  }

  /** @internal */
  override callbackUrl(): string {
    const redirectUri = this.options.redirect_uri;
    return rtest(redirectUri) ? (redirectUri as string) : this.fullHost() + this.callbackPath();
  }

  /** @internal */
  private async getAccessToken(request: Request): Promise<AccessToken | null> {
    const params = request.params as Params;
    let verifier = params["code"];
    let redirectUri = params["redirect_uri"];
    let accessToken = params["access_token"];
    if (verifier != null && request.isXhr()) {
      return await this.clientGetToken(verifier, redirectUri ?? "postmessage");
    } else if (verifier != null) {
      return await this.clientGetToken(verifier, redirectUri ?? this.callbackUrl());
    } else if (accessToken != null && (await this.verifyToken(accessToken))) {
      return TopLevelOAuth2.AccessToken.fromHash(
        this.client(),
        await this.directTokenHash(accessToken, params["id_token"]),
      );
    } else if (/json/i.test(request.contentType ?? "")) {
      try {
        const rawBody = request.body.read() as string | Uint8Array;
        const input = new StringIO(rawBody);
        input.binmode();
        request.env["rack.input"] = input;
        const parsed = JSON.parse(rawBody);
        const body = rbObjIsKindOf(parsed, Hash) ? (parsed as Params) : null;
        verifier = body?.["code"];
        accessToken = body?.["access_token"];
        redirectUri ??= body?.["redirect_uri"];
        if (rtest(verifier)) {
          return await this.clientGetToken(
            verifier,
            rtest(redirectUri) ? redirectUri : "postmessage",
          );
        } else if (await this.verifyToken(accessToken)) {
          return TopLevelOAuth2.AccessToken.fromHash(
            this.client(),
            await this.directTokenHash(accessToken, body!["id_token"]),
          );
        }
      } catch (e) {
        if (!(e instanceof JSON.ParserError)) throw e;
        warn(`[omniauth google-oauth2] JSON parse error=${this.sanitizeForLog(e)}`);
      }
    }
    return null;
  }

  /** @internal */
  private async directTokenHash(accessToken: unknown, rawIdToken: unknown): Promise<Params> {
    const hash: Params = { access_token: accessToken };
    const idToken = await this.verifiedIdToken(rawIdToken, accessToken);
    if (idToken != null) hash["id_token"] = idToken;
    return hash;
  }

  /** @internal */
  private async verifiedIdToken(rawIdToken: unknown, accessToken: unknown): Promise<unknown> {
    try {
      this.clearIdTokenClaims();
      if (this.isNilOrEmpty(rawIdToken)) return null;

      const claims = (
        await JWT.decode(rawIdToken as string, null, true, {
          algorithms: ["RS256"],
          jwks: (opts: { invalidate?: boolean }) => this.googleJwks({ force: opts.invalidate }),
          requiredClaims: GoogleOauth2.REQUIRED_ID_TOKEN_CLAIMS,
          iss: GoogleOauth2.ALLOWED_ISSUERS,
          verifyIss: true,
          aud: this.trustedClientIds(),
          verifyAud: true,
          verifyExpiration: true,
          expLeeway: this.options.jwtLeeway,
          verifyNotBefore: true,
          nbfLeeway: this.options.jwtLeeway,
        })
      )[0] as Params;
      if (!(await this.isSameUser(claims, accessToken))) return null;

      this.cacheIdTokenClaims(rawIdToken, claims);
      return rawIdToken;
    } catch (e) {
      if (e instanceof Exception && !(e instanceof StandardError)) throw e;
      warn(
        `[omniauth google-oauth2] discarding unverified id_token: ${rbModToS((e as Error).constructor as never)}: ${this.sanitizeForLog((e as Error).message)}`,
      );
      return null;
    }
  }

  /** @internal */
  private async isSameUser(claims: Params, accessToken: unknown): Promise<boolean> {
    if (this.isAtHashMatches(claims, accessToken)) return true;

    return await this.isSubjectsMatch(claims, accessToken);
  }

  /** @internal */
  private isAtHashMatches(claims: Params, accessToken: unknown): boolean {
    const expected = claims["at_hash"];
    if (this.isNilOrEmpty(expected)) return false;

    const digest = OpenSSL.Digest.SHA256.digest(accessToken as string).slice(0, 16);
    return (
      pack([digest], "m0").replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "") ===
      expected
    );
  }

  /** @internal */
  private async isSubjectsMatch(claims: Params, accessToken: unknown): Promise<boolean> {
    const subject = claims["sub"];
    if (this.isNilOrEmpty(subject)) return false;
    if (subject === hashAref(await this.userinfoFor(accessToken), "sub")) return true;

    warn("[omniauth google-oauth2] discarding id_token: subject does not match the access token");
    return false;
  }

  /** @internal */
  private async userinfoFor(accessToken: unknown): Promise<Params> {
    return (this._rawInfo ??= (
      await TopLevelOAuth2.AccessToken.fromHash(this.client(), {
        access_token: accessToken,
      }).get(GoogleOauth2.USER_INFO_URL)
    ).parsed() as Params);
  }

  /** @internal */
  private async googleJwks({ force = false }: { force?: unknown } = {}): Promise<unknown> {
    return await GoogleOauth2.cachedJwks({ force }, async () => {
      return new JWKSet(
        this.parseJwks((await this.client().request("get", GoogleOauth2.JWKS_URL)).body()),
      );
    });
  }

  /** @internal */
  private parseJwks(body: unknown): Params {
    const parsed = JSON.parse(body as string | Uint8Array);
    if (!rbObjIsKindOf(parsed, Hash)) throw new JwksUnavailable("JWKS response was not an object");
    if (!Array.isArray((parsed as Params)["keys"])) {
      throw new JwksUnavailable("JWKS response had no keys array");
    }

    return parsed as Params;
  }

  /** @internal */
  private async clientGetToken(
    verifier: unknown,
    redirectUri: unknown,
  ): Promise<AccessToken | null> {
    return await this.client()
      .authCode()
      .getToken(verifier as string, await this.getTokenOptions(redirectUri), this.getTokenParams());
  }

  /** @internal */
  private getTokenParams(): Params {
    return this.deepSymbolize((this.options.authTokenParams ?? {}) as object);
  }

  /** @internal */
  private getScope(params: Options): string {
    const rawScope = (params.get("scope") ?? GoogleOauth2.DEFAULT_SCOPE) as string;
    return stringSplit(rawScope)
      .map((item) => stringSplit(item, ","))
      .flat()
      .map((s) =>
        /^https?:\/\//.test(s) || GoogleOauth2.BASE_SCOPES.includes(s)
          ? s
          : `${GoogleOauth2.BASE_SCOPE_URL}${s}`,
      )
      .join(" ");
  }

  /** @internal */
  private async verifiedEmail(): Promise<unknown> {
    return rtest(hashAref(await this.rawInfo(), "email_verified"))
      ? hashAref(await this.rawInfo(), "email")
      : null;
  }

  /**
   * @internal
   * @missingRailsArgs to_hash — PERMANENT
   */
  private async getTokenOptions(redirectUri: unknown = ""): Promise<Params> {
    return merge({ redirect_uri: redirectUri }, (await this.tokenParams()).toHash() as never);
  }

  /** @internal */
  private pruneBang(hash: Params): Params {
    return deleteIf(hash, (_, v) => {
      if (rbObjIsKindOf(v, Hash)) this.pruneBang(v as Params);
      return v == null || (rbObjRespondTo(v, "isEmpty") && isEmpty(v));
    });
  }

  /** @internal */
  private async imageUrl(): Promise<string | null> {
    const picture = hashAref(await this.rawInfo(), "picture");
    if (!rtest(picture)) return null;

    const u = URI.parse(picture as string);

    const md = /(.*)(=((w[0-9]*|h[0-9]*|s[0-9]*|c|p)-?)*)$/.exec(u.path ?? "");

    if (md != null && md[1] != null && md[2] != null) u.path = md[1];

    if (this.isImageSizeOptsPassed()) {
      u.path += this.imageParams();
      u.path = u.path!.replaceAll("//", "/");
    }

    u.query = this.stripUnnecessaryQueryParameters(u.query);

    return u.toString();
  }

  /** @internal */
  private isImageSizeOptsPassed(): boolean {
    return rtest(this.options.imageSize) || rtest(this.options.imageAspectRatio);
  }

  /** @internal */
  private imageParams(): string {
    const imageParams: string[] = [];
    const imageSize: unknown = this.options.imageSize;
    if (Number.isInteger(imageSize)) {
      imageParams.push(`s${imageSize}`);
    } else if (rbObjIsKindOf(imageSize, Hash)) {
      const { width, height } = imageSize as Params;
      if (rtest(width)) imageParams.push(`w${rbObjAsString(width)}`);
      if (rtest(height)) imageParams.push(`h${rbObjAsString(height)}`);
    }
    if (this.options.imageAspectRatio === "square") imageParams.push("c");
    if (this.options.imageAspectRatio === "smart") imageParams.push("p");

    return `=${imageParams.join("-")}`;
  }

  /** @internal */
  private stripUnnecessaryQueryParameters(queryParameters: string | null): string | null {
    if (queryParameters == null) return null;

    const params = URI.decodeWwwForm(queryParameters);
    const strippedParams = params.filter(([key]) => key !== "sz");

    if (strippedParams.length === 0) return null;

    return URI.encodeWwwForm(strippedParams);
  }

  /** @internal */
  private async tokenInfo(accessToken: unknown): Promise<unknown> {
    if (!rtest(accessToken)) return null;

    this._tokenInfo ??= new Hash<string, unknown>(async (h: Hash<string, unknown>, k: string) => {
      const response = await this.client().request(
        "post",
        "https://www.googleapis.com/oauth2/v3/tokeninfo",
        { body: { access_token: k } },
      );
      const parsed = response.parsed();
      h.set(k, parsed);
      return parsed;
    });

    return await this._tokenInfo.get(accessToken as string);
  }

  /** @internal */
  private async verifyToken(accessToken: unknown): Promise<boolean> {
    if (!rtest(accessToken)) return false;

    const tokenInfo = (await this.tokenInfo(accessToken)) as Params;
    return this.trustedClientIds().includes(hashAref(tokenInfo, "aud"));
  }

  /** @internal */
  private async verifyHd(accessToken: AccessToken): Promise<boolean> {
    if (!rtest(this.options.hd)) return true;

    this._rawInfo ??= (await accessToken.get(GoogleOauth2.USER_INFO_URL)).parsed() as Params;

    if (typeof this.options.hd === "function") {
      this.options.hd = await rbProcCall(this.options.hd);
    }
    const allowedHostedDomains = rbFArray(this.options.hd);

    if (!(
      allowedHostedDomains.includes(hashAref(this._rawInfo, "hd") ?? null) ||
      this.options.hd === "*"
    )) {
      throw new CallbackError("invalid-hd", "Invalid Hosted Domain");
    }

    return true;
  }
}

GoogleOauth2.prototype.buildAccessToken = GoogleOauth2.prototype.customBuildAccessToken;

type GoogleOauth2Strategy = typeof GoogleOauth2;

declare module "@blazetrails/omniauth/omniauth.js" {
  namespace Strategies {
    let GoogleOauth2: GoogleOauth2Strategy;
  }
}

Strategies.GoogleOauth2 = GoogleOauth2;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => GoogleOauth2, null, "OmniAuth::Strategies::GoogleOauth2"],
  [() => JwksUnavailable, null, "OmniAuth::Strategies::GoogleOauth2::JwksUnavailable"],
]);
