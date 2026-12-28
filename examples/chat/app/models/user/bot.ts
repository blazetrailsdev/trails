import { defineModule, included, isPresent, extend } from "@blazetrails/activesupport";
import { SecureRandom } from "@blazetrails/ruby-compat";
import { ActionController, type Parameters } from "@blazetrails/actionpack";
import { hashDelete } from "@blazetrails/ruby-compat/hash";
import type { Base } from "@blazetrails/activerecord";
import type { Message } from "../message.ts";
import type { User } from "../user.ts";
import { WebhookJob } from "../../jobs/bot/webhook-job.ts";

type UserClass = typeof Base & {
  activeBots(): { findBy(attrs: Record<string, unknown>): Promise<User | null> };
  generateBotToken(): string;
};

type Attributes = Parameters | Record<string, unknown>;

function deleteAttribute(attributes: Attributes, key: string): unknown {
  return attributes instanceof ActionController.Parameters
    ? attributes.delete(key)
    : hashDelete(attributes, key);
}

export const ClassMethods = {
  async createBotBang(this: UserClass, attributes: Attributes): Promise<User> {
    const botToken = this.generateBotToken();
    const webhookUrl = deleteAttribute(attributes, "webhook_url");

    const { User } = await import("../user.ts");
    const user = (await User.createBang({
      ...(attributes instanceof ActionController.Parameters ? attributes.toHash() : attributes),
      bot_token: botToken,
      role: "bot",
    })) as User;
    if (webhookUrl != null) await user.createWebhookBang({ url: webhookUrl });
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

    async updateBotBang(this: User, attributes: Attributes): Promise<void> {
      await this.transaction(async () => {
        await this.updateWebhookUrlBang(
          deleteAttribute(attributes, "webhook_url") as string | null | undefined,
        );
        await this.updateBang(attributes);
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
    /** @internal */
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
