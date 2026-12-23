import { afterEach, describe, expect, it, vi } from "vitest";
import { assertNoDifference } from "@blazetrails/activesupport/testing/assertions";
import { Net } from "@blazetrails/ruby-compat/net/protocol";
import { fileFixture, fixture, stubRequest, urlHelpers, useTestCase } from "../test-helper.ts";
import { Message } from "../../app/models/message.ts";
import type { User } from "../../app/models/user.ts";
import { Webhook } from "../../app/models/webhook.ts";

const bender = () => fixture<Webhook>("webhooks", "bender");
const first = () => fixture<Message>("messages", "first");

describe("WebhookTest", () => {
  useTestCase();
  afterEach(() => vi.restoreAllMocks());

  it("payload", async () => {
    const message = await first();
    const room = await message.room;
    const creator = await message.creator;
    const messagePath = urlHelpers().roomAtMessagePath(room, message);
    const botMessagesPath = urlHelpers().roomBotMessagesPath(
      room,
      (await fixture<User>("users", "bender")).botKey(),
    );

    stubRequest("post", (await bender()).url!, {
      with: {
        user: { id: creator.id, name: creator.name },
        room: { id: room.id, name: room.name, path: botMessagesPath },
        message: {
          id: message.id,
          body: { html: "First post!", plain: "First post!" },
          path: messagePath,
        },
      },
    });

    const response = (await (await bender()).deliver(await first())) as { code: string };
    expect(Number(response.code)).toBe(200);
  });

  it("delivery", async () => {
    stubRequest("post", (await bender()).url!, { status: 200, body: "", headers: {} });
    const response = (await (await bender()).deliver(await first())) as { code: string };
    expect(Number(response.code)).toBe(200);
  });

  it("delivery with OK text reply", async () => {
    stubRequest("post", (await bender()).url!, {
      status: 200,
      body: "Hello back!",
      headers: { "Content-Type": "text/plain" },
    });
    await (await bender()).deliver(await first());

    const replyMessage = (await Message.last())!;
    await replyMessage.richTextBody;
    expect(await replyMessage.body.toPlainText()).toBe("Hello back!");
  });

  it("delivery with OK attachment reply", async () => {
    stubRequest("post", (await bender()).url!, {
      status: 200,
      body: new Uint8Array(fileFixture("moon.jpg")),
      headers: { "Content-Type": "image/jpeg" },
    });
    await (await bender()).deliver(await first());

    const replyMessage = (await Message.last())!;
    await replyMessage.attachment.load();
    expect(replyMessage.attachment.isPresent()).toBeTruthy();
  });

  it("delivery with error reply", async () => {
    await assertNoDifference(
      async () => (await Message.count()) as number,
      async () => {
        stubRequest("post", (await bender()).url!, {
          status: 500,
          body: "<h1>Internal Error!</h1>",
          headers: { "Content-Type": "text/html" },
        });
        await (await bender()).deliver(await first());
      },
    );
  });

  it("delivery that times out", async () => {
    vi.spyOn(
      Webhook.prototype as unknown as Record<string, () => unknown>,
      "post",
    ).mockRejectedValue(new Net.OpenTimeout());
    await (await bender()).deliver(await first());

    const replyMessage = (await Message.last())!;
    await replyMessage.richTextBody;
    expect(await replyMessage.body.toPlainText()).toBe("Failed to respond within 7 seconds");
  });
});
