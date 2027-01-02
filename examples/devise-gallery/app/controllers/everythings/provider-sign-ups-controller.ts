import { Rollback } from "@blazetrails/activerecord";
import { Everything } from "../../models/everything.ts";
import { Identity } from "../../models/identity.ts";
import { PendingLogin, type Login } from "../../models/pending-login.ts";
import { ApplicationController } from "../application-controller.ts";

const flash = { lang: "en" };

/** Asks for the email that the provider did not send. */
export class ProviderSignUpsController extends ApplicationController {
  declare login: Login;
  declare email: string;
  declare errors: string[];

  static {
    this.beforeAction(":setLogin");
  }

  new(): void {
    this.email = "";
    this.errors = [];
  }

  /**
   * Whoever typed the email has not proved that it is theirs, so the account waits for a confirmation. It
   * replaces an account nobody could confirm, which an email with a mistake in it leaves behind.
   */
  async create(): Promise<void> {
    const email = String(this.params.get("email") ?? "");
    const { provider, uid } = this.login;
    const everything = Everything.fromLogin({ provider, uid, email, isEmailVerified: false });
    await Everything.transaction(async () => {
      const earlier = await (await Identity.findBy({ provider, uid }))?.everything;
      if (earlier?.isNeverUsed()) await earlier.destroyBang();
      if (!(await everything.save())) throw new Rollback();
    });
    if (everything.isPersisted()) {
      await PendingLogin.clear(this.session);
      const notice = "We sent you a message with a link. Follow it, and then sign in the same way.";
      return void (await this.redirectTo(this.everythingRootPath(), { notice, flash }));
    }
    this.email = email;
    this.errors = everything.errors.fullMessages;
    await this.render({ action: "new", status: ":unprocessable_content" });
  }

  async setLogin(): Promise<void> {
    const login =
      (await this.currentEverything()) == null ? await PendingLogin.find(this.session, null) : null;
    if (login == null) {
      const alert = "There is no login that needs an email. Start again from here.";
      return void (await this.redirectTo(this.everythingRootPath(), { alert, flash }));
    }
    this.login = login;
  }
}
