import { JWT } from "@blazetrails/jwt";
import { Claims } from "@blazetrails/jwt/claims.js";
import { Strategies } from "@blazetrails/omniauth";
import type { Options } from "@blazetrails/omniauth/strategy.js";
import { OAuth2 } from "@blazetrails/omniauth-oauth2";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { Hash, deleteIf, hashAref, hashAset } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rbObjAsString, rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";
import { isEmpty } from "@blazetrails/ruby-compat/ruby-empty";
import { stringSplit } from "@blazetrails/ruby-compat/string/split";
import { URI } from "@blazetrails/ruby-compat/uri";

type Params = Record<string, unknown>;

export class GoogleOauth2 extends OAuth2 {
  static readonly ALLOWED_ISSUERS: readonly string[] = Object.freeze([
    "accounts.google.com",
    "https://accounts.google.com",
  ]);
  static readonly BASE_SCOPE_URL: string = "https://www.googleapis.com/auth/";
  static readonly BASE_SCOPES: readonly string[] = Object.freeze(["profile", "email", "openid"]);
  static readonly DEFAULT_SCOPE: string = "email,profile";
  static readonly USER_INFO_URL: string = "https://www.googleapis.com/oauth2/v3/userinfo";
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
  /** @internal */
  _rawInfo?: Params | null;
  /** @internal */
  _tokenInfo?: Hash<string, unknown>;
  /** @internal */
  _idTokenClaimsToken: unknown = null;
  /** @internal */
  _idTokenClaims: Params | null = null;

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

  /** @internal */
  private isNilOrEmpty(obj: unknown): boolean {
    return typeof obj === "string" ? obj.length === 0 : obj == null;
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

    const claims = JWT.decode(token, null, false)[0] as Params;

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
}

type GoogleOauth2Strategy = typeof GoogleOauth2;

declare module "@blazetrails/omniauth/omniauth.js" {
  namespace Strategies {
    let GoogleOauth2: GoogleOauth2Strategy;
  }
}

Strategies.GoogleOauth2 = GoogleOauth2;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => GoogleOauth2, null, "OmniAuth::Strategies::GoogleOauth2"]]);
