import { hasKey, merge } from "@blazetrails/ruby-compat/hash";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import type { Params } from "../client.js";
import { Base } from "./base.js";

export class Implicit extends Base {
  authorizeParams(params: Params = {}): Params {
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- params may be a Hash or Mash (Map), which merge dispatches
    return merge(params, { response_type: "token", client_id: this._client.id });
  }

  authorizeUrl(params: Params = {}): string {
    this.assertValidParams(params);
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- params may be a Hash or Mash (Map), which merge dispatches
    return this._client.authorizeUrl(merge(this.authorizeParams(), params));
  }

  getToken(..._args: unknown[]): never {
    throw new NotImplementedError("The token is accessed differently in this strategy");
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
defineConstants([[() => Implicit, null, "OAuth2::Strategy::Implicit"]]);
