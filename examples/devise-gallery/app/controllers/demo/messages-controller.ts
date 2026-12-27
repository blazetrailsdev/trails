import { ApplicationController } from "../application-controller.ts";
import { DemoMailer } from "../../mailers/demo-mailer.ts";

export class MessagesController extends ApplicationController {
  async create(): Promise<void> {
    await DemoMailer.hello().deliverNow();
    await this.redirectTo(this.letterOpenerPath(), {
      notice: "Message sent. Look for a new browser tab.",
      flash: { lang: "en" },
    });
  }
}
