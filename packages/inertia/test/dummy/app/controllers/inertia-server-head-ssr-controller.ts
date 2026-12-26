import { ApplicationController } from "./application-controller.js";

export class InertiaServerHeadSsrController extends ApplicationController {
  static {
    this.inertiaConfig({ serverHead: true, layout: "meta", ssrEnabled: true, version: "1.0" });
  }

  async basic(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      meta: [{ tagName: "title", innerContent: "The Inertia title" }],
    });
  }
}
