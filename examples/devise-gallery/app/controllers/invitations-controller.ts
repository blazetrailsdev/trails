import { Rollback } from "@blazetrails/activerecord";
import { I18n } from "@blazetrails/activesupport";
import type { Invitation } from "@blazetrails/devise-invitable/invitation.js";
import { ApplicationController } from "./application-controller.ts";
import { Teammate } from "../models/teammate.ts";

export class InvitationsController extends ApplicationController {
  declare teammate: Teammate | null;
  declare invitations: Invitation[];

  static {
    this.layout("plugin");
    this.beforeAction(":authenticateTeammateBang", { only: ["resend"] });
  }

  async index(): Promise<void> {
    this.teammate = await this.currentTeammate();
    this.invitations =
      this.teammate == null
        ? []
        : await this.teammate.sentInvitations
            .where({ revoked_at: null })
            .includes("invitable")
            .order({ id: "desc" })
            .toArray();
  }

  /** Withdraws the invitation and sends a new one, so that only the newest link works. */
  async resend(): Promise<void> {
    const teammate = (await this.currentTeammate())!;
    if (!(await teammate.hasInvitationsLeft())) {
      await this.redirectTo(this.teammateRootPath(), {
        alert: I18n.t("devise.invitations.no_invitations_remaining") as string,
      });
      return;
    }

    const invitation = await teammate.sentInvitations.pending().find(this.params.get("id"));
    const invitee = (await invitation.invitable) as unknown as Teammate;
    let alert = "";
    await Teammate.transaction(async () => {
      await invitee.revokeInvitationBang();
      const invited = await Teammate.inviteBang({ email: invitee.email }, teammate);
      if (!invited.errors.isEmpty()) {
        alert = invited.errors.fullMessages.join(", ");
        throw new Rollback();
      }
    });
    if (alert !== "") {
      await this.redirectTo(this.teammateRootPath(), { alert });
      return;
    }

    await this.redirectTo(this.teammateRootPath(), {
      notice: I18n.t("devise.invitations.send_instructions", { email: invitee.email }) as string,
    });
  }
}
