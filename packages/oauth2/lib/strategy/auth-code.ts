import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import type { AccessToken } from "../access-token.js";
import type { AccessTokenOptions, Params } from "../client.js";
import { Base } from "./base.js";

export class AuthCode extends Base {
  authorizeParams(params: Params = {}): Params {
    return { ...params, response_type: "code", client_id: this._client.id };
  }

  authorizeUrl(params: Params = {}): string {
    this.assertValidParams(params);
    return this._client.authorizeUrl({ ...this.authorizeParams(), ...params });
  }

  async getToken<T = AccessToken>(
    code: string | null,
    params: Params = {},
    opts: AccessTokenOptions = {},
  ): Promise<T | null> {
    params = {
      grant_type: "authorization_code",
      code: code,
      ...this._client.redirectionParams(),
      ...params,
    };
    const paramsDup = { ...params };
    for (const key of Object.keys(params)) {
      if (isSymbol(key)) {
        const value = paramsDup[key];
        delete paramsDup[key];
        paramsDup[symbolToS(key)] = value;
      }
    }

    return this._client.getToken<T>(paramsDup, opts);
  }

  /** @internal */
  private assertValidParams(params: Params): void {
    if (Object.hasOwn(params, "clientSecret") || Object.hasOwn(params, "client_secret")) {
      throw new ArgumentError("client_secret is not allowed in authorize URL query params");
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => AuthCode, null, "OAuth2::Strategy::AuthCode"]]);
