import { Autoload, extend, type Extended } from "@blazetrails/activesupport";
import { Devise } from "@blazetrails/devise/namespaces.js";
import type { ActionDispatch } from "@blazetrails/actionpack";
import { constSet } from "@blazetrails/ruby-compat/include";

type AutoloadModule = Autoload.Autoload & Extended<typeof Autoload>;

/** @noRailsEquivalent PERMANENT */
export type ChallengePurpose =
  | "passkeyAuthentication"
  | "twoFactorAuthentication"
  | "passkeyRegistration"
  | "securityKeyRegistration";

/** @noRailsEquivalent PERMANENT */
export interface ChallengeStore {
  /** @returnsUnknown PERMANENT */
  write(purpose: ChallengePurpose, challenge: string): unknown;
  isPending(purpose: ChallengePurpose): boolean | Promise<boolean>;
  consume(purpose: ChallengePurpose): string | null | Promise<string | null>;
}

/** @noRailsEquivalent PERMANENT */
export type ChallengeStoreClass = new (
  request: InstanceType<typeof ActionDispatch.Request>,
) => ChallengeStore;

/** @noRailsEquivalent PERMANENT */
export interface WebauthnNamespace {
  name: string;
  challengeStore: string | ChallengeStoreClass;
  VERSION?: string;
  Engine?: typeof import("./webauthn/engine.js").Engine;
  ChallengeStores: object & {
    Session?: typeof import("./webauthn/challenge-stores/session.js").Session;
    Cache?: typeof import("./webauthn/challenge-stores/cache.js").Cache;
  };
  ChallengeStoreAccess?: typeof import("./webauthn/challenge-store-access.js").ChallengeStoreAccess;
  CredentialProperties?: typeof import("./webauthn/credential-properties.js").CredentialProperties;
  CredentialsHelper?: typeof import("./webauthn/helpers/credentials-helper.js").CredentialsHelper;
  PendingTwoFactorSignIn?: typeof import("./webauthn/pending-two-factor-sign-in.js").PendingTwoFactorSignIn;
  PublicKeyCredentialParam?: typeof import("./webauthn/public-key-credential-param.js").PublicKeyCredentialParam;
  TwoFactorToken?: typeof import("./webauthn/two-factor-token.js").TwoFactorToken;
  UrlHelpers?: typeof import("./webauthn/url-helpers.js").UrlHelpers;
  Test: AutoloadModule & {
    AuthenticatorHelpers?: typeof import("./webauthn/test/authenticator-helpers.js").AuthenticatorHelpers;
  };
}

declare module "@blazetrails/devise/namespaces.js" {
  interface DeviseModels {
    PasskeyAuthenticatable?: typeof import("./models/passkey-authenticatable.js").PasskeyAuthenticatable;
    WebauthnCredentialAuthenticatable?: typeof import("./models/webauthn-credential-authenticatable.js").WebauthnCredentialAuthenticatable;
    WebauthnTwoFactorAuthenticatable?: typeof import("./models/webauthn-two-factor-authenticatable.js").WebauthnTwoFactorAuthenticatable;
  }

  interface DeviseNamespace {
    Webauthn: WebauthnNamespace;
    PasskeysController?: typeof import("./app/controllers/devise/passkeys-controller.js").PasskeysController;
    PasskeyAuthenticationOptionsController?: typeof import("./app/controllers/devise/passkey-authentication-options-controller.js").PasskeyAuthenticationOptionsController;
    PasskeyRegistrationOptionsController?: typeof import("./app/controllers/devise/passkey-registration-options-controller.js").PasskeyRegistrationOptionsController;
    SecondFactorWebauthnCredentialsController?: typeof import("./app/controllers/devise/second-factor-webauthn-credentials-controller.js").SecondFactorWebauthnCredentialsController;
    SecurityKeyAuthenticationOptionsController?: typeof import("./app/controllers/devise/security-key-authentication-options-controller.js").SecurityKeyAuthenticationOptionsController;
    SecurityKeyRegistrationOptionsController?: typeof import("./app/controllers/devise/security-key-registration-options-controller.js").SecurityKeyRegistrationOptionsController;
    TwoFactorAuthenticationsController?: typeof import("./app/controllers/devise/two-factor-authentications-controller.js").TwoFactorAuthenticationsController;
  }
}

export const Webauthn = (Devise.Webauthn = constSet(Devise, "Webauthn", {
  name: "Devise::Webauthn",
}) as WebauthnNamespace);
Devise.Webauthn.ChallengeStores = constSet(Devise.Webauthn, "ChallengeStores", {
  name: "Devise::Webauthn::ChallengeStores",
});
Devise.Webauthn.Test = constSet(
  Devise.Webauthn,
  "Test",
  extend({ name: "Devise::Webauthn::Test", loadPath: {} }, Autoload),
);

export { Devise };
