import { classModule, constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { env } from "@blazetrails/ruby-compat/process-adapter";
import { casecmp } from "@blazetrails/ruby-compat/string/case-mapping";
import { AccessToken } from "./access-token.js";
import { AUTH_SANITIZER } from "./auth-sanitizer.js";
import { Authenticator } from "./authenticator.js";
import { Client, ConnectionError, TimeoutError } from "./client.js";
import { Error } from "./error.js";
import { FilteredAttributes } from "./filtered-attributes.js";
import { Response } from "./response.js";
import { SanitizedLogFormatter } from "./sanitized-log-formatter.js";
import { SymbolKeyed } from "./snaky-hash/symbol-keyed.js";
import { Assertion } from "./strategy/assertion.js";
import { AuthCode } from "./strategy/auth-code.js";
import { Base } from "./strategy/base.js";
import { ClientCredentials } from "./strategy/client-credentials.js";
import { Implicit } from "./strategy/implicit.js";
import { Password } from "./strategy/password.js";
import { VERSION, Version } from "./version.js";

export type {
  AccessTokenClass,
  AccessTokenOptions,
  ClientOptions,
  ExtractAccessToken,
  RequestOptions,
} from "./client.js";
export {
  Connection,
  ConnectionFailed,
  FlatParamsEncoder,
  NestedParamsEncoder,
  type Adapter,
  type AdapterRequest,
  type AdapterResponse,
  type ConnectionOptions,
} from "./connection.js";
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
  static readonly ConnectionError: typeof ConnectionError = ConnectionError;
  /** @noRailsEquivalent PERMANENT */
  static readonly TimeoutError: typeof TimeoutError = TimeoutError;
  static readonly SanitizedLogFormatter: typeof SanitizedLogFormatter = SanitizedLogFormatter;
  static readonly Authenticator: typeof Authenticator = Authenticator;
  static readonly Client: typeof Client = Client;
  /** @noRailsEquivalent PERMANENT */
  static readonly Strategy: {
    readonly Base: typeof Base;
    readonly AuthCode: typeof AuthCode;
    readonly Implicit: typeof Implicit;
    readonly Password: typeof Password;
    readonly ClientCredentials: typeof ClientCredentials;
    readonly Assertion: typeof Assertion;
  } = { Base, AuthCode, Implicit, Password, ClientCredentials, Assertion };
  static readonly AccessToken: typeof AccessToken = AccessToken;
  static readonly Response: typeof Response = Response;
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

constSet(TopLevel, "OAuth2", OAuth2);

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    OAuth2?: typeof OAuth2;
  }
}
