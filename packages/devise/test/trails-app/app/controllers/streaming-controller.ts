import { ActionController } from "@blazetrails/actionpack";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationController } from "./application-controller.js";

export class StreamingController extends ApplicationController {
  static {
    constSet(TopLevel, "StreamingController", this);
    include(this, ActionController.Live);

    this.beforeAction(":authenticateUserBang");
  }

  async index(): Promise<void> {
    await this.render({ body: "Index" });
  }
}
