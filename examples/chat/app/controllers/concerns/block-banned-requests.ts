import { defineModule, included } from "@blazetrails/activesupport";
import type { ActionController } from "@blazetrails/actionpack";
import { Ban } from "../../models/ban.ts";

export const BlockBannedRequests = defineModule(
  {
    [included](base: typeof ActionController.Base): void {
      base.beforeAction(":rejectBannedIp", { unless: ":isSafeRequest" });
    },
  },
  undefined,
  {
    /** @internal */
    async rejectBannedIp(this: ActionController.Base): Promise<void> {
      if (await Ban.isBanned(this.request.remoteIp)) await this.head(":too_many_requests");
    },

    /** @internal */
    isSafeRequest(this: ActionController.Base): boolean {
      return this.request.isGet() || this.request.isHead();
    },
  },
);
