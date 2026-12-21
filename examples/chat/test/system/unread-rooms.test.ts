import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ActionCable } from "@blazetrails/actioncable";
import type { Base as Server } from "@blazetrails/actioncable/server/base";
import { RecordIdentifier } from "@blazetrails/actionview/record-identifier.js";
import { Time } from "@blazetrails/date";
import type { Page } from "playwright";
import { ApplicationSystemTestCase } from "../application-system-test-case.ts";
import { fixture } from "../test-helper.ts";
import { UnreadRoomsChannel } from "../../app/channels/unread-rooms-channel.ts";
import { BroadcastUnreadRoomJob } from "../../app/jobs/message/broadcast-unread-room-job.ts";
import type { Room } from "../../app/models/room.ts";
import type { User } from "../../app/models/user.ts";

const rooms = (label: string) => fixture<Room>("rooms", label);
const users = (label: string) => fixture<User>("users", label);

async function broadcastUnreadNotice(
  room: Room,
  { to, at }: { to: User; at: { toF(): number } },
): Promise<void> {
  await (ActionCable.server() as Server).broadcast(UnreadRoomsChannel.streamNameFor(to.id), {
    roomId: room.id,
    at: at.toF(),
  });
}

describe("UnreadRoomsTest", () => {
  let t: ApplicationSystemTestCase;
  let page: Page;

  beforeEach(async () => {
    t = new ApplicationSystemTestCase("test");
    await t.setup();
    page = await t.page();
    await t.signIn(page, "jz@37signals.com");
  });

  afterEach(async () => {
    await t.teardown();
  });

  it("sending messages between two users", async () => {
    const designersRoom = await rooms("designers");
    const hqRoom = await rooms("hq");

    await t.joinRoom(page, hqRoom);
    await t.assertRoomRead(page, hqRoom);

    await t.usingSession("Kevin", async (kevin) => {
      await t.signIn(kevin, "kevin@37signals.com");
      await t.joinRoom(kevin, designersRoom);

      await t.performEnqueuedJobs({ only: BroadcastUnreadRoomJob }, async () => {
        await t.sendMessage(kevin, "Hello!!");
        await t.sendMessage(kevin, "Talking to myself?");
        for (const text of ["Hello!!", "Talking to myself?"]) {
          await kevin
            .locator(".message:not([data-pending-message]) .message__body", { hasText: text })
            .waitFor();
        }
      });
    });

    await t.assertRoomUnread(page, designersRoom);

    await t.joinRoom(page, designersRoom);
    await t.assertRoomRead(page, designersRoom);
  });

  it("a notice about a message from before the room was read in another tab doesn't mark it unread again", async () => {
    await t.usingSession("Kevin in HQ", async (hq) => {
      await t.signIn(hq, "kevin@37signals.com");
      await t.joinRoom(hq, await rooms("hq"));
      await broadcastUnreadNotice(await rooms("designers"), {
        to: await users("kevin"),
        at: Time.current(),
      });
      await t.assertRoomUnread(hq, await rooms("designers"));
    });

    const sentBeforeReading = Time.current();
    await t.usingSession("Kevin in Designers", async (designers) => {
      await t.signIn(designers, "kevin@37signals.com");
      await t.joinRoom(designers, await rooms("designers"));
    });

    await t.usingSession("Kevin in HQ", async (hq) => {
      await t.assertRoomRead(hq, await rooms("designers"));

      await broadcastUnreadNotice(await rooms("designers"), {
        to: await users("kevin"),
        at: sentBeforeReading,
      });
      await broadcastUnreadNotice(await rooms("bender_and_kevin"), {
        to: await users("kevin"),
        at: Time.current(),
      });
      await expect
        .element(
          hq.locator(`#${RecordIdentifier.domId(await rooms("bender_and_kevin"), "list")}.unread`),
        )
        .toBeInTheDocument();
      await t.assertRoomRead(hq, await rooms("designers"));

      await broadcastUnreadNotice(await rooms("designers"), {
        to: await users("kevin"),
        at: Time.current(),
      });
      await t.assertRoomUnread(hq, await rooms("designers"));
    });
  });

  it("a message after a read in the same second marks the room unread", async () => {
    const room = await rooms("designers");
    const user = await users("jz");
    await t.joinRoom(page, await rooms("hq"));
    const readAt = Time.current().change({ usec: 100_000 }) as Time;

    await broadcastUnreadNotice(room, { to: user, at: readAt.minus(1) as Time });
    await t.assertRoomUnread(page, room);
    await (ActionCable.server() as Server).broadcast(`user_${user.id}_reads`, {
      room_id: room.id,
      at: readAt.toF(),
    });
    await t.assertRoomRead(page, room);

    await broadcastUnreadNotice(room, { to: user, at: readAt.plus(0.2) });
    await t.assertRoomUnread(page, room);
  });
});
