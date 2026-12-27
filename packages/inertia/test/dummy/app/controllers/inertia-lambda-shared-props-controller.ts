import { ApplicationController } from "./application-controller.js";

export class InertiaLambdaSharedPropsController extends ApplicationController {
  static {
    this.inertiaShare({
      someProperty: () => ({
        property_a: "some value",
        property_b: "this value",
      }),
    });
  }

  async lamdaSharedProps(): Promise<void> {
    await this.render({
      inertia: "ShareTestComponent",
      props: { property_c: "some other value" },
    });
  }
}
