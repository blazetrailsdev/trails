import { describe, expect, it } from "vitest";
import {
  assertNoQueries,
  assertNoQueriesMatch,
} from "@blazetrails/activerecord/testing/query-assertions";
import { Time } from "@blazetrails/date";
import { StringIO } from "@blazetrails/ruby-compat";
import { fixture, mentionAttachmentFor, useTestCase } from "../test-helper.ts";
import { PushMessageJob } from "../../app/jobs/room/push-message-job.ts";
import { Message, type MessageScopes } from "../../app/models/message.ts";
import { PAGE_SIZE } from "../../app/models/message/pagination.ts";
import type { Room } from "../../app/models/room.ts";
import { Closed } from "../../app/models/rooms/closed.ts";
import type { User } from "../../app/models/user.ts";
import { isAllEmoji } from "../../lib/trails-ext/string.ts";

const users = (label: string) => fixture<User>("users", label);
const rooms = (label: string) => fixture<Room>("rooms", label);
const messages = (label: string) => fixture<Message>("messages", label);

async function buildMessage(attributes: Record<string, unknown>): Promise<Message> {
  const message = new Message();
  await message.setAttributes(attributes);
  return message;
}

describe("MessageTest", () => {
  const t = useTestCase();

  const createNewMessageIn = async (room: Room) =>
    room.messages.createBang({
      creator: await users("jason"),
      body: "Hello",
      client_message_id: "123",
    });

  it("creating a message enqueues to push later", async () => {
    await t().assertEnqueuedJobs(1, { only: [PushMessageJob] }, async () => {
      await createNewMessageIn(await rooms("designers"));
    });
  });

  it("all emoji", async () => {
    expect(isAllEmoji(await (await buildMessage({ body: "😄🤘" })).plainTextBody())).toBeTruthy();
    expect(
      isAllEmoji(await (await buildMessage({ body: "Haha! 😄🤘" })).plainTextBody()),
    ).toBeFalsy();
    expect(
      isAllEmoji(await (await buildMessage({ body: "🔥\nmultiple lines\n💯" })).plainTextBody()),
    ).toBeFalsy();
    expect(isAllEmoji(await (await buildMessage({ body: "🔥 💯" })).plainTextBody())).toBeFalsy();
  });

  it("mentionees", async () => {
    const ids = async (m: Message) => (await (await m.mentionees()).toArray()).map((u) => u.id);
    const message = await buildMessage({
      room: await rooms("pets"),
      body: `<div>Hey ${await mentionAttachmentFor("david")}</div>`,
      creator: await users("jason"),
      client_message_id: "earth",
    });
    expect(await ids(message)).toEqual([(await users("david")).id]);

    await buildMessage({
      room: await rooms("pets"),
      body: `<div>Hey ${await mentionAttachmentFor("david")} ${await mentionAttachmentFor("david")}</div>`,
      creator: await users("jason"),
      client_message_id: "earth",
    });
    expect(await ids(message)).toEqual([(await users("david")).id]);

    const messageMentioningANonMember = await buildMessage({
      room: await rooms("pets"),
      body: `<div>Hey ${await mentionAttachmentFor("kevin")}</div>`,
      creator: await users("jason"),
      client_message_id: "earth",
    });
    expect(await ids(messageMentioningANonMember)).toEqual([]);
  });

  it("presentation associations load together", async () => {
    await (
      await messages("first")
    ).attachment.attach({
      io: new StringIO("hello"),
      filename: "hello.txt",
      content_type: "text/plain",
    });
    const presented = await (
      Message.where({
        id: [(await messages("first")).id, (await messages("thirteenth")).id],
      }) as unknown as MessageScopes
    )
      .withPresentation()
      .toArray();

    await assertNoQueries(async () => {
      for (const message of presented) {
        void (await message.room).name;
        (await (await message.creator).avatar).isAttached();
        await message.body.body!.toHtml();
        for (const embed of await (
          message.body as unknown as { embeds: { attachments: Promise<{ filename: unknown }[]> } }
        ).embeds.attachments)
          void embed.filename;
        void (await message.attachment.blob)?.filename;
        for (const boost of await message.boosts) (await (await boost.booster).avatar).isAttached();
      }
    });
  });

  it("presentation pages preload only the rendered messages", async () => {
    const page = await (await rooms("watercooler")).messages.withPresentation().lastPage();
    expect(page).toBeInstanceOf(Array);
    expect(page.every((m: Message) => !m.association("richTextBody").isLoaded())).toBeTruthy();

    const rendered = page.slice(0, 2);
    await page.preloadAssociations(rendered);

    await assertNoQueries(async () => {
      for (const message of rendered) await message.body.toPlainText();
    });
    expect(
      page.slice(2).every((m: Message) => !m.association("richTextBody").isLoaded()),
    ).toBeTruthy();
  });

  it("pagination retains the original ordering even when timestamps tie", async () => {
    const room = await rooms("watercooler");
    await room.messages.updateAll({ created_at: Time.current() });
    const expected = (await room.messages.ordered().last(PAGE_SIZE)).map((m) => m.id);

    expect((await room.messages.lastPage()).map((m: Message) => m.id)).toEqual(expected);
    expect((await room.messages.firstPage()).map((m: Message) => m.id)).toEqual(
      (await room.messages.ordered().first(PAGE_SIZE)).map((m) => m.id),
    );
  });

  it("paged? tells whether a room has more than a page of messages without counting them all", async () => {
    const david = await users("david");
    const room = (await Closed.createBang({ name: "Paging", creator: david })) as Closed;
    await Message.insertAll(
      Array.from({ length: PAGE_SIZE }, (_, i) => ({
        room_id: room.id,
        creator_id: david.id,
        client_message_id: `paging-${i}`,
      })),
    );

    await assertNoQueriesMatch(/COUNT/i, async () => {
      expect(await room.messages.isPaged()).toBeFalsy();

      await Message.insertAll([
        { room_id: room.id, creator_id: david.id, client_message_id: "paging-next" },
      ]);
      expect(await room.messages.isPaged()).toBeTruthy();
    });
  });

  it("search reads quotes and operator words in the query as text", async () => {
    const message = await (
      await rooms("designers")
    ).messages.createBang({
      body: "Say hi, NOT bye",
      client_message_id: "quoted",
      creator: await users("david"),
    });

    expect((await Message.search(`say "hi NOT`).toArray()).map((m) => m.id)).toEqual([message.id]);
  });
});
