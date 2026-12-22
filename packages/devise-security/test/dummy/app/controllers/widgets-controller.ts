import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationController } from "./application-controller.js";

export class WidgetsController extends ApplicationController {
  static {
    constSet(TopLevel, "WidgetsController", this);
    this.beforeAction(":authenticateUserBang");
  }

  async show(): Promise<void> {
    await this.render({ plain: "success" });
  }
}
