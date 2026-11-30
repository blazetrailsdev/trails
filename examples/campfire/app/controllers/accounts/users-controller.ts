import type { Page } from "@blazetrails/geared-pagination";
import { presenceIn } from "@blazetrails/activesupport";
import type { Parameters } from "@blazetrails/actionpack";
import { Controller as GearedPagination } from "@blazetrails/geared-pagination";
import { ApplicationController } from "../application-controller.ts";
import { Current } from "../../models/current.ts";
import { User } from "../../models/user.ts";

export class UsersController extends ApplicationController {
  declare user: User;
  declare page: Page;

  static {
    this.beforeAction(":ensureCanAdminister", ":setUser", { only: ["update", "destroy"] });
  }

  async index(): Promise<void> {
    GearedPagination.setPageAndExtractPortionFrom.call(
      this,
      User.visibleTo(Current.user!).ordered().member(),
      { perPage: 500 },
    );
  }

  async update(): Promise<void> {
    await this.user.update(this.roleParams());
    await this.redirectTo(this.editAccountUrl());
  }

  async destroy(): Promise<void> {
    await this.user.deactivate();
    await this.redirectTo(this.editAccountUrl());
  }

  private async setUser(): Promise<void> {
    this.user = await User.active().find(this.params.get("user_id") ?? this.params.get("id"));
  }

  private roleParams(): Record<string, unknown> {
    return {
      role:
        presenceIn((this.params.require("user") as Parameters).get("role"), [
          "member",
          "administrator",
        ]) ?? "member",
    };
  }
}
