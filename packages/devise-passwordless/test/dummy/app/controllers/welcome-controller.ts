import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationController } from "./application-controller.js";

export class WelcomeController extends ApplicationController {
  static {
    constSet(TopLevel, "WelcomeController", this);
  }

  index(): void {}
}
