import { membersOf } from "@blazetrails/devise/model-macros.js";

/** @noRailsEquivalent PERMANENT */
export const CLASS_METHODS = {
  expirable: [
    "markExpired",
    "expiredFor",
    "deleteAllExpiredFor",
    "deleteAllExpired",
    "expireAfter",
    "deleteExpiredAfter",
  ],
  paranoidVerification: [],
  passwordArchivable: ["passwordArchivingCount", "denyOldPasswords"],
  passwordExpirable: [
    "withPasswordChangeRequested",
    "withoutPasswordChangeRequested",
    "withExpiredPassword",
    "withoutExpiredPassword",
    "expirePasswordAfter",
  ],
  secureValidatable: [
    "passwordLength",
    "allowPasswordsEqualToEmail",
    "emailValidation",
    "passwordComplexity",
    "passwordComplexityValidator",
    "isUniquenessValidationOfLogin",
    "loginAttribute",
    "isDeviseValidationEnabled",
  ],
  securityQuestionable: [],
  sessionLimitable: [],
} as const;

/** @noRailsEquivalent PERMANENT */
export function devise(modules: readonly unknown[]) {
  return membersOf(modules, CLASS_METHODS, ["@blazetrails/devise-security"]);
}
