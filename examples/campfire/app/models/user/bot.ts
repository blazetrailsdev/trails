import { defineModule, included, isPresent, extend } from "@blazetrails/activesupport";
import { SecureRandom } from "@blazetrails/ruby-compat";
import type { Base } from "@blazetrails/activerecord";
import type { Message } from "../message.ts";
import type { User } from "../user.ts";
import { WebhookJob } from "../../jobs/bot/webhook-job.ts";

type UserClass = typeof Base & {
  activeBots(): { findBy(attrs: Record<string, unknown>): Promise<User | null> };
  generateBotToken(): string;
};

export const ClassMethods = {
  async createBotBang(this: UserClass, attributes: Record<string, unknown>): Promise<User> {
    const botToken = this.generateBotToken();
    const { webhook_url: webhookUrl, ...rest } = attributes;

    const { User } = await import("../user.ts");
    const user = (await User.createBang({ ...rest, bot_token: botToken, role: "bot" })) as User;
    if (webhookUrl) await user.createWebhookBang({ url: webhookUrl });
    return user;
  },

  async authenticateBot(this: UserClass, botKey: string): Promise<User | null> {
    const [botId, botToken] = botKey.split("-");
    if (isPresent(botToken))
      return await this.activeBots().findBy({ id: botId, bot_token: botToken });
    return null;
  },

  generateBotToken(): string {
    return SecureRandom.alphanumeric(12);
  },
};

export const Bot = defineModule(
  {
    [included](base: typeof Base): void {
      base.scope("activeBots", function () {
        return (this as unknown as { active(): { where(a: object): unknown } })
          .active()
          .where({ role: "bot" });
      });
      base.scope("withoutBots", function () {
        return this.where().not({ role: "bot" });
      });
      base.hasOne("webhook", { dependent: "delete" });
      extend(base, ClassMethods);
    },

    async updateBotBang(this: User, attributes: Record<string, unknown>): Promise<void> {
      await this.transaction(async () => {
        const { webhook_url: webhookUrl, ...rest } = attributes;
        await this.updateWebhookUrlBang(webhookUrl as string | null | undefined);
        await this.updateBang(rest);
      });
    },

    botKey(this: User): string {
      return `${this.id}-${this.bot_token}`;
    },

    async resetBotKey(this: User): Promise<void> {
      await this.updateBang({ bot_token: (this.constructor as UserClass).generateBotToken() });
    },

    async webhookUrl(this: User): Promise<string | null> {
      return (await this.webhook)?.url ?? null;
    },

    async deliverWebhookLater(this: User, message: Message): Promise<void> {
      if (await this.webhook) await WebhookJob.performLater(this, message);
    },

    async deliverWebhook(this: User, message: Message): Promise<unknown> {
      return await (await this.webhook)!.deliver(message);
    },
  },
  undefined,
  {
    async updateWebhookUrlBang(this: User, url: string | null | undefined): Promise<void> {
      const webhook = await this.webhook;
      if (isPresent(url)) {
        if (!(webhook && (await webhook.updateBang({ url }))))
          await this.createWebhookBang({ url });
      } else {
        await webhook?.destroy();
      }
    },
  },
);
