import { OmniAuth } from "@blazetrails/omniauth";
import { classModule } from "@blazetrails/ruby-compat/include";
import {
  Error as OpenIDConnectError,
  MissingCodeError,
  MissingIdTokenError,
} from "./openid-connect/errors.js";
import { VERSION } from "./openid-connect/version.js";
import "./strategies/openid-connect.js";

class OpenIDConnectModule {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  static readonly VERSION: string = VERSION;
  static readonly Error: typeof OpenIDConnectError = OpenIDConnectError;
  static readonly MissingCodeError: typeof MissingCodeError = MissingCodeError;
  static readonly MissingIdTokenError: typeof MissingIdTokenError = MissingIdTokenError;
}

OmniAuth.OpenIDConnect = OpenIDConnectModule;

declare module "@blazetrails/omniauth" {
  namespace OmniAuth {
    let OpenIDConnect: {
      readonly VERSION: string;
      readonly Error: typeof import("./openid-connect/errors.js").Error;
      readonly MissingCodeError: typeof import("./openid-connect/errors.js").MissingCodeError;
      readonly MissingIdTokenError: typeof import("./openid-connect/errors.js").MissingIdTokenError;
    };
  }
}
