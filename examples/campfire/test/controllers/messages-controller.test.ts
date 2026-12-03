import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assertDifference } from "@blazetrails/activesupport/testing/assertions";
import { domId } from "@blazetrails/actionview";
import { vips } from "@blazetrails/image-processing/vips";
import { UploadedFile } from "@blazetrails/rack-test";
import { StringIO } from "@blazetrails/ruby-compat";
import { block } from "@blazetrails/ruby-compat/hash";
import { Turbo } from "@blazetrails/turbo";
import { fixture, mentionAttachmentFor, stubRequest, useIntegrationTest } from "../test-helper.ts";
import { UnreadRoomsChannel } from "../../app/channels/unread-rooms-channel.ts";
import { WebhookJob } from "../../app/jobs/bot/webhook-job.ts";
import { BroadcastUnreadRoomJob } from "../../app/jobs/message/broadcast-unread-room-job.ts";
import type { Membership } from "../../app/models/membership.ts";
import { Message } from "../../app/models/message.ts";
import type { Room } from "../../app/models/room.ts";
import { User } from "../../app/models/user.ts";
import type { Webhook } from "../../app/models/webhook.ts";

const users = (label: string) => fixture<User>("users", label);
const rooms = (label: string) => fixture<Room>("rooms", label);
const memberships = (label: string) => fixture<Membership>("memberships", label);
const webhooks = (label: string) => fixture<Webhook>("webhooks", label);
const FILES = new URL("../fixtures/files/", import.meta.url);

describe("MessagesControllerTest", () => {
  const t = useIntegrationTest();
  let room: Room;
  let messages: Message[];

  beforeEach(async () => {
    t().hostBang("once.campfire.test");

    await t().signIn("david");
    room = await rooms("watercooler");
    messages = await room.messages.ordered().toArray();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function ensureMessagesPresent(msgs: Message[], { count = 1 }: { count?: number } = {}): void {
    for (const message of msgs) {
      t().assertSelect("#" + domId(message), { count });
    }
  }

  function ensureMessagesNotPresent(...msgs: Message[]): void {
    ensureMessagesPresent(msgs, { count: 0 });
  }

  function assertCopyLinkButton(url: string): void {
    t().assertSelect(`.btn[title='Copy link'][data-copy-to-clipboard-content-value='${url}']`);
  }

  function expectsOnce(method: "broadcastReplaceTo" | "broadcastRemoveTo") {
    return vi.spyOn(Turbo.StreamsChannel!, method).mockResolvedValue(undefined);
  }

  it("index returns the last page by default", async () => {
    await t().get(t().roomMessagesUrl(room));

    t().assertResponse(":success");
    ensureMessagesPresent([messages.at(-1)!]);
  });

  it("index returns a page before the specified message", async () => {
    await t().get(t().roomMessagesUrl(room, { before: messages[2] }));

    t().assertResponse(":success");
    ensureMessagesPresent([messages[0], messages[1]]);
    ensureMessagesNotPresent(messages[2], messages[3], messages[4]);
  });

  it("index returns a page after the specified message", async () => {
    await t().get(t().roomMessagesUrl(room, { after: messages[2] }));

    t().assertResponse(":success");
    ensureMessagesPresent([messages[3], messages[4]]);
    ensureMessagesNotPresent(messages[0], messages[1], messages[2]);
  });

  it("index returns no_content when there are no messages", async () => {
    await room.messages.destroyAll();

    await t().get(t().roomMessagesUrl(room));

    t().assertResponse(":no_content");
  });

  it("get renders a single message belonging to the user", async () => {
    const message = await room.messages.where({ creator: await users("david") }).first();

    await t().get(t().roomMessageUrl(room, message));

    t().assertResponse(":success");
  });

  it("creating a message broadcasts the message to the room", async () => {
    await t().post(t().roomMessagesUrl(room, { format: "turbo_stream" }), {
      params: { message: { body: "New one", client_message_id: 999 } },
    });

    const last = await Message.last();
    t().assertRenderedTurboStreamBroadcast(
      room,
      "messages",
      { action: "append", target: [room, "messages"] },
      block(() => {
        t().assertSelect(".message__body", { text: /New one/ });
        assertCopyLinkButton(t().roomAtMessageUrl(room, last, { host: "once.campfire.test" }));
      }),
    );
  });

  it("message copy links preserve the request origin in broadcasts and regular reads", async () => {
    const cases: [string, boolean, string][] = [
      ["once.campfire.test:38683", false, "http://once.campfire.test:38683"],
      ["once.campfire.test:8443", true, "https://once.campfire.test:8443"],
      ["once.campfire.test:80", false, "http://once.campfire.test"],
      ["once.campfire.test:443", true, "https://once.campfire.test"],
    ];
    for (const [index, [host, secure, origin]] of cases.entries()) {
      t().hostBang(host);
      t().httpsBang(secure);

      await t().post(t().roomMessagesPath(room, { format: "turbo_stream" }), {
        params: {
          message: {
            body: `Request origin ${index}`,
            client_message_id: `request-origin-${index}`,
          },
        },
      });
      t().assertResponse(":success");
      const message = (await Message.last())!;
      const expectedUrl = `${origin}/rooms/${room.id}/@${message.id}`;

      t().assertRenderedTurboStreamBroadcast(
        room,
        "messages",
        { action: "append", target: [room, "messages"] },
        block(() => {
          assertCopyLinkButton(expectedUrl);
        }),
      );

      await t().get(t().roomMessagePath(room, message));
      t().assertResponse(":success");
      assertCopyLinkButton(expectedUrl);
    }
  });

  it("creating a message with an image that can't be decoded broadcasts the message to the room", async () => {
    const webp = vips.Image.newFromFile(new URL("moon.jpg", FILES).pathname).webpsaveBuffer();
    const broken = new UploadedFile(
      new StringIO(webp.slice(0, Math.trunc(webp.length / 2))),
      "image/webp",
      false,
      { originalFilename: "broken.webp" },
    );

    await t().post(t().roomMessagesUrl(room, { format: "turbo_stream" }), {
      params: { message: { attachment: broken, client_message_id: 999 } },
    });

    t().assertResponse(":success");
    t().assertRenderedTurboStreamBroadcast(
      room,
      "messages",
      { action: "append", target: [room, "messages"] },
      block(() => {
        t().assertSelect(".message__body a[href*='broken.webp']");
      }),
    );
  });

  it("creating a message broadcasts unread room to each member", async () => {
    await (await memberships("david_watercooler")).present();

    for (const member of await room.users.toArray()) {
      await t().assertBroadcasts(UnreadRoomsChannel.streamNameFor(member.id), 1, async () => {
        await t().performEnqueuedJobs({ only: BroadcastUnreadRoomJob }, async () => {
          await t().post(t().roomMessagesUrl(room, { format: "turbo_stream" }), {
            params: { message: { body: `New one ${member.id}`, client_message_id: member.id } },
          });
        });
      });
    }
  });

  it("creating a message leaves the unread fanout to a job", async () => {
    const member = (await room.users.excluding(await users("david")).first())!;

    await t().assertNoBroadcasts(UnreadRoomsChannel.streamNameFor(member.id), async () => {
      await t().post(t().roomMessagesUrl(room, { format: "turbo_stream" }), {
        params: { message: { body: "New one", client_message_id: 999 } },
      });
    });

    await t().assertEnqueuedWith({ job: BroadcastUnreadRoomJob, args: [await Message.last()] });
  });

  it("the unread fanout skips a member who has opened the room since", async () => {
    const membership = await memberships("jason_watercooler");

    await t().post(t().roomMessagesUrl(room, { format: "turbo_stream" }), {
      params: { message: { body: "New one", client_message_id: 999 } },
    });
    expect((await membership.reload()).isUnread()).toBe(true);

    await membership.present();
    await (await membership.reload()).disconnected();

    await t().assertNoBroadcasts(UnreadRoomsChannel.streamNameFor(membership.user_id), async () => {
      await t().performEnqueuedJobs({ only: BroadcastUnreadRoomJob });
    });
  });

  it("creating a message doesn't broadcast unread room to non-members", async () => {
    const outsiders = User.where().not({ id: (await room.users.toArray()).map((u) => u.id) });
    expect(
      await outsiders.isAny(),
      "need someone outside the room for this test to mean anything",
    ).toBe(true);

    for (const outsider of await outsiders.toArray()) {
      await t().assertNoBroadcasts(UnreadRoomsChannel.streamNameFor(outsider.id), async () => {
        await t().performEnqueuedJobs({ only: BroadcastUnreadRoomJob }, async () => {
          await t().post(t().roomMessagesUrl(room, { format: "turbo_stream" }), {
            params: { message: { body: "New one", client_message_id: 999 } },
          });
        });
      });
    }
  });

  it("update updates a message belonging to the user", async () => {
    const message = (await room.messages.where({ creator: await users("david") }).first())!;

    const broadcastReplaceTo = expectsOnce("broadcastReplaceTo");
    await t().put(t().roomMessageUrl(room, message), {
      params: { message: { body: "Updated body" } },
    });

    t().assertRedirectedTo(t().roomMessageUrl(room, message));
    expect(await (await message.reload()).plainTextBody()).toEqual("Updated body");
    expect(broadcastReplaceTo).toHaveBeenCalledTimes(1);
  });

  it("admin updates a message belonging to another user", async () => {
    const message = (await room.messages.where({ creator: await users("jason") }).first())!;

    const broadcastReplaceTo = expectsOnce("broadcastReplaceTo");
    await t().put(t().roomMessageUrl(room, message), {
      params: { message: { body: "Updated body" } },
    });

    t().assertRedirectedTo(t().roomMessageUrl(room, message));
    expect(await (await message.reload()).plainTextBody()).toEqual("Updated body");
    expect(broadcastReplaceTo).toHaveBeenCalledTimes(1);
  });

  it("destroy destroys a message belonging to the user", async () => {
    const message = await room.messages.where({ creator: await users("david") }).first();

    let broadcastRemoveTo!: ReturnType<typeof expectsOnce>;
    await assertDifference(
      () => Message.count(),
      -1,
      async () => {
        broadcastRemoveTo = expectsOnce("broadcastRemoveTo");
        await t().delete(t().roomMessageUrl(room, message, { format: "turbo_stream" }));
        t().assertResponse(":success");
      },
    );
    expect(broadcastRemoveTo).toHaveBeenCalledTimes(1);
  });

  it("admin destroy destroys a message belonging to another user", async () => {
    expect((await users("david")).isAdministrator()).toBe(true);
    const message = await room.messages.where({ creator: await users("jason") }).first();

    let broadcastRemoveTo!: ReturnType<typeof expectsOnce>;
    await assertDifference(
      () => Message.count(),
      -1,
      async () => {
        broadcastRemoveTo = expectsOnce("broadcastRemoveTo");
        await t().delete(t().roomMessageUrl(room, message, { format: "turbo_stream" }));
        t().assertResponse(":success");
      },
    );
    expect(broadcastRemoveTo).toHaveBeenCalledTimes(1);
  });

  it("ensure non-admin can't update a message belonging to another user", async () => {
    await t().signIn("jz");
    expect((await users("jz")).isAdministrator()).toBe(false);

    const room = await rooms("designers");
    const message = await room.messages.where({ creator: await users("jason") }).first();

    await t().put(t().roomMessageUrl(room, message), {
      params: { message: { body: "Updated body" } },
    });
    t().assertResponse(":forbidden");
  });

  it("ensure non-admin can't destroy a message belonging to another user", async () => {
    await t().signIn("jz");
    expect((await users("jz")).isAdministrator()).toBe(false);

    const room = await rooms("designers");
    const message = await room.messages.where({ creator: await users("jason") }).first();

    await t().delete(t().roomMessageUrl(room, message, { format: "turbo_stream" }));
    t().assertResponse(":forbidden");
  });

  it("mentioning a bot triggers a webhook", async () => {
    stubRequest("post", (await webhooks("bender")).url!, { status: 200 });

    await t().assertEnqueuedJobs(1, { only: WebhookJob }, async () => {
      await t().post(t().roomMessagesUrl(room, { format: "turbo_stream" }), {
        params: {
          message: {
            body: `<div>Hey ${await mentionAttachmentFor("bender")}</div>`,
            client_message_id: 999,
          },
        },
      });
    });
  });

  it("messages sharing a client_message_id render as distinct elements", async () => {
    const victim = messages.at(-1)!;

    await t().post(t().roomMessagesUrl(room, { format: "turbo_stream" }), {
      params: { message: { body: "Collision", client_message_id: victim.client_message_id } },
    });
    const colliding = (await room.messages.ordered().last())!;
    expect(colliding).not.toEqual(victim);

    await t().get(t().roomMessagesUrl(room));

    const ids = t()
      .cssSelect(".message[data-message-id]")
      .map((node: { get(name: string): string }) => node.get("id"));
    expect(ids).toEqual([...new Set(ids)]);
    ensureMessagesPresent([victim, colliding]);
  });
});
