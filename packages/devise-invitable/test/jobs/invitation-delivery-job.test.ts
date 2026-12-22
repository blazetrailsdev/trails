import type {} from "@blazetrails/vitest-matchers";
import "../test-helper.js";
import { ActionMailer } from "@blazetrails/actionmailer";
import {
  assertDifference,
  assertNoDifference,
} from "@blazetrails/activesupport/testing/assertions";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AcceptanceToken,
  Devise,
  DeviseInvitable,
  MissingInviteKeyError,
} from "../../lib/index.js";
import { Invitation } from "../../lib/invitation.js";
import { InvitationDeliveryJob } from "../../lib/invitation-delivery-job.js";
import { useTransactionalTests } from "../orm/active-record.js";
import { User } from "../trails-app/app/models/user.js";

const deliveries = () => ActionMailer.Base.deliveries.length;

type JobArguments = [Invitation, string, Record<string, unknown>];

function jobClass() {
  return class {
    static arguments: JobArguments;

    static performLater(...args: JobArguments): Promise<string> {
      this.arguments = args;
      return Promise.resolve("enqueued");
    }
  };
}

describe("InvitationDeliveryJobTest", () => {
  useTransactionalTests();

  let invitationDeliveryJob: unknown;
  let invitationDeliveryQueueName: string;
  let createResourceOnInvitation: boolean;
  let storeInviteKeysUntilDelivery: boolean;
  let deliverInvitationLater: boolean;

  beforeEach(async () => {
    invitationDeliveryJob = Devise.invitationDeliveryJob;
    invitationDeliveryQueueName = Devise.invitationDeliveryQueueName;
    createResourceOnInvitation = User.createResourceOnInvitation;
    storeInviteKeysUntilDelivery = User.storeInviteKeysUntilDelivery;
    deliverInvitationLater = User.deliverInvitationLater;
    User.createResourceOnInvitation = false;
    User.deliverInvitationLater = false;
    await Invitation.deleteAll();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Devise.invitationDeliveryJob = invitationDeliveryJob as typeof Devise.invitationDeliveryJob;
    Devise.invitationDeliveryQueueName = invitationDeliveryQueueName;
    User.createResourceOnInvitation = createResourceOnInvitation;
    User.storeInviteKeysUntilDelivery = storeInviteKeysUntilDelivery;
    User.deliverInvitationLater = deliverInvitationLater;
  });

  it("deliver_later passes a persisted invitation and acceptance token to the configured job", async () => {
    const klass = jobClass();
    Devise.invitationDeliveryJob = klass;

    const user = await User.inviteBang({ email: "queued@example.com", skipInvitation: true });
    const invitation = (await user.currentInvitation)!;

    expect(await invitation.deliverLater()).toEqual("enqueued");
    const [enqueuedInvitation, acceptanceToken, options] = klass.arguments;
    expect(enqueuedInvitation).toEqualRuby(invitation);
    expect(options).toEqual({});
    expect(AcceptanceToken.decode(acceptanceToken)!.inviteKey!.email).toEqual("queued@example.com");

    await assertDifference(deliveries, async () => {
      await InvitationDeliveryJob.performNow(
        await Invitation.find(invitation.id),
        acceptanceToken,
        options,
      );
    });
    expect((await invitation.reload()).invitation_sent_at).toBeTruthy();
    expect(Array.from(ActionMailer.Base.deliveries.at(-1)!.to() as string[])).toEqual([
      "queued@example.com",
    ]);
  });

  it("the default job delivers a reloaded resource-less invitation from stored keys", async () => {
    User.storeInviteKeysUntilDelivery = true;
    const user = await User.inviteBang({ email: "stored@example.com", skipInvitation: true });
    const invitation = (await Invitation.find((await user.currentInvitation)!.id)) as Invitation;

    await assertDifference(deliveries, async () => {
      await InvitationDeliveryJob.performNow(invitation);
    });

    expect((await invitation.reload()).invitation_sent_at).toBeTruthy();
    expect(invitation.invite_key).toBeEmpty();
    expect(Array.from(ActionMailer.Base.deliveries.at(-1)!.to() as string[])).toEqual([
      "stored@example.com",
    ]);
  });

  it("the default job does not enqueue through send_devise_notification", async () => {
    const user = await User.inviteBang({ email: "direct@example.com", skipInvitation: true });
    const invitation = (await user.currentInvitation)!;
    const acceptanceToken = user.acceptanceToken;
    vi.spyOn(User.prototype, "sendDeviseNotification").mockRejectedValue(
      new Error("must not be called"),
    );

    await assertDifference(deliveries, async () => {
      await InvitationDeliveryJob.performNow(invitation, acceptanceToken);
    });

    expect((await invitation.reload()).invitation_sent_at).toBeTruthy();
  });

  it("the setting enqueues the normal invitation flow with the configured job", async () => {
    const klass = jobClass();
    Devise.invitationDeliveryJob = klass;
    User.deliverInvitationLater = true;
    vi.spyOn(User.prototype, "sendDeviseNotification").mockRejectedValue(
      new Error("must not be called"),
    );

    await assertNoDifference(deliveries, async () => {
      await User.inviteBang({ email: "configured@example.com" });
    });

    const [invitation, acceptanceToken, options] = klass.arguments;
    expect(invitation.isPersisted()).toBeTruthy();
    expect(invitation.invitation_sent_at).toBeNull();
    expect(options).toEqual({ validate: false });
    expect(AcceptanceToken.decode(acceptanceToken)!.inviteKey!.email).toEqual(
      "configured@example.com",
    );
  });

  it("the normal flow keeps using send_devise_notification when the setting is disabled", async () => {
    const send = vi
      .spyOn(User.prototype, "sendDeviseNotification")
      .mockResolvedValue("applicationDelivery");

    expect(await User.inviteMailBang({ email: "application-delivery@example.com" })).toEqual(
      "applicationDelivery",
    );
    expect(send).toHaveBeenCalledExactlyOnceWith("invitationInstructions", expect.any(String), {
      validate: false,
    });
  });

  it("the default job uses the configured queue", () => {
    Devise.invitationDeliveryQueueName = "critical_mailers";

    expect(new InvitationDeliveryJob().queueName).toEqual("critical_mailers");
  });

  it("a reloaded resource-less invitation needs stored keys or an acceptance token", async () => {
    const user = await User.inviteBang({ email: "missing@example.com", skipInvitation: true });
    const invitation = (await DeviseInvitable.Invitation!.find(
      (await user.currentInvitation)!.id,
    )) as Invitation;

    await expect(invitation.deliverLater()).rejects.toThrow(MissingInviteKeyError);
  });
});
