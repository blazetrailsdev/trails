import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import type { Params } from "../client.js";
import { Base } from "./base.js";

export class Implicit extends Base {
  authorizeParams(params: Params = {}): Params {
    return { ...params, response_type: "token", client_id: this._client.id };
  }

  authorizeUrl(params: Params = {}): string {
    this.assertValidParams(params);
    return this._client.authorizeUrl({ ...this.authorizeParams(), ...params });
  }

  getToken(..._args: unknown[]): never {
    throw new NotImplementedError("The token is accessed differently in this strategy");
  }

  /** @internal */
  private assertValidParams(params: Params): void {
    if (Object.hasOwn(params, "clientSecret") || Object.hasOwn(params, "client_secret")) {
      throw new ArgumentError("client_secret is not allowed in authorize URL query params");
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Implicit, null, "OAuth2::Strategy::Implicit"]]);
