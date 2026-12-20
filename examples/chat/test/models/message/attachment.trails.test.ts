import { describe, expect, it } from "vitest";
import { fixture, useTestCase } from "../../test-helper.ts";
import { Message } from "../../../app/models/message.ts";
import type { Room } from "../../../app/models/room.ts";
import type { User } from "../../../app/models/user.ts";

describe("Message::AttachmentTest", () => {
  useTestCase();

  it("creating a message without an attachment inside a transaction", async () => {
    const room = await fixture<Room>("rooms", "hq");
    const creator = await fixture<User>("users", "david");
    let message: Message | undefined;
    await Message.transaction(async () => {
      message = await room.messages.createWithAttachmentBang({
        creator,
        body: "Hello",
        client_message_id: "transaction",
      });
    });
    expect(message!.isPersisted()).toBe(true);
  });
});
