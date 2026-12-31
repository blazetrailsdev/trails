import { membersOf } from "./macro-members.js";

/** @noRailsEquivalent PERMANENT */
export const CLASS_METHODS = {
  lockable: [
    "sendUnlockInstructions",
    "unlockAccessByToken",
    "maximumAttempts",
    "lockStrategy",
    "unlockStrategy",
    "unlockIn",
    "unlockKeys",
    "lastAttemptWarning",
    "isUnlockStrategyEnabled",
    "isLockStrategyEnabled",
  ],
  omniauthable: ["omniauthProviders"],
  authenticatable: [
    "serializeIntoSession",
    "serializeFromSession",
    "isParamsAuthenticatable",
    "isHttpAuthenticatable",
    "findForAuthentication",
    "findFirstByAuthConditions",
    "findOrInitializeWithErrorBy",
    "findOrInitializeWithErrors",
    "deviseModules",
    "authenticationKeys",
    "requestKeys",
    "stripWhitespaceKeys",
    "caseInsensitiveKeys",
    "httpAuthenticatable",
    "paramsAuthenticatable",
    "skipSessionStorage",
    "httpAuthenticationKey",
    "deviseParameterFilter",
  ],
  databaseAuthenticatable: [
    "findForDatabaseAuthentication",
    "pepper",
    "stretches",
    "sendEmailChangedNotification",
    "sendPasswordChangeNotification",
  ],
  validatable: ["emailRegexp", "passwordLength"],
  confirmable: [
    "sendConfirmationInstructions",
    "confirmByToken",
    "findByUnconfirmedEmailWithErrors",
    "allowUnconfirmedAccessFor",
    "confirmationKeys",
    "reconfirmable",
    "confirmWithin",
  ],
  recoverable: [
    "withResetPasswordToken",
    "sendResetPasswordInstructions",
    "resetPasswordByToken",
    "resetPasswordKeys",
    "resetPasswordWithin",
    "signInAfterResetPassword",
  ],
  registerable: ["signInAfterChangePassword", "newWithSession"],
  rememberable: [
    "serializeIntoCookie",
    "serializeFromCookie",
    "rememberFor",
    "extendRememberPeriod",
    "rememberableOptions",
    "expireAllRememberMeOnSignOut",
    "rememberToken",
  ],
  timeoutable: ["timeoutIn"],
  trackable: [],
} as const;

/** @noRailsEquivalent PERMANENT */
export function devise(modules: readonly unknown[]) {
  return membersOf(["authenticatable", ...modules], CLASS_METHODS);
}
