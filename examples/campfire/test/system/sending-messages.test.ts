import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ApplicationSystemTestCase } from "../application-system-test-case.ts";
import { fixture } from "../test-helper.ts";
import type { Message } from "../../app/models/message.ts";
import type { Room } from "../../app/models/room.ts";

const rooms = (label: string) => fixture<Room>("rooms", label);
const messages = (label: string) => fixture<Message>("messages", label);

describe("SendingMessagesTest", () => {
  let t: ApplicationSystemTestCase;

  beforeEach(async () => {
    t = new ApplicationSystemTestCase(expect.getState().currentTestName!);
    await t.setup();
    const page = await t.page();
    await t.signIn(page, "jz@37signals.com");
    await t.joinRoom(page, await rooms("designers"));
  });

  afterEach(async () => {
    await t.teardown();
  });

  it("sending messages between two users", async () => {
    const page = await t.page();
    await t.usingSession("Kevin", async (kevin) => {
      await t.signIn(kevin, "kevin@37signals.com");
      await t.joinRoom(kevin, await rooms("designers"));
    });

    await t.joinRoom(page, await rooms("designers"));
    await t.sendMessage(page, "Is this thing on?");

    await t.assertMessageText(page, "Is this thing on?", { count: 1 });
    await expect.poll(() => page.locator("[data-pending-message]").count()).toBe(0);

    await t.usingSession("Kevin", async (kevin) => {
      await t.joinRoom(kevin, await rooms("designers"));
      await t.assertMessageText(kevin, "Is this thing on?");

      await t.sendMessage(kevin, "👍👍");
    });

    await t.joinRoom(page, await rooms("designers"));
    await t.assertMessageText(page, "👍👍");
  });

  it("editing messages", async () => {
    const page = await t.page();
    await t.usingSession("Kevin", async (kevin) => {
      await t.signIn(kevin, "kevin@37signals.com");
      await t.joinRoom(kevin, await rooms("designers"));
    });

    const message = t.withinMessage(page, await messages("third"));
    await t.revealMessageActions(message);
    await message.locator(".message__edit-btn").click();
    await t.fillInRichTextArea(message, "message_body", "Redacted!");
    await t.clickOn(message, "Save changes");

    await t.usingSession("Kevin", async (kevin) => {
      await t.joinRoom(kevin, await rooms("designers"));

      await t.assertMessageText(kevin, "Redacted!");
    });
  });

  it("deleting messages", async () => {
    const page = await t.page();
    await t.usingSession("Kevin", async (kevin) => {
      await t.signIn(kevin, "kevin@37signals.com");
      await t.joinRoom(kevin, await rooms("designers"));

      await t.assertMessageText(kevin, "Third time's a charm.");
    });

    const message = t.withinMessage(page, await messages("third"));
    await t.revealMessageActions(message);
    await message.locator(".message__edit-btn").click();

    page.once("dialog", (dialog) => dialog.accept());
    await t.clickOn(message, "Delete message");

    await t.usingSession("Kevin", async (kevin) => {
      await t.assertMessageText(kevin, "Third time's a charm.", { count: 0 });
    });
  });
});
