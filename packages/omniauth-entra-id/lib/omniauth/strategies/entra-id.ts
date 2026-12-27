import { Strategies } from "@blazetrails/omniauth";
import type { Options } from "@blazetrails/omniauth/strategy.js";
import { OAuth2 } from "@blazetrails/omniauth-oauth2";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";

type Client = ReturnType<OAuth2["client"]>;
type Reader<T> = T | (() => T);

export interface TenantProvider {
  clientId: Reader<string>;
  clientSecret?: Reader<string | null>;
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

function tenantProviderReaders(tenantProvider: TenantProvider): Options {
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

  override client(): Client {
    const options = this.options;
    const provider = rtest(options.tenantProvider)
      ? tenantProviderReaders(new (options.tenantProvider as TenantProviderClass)(this))
      : options;

    options.clientId = provider.clientId;

    if (rbObjRespondTo(provider, "clientSecret") && rtest(provider.clientSecret)) {
      options.clientSecret = provider.clientSecret;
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
    const authorizeParams = options.authorizeParams as Options;
    if (rbObjRespondTo(provider, "domainHint") && rtest(provider.domainHint))
      authorizeParams.domain_hint = provider.domainHint;
    if (rbObjRespondTo(provider, "isIgnoreTid") && rtest(provider.isIgnoreTid))
      options.ignoreTid = provider.isIgnoreTid;
    const params = this.request().params as Record<string, unknown>;
    if (rtest(params["prompt"])) authorizeParams.prompt = params["prompt"];

    if (rtest(params["scope"])) {
      authorizeParams.scope = params["scope"];
    } else if (rbObjRespondTo(provider, "scope") && rtest(provider.scope)) {
      authorizeParams.scope = provider.scope;
    } else {
      authorizeParams.scope = EntraId.DEFAULT_SCOPE;
    }

    const oauth2 =
      rbObjRespondTo(provider, "isAdfs") && rtest(provider.isAdfs) ? "oauth2" : "oauth2/v2.0";

    const tenantedEndpointBaseUrl =
      rtest(options.customPolicy) && rtest(options.tenantName)
        ? `https://${options.tenantName}.b2clogin.com/${options.tenantName}.onmicrosoft.com/${options.customPolicy}`
        : `${options.baseUrl ?? ""}/${options.tenantId ?? ""}`;

    const clientOptions = options.clientOptions as Options;
    clientOptions.authorizeUrl = `${tenantedEndpointBaseUrl}/${oauth2}/authorize`;
    clientOptions.tokenUrl = `${tenantedEndpointBaseUrl}/${oauth2}/token`;

    return super.client();
  }

  override callbackUrl(): string {
    return this.fullHost() + this.callbackPath();
  }
}

EntraId.option("name", "entra_id");
EntraId.option("tenantProvider", null);
EntraId.option("ignoreTid", false);
EntraId.option("jwtLeeway", 60);

EntraId.args(["tenantProvider"]);

type EntraIdStrategy = typeof EntraId;

declare module "@blazetrails/omniauth/omniauth.js" {
  namespace Strategies {
    let EntraId: EntraIdStrategy;
  }
}

Strategies.EntraId = EntraId;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => EntraId, null, "OmniAuth::Strategies::EntraId"]]);
