import { camelize } from "@blazetrails/activesupport";
import { ApplicationController } from "./application-controller.js";

export class TransformedInertiaRailsMimicController extends ApplicationController {
  static {
    this.inertiaConfig({
      defaultRender: true,
      componentPathResolver: ({ path, action }) =>
        `${camelize(path!)}/${camelize(action.replaceAll("-", "_"))}`,
    });
  }

  renderTest(): void {}
}
