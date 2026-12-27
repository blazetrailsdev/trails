import "../../../constants.controller-ember-cli-ember-controller.generated.js";
import { ActionController } from "@blazetrails/actionpack";
import { constSet, include, rbModAncestors } from "@blazetrails/ruby-compat/include";
import { constGet, rbAutoloadLoad } from "@blazetrails/ruby-compat/variable";
import { EmberCli } from "../../../ember-cli.js";
import { EmberTrailsHelper } from "../../helpers/ember-trails-helper.js";

await rbAutoloadLoad(Object, "ApplicationController");

export class EmberController extends (constGet(
  Object,
  "ApplicationController",
) as typeof ActionController.Base) {
  static {
    constSet(EmberCli, "EmberController", this);

    if (!rbModAncestors(this).includes(ActionController.Base)) {
      for (const controllerModule of ActionController.Base.MODULES.filter(
        (mod) => !ActionController.API.MODULES.includes(mod),
      )) {
        include(this, controllerModule);
      }

      this.helper(EmberTrailsHelper);
    }
  }

  async index(): Promise<void> {
    await this.render({ layout: false });
  }
}
