import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./models/magic-link-authenticatable.js";
import * as m1 from "./passwordless.js";
import * as m2 from "./passwordless/login-token.js";
import * as m3 from "./passwordless/tokenizers/message-encryptor-tokenizer.js";
import * as m4 from "./passwordless/tokenizers/signed-global-id-tokenizer.js";
import * as m5 from "./passwordless/trails.js";
import * as m6 from "./strategies/magic-link-authenticatable.js";

defineConstants([
  [() => m0, "MagicLinkAuthenticatable", "Devise::Models::MagicLinkAuthenticatable"],
  [() => m0, "ClassMethods", "Devise::Models::MagicLinkAuthenticatable::ClassMethods"],
  [() => m5, "Engine", "Devise::Passwordless::Engine"],
  [() => m1, "ExpiredTokenError", "Devise::Passwordless::ExpiredTokenError"],
  [() => m1, "InvalidOrExpiredTokenError", "Devise::Passwordless::InvalidOrExpiredTokenError"],
  [() => m1, "InvalidTokenError", "Devise::Passwordless::InvalidTokenError"],
  [() => m2, "LoginToken", "Devise::Passwordless::LoginToken"],
  [() => m3, "MessageEncryptorTokenizer", "Devise::Passwordless::MessageEncryptorTokenizer"],
  [() => m4, "SignedGlobalIDTokenizer", "Devise::Passwordless::SignedGlobalIDTokenizer"],
  [() => m6, "MagicLinkAuthenticatable", "Devise::Strategies::MagicLinkAuthenticatable"],
]);
