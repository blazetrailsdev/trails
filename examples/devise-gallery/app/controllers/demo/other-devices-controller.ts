import { Devise } from "@blazetrails/devise";
import { ApplicationController } from "../application-controller.ts";

/** "Sign in on another device": gives the account the session id that a newer sign-in would. */
export class OtherDevicesController extends ApplicationController {
  static {
    this.beforeAction(":authenticateAdminBang");
  }

  /** Renders, since a redirect would itself be the next request, and end the session. */
  async create(): Promise<void> {
    await (await this.currentAdmin())!.updateUniqueSessionIdBang(Devise.friendlyToken());
  }
}
