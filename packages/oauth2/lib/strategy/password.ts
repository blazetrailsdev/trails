import { merge } from "@blazetrails/ruby-compat/hash";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import type { AccessToken } from "../access-token.js";
import type { AccessTokenOptions, Params } from "../client.js";
import { Base } from "./base.js";

export class Password extends Base {
  authorizeUrl(): never {
    throw new NotImplementedError("The authorization endpoint is not used in this strategy");
  }

  async getToken<T = AccessToken>(
    username: string | null,
    password: string | null,
    params: Params = {},
    opts: AccessTokenOptions = {},
  ): Promise<T | null> {
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- params may be a Hash or Mash (Map), which merge dispatches
    params = merge({ grant_type: "password", username: username, password: password }, params);
    return this._client.getToken<T>(params, opts);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Password, null, "OAuth2::Strategy::Password"]]);
