import { membersOf } from "@blazetrails/devise/macro-members.js";
import { CLASS_METHODS as DEVISE_CLASS_METHODS } from "@blazetrails/devise/model-macros.js";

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
  const registered = membersOf(modules, CLASS_METHODS, ["@blazetrails/devise-two-factor"]);
  if (!modules.includes("twoFactorAuthenticatable")) return registered;
  const included = membersOf(["databaseAuthenticatable"], DEVISE_CLASS_METHODS);
  return { ...registered, members: [...registered.members, ...included.members] };
}
