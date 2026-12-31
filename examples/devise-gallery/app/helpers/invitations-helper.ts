import type { Invitation } from "@blazetrails/devise-invitable/invitation.js";
import { Teammate } from "../models/teammate.ts";

export const InvitationsHelper = {
  invitationStatus(invitation: Invitation): "accepted" | "pending" | "expired" {
    if (!invitation.isPending()) return "accepted";
    return invitation.isInvitationPeriodValid(Teammate.inviteFor) ? "pending" : "expired";
  },

  /** How long an invitation link works. With `inviteFor` at zero it never expires, as with `null`. */
  inviteForInWords(this: { inWords(setting: typeof Teammate.inviteFor): string }): string {
    const { inviteFor } = Teammate;
    const seconds = typeof inviteFor === "number" ? inviteFor : inviteFor?.toI();
    return this.inWords(seconds === 0 ? null : inviteFor);
  },

  async inviteeEmail(invitation: Invitation): Promise<string> {
    return ((await invitation.invitable) as unknown as Teammate).email;
  },
};
