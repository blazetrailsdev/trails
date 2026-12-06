import { Channel } from "./application-cable/channel.ts";

export class ReadRoomsChannel extends Channel {
  protected override subscribed(): void {
    this.streamFrom(`user_${this.currentUser().id}_reads`);
  }
}
