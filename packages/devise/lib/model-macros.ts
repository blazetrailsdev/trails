/** @noRailsEquivalent PERMANENT */
export function membersOf(
  modules: readonly unknown[],
  classMethods: Readonly<Record<string, readonly string[]>>,
  imports: readonly string[] = [],
) {
  const included = Object.keys(classMethods)
    .filter((module) => modules.includes(module))
    .map((module) => ({
      name: `Devise.Models.${module[0].toUpperCase()}${module.slice(1)}`,
      methods: classMethods[module],
    }));
  return {
    interfaces: included.map(({ name }) => ({ from: "@blazetrails/devise", name })),
    members: included.flatMap(({ name, methods }) =>
      methods.map((method) => ({
        name: method,
        type: `import("@blazetrails/devise").${name}.ClassMethods["${method}"]`,
        static: true,
      })),
    ),
    imports: included.length > 0 ? imports : [],
  };
}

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
