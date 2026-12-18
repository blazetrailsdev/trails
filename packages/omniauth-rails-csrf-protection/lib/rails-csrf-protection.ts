import { OmniAuth } from "@blazetrails/omniauth";
import { classModule } from "@blazetrails/ruby-compat/include";
import { TokenVerifier } from "./rails-csrf-protection/token-verifier.js";
import { VERSION } from "./rails-csrf-protection/version.js";

export class TrailsCsrfProtection {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  static readonly VERSION = VERSION;

  static get TokenVerifier(): typeof TokenVerifier {
    return TokenVerifier;
  }
}

OmniAuth.TrailsCsrfProtection = TrailsCsrfProtection;

declare module "@blazetrails/omniauth" {
  namespace OmniAuth {
    let TrailsCsrfProtection: typeof import("./rails-csrf-protection.js").TrailsCsrfProtection;
  }
}

export { OmniAuth, TokenVerifier, VERSION };
