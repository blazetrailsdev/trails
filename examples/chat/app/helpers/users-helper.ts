import type { SafeBuffer } from "@blazetrails/activesupport";
import type { ViewHost } from "../../lib/trails-ext/view-host.ts";

export const UsersHelper = {
  async buttonToDirectRoomWith(this: ViewHost, user: { id: unknown }): Promise<SafeBuffer> {
    return await this.buttonTo(
      (this.roomsDirectsPath as (o: object) => string)({ userIds: [user.id] }),
      { class: "btn btn--primary full-width txt--large" },
      () => this.viteImageTag("images/messages.svg"),
    );
  },
};
