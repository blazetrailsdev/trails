import "./constants.generated.js";
import "@blazetrails/devise";
import "@blazetrails/webauthn";
import { mattrAccessor } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { constSet } from "@blazetrails/ruby-compat/include";
import { LOAD_PATH } from "@blazetrails/ruby-compat/load";
import { Devise, Webauthn } from "./namespaces.js";
import { VERSION } from "./webauthn/version.js";
import "./webauthn/challenge-stores/session.js";
import "./webauthn/challenge-stores/cache.js";
import "./webauthn/challenge-store-access.js";
import "./webauthn/two-factor-token.js";
import "./webauthn/pending-two-factor-sign-in.js";
import "./webauthn/public-key-credential-param.js";
import "./webauthn/credential-properties.js";
import "./webauthn/engine.js";
import "./webauthn/helpers/credentials-helper.js";
import "./webauthn/routes.js";
import "./webauthn/url-helpers.js";
import "./strategies/database-authenticatable.js";
import "./models/passkey-authenticatable.js";
import "./models/webauthn-two-factor-authenticatable.js";

const LIB = File.expandPath(decodeURIComponent(new URL(".", import.meta.url).pathname));
if (!LOAD_PATH.includes(LIB)) LOAD_PATH.push(LIB);

export { Devise, VERSION, Webauthn };
export type {
  ChallengePurpose,
  ChallengeStore,
  ChallengeStoreClass,
  WebauthnNamespace,
} from "./namespaces.js";
export { Engine } from "./webauthn/engine.js";
export { PasskeyAuthenticatable } from "./models/passkey-authenticatable.js";
export type {
  WebauthnCredentialRecord,
  WebauthnCredentials,
} from "./models/webauthn-credential-authenticatable.js";
export { WebauthnCredentialAuthenticatable } from "./models/webauthn-credential-authenticatable.js";
export { WebauthnTwoFactorAuthenticatable } from "./models/webauthn-two-factor-authenticatable.js";
export type { PasskeysController } from "./app/controllers/devise/passkeys-controller.js";
export type { PasskeyAuthenticationOptionsController } from "./app/controllers/devise/passkey-authentication-options-controller.js";
export type { PasskeyRegistrationOptionsController } from "./app/controllers/devise/passkey-registration-options-controller.js";
export type { SecondFactorWebauthnCredentialsController } from "./app/controllers/devise/second-factor-webauthn-credentials-controller.js";
export type { SecurityKeyAuthenticationOptionsController } from "./app/controllers/devise/security-key-authentication-options-controller.js";
export type { SecurityKeyRegistrationOptionsController } from "./app/controllers/devise/security-key-registration-options-controller.js";
export type { TwoFactorAuthenticationsController } from "./app/controllers/devise/two-factor-authentications-controller.js";

constSet(Devise.Webauthn, "VERSION", VERSION);

mattrAccessor.call(Webauthn, "challengeStore", { default: "session" });

Devise.Webauthn.Test.autoload("AuthenticatorHelpers", "devise/webauthn/test/authenticator_helpers");
Devise.Webauthn.Test.loadPath["devise/webauthn/test/authenticator_helpers"] = () =>
  import("@blazetrails/devise-webauthn/webauthn/test/authenticator-helpers");
