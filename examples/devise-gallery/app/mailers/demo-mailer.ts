import { ApplicationMailer } from "./application-mailer.ts";

export class DemoMailer extends ApplicationMailer {
  async hello(): Promise<void> {
    await this.mail({ to: "visitor@example.com", subject: "Hello from the Devise gallery" });
  }
}
