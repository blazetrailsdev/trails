import { beforeEach, describe, expect, it } from "vitest";
import {
  assertDifference,
  assertNoDifference,
} from "@blazetrails/activesupport/testing/assertions";
import {
  fixture,
  fixtureFileUpload,
  mentionAttachmentFor,
  useIntegrationTest,
} from "../../test-helper.ts";
import { WebhookJob } from "../../../app/jobs/bot/webhook-job.ts";
import { Message } from "../../../app/models/message.ts";
import { Pagination } from "../../../app/models/message/pagination.ts";
import type { Room } from "../../../app/models/room.ts";
import type { User } from "../../../app/models/user.ts";

const users = (label: string) => fixture<User>("users", label);
const rooms = (label: string) => fixture<Room>("rooms", label);
const messages = (label: string) => fixture<Message>("messages", label);

type JsonMessage = {
  id: number;
  body: { plain_text: string; html: string };
  created_at: string;
  creator: { id: number; name: string; role: string };
  room: { id: number };
  url: string;
};

describe("Messages::ByBotsControllerTest", () => {
  const t = useIntegrationTest();
  let room: Room;

  beforeEach(async () => {
    room = await rooms("watercooler");
  });

  const benderKey = async () => (await users("bender")).botKey();
  const messageCount = async () => (await Message.count()) as number;
  const lastMessage = async () => (await Message.last()) as Message;
  const json = <T>() => JSON.parse(t().response.body) as T;

  async function postBotMessage(body: string): Promise<Message> {
    await t().post(t().roomBotMessagesUrl(room, await benderKey()), { params: body });
    return await lastMessage();
  }

  it("create", async () => {
    await assertDifference(messageCount, 1, async () => {
      await t().post(t().roomBotMessagesUrl(room, await benderKey()), {
        params: "Hello Bot World!",
      });
      expect(await (await lastMessage()).plainTextBody()).toEqual("Hello Bot World!");
    });
  });

  it("create with UTF-8 content", async () => {
    await assertDifference(messageCount, 1, async () => {
      await t().post(t().roomBotMessagesUrl(room, await benderKey()), { params: "Hello 👋!" });
      expect(await (await lastMessage()).plainTextBody()).toEqual("Hello 👋!");
    });
  });

  it("create file", async () => {
    await assertDifference(messageCount, 1, async () => {
      await t().post(t().roomBotMessagesUrl(room, await benderKey()), {
        params: { attachment: fixtureFileUpload("moon.jpg", "image/jpeg") },
      });
      const message = await lastMessage();
      await message.attachment.load();
      expect(message.attachment.isPresent()).toBeTruthy();
    });
  });

  it("create does not trigger a webhook to the sending bot if it mentions itself", async () => {
    const body = `<div>Hey ${await mentionAttachmentFor("bender")}</div>`;

    await t().assertNoEnqueuedJobs({ only: WebhookJob }, async () => {
      await t().post(t().roomBotMessagesUrl(room, await benderKey()), { params: body });
    });
  });

  it("create does not trigger a webhook to the sending bot in a direct room", async () => {
    await t().assertNoEnqueuedJobs({ only: WebhookJob }, async () => {
      await t().post(t().roomBotMessagesUrl(await rooms("bender_and_kevin"), await benderKey()), {
        params: "Talking to myself again!",
      });
    });
  });

  it("create without a body or attachment", async () => {
    await assertNoDifference(messageCount, async () => {
      await t().post(t().roomBotMessagesUrl(room, await benderKey()));
      t().assertResponse(":unprocessable_content");

      await t().post(t().roomBotMessagesUrl(room, await benderKey()), { params: "   " });
      t().assertResponse(":unprocessable_content");
    });
  });

  it("create can't be abused to post messages as any user", async () => {
    const user = await users("kevin");
    const botKey = `${user.id}-`;

    await assertNoDifference(messageCount, async () => {
      await t().post(t().roomBotMessagesUrl(await rooms("bender_and_kevin"), botKey), {
        params: "Hello 👋!",
      });
    });

    t().assertResponse(":redirect");
  });

  it("index returns the room's messages in the order they were sent", async () => {
    await t().get(t().roomBotMessagesUrl(room, await benderKey()));
    t().assertResponse(":success");

    const ordered = await room.messages.ordered().toArray();
    expect(json<JsonMessage[]>().map((it) => it.id)).toEqual(ordered.map((m) => m.id));
  });

  it("index includes message details", async () => {
    await t().post(t().roomBotMessagesUrl(room, await benderKey()), {
      params: "Hello from Bender!",
    });

    await t().get(t().roomBotMessagesUrl(room, await benderKey()));
    t().assertResponse(":success");

    const message = await lastMessage();
    const jsonMessage = json<JsonMessage[]>().at(-1)!;
    expect(jsonMessage.id).toEqual(message.id);
    expect(jsonMessage.body.plain_text).toEqual("Hello from Bender!");
    expect(jsonMessage.body.html).toContain("Hello from Bender!");
    expect(jsonMessage.created_at).toEqual(message.created_at.utc().iso8601(3));
    expect(jsonMessage.creator.id).toEqual((await users("bender")).id);
    expect(jsonMessage.creator.name).toEqual("Bender Bot");
    expect(jsonMessage.creator.role).toEqual("bot");
    expect(jsonMessage.room.id).toEqual(room.id);
    expect(jsonMessage.url).toEqual(t().roomMessageUrl(room, message));
  });

  it("index pages through older messages with the Link header", async () => {
    const fillers = Pagination.PAGE_SIZE - ((await room.messages.count()) as number) + 1;
    for (let i = 0; i < fillers; i++) {
      await room.messages.createBang({
        body: `Filler ${i}`,
        creator: await users("jason"),
        client_message_id: `filler-${i}`,
      });
    }

    await t().get(t().roomBotMessagesUrl(room, await benderKey()));
    t().assertResponse(":success");

    let ids = json<JsonMessage[]>().map((it) => it.id);
    expect(ids.length).toEqual(Pagination.PAGE_SIZE);
    expect(t().response.headers.get("X-Total-Count")).toEqual("41");
    expect(ids).not.toContain((await messages("fourth")).id);

    await t().get(/<(.*)>/.exec(t().response.headers.get("Link") as string)![1]);
    t().assertResponse(":success");

    ids = json<JsonMessage[]>().map((it) => it.id);
    expect(ids).toEqual([(await messages("fourth")).id]);
    expect(t().response.headers.get("Link")).toBeUndefined();
  });

  it("index pages newer messages with after", async () => {
    await t().get(
      t().roomBotMessagesUrl(room, await benderKey(), { after: (await messages("tenth")).id }),
    );
    t().assertResponse(":success");

    const expected = [];
    for (const label of ["eleventh", "twelfth", "thirteenth"]) {
      expected.push((await messages(label)).id);
    }
    expect(json<JsonMessage[]>().map((it) => it.id)).toEqual(expected);
    expect(t().response.headers.get("Link")).toBeUndefined();
  });

  it("index in a room with no messages", async () => {
    await t().get(t().roomBotMessagesUrl(await rooms("bender_and_kevin"), await benderKey()));
    t().assertResponse(":success");

    expect(json<JsonMessage[]>()).toEqual([]);
    expect(t().response.headers.get("X-Total-Count")).toEqual("0");
    expect(t().response.headers.get("Link")).toBeUndefined();
  });

  it("index requires a valid bot key", async () => {
    await t().get(t().roomBotMessagesUrl(room, "invalid-bot-key"));
    t().assertResponse(":redirect");
  });

  it("index is not found for a room the bot is not a member of", async () => {
    await t().get(t().roomBotMessagesUrl(await rooms("designers"), await benderKey()));
    t().assertResponse(":not_found");
  });

  it("create is not found for a room the bot is not a member of", async () => {
    await assertNoDifference(messageCount, async () => {
      await t().post(t().roomBotMessagesUrl(await rooms("designers"), await benderKey()), {
        params: "Hello!",
      });
    });
    t().assertResponse(":not_found");
  });

  it("regular messages index remains denied for bots", async () => {
    await t().get(t().roomMessagesUrl(room, { bot_key: await benderKey() }));
    t().assertResponse(":forbidden");
  });

  it("update", async () => {
    const message = await postBotMessage("Deploying...");

    await assertNoDifference(messageCount, async () => {
      await t().patch(t().roomBotMessageUrl(room, await benderKey(), message), {
        params: "Deployed.",
      });
    });

    t().assertResponse(":ok");
    expect(await (await message.reload()).plainTextBody()).toEqual("Deployed.");

    const body = json<JsonMessage>();
    expect(body.id).toEqual(message.id);
    expect(body.body.plain_text).toEqual("Deployed.");
    expect(body.creator.id).toEqual((await users("bender")).id);
    expect(body.url).toEqual(t().roomMessageUrl(room, message));
  });

  it("update with UTF-8 content", async () => {
    const message = await postBotMessage("Deploying...");

    await t().patch(t().roomBotMessageUrl(room, await benderKey(), message), {
      params: "Deployed 🚀!",
    });

    t().assertResponse(":ok");
    expect(await (await message.reload()).plainTextBody()).toEqual("Deployed 🚀!");
    expect(json<JsonMessage>().body.plain_text).toEqual("Deployed 🚀!");
  });

  it("update can't touch a message the bot did not create", async () => {
    const message = await messages("fourth");
    const original = await message.plainTextBody();

    await t().patch(t().roomBotMessageUrl(room, await benderKey(), message), {
      params: "Hijacked!",
    });

    t().assertResponse(":forbidden");
    expect(await (await message.reload()).plainTextBody()).toEqual(original);
  });

  it("update is not found for a room the bot is not a member of", async () => {
    const message = await messages("first");
    const original = await message.plainTextBody();

    await t().patch(t().roomBotMessageUrl(await rooms("designers"), await benderKey(), message), {
      params: "Hijacked!",
    });

    t().assertResponse(":not_found");
    expect(await (await message.reload()).plainTextBody()).toEqual(original);
  });

  it("update can't be abused to edit messages as any user", async () => {
    const message = await messages("fourth");
    const botKey = `${(await users("jz")).id}-`;
    const original = await message.plainTextBody();

    await t().patch(t().roomBotMessageUrl(room, botKey, message), { params: "Hijacked!" });

    t().assertResponse(":redirect");
    expect(await (await message.reload()).plainTextBody()).toEqual(original);
  });

  it("destroy", async () => {
    const message = await postBotMessage("Deploying...");

    await assertDifference(messageCount, -1, async () => {
      await t().delete(t().roomBotMessageUrl(room, await benderKey(), message));
    });

    t().assertResponse(":no_content");
  });

  it("destroy can't touch a message the bot did not create", async () => {
    const message = await messages("fourth");

    await assertNoDifference(messageCount, async () => {
      await t().delete(t().roomBotMessageUrl(room, await benderKey(), message));
    });

    t().assertResponse(":forbidden");
  });
});
