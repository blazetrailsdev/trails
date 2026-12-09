import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ActionController } from "@blazetrails/actionpack";
import { RecordIdentifier } from "@blazetrails/actionview/record-identifier.js";
import type { Page } from "playwright";
import { ApplicationSystemTestCase } from "../application-system-test-case.ts";
import { fixture } from "../test-helper.ts";
import { Message } from "../../app/models/message.ts";
import type { Room } from "../../app/models/room.ts";

const rooms = (label: string) => fixture<Room>("rooms", label);
const Base = ActionController.Base as unknown as { allowForgeryProtection: boolean };

describe("UploadingFilesTest", () => {
  let t: ApplicationSystemTestCase;
  let page: Page;
  let allowForgeryProtection: boolean;

  beforeEach(async () => {
    t = new ApplicationSystemTestCase("test");
    await t.setup();
    allowForgeryProtection = Base.allowForgeryProtection;
    Base.allowForgeryProtection = true;

    page = await t.page();
    await t.signIn(page, "jz@37signals.com");
    await t.joinRoom(page, await rooms("designers"));
  });

  afterEach(async () => {
    Base.allowForgeryProtection = allowForgeryProtection;
    await t.teardown();
  });

  async function waitForUploadedMessage(room: Room): Promise<Message> {
    for (let i = 0; i < 20; i++) {
      const message = (await Message.uncached(
        async () =>
          await (
            room.messages as unknown as {
              withAttachedAttachment(): { ordered(): { last(): Promise<Message | null> } };
            }
          )
            .withAttachedAttachment()
            .ordered()
            .last(),
      )) as Message | null;
      if (message) {
        await message.attachment.load();
        if (message.attachment.isAttached()) return message;
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    expect.fail("no uploaded message was saved");
  }

  // CONVERGEABLE campfire-upload-needs-sec-fetch-site-forgery-protection
  it.skip("uploading a file with forgery protection on", async () => {
    const [fileChooser] = await Promise.all([
      page.waitForEvent("filechooser"),
      page.locator(".composer__attachment-btn").click(),
    ]);
    await fileChooser.setFiles(
      fileURLToPath(new URL("../fixtures/files/moon.jpg", import.meta.url)),
    );
    await page.locator("#composer [data-action='composer#submit']").click();

    const message = await waitForUploadedMessage(await rooms("designers"));
    expect(String((await message.attachment.blob)!.filename)).toBe("moon.jpg");
    await expect.element(page.locator(`#${RecordIdentifier.domId(message)}`)).toBeInTheDocument();
    await expect.poll(() => page.locator("[data-pending-message]").count()).toBe(0);
  });
});
