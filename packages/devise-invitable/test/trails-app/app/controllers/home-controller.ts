import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationController } from "./application-controller.js";

export class HomeController extends ApplicationController {
  index(): void {}
}

constSet(TopLevel, "HomeController", HomeController);
