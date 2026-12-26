import { ApplicationController } from "./application-controller.js";

export class InertiaServerHeadTitleTemplateController extends ApplicationController {
  static {
    this.inertiaConfig({
      serverHead: true,
      layout: "meta",
      metaTitleTemplate: (title: string | null) =>
        title != null ? `${title} - Inertia App` : "Inertia App",
    });
  }

  async basic(): Promise<void> {
    await this.render({
      inertia: "TestComponent",
      meta: [
        { title: "The Page" },
        { name: "description", content: "Inertia rules", headKey: "desc_key" },
      ],
    });
  }

  async defaultTitle(): Promise<void> {
    await this.render({ inertia: "TestComponent" });
  }
}
