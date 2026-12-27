import { Strategies } from "@blazetrails/omniauth";
import type { Options } from "@blazetrails/omniauth/strategy.js";
import { OAuth2 } from "@blazetrails/omniauth-oauth2";
import { hashAref, hashAset, hashDelete } from "@blazetrails/ruby-compat/hash";
import { include } from "@blazetrails/ruby-compat/include";
import { rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { kernelURI } from "@blazetrails/ruby-compat/uri/common";
import { TokenValidationError } from "../auth0/errors.js";
import { JWTToken } from "../auth0/jwt-token.js";
import { JWTValidator, type JWTValidatorOptions } from "../auth0/jwt-validator.js";
import { Telemetry, type TelemetryHost } from "../auth0/telemetry.js";

type Params = Record<string, unknown>;

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Auth0 extends TelemetryHost {}

export class Auth0 extends OAuth2 {
  static readonly AUTHORIZATION_CODE_GRANT_TYPE: string = "authorization_code";
  static readonly CLIENT_ASSERTION_TYPE: string =
    "urn:ietf:params:oauth:client-assertion-type:jwt-bearer";

  private _jwtValidator?: JWTValidator;
  private _rawInfo?: Params;

  override client(): ReturnType<OAuth2["client"]> {
    const clientOptions = this.options.clientOptions as Options;
    clientOptions.site = this.domainUrl();
    clientOptions.authorizeUrl = "/authorize";
    clientOptions.tokenUrl = "/oauth/token";
    clientOptions.userinfoUrl = "/userinfo";
    this.setupClientOptionsAuthScheme();

    return super.client();
  }

  override async authorizeParams(): Promise<Options> {
    const params = await super.authorizeParams();
    const requestParams = this.request().params as Params;
    for (const key of [
      "connection",
      "connection_scope",
      "prompt",
      "screen_hint",
      "login_hint",
      "organization",
      "invitation",
      "ui_locales",
    ]) {
      if (Object.hasOwn(requestParams, key)) params.set(key, requestParams[key]);
    }

    params.set("nonce", SecureRandom.hex());
    if (!rtest(params.get("leeway"))) params.set("leeway", 60);

    await hashAset(this.session(), "authorize_params", params.toHash());

    return params;
  }

  override async buildAccessToken(): Promise<OAuth2["accessToken"]> {
    const tokenParams = this.options.tokenParams as Options;
    if (rtest(this.isClientAssertionSigningKeyAuth()))
      tokenParams.mergeBang(this.clientAssertionSigningKeyTokenParams());
    tokenParams.set("headers", { "Auth0-Client": this.telemetryEncoded() });
    return await super.buildAccessToken();
  }

  override async requestPhase(): Promise<unknown> {
    if (this.isNoClientId()) return await this.failBang("missing-client-id");
    if (this.isNoClientSecret()) return await this.failBang("missing-client-secret");
    if (this.isNoDomain()) return await this.failBang("missing-domain");
    if (this.isNoClientAssertionSigningKey())
      return await this.failBang("missing-client-assertion-signing-key");

    return await super.requestPhase();
  }

  override async callbackPhase(): Promise<unknown> {
    try {
      return await super.callbackPhase();
    } catch (e) {
      if (!(e instanceof TokenValidationError)) throw e;
      return await this.failBang("token-validation-error", e);
    }
  }

  /** @internal */
  private isClientAssertionSigningKeyAuth(): unknown {
    return this.options.get("clientAssertionSigningKey");
  }

  /** @internal */
  private clientAssertionSigningKeyTokenParams(): Params {
    return {
      grant_type: Auth0.AUTHORIZATION_CODE_GRANT_TYPE,
      client_id: this.options.clientId,
      client_assertion_type: Auth0.CLIENT_ASSERTION_TYPE,
      client_assertion: this.jwtToken(),
    };
  }

  /** @internal */
  jwtValidator(): JWTValidator {
    return (this._jwtValidator ??= new JWTValidator(
      this.options as unknown as JWTValidatorOptions,
    ));
  }

  /** @internal */
  private jwtToken(): string {
    return new JWTToken(
      this.options.clientId as string,
      this.domainUrl(),
      this.options.clientAssertionSigningKey,
      this.options.clientAssertionSigningAlgorithm as string | null,
    ).jwtToken();
  }

  /** @internal */
  async rawInfo(): Promise<Params> {
    if (this._rawInfo) return this._rawInfo;

    const idToken = this.accessToken!.aref("id_token");
    if (rtest(idToken)) {
      const [claims] = await this.jwtValidator().decode(idToken as string);
      this._rawInfo = claims;
    } else {
      const userinfoUrl = (this.options.clientOptions as Options).userinfoUrl as string;
      this._rawInfo = (await this.accessToken!.get(userinfoUrl)).parsed() as Params;
    }

    return this._rawInfo;
  }

  /** @internal */
  private isNoClientId(): boolean {
    return ["", null].includes((this.options.clientId as string) ?? null);
  }

  /** @internal */
  private isNoClientSecret(): boolean {
    return (
      ["", null].includes((this.options.clientSecret as string) ?? null) &&
      !this.options.isKey("clientAssertionSigningKey")
    );
  }

  /** @internal */
  private isNoDomain(): boolean {
    return ["", null].includes((this.options.domain as string) ?? null);
  }

  /** @internal */
  private isNoClientAssertionSigningKey(): boolean {
    return (
      this.options.isKey("clientAssertionSigningKey") &&
      ["", null].includes((this.options.clientAssertionSigningKey as string) ?? null)
    );
  }

  /** @internal */
  private domainUrl(): string {
    let domainUrl = kernelURI(this.options.domain);
    if (domainUrl.scheme == null) domainUrl = kernelURI(`https://${domainUrl.toString()}`);
    return domainUrl.toString();
  }

  /** @internal */
  private setupClientOptionsAuthScheme(): void {
    if (!rtest(this.isClientAssertionSigningKeyAuth())) return;

    (this.options.clientOptions as Options).authScheme = "requestBody";
  }
}

include(Auth0, Telemetry);

Auth0.option("name", "auth0");

Auth0.args(["clientId", "clientSecret", "domain"]);

Auth0.uid(async function () {
  return hashAref(await this.rawInfo(), "sub");
});

Auth0.credentials(async function () {
  const accessToken = this.accessToken!;
  const credentials: Params = {
    token: accessToken.token,
    expires: true,
  };

  if (rtest(accessToken.params)) {
    Object.assign(credentials, {
      idToken: hashAref(accessToken.params, "id_token"),
      tokenType: hashAref(accessToken.params, "token_type"),
      refreshToken: accessToken.refreshToken,
    });
  }

  const sessionAuthorizeParams = ((await hashAref(this.session(), "authorize_params")) ??
    {}) as Params;
  await hashDelete(this.session(), "authorize_params");

  const authScope = hashAref(sessionAuthorizeParams, "scope");
  if (rbObjRespondTo(authScope, "isInclude") && (authScope as string).includes("openid")) {
    await this.jwtValidator().verify(credentials["idToken"] as string, sessionAuthorizeParams);
  }

  return credentials;
});

Auth0.extra(async function () {
  return {
    rawInfo: await this.rawInfo(),
  };
});

Auth0.info(async function () {
  const rawInfo = await this.rawInfo();
  return {
    name: hashAref(rawInfo, "name") ?? hashAref(rawInfo, "sub"),
    nickname: hashAref(rawInfo, "nickname"),
    email: hashAref(rawInfo, "email"),
    image: hashAref(rawInfo, "picture"),
  };
});

type Auth0Strategy = typeof Auth0;

declare module "@blazetrails/omniauth/omniauth.js" {
  namespace Strategies {
    let Auth0: Auth0Strategy;
  }
}

Strategies.Auth0 = Auth0;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Auth0, null, "OmniAuth::Strategies::Auth0"]]);
