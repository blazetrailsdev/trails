import { Time } from "@blazetrails/date";
import { ApplicationController } from "../application-controller.ts";
import { Authenticator } from "./authenticator.ts";

/** "Show my code": what an authenticator app would show. A real app must never do this. */
export class AuthenticatorCodesController extends ApplicationController {
  declare email: string;
  declare codes: string[];

  static {
    this.beforeAction(":noStore");
  }

  /** Notes who is signed in, since the code is next needed while signed out. */
  async create(): Promise<void> {
    const account = await this.currentTwoFactorUser();
    if (account != null) await this.session.set(Authenticator.KEY, account.id);

    const user = await Authenticator.find(this.session);
    if (user == null) {
      await this.redirectTo(this.twoFactorUserRootPath(), {
        alert: "Sign in and set up two-factor first.",
        flash: { lang: "en" },
      });
      return;
    }

    const now = Time.now();
    this.email = user.email;
    this.codes = [now, now.plus(30)].map((time) => user.otp().at(time));
  }
}
