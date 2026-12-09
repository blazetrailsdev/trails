import { Channel } from "./application-cable/channel.ts";

export class UnreadRoomsChannel extends Channel {
  static streamNameFor(userId: unknown): string {
    return `user_${userId}_unreads`;
  }

  protected override subscribed(): void {
    this.streamFrom(UnreadRoomsChannel.streamNameFor(this.currentUser().id));
  }
}
