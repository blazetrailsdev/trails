import { OmniAuth } from "@blazetrails/omniauth";
import { classModule } from "@blazetrails/ruby-compat/include";
import { VERSION } from "./trails-csrf-protection/version.js";
import { Trailtie } from "./trails-csrf-protection/trailtie.js";
import { TokenVerifier } from "./trails-csrf-protection/token-verifier.js";

class TrailsCsrfProtection {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  static readonly VERSION = VERSION;

  static get Trailtie(): typeof Trailtie {
    return Trailtie;
  }

  static get TokenVerifier(): typeof TokenVerifier {
    return TokenVerifier;
  }
}

OmniAuth.TrailsCsrfProtection = TrailsCsrfProtection;

declare module "@blazetrails/omniauth" {
  namespace OmniAuth {
    let TrailsCsrfProtection: {
      readonly VERSION: string;
      readonly Trailtie: typeof import("./trails-csrf-protection/trailtie.js").Trailtie;
      readonly TokenVerifier: typeof import("./trails-csrf-protection/token-verifier.js").TokenVerifier;
    };
  }
}

export { OmniAuth, TokenVerifier, Trailtie, VERSION };
