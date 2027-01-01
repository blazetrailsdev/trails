import { camelize } from "@blazetrails/activesupport";
import { classModule, constSet } from "@blazetrails/ruby-compat/include";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";
import { rbFSend } from "@blazetrails/ruby-compat/object";
import { Devise } from "../namespaces.js";

type RouteName =
  | "passkeys"
  | "passkey"
  | "newPasskey"
  | "passkeyAuthenticationOptions"
  | "passkeyRegistrationOptions"
  | "twoFactorAuthentication"
  | "newTwoFactorAuthentication"
  | "secondFactorWebauthnCredentials"
  | "secondFactorWebauthnCredential"
  | "newSecondFactorWebauthnCredential"
  | "securityKeyAuthenticationOptions"
  | "securityKeyRegistrationOptions";

/** @noRailsEquivalent PERMANENT */
export type UrlHelperMethods = Record<
  `${RouteName}${"Path" | "Url"}`,
  (resourceOrScope: unknown, ...args: unknown[]) => string
>;

declare module "@blazetrails/actionpack" {
  namespace ActionController {
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type
    interface Base extends UrlHelperMethods {}
  }
}

declare module "@blazetrails/actionview" {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface Base extends UrlHelperMethods {}
}

export class UrlHelpers {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  /** @inventedArm camelize — PERMANENT */
  static {
    for (const [route, actions] of Object.entries({
      passkeys: [null],
      passkey: [null, "new"],
      passkey_authentication_options: [null],
      passkey_registration_options: [null],
      two_factor_authentication: [null, "new"],
      second_factor_webauthn_credentials: [null],
      second_factor_webauthn_credential: [null, "new"],
      security_key_authentication_options: [null],
      security_key_registration_options: [null],
    })) {
      for (const pathOrUrl of ["path", "url"]) {
        for (const _action of actions) {
          const action = _action != null ? `${_action}_` : "";
          const method = camelize(`${action}${route}_${pathOrUrl}`, "lower");

          rbModDefineMethod(
            this,
            method,
            function (
              this: { _deviseRouteContext(): unknown },
              resourceOrScope: unknown,
              ...args: unknown[]
            ) {
              const scope = Devise.Mapping!.findScopeBang(resourceOrScope);
              const routerName = Devise.mappings[scope].routerName;
              const context =
                routerName != null ? rbFSend(this, routerName) : this._deviseRouteContext();
              return rbFSend(
                context,
                camelize(`${action}${scope}_${route}_${pathOrUrl}`, "lower"),
                ...args,
              );
            },
          );
        }
      }
    }
  }
}

constSet(Devise.Webauthn, "UrlHelpers", UrlHelpers);
