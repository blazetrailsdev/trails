import type { Parameters } from "@blazetrails/actionpack";
import { ApplicationController } from "../application-controller.ts";
import { User, type UserRelation } from "../../models/user.ts";

export class BotsController extends ApplicationController {
  declare bots: UserRelation;
  declare bot: User;

  static {
    this.beforeAction(":ensureCanAdminister");
    this.beforeAction(":setBot", { only: ["edit", "update", "destroy"] });
  }

  async index(): Promise<void> {
    this.bots = User.activeBots().ordered();
  }

  async new(): Promise<void> {
    this.bot = User.activeBots().new();
  }

  async create(): Promise<void> {
    await User.createBotBang(this.botParams() as never);
    await this.redirectTo(this.accountBotsUrl());
  }

  async edit(): Promise<void> {}

  async update(): Promise<void> {
    await this.bot.updateBotBang(this.botParams() as never);
    await this.redirectTo(this.accountBotsUrl());
  }

  async destroy(): Promise<void> {
    await this.bot.deactivate();
    await this.redirectTo(this.accountBotsUrl());
  }

  private async setBot(): Promise<void> {
    this.bot = await User.activeBots().find(this.params.get("id"));
  }

  private botParams(): Parameters {
    return (this.params.require("user") as Parameters).permit("name", "avatar", "webhook_url");
  }
}
