import { defineModule, included } from "@blazetrails/activesupport";
import type { ActionController } from "@blazetrails/actionpack";
import { Current } from "../../models/current.ts";
import type { Membership } from "../../models/membership.ts";
import type { Room } from "../../models/room.ts";

type Host = ActionController.Base & { membership: Membership; room: Room };

export const RoomScoped = defineModule(
  {
    [included](base: typeof ActionController.Base): void {
      base.beforeAction(":setRoom");
    },
  },
  undefined,
  {
    /** @internal */
    async setRoom(this: Host): Promise<void> {
      this.membership = await Current.user!.memberships.findByBang({
        room_id: this.params.get("room_id"),
      });
      this.room = await this.membership.room;
    },
  },
);
