import { ActionCable } from "@blazetrails/actioncable";
import { ActiveSupportJSON } from "@blazetrails/activesupport";
import type { Message } from "../message.ts";
import { UnreadRoomsChannel } from "../../channels/unread-rooms-channel.ts";
import { BroadcastUnreadRoomJob } from "../../jobs/message/broadcast-unread-room-job.ts";

export const Broadcasts = {
  async broadcastCreate(this: Message): Promise<void> {
    const room = await this.room;
    await this.broadcastAppendTo(room, "messages", { target: [room, "messages"] });
    await this.broadcastUnreadRoomLater();
  },

  async broadcastRemove(this: Message): Promise<void> {
    await this.broadcastRemoveTo(await this.room, "messages");
  },

  // Fanned out to the room's members rather than published on one global stream, so
  // that the timing of activity in a room only reaches people who are in it. Of those,
  // only the ones who still have it unread or are in it now: by the time this runs,
  // someone may have opened the room and moved on, and would see it marked unread again.
  async broadcastUnreadRoom(this: Message): Promise<void> {
    const room = await this.room;
    const payload = ActiveSupportJSON.encode({
      roomId: room.id,
      at: this.created_at.getTime() / 1000,
    });

    const userIds = (await room.memberships
      .unread()
      .or(room.memberships.connected())
      .pluck("user_id")) as number[];
    for (const userId of userIds) {
      await ActionCable.server.broadcast(UnreadRoomsChannel.streamNameFor(userId), payload, {
        coder: null,
      });
    }
  },

  // The fanout is one publish per member, which in a big room takes far longer than the
  // rest of posting a message, so it runs in a job rather than while the poster waits.
  /** @internal */
  async broadcastUnreadRoomLater(this: Message): Promise<void> {
    await BroadcastUnreadRoomJob.performLater(this);
  },
};
