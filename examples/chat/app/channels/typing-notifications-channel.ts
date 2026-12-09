import { RoomChannel } from "./room-channel.ts";

export class TypingNotificationsChannel extends RoomChannel {
  async start(_data: unknown): Promise<void> {
    await this.broadcastTo(this.room, { action: "start", user: this.currentUserAttributes() });
  }

  async stop(_data: unknown): Promise<void> {
    await this.broadcastTo(this.room, { action: "stop", user: this.currentUserAttributes() });
  }

  private currentUserAttributes(): unknown {
    return this.currentUser().slice("id", "name");
  }
}
