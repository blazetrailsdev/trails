import { classModule } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { env } from "@blazetrails/ruby-compat/process-adapter";
import { casecmp } from "@blazetrails/ruby-compat/string/case-mapping";
import { AUTH_SANITIZER } from "./auth-sanitizer.js";
import { Error } from "./error.js";
import { FilteredAttributes } from "./filtered-attributes.js";
import { SymbolKeyed } from "./snaky-hash/symbol-keyed.js";
import { VERSION, Version } from "./version.js";

export { SnakyHash } from "./snaky-hash/snaky-hash.js";

const DEFAULT_CONFIG: SymbolKeyed = new (SymbolKeyed.quiet(
  "silenceExtraTokensWarning",
  "silenceNoTokensWarning",
  "filteredLabel",
  "filteredDebugKeys",
))({
  silenceExtraTokensWarning: true,
  silenceNoTokensWarning: true,
  filteredLabel: "[FILTERED]",
  filteredDebugKeys: [
    "access_token",
    "refresh_token",
    "id_token",
    "client_secret",
    "assertion",
    "code_verifier",
    "token",
    "password",
    "client_assertion",
    "device_code",
    "subject_token",
    "actor_token",
    "accessToken",
    "refreshToken",
    "idToken",
  ],
});

export class OAuth2 {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  /** @noRailsEquivalent PERMANENT */
  static readonly AUTH_SANITIZER: typeof AUTH_SANITIZER = AUTH_SANITIZER;
  /** @noRailsEquivalent PERMANENT */
  static readonly FilteredAttributes: typeof FilteredAttributes = FilteredAttributes;
  static readonly Error: typeof Error = Error;
  /** @noRailsEquivalent PERMANENT */
  static readonly Version: typeof Version = Version;
  /** @noRailsEquivalent PERMANENT */
  static readonly VERSION: string = VERSION;

  static readonly OAUTH_DEBUG: boolean = casecmp(env.OAUTH_DEBUG ?? "false", "true") === 0;
  static readonly DEFAULT_CONFIG: SymbolKeyed = DEFAULT_CONFIG;
  static readonly CONFIG: SymbolKeyed = DEFAULT_CONFIG.dup();

  static config(): SymbolKeyed {
    return this.CONFIG;
  }

  static configure<T>(block: (config: SymbolKeyed) => T): T {
    return block(this.config());
  }
}

OAuth2.AUTH_SANITIZER.filteredLabelProvider = () => OAuth2.config().get("filteredLabel");

TopLevel.OAuth2 = OAuth2;

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    OAuth2?: typeof OAuth2;
  }
}
