import { describe, expect, it } from "vitest";
import { ActionCable } from "@blazetrails/actioncable";
import { sole } from "@blazetrails/activesupport/core-ext/enumerable";
import type { TestCase as ChannelTestCase } from "@blazetrails/actioncable/channel/test-case";
import { ChatChannelTestCase, fixture, useTestCase } from "../test-helper.ts";
import { UnreadRoomsChannel } from "../../app/channels/unread-rooms-channel.ts";
import { BroadcastUnreadRoomJob } from "../../app/jobs/message/broadcast-unread-room-job.ts";
import type { Message } from "../../app/models/message.ts";
import type { Room } from "../../app/models/room.ts";
import type { User } from "../../app/models/user.ts";

const rooms = (label: string) => fixture<Room>("rooms", label);
const users = (label: string) => fixture<User>("users", label);

class UnreadRoomsChannelTest extends ChatChannelTestCase {
  static {
    (this as unknown as typeof ChannelTestCase).tests(UnreadRoomsChannel);
  }
}
type T = UnreadRoomsChannelTest & ChannelTestCase & ChatChannelTestCase;

describe("UnreadRoomsChannelTest", () => {
  const tc = useTestCase(UnreadRoomsChannelTest);
  const t = () => tc() as T;

  const pubsub = () =>
    (ActionCable.server() as { pubsub: { broadcasts(stream: string): string[] } }).pubsub;

  async function captureUnreadBroadcastsFor(
    user: User,
    block: () => Promise<unknown>,
  ): Promise<unknown[]> {
    t().stubConnection({ currentUser: user });
    await t().subscribe();

    const stream = sole(t().subscription!.streams);
    const before = pubsub().broadcasts(stream).length;

    await block();

    return pubsub()
      .broadcasts(stream)
      .slice(before)
      .map((broadcast) => JSON.parse(broadcast));
  }

  it("streams only the subscriber's own unread stream", async () => {
    t().stubConnection({ currentUser: await users("jz") });

    await t().subscribe();

    expect(t().subscription!.isConfirmed()).toBeTruthy();
    t().assertHasStream(`user_${(await users("jz")).id}_unreads`);
    expect(t().subscription!.streams).not.toContain("unread_rooms");
  });

  it("an outsider is not told about activity in a room they can't see", async () => {
    const direct = await rooms("bender_and_kevin");
    expect(
      (await direct.users.pluck("id")).includes((await users("jz")).id),
      "jz must be an outsider for this test to mean anything",
    ).toBeFalsy();

    const broadcasts = await captureUnreadBroadcastsFor(await users("jz"), async () => {
      await t().performEnqueuedJobs({ only: BroadcastUnreadRoomJob }, async () => {
        await (
          await direct.messages.createBang({
            body: "Private",
            creator: await users("kevin"),
            client_message_id: "outsider",
          })
        ).broadcastCreate();
      });
    });

    expect(broadcasts).toHaveLength(0);
  });

  it("a member is told about activity in their own room", async () => {
    const direct = await rooms("bender_and_kevin");
    let message: Message | null = null;

    const broadcasts = await captureUnreadBroadcastsFor(await users("kevin"), async () => {
      await t().performEnqueuedJobs({ only: BroadcastUnreadRoomJob }, async () => {
        message = await direct.messages.createBang({
          body: "Private",
          creator: await users("bender"),
          client_message_id: "member",
        });
        await message.broadcastCreate();
      });
    });

    expect(broadcasts).toEqual([
      { roomId: direct.id, at: (message as Message | null)!.created_at.toF() },
    ]);
  });
});
