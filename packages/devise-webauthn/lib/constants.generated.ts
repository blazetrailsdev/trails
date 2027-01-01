import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./models/passkey-authenticatable.js";
import * as m1 from "./models/webauthn-credential-authenticatable.js";
import * as m2 from "./models/webauthn-two-factor-authenticatable.js";
import * as m3 from "./strategies/passkey-authenticatable.js";
import * as m4 from "./strategies/webauthn-two-factor-authenticatable.js";
import * as m5 from "./webauthn.js";
import * as m6 from "./webauthn/challenge-store-access.js";
import * as m7 from "./webauthn/challenge-stores/cache.js";
import * as m8 from "./webauthn/challenge-stores/session.js";
import * as m9 from "./webauthn/credential-properties.js";
import * as m10 from "./webauthn/engine.js";
import * as m11 from "./webauthn/helpers/credentials-helper.js";
import * as m12 from "./webauthn/pending-two-factor-sign-in.js";
import * as m13 from "./webauthn/public-key-credential-param.js";
import * as m14 from "./webauthn/two-factor-token.js";
import * as m15 from "./webauthn/url-helpers.js";

defineConstants([
  [() => m0, "PasskeyAuthenticatable", "Devise::Models::PasskeyAuthenticatable"],
  [
    () => m1,
    "WebauthnCredentialAuthenticatable",
    "Devise::Models::WebauthnCredentialAuthenticatable",
  ],
  [
    () => m2,
    "WebauthnTwoFactorAuthenticatable",
    "Devise::Models::WebauthnTwoFactorAuthenticatable",
  ],
  [() => m3, "PasskeyAuthenticatable", "Devise::Strategies::PasskeyAuthenticatable"],
  [
    () => m4,
    "WebauthnTwoFactorAuthenticatable",
    "Devise::Strategies::WebauthnTwoFactorAuthenticatable",
  ],
  [() => m5, "Webauthn", "Devise::Webauthn"],
  [() => m6, "ChallengeStoreAccess", "Devise::Webauthn::ChallengeStoreAccess"],
  [() => m7, "Cache", "Devise::Webauthn::ChallengeStores::Cache"],
  [() => m8, "Session", "Devise::Webauthn::ChallengeStores::Session"],
  [() => m9, "CredentialProperties", "Devise::Webauthn::CredentialProperties"],
  [() => m11, "CredentialsHelper", "Devise::Webauthn::CredentialsHelper"],
  [() => m10, "Engine", "Devise::Webauthn::Engine"],
  [() => m12, "PendingTwoFactorSignIn", "Devise::Webauthn::PendingTwoFactorSignIn"],
  [() => m13, "PublicKeyCredentialParam", "Devise::Webauthn::PublicKeyCredentialParam"],
  [() => m14, "TwoFactorToken", "Devise::Webauthn::TwoFactorToken"],
  [() => m15, "UrlHelpers", "Devise::Webauthn::UrlHelpers"],
]);
