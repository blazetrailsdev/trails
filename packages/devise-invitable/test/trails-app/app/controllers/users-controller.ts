import { minutes } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel, rbFSend } from "@blazetrails/ruby-compat/object";
import { ApplicationController } from "./application-controller.js";

export class UsersController extends ApplicationController {
  static {
    this.beforeAction(":authenticateUserBang");
  }

  async index(): Promise<void> {
    ((await rbFSend(this, "userSession")) as Record<string, unknown>).cart = "Cart";
  }

  async expire(): Promise<void> {
    ((await rbFSend(this, "userSession")) as Record<string, unknown>).last_request_at = minutes(31)
      .ago()
      .utc();
    await this.render({ plain: "User will be expired on next request" });
  }
}

constSet(TopLevel, "UsersController", UsersController);
