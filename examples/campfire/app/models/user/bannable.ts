import { defineModule, included } from "@blazetrails/activesupport";
import type { Base } from "@blazetrails/activerecord";
import type { User } from "../user.ts";
import { RemoveBannedContentJob } from "../../jobs/remove-banned-content-job.ts";

export const Bannable = defineModule(
  {
    [included](base: typeof Base): void {
      // Administrators still see banned users, so they can lift the ban.
      base.scope("visibleTo", function (user: User) {
        return user.isCanAdminister()
          ? this.where({ status: ["active", "banned"] })
          : (this as unknown as { active(): unknown }).active();
      });
    },

    async ban(this: User): Promise<void> {
      await this.transaction(async () => {
        await this.createBansFromSessions();
        await this.applyBan();
        await this.bannedBang();
      });
    },

    async unban(this: User): Promise<void> {
      await this.transaction(async () => {
        await this.bans.deleteAll();
        await this.activeBang();
      });
    },

    async removeBannedContentLater(this: User): Promise<void> {
      await RemoveBannedContentJob.performLater(this);
    },

    async removeBannedContent(this: User): Promise<void> {
      for (const message of await this.messages.toArray()) {
        await message.destroy();
        await message.broadcastRemove();
      }
    },
  },
  undefined,
  {
    async createBansFromSessions(this: User): Promise<void> {
      const ips = ((await this.sessions.pluck("ip_address")) as (string | null)[]).filter(
        (ip): ip is string => ip != null && ip.trim() !== "",
      );
      for (const ip of [...new Set(ips)]) {
        await this.bans.createBang({ ip_address: ip });
      }
    },

    async applyBan(this: User): Promise<void> {
      await this.closeRemoteConnections();
      await this.sessions.deleteAll();
      await this.removeBannedContentLater();
    },
  },
);
