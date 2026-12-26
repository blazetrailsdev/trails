import { ApplicationController } from "./application-controller.js";

export class InertiaMetaTitleTemplateController extends ApplicationController {
  static {
    this.inertiaConfig({
      metaTitleTemplate(this: InertiaMetaTitleTemplateController, title: string | null) {
        return title != null ? `${title} - ${this.appName()}` : this.appName();
      },
    });
  }

  async withTitle(): Promise<void> {
    await this.render({ inertia: "TestComponent", meta: [{ title: "The Page" }] });
  }

  async defaultTitle(): Promise<void> {
    await this.render({ inertia: "TestComponent" });
  }

  /** @internal */
  private appName(): string {
    return "Inertia App";
  }
}
