import { ApplicationController } from "./application-controller.js";

export class InertiaServerHeadCustomController extends ApplicationController {
  static {
    this.inertiaConfig({ serverHead: "custom_meta" });
  }

  async basic(): Promise<void> {
    this.inertiaMeta().add({
      name: "description",
      content: "Inertia rules",
      headKey: "first_head_key",
    });
    await this.render({
      inertia: "TestComponent",
      props: { head: "no conflict with a custom prop name" },
    });
  }
}
