import { including } from "@blazetrails/activesupport";
import { RoomsController } from "../rooms-controller.ts";
import { Current } from "../../models/current.ts";
import type { Room } from "../../models/room.ts";
import { Direct } from "../../models/rooms/direct.ts";
import { User } from "../../models/user.ts";

export class DirectsController extends RoomsController {
  static {
    this.beforeAction(":setRoom", { only: ["edit", "destroy"] });
  }

  async new(): Promise<void> {
    this.room = new Direct();
  }

  async create(): Promise<void> {
    const room = await Direct.findOrCreateFor((await this.selectedUsers().toArray()) as User[]);

    await this.broadcastCreateRoom(room);
    await this.redirectTo(this.roomUrl(room));
  }

  async edit(): Promise<void> {}

  private selectedUsers(): ReturnType<typeof User.where> {
    return User.where({ id: including(this.selectedUsersIds(), Current.user!.id) });
  }

  private selectedUsersIds(): unknown[] {
    return this.params.fetch("user_ids", []) as unknown[];
  }

  private async broadcastCreateRoom(room: Room): Promise<void> {
    for (const membership of await room.memberships.toArray()) {
      await (
        membership as unknown as { broadcastPrependTo(...args: unknown[]): Promise<void> }
      ).broadcastPrependTo(await membership.user, "rooms", {
        target: "direct_rooms",
        partial: "users/sidebars/rooms/direct",
      });
    }
  }

  /** @internal */
  override async ensureCanAdminister(): Promise<void> {
    return;
  }

  protected override roomScope(): { findBy(attrs: Record<string, unknown>): Promise<Room | null> } {
    return (
      Current.user!.rooms as unknown as { directs(): ReturnType<RoomsController["roomScope"]> }
    ).directs();
  }
}
