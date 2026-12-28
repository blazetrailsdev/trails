import type { Deprecation, Duration } from "@blazetrails/activesupport";
import { Devise } from "@blazetrails/devise/namespaces.js";
import { constSet } from "@blazetrails/ruby-compat/include";

/** @noRailsEquivalent PERMANENT */
export interface PasswordlessNamespace {
  name: string;
  VERSION: string;
  FILTER_PARAMS_WARNING: string;
  InvalidOrExpiredTokenError: typeof import("./passwordless.js").InvalidOrExpiredTokenError;
  InvalidTokenError: typeof import("./passwordless.js").InvalidTokenError;
  ExpiredTokenError: typeof import("./passwordless.js").ExpiredTokenError;
  deprecator(): Deprecation;
  secretKey(): string | null;
  checkFilterParameters(params: unknown[]): void;
  Engine?: typeof import("./passwordless/trails.js").Engine;
  LoginToken?: typeof import("./passwordless/login-token.js").LoginToken;
  MessageEncryptorTokenizer?: typeof import("./passwordless/tokenizers/message-encryptor-tokenizer.js").MessageEncryptorTokenizer;
  SignedGlobalIDTokenizer?: typeof import("./passwordless/tokenizers/signed-global-id-tokenizer.js").SignedGlobalIDTokenizer;
  SessionsController?: typeof import("./app/controllers/devise/passwordless/sessions-controller.js").SessionsController;
  Mailer?: typeof import("./app/mailers/devise/passwordless/mailer.js").Mailer;
}

declare module "@blazetrails/devise/namespaces.js" {
  interface DeviseNamespace {
    Passwordless: PasswordlessNamespace;
    MagicLinksController?: typeof import("./app/controllers/devise/magic-links-controller.js").MagicLinksController;
    passwordlessTokenizer: unknown;
    passwordlessLoginWithin: Duration;
    passwordlessSecretKey: string | null;
    passwordlessExpireOldTokensOnSignIn: boolean;
  }
}

declare module "@blazetrails/devise/mailers/helpers.js" {
  interface MailerAssigns {
    rememberMe: unknown;
  }
}

declare module "@blazetrails/actionview" {
  interface Base {
    magicLinkPath(resourceOrScope: unknown, ...args: unknown[]): string;
    magicLinkUrl(resourceOrScope: unknown, ...args: unknown[]): string;
  }
}

Devise.Passwordless = constSet(Devise, "Passwordless", {
  name: "Devise::Passwordless",
}) as PasswordlessNamespace;

export { Devise };
