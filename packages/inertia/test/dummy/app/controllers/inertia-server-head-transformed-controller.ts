import { camelize, deepTransformKeys } from "@blazetrails/activesupport";
import { ApplicationController } from "./application-controller.js";

export class InertiaServerHeadTransformedController extends ApplicationController {
  static {
    this.inertiaConfig({
      serverHead: true,
      propTransformer: ({ props }) =>
        deepTransformKeys(props, (key) => camelize(String(key), "lower")) as Record<
          string,
          unknown
        >,
    });
  }

  async collision(): Promise<void> {
    this.inertiaMeta().add({ name: "description", content: "Inertia rules" });
    await this.render({ inertia: "TestComponent", props: { head: "an unrelated prop" } });
  }
}
