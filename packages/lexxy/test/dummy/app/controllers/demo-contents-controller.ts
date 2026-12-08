import { constSet, TopLevel } from "@blazetrails/ruby-compat";
import { ApplicationController } from "./application-controller.js";

export class DemoContentsController extends ApplicationController {
  async show(): Promise<void> {
    await this.render({ partial: `sandbox/${this.params.get("id")}`, layout: false });
  }
}
constSet(TopLevel, "DemoContentsController", DemoContentsController);
