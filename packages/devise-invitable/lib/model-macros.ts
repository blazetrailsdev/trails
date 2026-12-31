import { membersOf } from "@blazetrails/devise/macro-members.js";

/** @noRailsEquivalent PERMANENT */
export const CLASS_METHODS = {
  invitable: [
    "invitedByClassName",
    "invitedByForeignKey",
    "invitedByCounterCache",
    "allowInsecureSignInAfterAccept",
    "deviseInvitableBaseClass",
    "_invite",
    "inviteBang",
    "inviteMailBang",
    "acceptInvitationBang",
    "findByInvitationToken",
    "beforeInvitationCreated",
    "aroundInvitationCreated",
    "afterInvitationCreated",
    "beforeInvitationAccepted",
    "aroundInvitationAccepted",
    "afterInvitationAccepted",
    "setInvitedByClassName",
    "setInvitedByForeignKey",
    "createdByInvite",
    "invitationNotAccepted",
    "invitationAccepted",
    "noActiveInvitation",
    "inviteFor",
    "validateOnInvite",
    "invitationLimit",
    "inviteKey",
    "resendInvitation",
    "requirePasswordOnAccepting",
    "createResourceOnInvitation",
    "storeInviteKeysUntilDelivery",
    "deliverInvitationLater",
    "supersedeOtherInvitationsOnAccept",
    "inviteKeyFields",
    "pendingInvitationsFor",
    "normalizedInviteKeys",
    "invitationAndKeyFromToken",
    "legacyInvitationAndKey",
    "ensureUniqueInviteKeyMatchBang",
    "randomPassword",
  ],
} as const;

/** @noRailsEquivalent PERMANENT */
export function devise(modules: readonly unknown[]) {
  return membersOf(modules, CLASS_METHODS, ["@blazetrails/devise-invitable"]);
}
