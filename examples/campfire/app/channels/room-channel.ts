import type { Room } from "../models/room.ts";
import { Channel } from "./application-cable/channel.ts";

export class RoomChannel extends Channel {
  protected room: Room | null = null;

  protected override async subscribed(): Promise<void> {
    if ((this.room = await this.findRoom())) {
      this.streamFor(this.room);
    } else {
      this.reject();
    }
  }

  private async findRoom(): Promise<Room | null> {
    return await this.currentUser().rooms.findBy({ id: this.params.get("room_id") });
  }
}
