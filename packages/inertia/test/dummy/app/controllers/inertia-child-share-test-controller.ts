import { InertiaShareTestController } from "./inertia-share-test-controller.js";

export class InertiaChildShareTestController extends InertiaShareTestController {
  static {
    this.inertiaShare({ name: "No Longer Brandon" });
  }

  async shareWithInherited(): Promise<void> {
    await this.render({ inertia: "ShareTestComponent" });
  }
}
