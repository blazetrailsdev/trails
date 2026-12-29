import { Time } from "@blazetrails/date";
import { Claims } from "@blazetrails/jwt/claims.js";
import { JWT } from "@blazetrails/jwt";
import { Strategies } from "@blazetrails/omniauth";
import type { Options } from "@blazetrails/omniauth/strategy.js";
import { OAuth2 } from "@blazetrails/omniauth-oauth2";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { Digest } from "@blazetrails/ruby-compat/digest";
import { Exception } from "@blazetrails/ruby-compat/exception";
import { File } from "@blazetrails/ruby-compat/file";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { stringValue } from "@blazetrails/ruby-compat/string/support";

type Client = ReturnType<OAuth2["client"]>;
type RawInfo = Record<string, unknown>;
type Reader<T> = T | (() => T);

export interface TenantProvider {
  clientId: Reader<string>;
  clientSecret?: Reader<string | null>;
  certificatePath?: Reader<string | null>;
  tenantId?: Reader<string | null>;
  baseUrl?: Reader<string | null>;
  tenantName?: Reader<string | null>;
  customPolicy?: Reader<string | null>;
  authorizeParams?: Reader<Record<string, unknown>>;
  domainHint?: Reader<string | null>;
  scope?: Reader<string | null>;
  isIgnoreTid?: Reader<boolean>;
  isAdfs?: Reader<boolean>;
}

type TenantProviderClass = new (strategy: EntraId) => TenantProvider;

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _tenantProviderReaders(tenantProvider: TenantProvider): Options {
  return new Proxy(tenantProvider, {
    get(target, name) {
      const value: unknown = Reflect.get(target, name, target);
      return typeof value === "function" && name !== "constructor"
        ? (value as () => unknown).call(target)
        : value;
    },
  }) as unknown as Options;
}

export class EntraId extends OAuth2 {
  static readonly BASE_URL = "https://login.microsoftonline.com";
  static readonly DEFAULT_SCOPE = "openid profile email";
  static readonly COMMON_TENANT_ID = "common";
  static readonly AD_FS_TENANT_ID = "adfs";
  static readonly ORGANIZATIONS_TENANT_ID = "organizations";
  static readonly CONSUMERS_TENANT_ID = "consumers";
  static readonly CONSUMERS_TENANT_GUID = "9188040d-6c67-4c5b-b112-36a304b66dad";

  /** @internal */
  _rawInfo?: RawInfo | null;

  override client(): Client {
    const options = this.options;
    const provider = rtest(options.tenantProvider)
      ? _tenantProviderReaders(new (options.tenantProvider as TenantProviderClass)(this))
      : options;

    options.clientId = provider.clientId;

    if (rbObjRespondTo(provider, "clientSecret") && rtest(provider.clientSecret)) {
      options.clientSecret = provider.clientSecret;
    } else if (
      rbObjRespondTo(provider, "certificatePath") &&
      rbObjRespondTo(provider, "tenantId") &&
      rtest(provider.certificatePath) &&
      rtest(provider.tenantId)
    ) {
      options.tokenParams = {
        tenant: provider.tenantId,
        client_id: provider.clientId,
        client_assertion: this.clientAssertion(
          provider.tenantId as string,
          provider.clientId as string,
          provider.certificatePath as string,
        ),
        client_assertion_type: this.clientAssertionType(),
      };
    } else {
      throw new ArgumentError(
        "You must provide either client_secret or certificate_path and tenant_id",
      );
    }

    options.tenantId = rbObjRespondTo(provider, "tenantId")
      ? provider.tenantId
      : EntraId.COMMON_TENANT_ID;

    options.baseUrl = rbObjRespondTo(provider, "baseUrl") ? provider.baseUrl : EntraId.BASE_URL;

    if (rbObjRespondTo(provider, "tenantName")) options.tenantName = provider.tenantName;
    if (rbObjRespondTo(provider, "customPolicy")) options.customPolicy = provider.customPolicy;
    if (rbObjRespondTo(provider, "authorizeParams"))
      options.authorizeParams = provider.authorizeParams;
    if (rbObjRespondTo(provider, "domainHint") && rtest(provider.domainHint))
      (options.authorizeParams as Options).domain_hint = provider.domainHint;
    if (rbObjRespondTo(provider, "isIgnoreTid") && rtest(provider.isIgnoreTid))
      options.ignoreTid = provider.isIgnoreTid;
    if (typeof this.request === "function" && rtest(this.request().params["prompt"]))
      (options.authorizeParams as Options).prompt = this.request().params["prompt"];

    (options.authorizeParams as Options).scope =
      typeof this.request === "function" && rtest(this.request().params["scope"])
        ? this.request().params["scope"]
        : rbObjRespondTo(provider, "scope") && rtest(provider.scope)
          ? provider.scope
          : EntraId.DEFAULT_SCOPE;

    const oauth2 =
      rbObjRespondTo(provider, "isAdfs") && rtest(provider.isAdfs) ? "oauth2" : "oauth2/v2.0";

    const tenantedEndpointBaseUrl =
      rtest(options.customPolicy) && rtest(options.tenantName)
        ? `https://${options.tenantName}.b2clogin.com/${options.tenantName}.onmicrosoft.com/${options.customPolicy}`
        : `${options.baseUrl ?? ""}/${options.tenantId ?? ""}`;

    (options.clientOptions as Options).authorizeUrl =
      `${tenantedEndpointBaseUrl}/${oauth2}/authorize`;
    (options.clientOptions as Options).tokenUrl = `${tenantedEndpointBaseUrl}/${oauth2}/token`;

    return super.client();
  }

  override callbackUrl(): string {
    return this.fullHost() + this.callbackPath();
  }

  rawInfo(): RawInfo {
    if (this._rawInfo == null) {
      const options = this.options;
      const accessToken = this.accessToken!;
      let idTokenData: RawInfo;
      try {
        [idTokenData] = JWT.decode(
          accessToken.params["id_token"] as string | null,
          null,
          false,
        ) as unknown as [RawInfo];
      } catch (e) {
        if (e instanceof Exception && !(e instanceof StandardError)) throw e;
        idTokenData = {};
      }

      const doNotVerify =
        options.tenantId == null ||
        options.tenantId === EntraId.COMMON_TENANT_ID ||
        options.tenantId === EntraId.AD_FS_TENANT_ID;

      let issuer: string | null;
      if (doNotVerify) {
        issuer = null;
      } else if (options.tenantId === EntraId.CONSUMERS_TENANT_ID) {
        issuer = `${options.baseUrl ?? EntraId.BASE_URL}/${EntraId.CONSUMERS_TENANT_GUID}/v2.0`;
      } else {
        issuer = `${options.baseUrl ?? EntraId.BASE_URL}/${options.tenantId}/v2.0`;
      }

      const verifyParams: Record<string, unknown> = {
        aud: options.clientId,
        exp: { leeway: options.jwtLeeway },
        nbf: { leeway: options.jwtLeeway },
      };
      if (issuer != null) verifyParams.iss = issuer;

      Claims.verifyPayloadBang(idTokenData, verifyParams);

      let authTokenData: RawInfo;
      try {
        [authTokenData] = JWT.decode(accessToken.token, null, false) as unknown as [RawInfo];
      } catch (e) {
        if (e instanceof Exception && !(e instanceof StandardError)) throw e;
        authTokenData = {};
      }

      Object.assign(idTokenData, authTokenData);
      this._rawInfo = idTokenData;
    }

    return this._rawInfo;
  }

  clientAssertionType(): string {
    return "urn:ietf:params:oauth:client-assertion-type:jwt-bearer";
  }

  clientAssertionClaims(tenantId: string, clientId: string): Record<string, unknown> {
    return {
      aud: `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`,
      exp: Time.now().toI() + 300,
      iss: clientId,
      jti: SecureRandom.uuid(),
      nbf: Time.now().toI(),
      sub: clientId,
      iat: Time.now().toI(),
    };
  }

  /** @missingRailsArgs read — PERMANENT */
  clientAssertion(tenantId: string, clientId: string, certificatePath: string): string {
    const certificateFile = new OpenSSL.PKCS12(
      File.read(certificatePath, { encoding: "ASCII-8BIT" }),
    );
    const certificateThumbprint = Digest.SHA1.digest(certificateFile.certificate!.toDer());
    const privateKey = new OpenSSL.PKey.RSA(certificateFile.key);

    const claims = this.clientAssertionClaims(tenantId, clientId);
    const x5c = Base64.strictEncode64(certificateFile.certificate!.toDer());
    const x5t = Base64.strictEncode64(certificateThumbprint);

    return JWT.encode(claims, privateKey, "RS256", { x5c: [x5c], x5t });
  }
}

EntraId.option("name", "entra_id");
EntraId.option("tenantProvider", null);
EntraId.option("ignoreTid", false);
EntraId.option("jwtLeeway", 60);

EntraId.args(["tenantProvider"]);

EntraId.uid(function () {
  if (rtest(this.options.isIgnoreTid) || hashAref(this.rawInfo(), "tid") == null) {
    return hashAref(this.rawInfo(), "oid");
  } else {
    return (
      stringValue(hashAref(this.rawInfo(), "tid")) + stringValue(hashAref(this.rawInfo(), "oid"))
    );
  }
});

EntraId.info(function () {
  return {
    name: hashAref(this.rawInfo(), "name"),
    email: hashAref(this.rawInfo(), "email"),
    nickname: hashAref(this.rawInfo(), "unique_name"),
    firstName: hashAref(this.rawInfo(), "given_name"),
    lastName: hashAref(this.rawInfo(), "family_name"),
  };
});

EntraId.extra(function () {
  return { rawInfo: this.rawInfo() };
});

type EntraIdStrategy = typeof EntraId;

declare module "@blazetrails/omniauth/omniauth.js" {
  namespace Strategies {
    let EntraId: EntraIdStrategy;
  }
}

Strategies.EntraId = EntraId;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => EntraId, null, "OmniAuth::Strategies::EntraId"]]);
