import type { Base, Relation } from "@blazetrails/activerecord";
import { Concern, extend } from "@blazetrails/activesupport";
import { classModule, constSet, include } from "@blazetrails/ruby-compat/include";
import { Devise } from "../namespaces.js";
import "../strategies/passkey-authenticatable.js";
import {
  WebauthnCredentialAuthenticatable,
  type WebauthnCredentials,
} from "./webauthn-credential-authenticatable.js";

export class PasskeyAuthenticatable {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;
}

extend(PasskeyAuthenticatable, Concern);
include(PasskeyAuthenticatable, WebauthnCredentialAuthenticatable);
Concern.included.call(PasskeyAuthenticatable, null, function (this: typeof Base) {
  this.hasMany(
    "passkeys",
    function () {
      return (this as typeof this & { passkey(): Relation<Base> }).passkey();
    },
    { className: "WebauthnCredential" },
  );
});

constSet(Devise.Models!, "PasskeyAuthenticatable", PasskeyAuthenticatable);

declare module "@blazetrails/devise/devise.js" {
  namespace Devise {
    namespace Models {
      interface PasskeyAuthenticatable extends WebauthnCredentialAuthenticatable {
        get passkeys(): WebauthnCredentials;
      }
    }
  }
}
