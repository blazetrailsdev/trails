import { deepTransformKeys } from "@blazetrails/activesupport";
import { ApplicationController } from "./application-controller.js";

export class InertiaPropTransformerController extends ApplicationController {
  static {
    this.inertiaConfig({
      propTransformer: ({ props }) =>
        deepTransformKeys(props, (key) => String(key).toUpperCase()) as Record<string, unknown>,
    });
  }

  async justProps(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      props: {
        lower_prop: "lower_value",
        parent_hash: {
          lower_child_prop: "lower_child_value",
        },
      },
    });
  }

  async propsAndMeta(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      props: {
        lower_prop: "lower_value",
      },
      meta: [{ name: "description", content: "Don't transform me!" }],
    });
  }

  async noProps(): Promise<void> {
    await this.render({ inertia: "TestComponent" });
  }
}
