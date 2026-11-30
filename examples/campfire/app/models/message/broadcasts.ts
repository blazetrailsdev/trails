import type { Base as Server } from "@blazetrails/actioncable/server/base";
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

  async broadcastUnreadRoom(this: Message): Promise<void> {
    const room = await this.room;
    const payload = ActiveSupportJSON.encode({
      roomId: room.id,
      at: this.created_at.toF(),
    });

    const userIds = (await room.memberships
      .unread()
      .or(room.memberships.connected())
      .pluck("user_id")) as number[];
    for (const userId of userIds) {
      await (ActionCable.server() as Server).broadcast(
        UnreadRoomsChannel.streamNameFor(userId),
        payload,
        {
          coder: null,
        },
      );
    }
  },

  /** @internal */
  async broadcastUnreadRoomLater(this: Message): Promise<void> {
    await BroadcastUnreadRoomJob.performLater(this);
  },
};
