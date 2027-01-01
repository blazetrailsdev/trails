import { camelize } from "@blazetrails/activesupport";
import { classModule } from "@blazetrails/ruby-compat/include";
import { rbFSend } from "@blazetrails/ruby-compat/object";
import { Devise } from "../namespaces.js";

type RouteContextHost = { _deviseRouteContext(): unknown };

export class UrlHelpers {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  omniauthAuthorizePath(resourceOrScope: unknown, provider: string, ...args: unknown[]): string {
    const scope = Devise.Mapping!.findScopeBang(resourceOrScope);
    return rbFSend(
      (this as unknown as RouteContextHost)._deviseRouteContext(),
      camelize(`${scope}_${provider}_omniauth_authorize_path`, "lower"),
      ...args,
    ) as string;
  }

  omniauthAuthorizeUrl(resourceOrScope: unknown, provider: string, ...args: unknown[]): string {
    const scope = Devise.Mapping!.findScopeBang(resourceOrScope);
    return rbFSend(
      (this as unknown as RouteContextHost)._deviseRouteContext(),
      camelize(`${scope}_${provider}_omniauth_authorize_url`, "lower"),
      ...args,
    ) as string;
  }

  omniauthCallbackPath(resourceOrScope: unknown, provider: string, ...args: unknown[]): string {
    const scope = Devise.Mapping!.findScopeBang(resourceOrScope);
    return rbFSend(
      (this as unknown as RouteContextHost)._deviseRouteContext(),
      camelize(`${scope}_${provider}_omniauth_callback_path`, "lower"),
      ...args,
    ) as string;
  }

  omniauthCallbackUrl(resourceOrScope: unknown, provider: string, ...args: unknown[]): string {
    const scope = Devise.Mapping!.findScopeBang(resourceOrScope);
    return rbFSend(
      (this as unknown as RouteContextHost)._deviseRouteContext(),
      camelize(`${scope}_${provider}_omniauth_callback_url`, "lower"),
      ...args,
    ) as string;
  }
}

Devise.OmniAuth!.UrlHelpers = UrlHelpers;

type OmniauthUrlHelpers = Pick<UrlHelpers, keyof UrlHelpers>;

declare module "@blazetrails/actionview" {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface Base extends OmniauthUrlHelpers {}
}
