import { afterEach, describe, expect, it, vi } from "vitest";
import { fixture, stubRequest, useTestCase } from "../test-helper.ts";
import { Message } from "../../app/models/message.ts";
import type { Webhook } from "../../app/models/webhook.ts";

const bender = () => fixture<Webhook>("webhooks", "bender");
const first = () => fixture<Message>("messages", "first");

describe("Webhook (trails)", () => {
  useTestCase();
  afterEach(() => vi.restoreAllMocks());

  it("an empty text reply is still a text reply, as Ruby's `if text = ...` reads it", async () => {
    stubRequest("post", (await bender()).url!, {
      status: 200,
      body: "",
      headers: { "Content-Type": "text/plain" },
    });
    const before = (await Message.count()) as number;

    await (await bender()).deliver(await first());

    expect(await Message.count()).toBe(before + 1);
    const reply = (await Message.last())!;
    await reply.attachment.load();
    expect(reply.attachment.isAttached()).toBe(false);
  });
});
