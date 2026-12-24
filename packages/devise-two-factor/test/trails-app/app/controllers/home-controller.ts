import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationController } from "./application-controller.js";

export class HomeController extends ApplicationController {
  static {
    this.beforeAction(":authenticateUserBang", { only: "user" });
    this.beforeAction(":authenticateAdminBang", { only: "admin" });
    this.beforeAction(":authenticateBypassUserBang", { only: "bypassUser" });
  }

  async index(): Promise<void> {
    await this.render({ plain: "public" });
  }

  async user(): Promise<void> {
    await this.render({ plain: "signed in" });
  }

  async admin(): Promise<void> {
    await this.render({ plain: "signed in" });
  }

  async bypassUser(): Promise<void> {
    await this.render({ plain: "signed in" });
  }
}

constSet(TopLevel, "HomeController", HomeController);
