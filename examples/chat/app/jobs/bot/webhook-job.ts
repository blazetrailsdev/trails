import type { Message } from "../../models/message.ts";
import type { User } from "../../models/user.ts";
import { ApplicationJob } from "../application-job.ts";

export class WebhookJob extends ApplicationJob {
  async perform(bot: User, message: Message): Promise<void> {
    await bot.deliverWebhook(message);
  }
}
