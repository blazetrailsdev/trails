import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationController } from "./application-controller.js";

export class AdminsController extends ApplicationController {
  static {
    constSet(TopLevel, "AdminsController", this);
    this.beforeAction(":authenticateAdminBang");
  }

  index(): void {}
}
