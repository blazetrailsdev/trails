import { ApplicationController } from "./application-controller.js";

export class InertiaMetaTitleTemplateInvalidController extends ApplicationController {
  static {
    this.inertiaConfig({ metaTitleTemplate: "%s - Inertia App" as never });
  }

  async basic(): Promise<void> {
    await this.render({ inertia: "TestComponent", meta: [{ title: "The Page" }] });
  }
}
