import type { Invitation } from "@blazetrails/devise-invitable/invitation.js";
import { Teammate } from "../models/teammate.ts";

export const InvitationsHelper = {
  invitationStatus(invitation: Invitation): "accepted" | "pending" | "expired" {
    if (!invitation.isPending()) return "accepted";
    return invitation.isInvitationPeriodValid(Teammate.inviteFor) ? "pending" : "expired";
  },

  async inviteeEmail(invitation: Invitation): Promise<string> {
    return ((await invitation.invitable) as unknown as Teammate).email;
  },
};
