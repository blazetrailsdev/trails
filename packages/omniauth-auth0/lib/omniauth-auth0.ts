import { OmniAuth } from "@blazetrails/omniauth";
import { classModule } from "@blazetrails/ruby-compat/include";
import { VERSION } from "./omniauth-auth0/version.js";
import { TokenValidationError } from "./omniauth/auth0/errors.js";
import { JWTToken } from "./omniauth/auth0/jwt-token.js";
import { JWTValidator } from "./omniauth/auth0/jwt-validator.js";
import { Telemetry } from "./omniauth/auth0/telemetry.js";

class Auth0Module {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  static readonly VERSION: string = VERSION;
  static readonly TokenValidationError: typeof TokenValidationError = TokenValidationError;
  static readonly JWTToken: typeof JWTToken = JWTToken;
  static readonly JWTValidator: typeof JWTValidator = JWTValidator;
  static readonly Telemetry: typeof Telemetry = Telemetry;
}

OmniAuth.Auth0 = Auth0Module;

declare module "@blazetrails/omniauth" {
  namespace OmniAuth {
    let Auth0: {
      readonly VERSION: string;
      readonly TokenValidationError: typeof import("./omniauth/auth0/errors.js").TokenValidationError;
      readonly JWTToken: typeof import("./omniauth/auth0/jwt-token.js").JWTToken;
      readonly JWTValidator: typeof import("./omniauth/auth0/jwt-validator.js").JWTValidator;
      readonly Telemetry: typeof import("./omniauth/auth0/telemetry.js").Telemetry;
    };
  }
}

export { Auth0 } from "./omniauth/strategies/auth0.js";
export { JWTToken, JWTValidator, Telemetry, TokenValidationError };
