import { membersOf } from "@blazetrails/devise/macro-members.js";

/** @noRailsEquivalent PERMANENT */
export const CLASS_METHODS = {
  passkeyAuthenticatable: [],
  webauthnTwoFactorAuthenticatable: [],
} as const;

/** @noRailsEquivalent PERMANENT */
export function devise(modules: readonly unknown[]) {
  return membersOf(modules, CLASS_METHODS, ["@blazetrails/devise-webauthn"]);
}
