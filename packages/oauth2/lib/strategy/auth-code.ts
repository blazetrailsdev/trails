import { hasKey, merge } from "@blazetrails/ruby-compat/hash";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import type { AccessToken } from "../access-token.js";
import type { AccessTokenOptions, Params } from "../client.js";
import { Base } from "./base.js";

export class AuthCode extends Base {
  authorizeParams(params: Params = {}): Params {
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- params may be a Hash or Mash (Map), which merge dispatches
    return merge(params, { response_type: "code", client_id: this._client.id });
  }

  authorizeUrl(params: Params = {}): string {
    this.assertValidParams(params);
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- params may be a Hash or Mash (Map), which merge dispatches
    return this._client.authorizeUrl(merge(this.authorizeParams(), params));
  }

  async getToken<T = AccessToken>(
    code: string | null,
    params: Params = {},
    opts: AccessTokenOptions = {},
  ): Promise<T | null> {
    /* eslint-disable blazetrails/ruby-compat-native-required -- params may be a Hash or Mash (Map), which merge dispatches */
    params = merge(
      merge({ grant_type: "authorization_code", code: code }, this._client.redirectionParams()),
      params,
    );
    /* eslint-enable blazetrails/ruby-compat-native-required */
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
    /* eslint-disable blazetrails/ruby-compat-native-required -- params may be a Hash or Mash (Map), which hasKey dispatches */
    if (hasKey(params, "clientSecret") || hasKey(params, "client_secret")) {
      throw new ArgumentError("client_secret is not allowed in authorize URL query params");
    }
    /* eslint-enable blazetrails/ruby-compat-native-required */
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => AuthCode, null, "OAuth2::Strategy::AuthCode"]]);
