import type { Base, Relation } from "@blazetrails/activerecord";
import { Concern, extend } from "@blazetrails/activesupport";
import { classModule, constSet, include } from "@blazetrails/ruby-compat/include";
import { Devise } from "../namespaces.js";
import "../strategies/webauthn-two-factor-authenticatable.js";
import {
  WebauthnCredentialAuthenticatable,
  type WebauthnCredentials,
} from "./webauthn-credential-authenticatable.js";

export class WebauthnTwoFactorAuthenticatable {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  async isSecondFactorEnabled(this: {
    webauthnCredentials: WebauthnCredentials;
  }): Promise<boolean> {
    return await this.webauthnCredentials.isAny();
  }
}

extend(WebauthnTwoFactorAuthenticatable, Concern);
include(WebauthnTwoFactorAuthenticatable, WebauthnCredentialAuthenticatable);
Concern.included.call(WebauthnTwoFactorAuthenticatable, null, function (this: typeof Base) {
  this.hasMany(
    "secondFactorWebauthnCredentials",
    function () {
      return (this as typeof this & { secondFactor(): Relation<Base> }).secondFactor();
    },
    { className: "WebauthnCredential" },
  );
});

constSet(Devise.Models!, "WebauthnTwoFactorAuthenticatable", WebauthnTwoFactorAuthenticatable);

declare module "@blazetrails/devise/devise.js" {
  namespace Devise {
    namespace Models {
      interface WebauthnTwoFactorAuthenticatable extends WebauthnCredentialAuthenticatable {
        get secondFactorWebauthnCredentials(): WebauthnCredentials;
        isSecondFactorEnabled(): Promise<boolean>;
      }
    }
  }
}
