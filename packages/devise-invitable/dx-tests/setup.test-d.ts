import { days } from "@blazetrails/activesupport";
import { Devise } from "@blazetrails/devise";
import type {} from "@blazetrails/devise-invitable";
import { describe, expectTypeOf, it } from "vitest";

describe("Devise.setup", () => {
  it("takes the options of devise-invitable", () => {
    Devise.setup((config) => {
      config.inviteFor = days(14);
      config.validateOnInvite = true;
      config.invitationLimit = 5;
      config.inviteKey = { email: /@/, username: null };
      config.resendInvitation = false;
      config.invitedByClassName = "User";
      config.invitedByForeignKey = "invited_by_id";
      config.invitedByCounterCache = "invitations_count";
      config.allowInsecureSignInAfterAccept = false;
      config.requirePasswordOnAccepting = false;
      config.createResourceOnInvitation = false;
      config.storeInviteKeysUntilDelivery = true;
      config.deliverInvitationLater = true;
      config.invitationDeliveryJob = "DeviseInvitable::SendInvitationJob";
      config.invitationDeliveryQueueName = "mailers";
      config.supersedeOtherInvitationsOnAccept = true;
      // @ts-expect-error a limit is an Integer or nil
      config.invitationLimit = "5";
    });
    expectTypeOf(Devise.invitationLimit).toEqualTypeOf<number | null>();
  });
});
