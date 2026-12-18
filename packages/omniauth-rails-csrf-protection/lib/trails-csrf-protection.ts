import { OmniAuth } from "@blazetrails/omniauth";
import { classModule } from "@blazetrails/ruby-compat/include";
import { TokenVerifier } from "./trails-csrf-protection/token-verifier.js";
import { VERSION } from "./trails-csrf-protection/version.js";

class TrailsCsrfProtection {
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
    let TrailsCsrfProtection: {
      readonly VERSION: string;
      readonly TokenVerifier: typeof import("./trails-csrf-protection/token-verifier.js").TokenVerifier;
    };
  }
}

export { OmniAuth, TokenVerifier, VERSION };
