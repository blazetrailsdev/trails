import type { Page } from "@blazetrails/geared-pagination";
import type { Parameters } from "@blazetrails/actionpack";
import { Controller as GearedPagination } from "@blazetrails/geared-pagination";
import { ApplicationController } from "./application-controller.ts";
import { Current } from "../models/current.ts";
import type { Account } from "../models/account.ts";
import { User, type UserRelation } from "../models/user.ts";

export class AccountsController extends ApplicationController {
  declare account: Account;
  declare administrators: UserRelation;
  declare page: Page;

  static {
    this.beforeAction(":ensureCanAdminister", { only: "update" });
    this.beforeAction(":setAccount");
  }

  async edit(): Promise<void> {
    const users = User.visibleTo(Current.user!).ordered();
    this.administrators = users.administrator();
    GearedPagination.setPageAndExtractPortionFrom.call(this, users.member(), { perPage: 500 });
  }

  async update(): Promise<void> {
    await this.account.updateBang(this.accountParams());
    await this.redirectTo(this.editAccountUrl(), { notice: "✓" });
  }

  private async setAccount(): Promise<void> {
    this.account = (await Current.account())!;
  }

  private accountParams(): Parameters {
    return (this.params.require("account") as Parameters).permit("name", "logo", { settings: {} });
  }
}
