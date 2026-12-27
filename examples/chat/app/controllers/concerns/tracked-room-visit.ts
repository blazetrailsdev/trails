import { defineModule, included } from "@blazetrails/activesupport";
import type { ActionController } from "@blazetrails/actionpack";
import { Current } from "../../models/current.ts";
import type { Room } from "../../models/room.ts";

type Host = ActionController.Base & { room: Room; defaultRoom(): Promise<Room | null> };

export const TrackedRoomVisit = defineModule(
  {
    [included](base: typeof ActionController.Base): void {
      base.helperMethod("lastRoomVisited");
    },
  },
  undefined,
  {
    rememberLastRoomVisited(this: Host): void {
      this.cookies().permanent.set("last_room", this.room.id);
    },

    async lastRoomVisited(this: Host): Promise<Room | null> {
      return (
        (await Current.user!.rooms.findBy({ id: this.cookies().get("last_room") })) ??
        (await this.defaultRoom())
      );
    },

    /** @internal */
    async defaultRoom(this: Host): Promise<Room | null> {
      return await (
        Current.user!.rooms as unknown as { original(): Promise<Room | null> }
      ).original();
    },
  },
);
