import { ApplicationController } from "../../application-controller.ts";
import { User } from "../../../models/user.ts";

export class KeysController extends ApplicationController {
  static {
    this.beforeAction(":ensureCanAdminister");
  }

  async update(): Promise<void> {
    await (await User.activeBots().find(this.params.get("bot_id"))).resetBotKey();
    await this.redirectTo(this.accountBotsUrl());
  }
}
