import "../../../constants.controllers-inertia-rails-static-controller.generated.js";
import { ActionController } from "@blazetrails/actionpack";
import { constantize, deepDup } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { constGet, rbAutoloadLoad } from "@blazetrails/ruby-compat/variable";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { InertiaRails } from "../../../namespaces.js";

let parent: object = TopLevel;
for (const name of (InertiaRails.configuration().parentController as string).split("::")) {
  if (name === "") continue;
  await rbAutoloadLoad(parent, name);
  parent = constGet(parent, name) as object;
}

export class StaticController extends (constantize(
  InertiaRails.configuration().parentController as string,
) as typeof ActionController.Base) {
  async static(): Promise<void> {
    if (!(this instanceof ActionController.Base)) {
      throw new ArgumentError(
        "`config.parent_controller` must inherit from ActionController::Base to serve `inertia` routes, " +
          `got ${rbInspect(InertiaRails.configuration().parentController)}`,
      );
    }

    await this.respondTo((format) => {
      format.html(() =>
        this.render({
          inertia: this.params.get("component"),
          props: deepDup(this.request.pathParameters.props) ?? {},
        }),
      );
    });
  }
}
InertiaRails.StaticController = StaticController;
