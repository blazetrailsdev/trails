import { Duration, seconds } from "@blazetrails/activesupport";
import { ApplicationController } from "../application-controller.ts";
import { Teammate } from "../../models/teammate.ts";

/** "Age this invitation": dates one that this teammate sent as long ago as its link lasts. */
export class AgedInvitationsController extends ApplicationController {
  static {
    this.beforeAction(":authenticateTeammateBang");
  }

  async create(): Promise<void> {
    const teammate = (await this.currentTeammate())!;
    const invitation = await teammate.sentInvitations.pending().find(this.params.get("id"));
    const invitee = (await invitation.invitable) as unknown as Teammate;
    const { inviteFor } = Teammate;
    if (!Number(inviteFor)) {
      await this.redirectTo(this.teammateRootPath(), { notice: "Invitations here never expire." });
      return;
    }
    const sentAt = (inviteFor instanceof Duration ? inviteFor : seconds(inviteFor!)).ago();
    await invitation.updateBang({ invitation_created_at: sentAt, invitation_sent_at: sentAt });
    await this.redirectTo(this.teammateRootPath(), {
      notice: `The invitation to ${invitee.email} has expired. Its link is now refused.`,
      flash: { lang: "en" },
    });
  }
}
