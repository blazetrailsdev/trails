import { ApplicationController } from "../application-controller.ts";

/** "Expire my password": what an app does to ask for a new password. */
export class ExpiredPasswordsController extends ApplicationController {
  static {
    this.beforeAction(":authenticateAdminBang");
  }

  /** devise-security notes an expired password in the session at sign-in, so this does too. */
  async create(): Promise<void> {
    await (await this.currentAdmin())!.expirePasswordBang();
    const session = (await this.adminSession())!;
    session.password_expired = true;
    await this.redirectTo(this.adminRootPath());
  }
}
