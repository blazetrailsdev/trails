import { ApplicationController } from "../application-controller.ts";

/**
 * Lets an account that signed up through a provider choose a password. It sends Devise's own message
 * for a forgotten one, and signs out, since Devise opens that link only to a visitor.
 */
export class PasswordMessagesController extends ApplicationController {
  static {
    this.beforeAction(":authenticateEverythingBang");
  }

  async create(): Promise<void> {
    const account = (await this.currentEverything())!;
    await account.sendResetPasswordInstructions();
    await this.signOut("everything");
    const notice = `We sent ${account.email} a link to set a password, and signed you out, since it opens only then.`;
    await this.redirectTo(this.everythingRootPath(), { notice, flash: { lang: "en" } });
  }
}
