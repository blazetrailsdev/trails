import { ApplicationController } from "../application-controller.ts";
import { User } from "../../models/user.ts";

export class BansController extends ApplicationController {
  declare user: User;

  static {
    this.beforeAction(":ensureCanAdminister");
    this.beforeAction(":setUser");
  }

  async create(): Promise<void> {
    await this.user.ban();
    await this.redirectTo(this.user);
  }

  async destroy(): Promise<void> {
    await this.user.unban();
    await this.redirectTo(this.user);
  }

  private async setUser(): Promise<void> {
    this.user = await User.find(this.params.get("user_id"));
  }
}
