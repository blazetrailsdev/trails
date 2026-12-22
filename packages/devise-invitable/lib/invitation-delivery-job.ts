import "./constants.invitation-delivery-job.generated.js";
import { Base } from "@blazetrails/activejob";
import { Devise } from "./devise-invitable.js";
import type { Invitation } from "./invitation.js";
import { InvitationDelivery } from "./invitation-delivery.js";
import { DeviseInvitable } from "./namespaces.js";

export class InvitationDeliveryJob extends Base {
  static {
    this.queueAs(null, () => Devise.invitationDeliveryQueueName);
  }

  async perform(
    invitation: Invitation,
    acceptanceToken: string | null = null,
    options: Record<string, unknown> = {},
  ): Promise<unknown> {
    return await InvitationDelivery.deliverNow(invitation, { acceptanceToken, options });
  }
}

DeviseInvitable.InvitationDeliveryJob = InvitationDeliveryJob;
