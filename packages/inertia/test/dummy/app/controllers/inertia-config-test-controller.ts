import { ApplicationController } from "./application-controller.js";

export class InertiaConfigTestController extends ApplicationController {
  static {
    this.inertiaConfig({
      deepMergeSharedData: true,
      ssrEnabled: true,
      ssrUrl: "http://localhost:7777",
      layout: "test",
      version: "1.0",
      encryptHistory: false,
    });

    this.inertiaConfig({ version: "2.0" });
  }

  async configuration(): Promise<void> {
    await this.render({ json: this.inertiaConfiguration()["options"] });
  }
}
