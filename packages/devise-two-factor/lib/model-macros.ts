import { membersOf } from "@blazetrails/devise/model-macros.js";

/** @noRailsEquivalent PERMANENT */
export const CLASS_METHODS = {
  twoFactorAuthenticatable: [
    "generateOtpSecret",
    "otpSecretLength",
    "otpAllowedDrift",
    "otpEncryptedAttributeOptions",
    "otpSecretEncryptionKey",
    "splattableEncryptedAttrOptions",
  ],
  twoFactorBackupable: ["pepper", "otpBackupCodeLength", "otpNumberOfBackupCodes"],
} as const;

/** @noRailsEquivalent PERMANENT */
export function devise(modules: readonly unknown[]) {
  return membersOf(modules, CLASS_METHODS, ["@blazetrails/devise-two-factor"]);
}
