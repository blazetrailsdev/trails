import { ApplicationController } from "./application-controller.js";

export class InertiaDevtoolsImplicitController extends ApplicationController {
  static {
    this.inertiaConfig({ defaultRender: true });
    this.aroundAction(":wrap");
  }

  show(): void {}

  /** @internal */
  private async wrap(block: () => Promise<void>): Promise<void> {
    await block();
  }
}
