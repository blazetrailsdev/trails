import type { MessageDelivery } from "@blazetrails/actionmailer";
import { ApplicationMailer } from "./application-mailer.ts";

export class DemoMailer extends ApplicationMailer {
  declare static hello: () => MessageDelivery;

  async hello(): Promise<void> {
    await this.mail({ to: "visitor@example.com", subject: "Hello from the Devise gallery" });
  }
}
