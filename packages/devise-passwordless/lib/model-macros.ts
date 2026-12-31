import { membersOf } from "@blazetrails/devise/macro-members.js";

/** @noRailsEquivalent PERMANENT */
export const CLASS_METHODS = {
  magicLinkAuthenticatable: [
    "decodePasswordlessToken",
    "findForMagicLinkAuthentication",
    "passwordlessTokenizer",
    "passwordlessLoginWithin",
    "passwordlessExpireOldTokensOnSignIn",
    "passwordlessTokenizerClass",
  ],
} as const;

const DEFINE_PASSWORD = [
  "databaseAuthenticatable",
  "twoFactorAuthenticatable",
  "passwordArchivable",
];

/** @noRailsEquivalent PERMANENT */
export function devise(modules: readonly unknown[]) {
  const members = membersOf(modules, CLASS_METHODS, ["@blazetrails/devise-passwordless"]);
  if (!DEFINE_PASSWORD.some((module) => modules.includes(module))) return members;
  return {
    ...members,
    interfaces: members.interfaces.map(({ from, name }) => ({
      from,
      name: `${name}.InstanceMethods`,
    })),
  };
}
