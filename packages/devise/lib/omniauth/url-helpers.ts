import { camelize } from "@blazetrails/activesupport";
import { classModule } from "@blazetrails/ruby-compat/include";
import { rbFSend } from "@blazetrails/ruby-compat/object";
import { Devise } from "../namespaces.js";

export class UrlHelpers {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  omniauthAuthorizePath(resourceOrScope: unknown, provider: string, ...args: unknown[]): unknown {
    const scope = Devise.Mapping!.findScopeBang(resourceOrScope);
    return rbFSend(
      this._deviseRouteContext(),
      camelize(`${scope}_${provider}_omniauth_authorize_path`, "lower"),
      ...args,
    );
  }

  omniauthAuthorizeUrl(resourceOrScope: unknown, provider: string, ...args: unknown[]): unknown {
    const scope = Devise.Mapping!.findScopeBang(resourceOrScope);
    return rbFSend(
      this._deviseRouteContext(),
      camelize(`${scope}_${provider}_omniauth_authorize_url`, "lower"),
      ...args,
    );
  }

  omniauthCallbackPath(resourceOrScope: unknown, provider: string, ...args: unknown[]): unknown {
    const scope = Devise.Mapping!.findScopeBang(resourceOrScope);
    return rbFSend(
      this._deviseRouteContext(),
      camelize(`${scope}_${provider}_omniauth_callback_path`, "lower"),
      ...args,
    );
  }

  omniauthCallbackUrl(resourceOrScope: unknown, provider: string, ...args: unknown[]): unknown {
    const scope = Devise.Mapping!.findScopeBang(resourceOrScope);
    return rbFSend(
      this._deviseRouteContext(),
      camelize(`${scope}_${provider}_omniauth_callback_url`, "lower"),
      ...args,
    );
  }
}

export interface UrlHelpers {
  _deviseRouteContext(): unknown;
}

Devise.OmniAuth!.UrlHelpers = UrlHelpers;
