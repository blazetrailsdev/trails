import { Base64 } from "@blazetrails/ruby-compat/base64";
import { fetch, merge } from "@blazetrails/ruby-compat/hash";
import { include } from "@blazetrails/ruby-compat/include";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { AUTH_SANITIZER } from "./auth-sanitizer.js";
import { FilteredAttributes } from "./filtered-attributes.js";

type Params = Record<string, unknown>;

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Authenticator extends FilteredAttributes {}

export class Authenticator {
  /** @noRailsEquivalent PERMANENT */
  declare static filteredAttributes: (...attributes: string[]) => void;
  /** @noRailsEquivalent PERMANENT */
  declare static filteredAttributeNames: () => string[];

  readonly mode: string;
  readonly id: string | null;
  readonly secret: string | null;

  /** @inlinedFrom Auth::Sanitizer::FilteredAttributes::InitializerMethods#initialize auth-sanitizer/v0.2.7/lib/auth/sanitizer/filtered_attributes.rb:34-40 */
  constructor(id: string | null, secret: string | null, mode: string) {
    this.id = id;
    this.secret = secret;
    this.mode = mode;
    this._thingFilter = new AUTH_SANITIZER.ThingFilter(new.target.filteredAttributeNames(), {
      label: AUTH_SANITIZER.filteredLabel(),
    });
  }

  apply(params: Params): Params {
    switch (this.mode) {
      case "basicAuth":
        return this.applyBasicAuth(params);
      case "requestBody":
        return this.applyParamsAuth(params);
      case "tlsClientAuth":
        return this.applyClientId(params);
      case "privateKeyJwt":
        return params;
      default:
        throw new NotImplementedError();
    }
  }

  static encodeBasicAuth(user: string | null, password: string | null): string {
    return `Basic ${Base64.strictEncode64(`${user ?? ""}:${password ?? ""}`)}`;
  }

  /** @internal */
  private applyParamsAuth(params: Params): Params {
    const result: Params = {};
    if (this.id != null) result["client_id"] = this.id;
    if (this.secret != null) result["client_secret"] = this.secret;
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- params may be a Hash or Mash (Map), which merge dispatches
    return merge(result, params);
  }

  /** @internal */
  private applyClientId(params: Params): Params {
    const result: Params = {};
    if (this.id != null) result["client_id"] = this.id;
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- params may be a Hash or Mash (Map), which merge dispatches
    return merge(result, params);
  }

  /** @internal */
  private applyBasicAuth(params: Params): Params {
    let headers = fetch<unknown>(params, "headers", {});
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- either side may be a Hash or Mash (Map), which merge dispatches
    headers = merge(this.basicAuthHeader(), headers as Params);
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- params may be a Hash or Mash (Map), which merge dispatches
    return merge(params, { headers });
  }

  /** @internal */
  private basicAuthHeader(): Record<string, string> {
    return {
      Authorization: (this.constructor as typeof Authenticator).encodeBasicAuth(
        this.id,
        this.secret,
      ),
    };
  }
}

include(Authenticator, FilteredAttributes);
Authenticator.filteredAttributes("secret");

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Authenticator, null, "OAuth2::Authenticator"]]);
