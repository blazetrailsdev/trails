import { include, inquiry } from "@blazetrails/activesupport";
import { ApplicationController } from "../application-controller.ts";
import { RoomScoped } from "../concerns/room-scoped.ts";
import type { Membership } from "../../models/membership.ts";
import type { Room } from "../../models/room.ts";

type InvolvementMembership = Membership & {
  isInvolvedInInvisible(): boolean;
  readonly involvementPreviouslyWas: string | null;
};

export class InvolvementsController extends ApplicationController {
  declare membership: Membership;
  declare room: Room;
  declare involvement: string;

  static {
    include(this, RoomScoped);
  }

  async show(): Promise<void> {
    this.involvement = this.membership.involvement;
  }

  async update(): Promise<void> {
    await this.membership.updateBang({ involvement: this.params.get("involvement") });

    await this.broadcastVisibilityChanges();
    await this.redirectTo(this.roomInvolvementUrl(this.room));
  }

  private async broadcastVisibilityChanges(): Promise<void> {
    const membership = this.membership as InvolvementMembership;
    if (this.room.isDirect()) {
      return;
    } else if (membership.isInvolvedInInvisible()) {
      await this.broadcastRemoveTo(await membership.user, "rooms", { target: [this.room, "list"] });
    } else if (inquiry.call(String(membership.involvementPreviouslyWas)).isInvisible()) {
      await this.broadcastPrependTo(await membership.user, "rooms", {
        target: "shared_rooms",
        partial: "users/sidebars/rooms/shared",
        locals: { room: this.room },
      });
    }
  }
}
