import { Time } from "@blazetrails/date";
import type { Base as Server } from "@blazetrails/actioncable/server/base";
import { ActionCable } from "@blazetrails/actioncable";
import type { Membership } from "../models/membership.ts";
import { RoomChannel } from "./room-channel.ts";

export class PresenceChannel extends RoomChannel {
  static {
    this.onSubscribe(":present", { unless: ":isSubscriptionRejected" });
    this.onUnsubscribe(":absent", { unless: ":isSubscriptionRejected" });
  }

  async present(): Promise<void> {
    await (await this.membership())!.present();

    await this.broadcastReadRoom();
  }

  async absent(): Promise<void> {
    await (await this.membership())!.disconnected();
  }

  async refresh(): Promise<void> {
    await (await this.membership())!.refreshConnection();
  }

  private async membership(): Promise<Membership | null> {
    return await this.room!.memberships.findBy({ user: this.currentUser() });
  }

  private async broadcastReadRoom(): Promise<void> {
    await (ActionCable.server() as Server).broadcast(`user_${this.currentUser().id}_reads`, {
      room_id: (await this.membership())!.room_id,
      at: Time.current().toF(),
    });
  }
}
