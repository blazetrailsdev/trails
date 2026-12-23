import { JWT } from "@blazetrails/jwt";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Hash, merge } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import type { AccessToken } from "../access-token.js";
import type { AccessTokenOptions, Params } from "../client.js";
import { Base } from "./base.js";

type Encode = typeof JWT.encode;

/** @noRailsEquivalent PERMANENT */
export interface EncodingOptions {
  algorithm: Parameters<Encode>[2];
  key: Parameters<Encode>[1];
  kid?: string;
}

export class Assertion extends Base {
  authorizeUrl(): never {
    throw new NotImplementedError("The authorization endpoint is not used in this strategy");
  }

  async getToken<T = AccessToken>(
    claims: Params,
    encodingOpts: EncodingOptions,
    requestOpts: Params = {},
    responseOpts: AccessTokenOptions = {},
  ): Promise<T | null> {
    const assertion = this.buildAssertion(claims, encodingOpts);
    const params = this.buildRequest(assertion, requestOpts);

    return this._client.getToken<T>(params, responseOpts);
  }

  /** @internal */
  private buildRequest(assertion: string, requestOpts: Params = {}): Params {
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- requestOpts may be a Hash or Mash (Map), which merge dispatches
    return merge(
      { grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: assertion },
      requestOpts,
    );
  }

  /** @internal */
  private buildAssertion(claims: Params, encodingOpts: EncodingOptions): string {
    if (
      !rbObjIsKindOf(encodingOpts, Hash) ||
      ["algorithm", "key"].some((key) => !Object.hasOwn(encodingOpts, key))
    ) {
      throw new ArgumentError(
        rbObjAsString({
          ":message": "Please provide an encoding_opts hash with :algorithm and :key",
        }),
      );
    }

    const headers: Params = {};
    if (Object.hasOwn(encodingOpts, "kid")) headers.kid = encodingOpts.kid;

    return JWT.encode(claims, encodingOpts.key, encodingOpts.algorithm, headers);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Assertion, null, "OAuth2::Strategy::Assertion"]]);
