import { Strategies } from "@blazetrails/omniauth";
import type { Options } from "@blazetrails/omniauth/strategy.js";
import { OAuth2 } from "@blazetrails/omniauth-oauth2/omniauth/strategies/oauth2.js";
import { Utils } from "@blazetrails/rack";
import { Hash, deleteIf, hashAref } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { isEmpty } from "@blazetrails/ruby-compat/ruby-empty";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { HTTP, HTTPS, URI } from "@blazetrails/ruby-compat/uri";
import { SignedRequest, UnknownSignatureAlgorithmError } from "../facebook/signed-request.js";

type AccessToken = NonNullable<OAuth2["accessToken"]>;
type Params = Record<string, unknown>;

export class NoAuthorizationCodeError extends StandardError {}

export class Facebook extends OAuth2 {
  static readonly NoAuthorizationCodeError: typeof NoAuthorizationCodeError =
    NoAuthorizationCodeError;
  static readonly DEFAULT_SCOPE: string = "email";
  static readonly DEFAULT_FACEBOOK_API_VERSION: string = "v24.0";

  /** @internal */
  _rawInfo?: Params;
  /** @internal */
  _signedRequestFromCookie?: Params | null;
  /** @internal */
  _appsecretProof?: string;

  static {
    this.option("clientOptions", {
      site: `https://graph.facebook.com/${this.DEFAULT_FACEBOOK_API_VERSION}`,
      authorizeUrl: `https://www.facebook.com/${this.DEFAULT_FACEBOOK_API_VERSION}/dialog/oauth`,
      tokenUrl: "oauth/access_token",
    });

    this.option("accessTokenOptions", {
      headerFormat: "OAuth %s",
      paramName: "access_token",
    });

    this.option("authorizationCodeFromSignedRequestInCookie", null);

    this.option("authorizeOptions", ["scope", "display", "auth_type", "config_id"]);

    this.option("secureImageUrl", true);

    this.uid(async function () {
      return hashAref(await this.rawInfo(), "id");
    });

    this.info(async function () {
      const rawInfo = await this.rawInfo();
      const location = hashAref(rawInfo, "location");
      return this.pruneBang({
        nickname: hashAref(rawInfo, "username"),
        email: hashAref(rawInfo, "email"),
        name: hashAref(rawInfo, "name"),
        firstName: hashAref(rawInfo, "first_name"),
        lastName: hashAref(rawInfo, "last_name"),
        image: this.imageUrl(await this.uid(), this.options),
        description: hashAref(rawInfo, "bio"),
        urls: {
          Facebook: hashAref(rawInfo, "link"),
          Website: hashAref(rawInfo, "website"),
        },
        location: hashAref(rtest(location) ? (location as Params) : {}, "name"),
        verified: hashAref(rawInfo, "verified"),
      });
    });

    this.extra(async function () {
      const hash: Params = {};
      if (!rtest(await this.isSkipInfo())) hash["rawInfo"] = await this.rawInfo();
      return this.pruneBang(hash);
    });
  }

  async rawInfo(): Promise<Params> {
    if (this._rawInfo != null) return this._rawInfo;
    const parsed = (await this.accessToken!.get("me", this.infoOptions())).parsed();
    return (this._rawInfo = rtest(parsed) ? (parsed as Params) : {});
  }

  infoOptions(): { params: Params } {
    const params: Params = { appsecret_proof: this.appsecretProof() };
    Object.assign(params, {
      fields: rtest(this.options.infoFields) ? this.options.infoFields : "name,email",
    });
    if (rtest(this.options.locale)) Object.assign(params, { locale: this.options.locale });

    return { params };
  }

  override async callbackPhase(): Promise<unknown> {
    try {
      return await this.withAuthorizationCodeBang(async () => {
        return await super.callbackPhase();
      });
    } catch (e) {
      if (e instanceof NoAuthorizationCodeError) {
        return await this.failBang("no-authorization-code", e);
      } else if (e instanceof UnknownSignatureAlgorithmError) {
        return await this.failBang("unknown-signature-algorithm", e);
      }
      throw e;
    }
  }

  callbackUrl(): string {
    if (rtest(this.options.authorizationCodeFromSignedRequestInCookie)) {
      return "";
    } else {
      return rtest(this.options.callbackUrl)
        ? (this.options.callbackUrl as string)
        : this.fullHost() + this.callbackPath();
    }
  }

  accessTokenOptions(): Params {
    return [...(this.options.accessTokenOptions as Options)].reduce<Params>((h, [k, v]) => {
      h[k as string] = v;
      return h;
    }, {});
  }

  override async authorizeParams(): Promise<Options> {
    const params = await super.authorizeParams();
    for (const v of ["display", "scope", "auth_type", "config_id"]) {
      const requestParams = this.request().params as Params;
      if (rtest(requestParams[v])) {
        params.set(v, requestParams[v]);
      }
    }

    if (!rtest(params.get("scope"))) params.set("scope", Facebook.DEFAULT_SCOPE);
    return params;
  }

  /** @internal */
  protected override async buildAccessToken(): Promise<AccessToken | null> {
    const token = await super.buildAccessToken();
    Object.assign(token!.options, this.accessTokenOptions());
    return token;
  }

  /** @internal */
  private signedRequestFromCookie(): Params | null {
    return (this._signedRequestFromCookie ??= rtest(this.rawSignedRequestFromCookie())
      ? SignedRequest.parse(this.rawSignedRequestFromCookie()!, this.client().secret!)
      : null);
  }

  /** @internal */
  private rawSignedRequestFromCookie(): string | null {
    return hashAref(this.request().cookies, `fbsr_${this.client().id}`) as string | null;
  }

  /** @internal */
  private async withAuthorizationCodeBang<T>(block: () => Promise<T>): Promise<T> {
    const params = this.request().params as Params;
    let codeFromSignedRequest: unknown;
    if ("code" in params) {
      return await block();
    } else if (
      rtest(
        (codeFromSignedRequest =
          this.signedRequestFromCookie() && this.signedRequestFromCookie()!["code"]),
      )
    ) {
      params["code"] = codeFromSignedRequest;
      this.options.authorizationCodeFromSignedRequestInCookie = true;
      const originalProviderIgnoresState = this.options.providerIgnoresState;
      this.options.providerIgnoresState = true;
      try {
        return await block();
      } finally {
        delete this.request().params["code"];
        this.options.authorizationCodeFromSignedRequestInCookie = false;
        this.options.providerIgnoresState = originalProviderIgnoresState;
      }
    } else {
      throw new NoAuthorizationCodeError(
        "must pass either a `code` (via URL or by an `fbsr_XXX` signed request cookie)",
      );
    }
  }

  /** @internal */
  private pruneBang(hash: Params): Params {
    return deleteIf(hash, (_, value) => {
      if (rbObjIsKindOf(value, Hash)) this.pruneBang(value as Params);
      return value == null || (rbObjRespondTo(value, "isEmpty") && isEmpty(value));
    });
  }

  /** @internal */
  private imageUrl(uid: unknown, options: Options): string {
    const uriClass = rtest(options.secureImageUrl) ? HTTPS : HTTP;
    const siteUri = URI.parse(this.client().site!);
    const url = uriClass.build({ host: siteUri.host, path: `${siteUri.path}/${uid}/picture` });

    let query: Params | undefined;
    if (typeof options.imageSize === "string") {
      query = { type: options.imageSize };
    } else if (options.imageSize instanceof Hash) {
      query = Object.fromEntries(options.imageSize) as Params;
    }
    if (query != null) url.query = Utils.buildQuery(query as Record<string, string>);

    return url.toString();
  }

  /** @internal */
  private appsecretProof(): string {
    return (this._appsecretProof ??= OpenSSL.HMAC.hexdigest(
      OpenSSL.Digest.SHA256.new(),
      this.client().secret!,
      this.accessToken!.token,
    ));
  }
}

type FacebookStrategy = typeof Facebook;

declare module "@blazetrails/omniauth/omniauth.js" {
  namespace Strategies {
    let Facebook: FacebookStrategy;
  }
}

Strategies.Facebook = Facebook;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Facebook, null, "OmniAuth::Strategies::Facebook"],
  [
    () => NoAuthorizationCodeError,
    null,
    "OmniAuth::Strategies::Facebook::NoAuthorizationCodeError",
  ],
]);
