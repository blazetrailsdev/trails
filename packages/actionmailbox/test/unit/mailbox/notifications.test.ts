import { describe, it } from "vitest";
import {
  assertNotification,
  assertNotificationsCount,
} from "@blazetrails/activesupport/testing/notification-assertions";
import "../../test-helper.js";
import "../../../lib/app/models/action-mailbox/inbound-email.js";
import { Base } from "../../../lib/base.js";
import { TestCase } from "../../../lib/test-case.js";

class RepliesMailbox extends Base {}

class NotificationsTest extends TestCase {}

describe("ActionMailbox::Base::NotificationsTest", () => {
  it("instruments processing", async () => {
    const inboundEmail = (await new NotificationsTest(
      "instruments processing",
    ).createInboundEmailFromFixture("welcome.eml"))!;
    const mailbox = new RepliesMailbox(inboundEmail);
    const expectedPayload = {
      mailbox,
      inboundEmail: {
        id: inboundEmail.id,
        messageId: "0CB459E0-0336-41DA-BC88-E6E28C697DDB@37signals.com",
        status: "processing",
      },
    };

    await assertNotificationsCount("process.action_mailbox", 1, async () => {
      await assertNotification("process.action_mailbox", expectedPayload, async () => {
        await mailbox.performProcessing();
      });
    });
  });
});
