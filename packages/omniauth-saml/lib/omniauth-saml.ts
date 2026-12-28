import { OmniAuth } from "@blazetrails/omniauth";
import { classModule } from "@blazetrails/ruby-compat/include";
import { VERSION } from "./omniauth-saml/version.js";

class SAMLModule {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  static readonly VERSION: string = VERSION;
}

OmniAuth.SAML = SAMLModule;

declare module "@blazetrails/omniauth" {
  namespace OmniAuth {
    let SAML: { readonly VERSION: string };
  }
}

export { SAML } from "./omniauth/strategies/saml.js";
export { ValidationError } from "./omniauth/strategies/saml/validation-error.js";
export { Settings } from "./ruby-saml/settings.js";
