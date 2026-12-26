import { ApplicationController } from "./application-controller.js";

export class InertiaShareTestController extends ApplicationController {
  static {
    this.inertiaShare({ name: "Brandon" });
    this.inertiaShare({ sport: () => "hockey" });
    this.inertiaShare({ a_hash: "also works" });
    this.inertiaShare(function (this: InertiaShareTestController) {
      return {
        position: "center",
        number: this.number(),
        nested: {
          user: { name: "Brandon", role: "admin" },
          settings: { theme: "dark" },
        },
      };
    });
  }

  async share(): Promise<void> {
    await this.render({ inertia: "ShareTestComponent" });
  }

  /** @internal */
  private number(): number {
    return 29;
  }
}
