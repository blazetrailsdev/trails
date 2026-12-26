import type { ActionController } from "@blazetrails/actionpack";
import { ApplicationController } from "./application-controller.js";

export class InertiaRailsMimicController extends ApplicationController {
  declare name: string;
  declare sport: string;

  static {
    this.inertiaConfig({
      defaultRender(this: ActionController.Base) {
        return this.actionName === "defaultRenderTest";
      },
    });
    this.useInertiaInstanceProps();
  }

  async instancePropsTest(): Promise<void> {
    this.name = "Brandon";
    this.sport = "hockey";

    await this.render({ inertia: "TestComponent" });
  }

  defaultRenderTest(): void {
    this.name = "Brian";
  }

  async providedPropsTest(): Promise<void> {
    this.name = "Brian";

    await this.render({
      inertia: "TestComponent",
      props: {
        sport: "basketball",
      },
    });
  }

  async defaultComponentTest(): Promise<void> {
    await this.render({ inertia: true });
  }

  async defaultComponentWithPropsTest(): Promise<void> {
    await this.render({ inertia: { my: "props" } });
  }

  async defaultComponentWithDuplicatedPropsTest(): Promise<void> {
    await this.render({ inertia: { my: "props" }, props: { another: "prop" } });
  }
}
