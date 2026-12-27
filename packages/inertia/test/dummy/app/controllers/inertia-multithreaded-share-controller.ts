import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { ApplicationController } from "./application-controller.js";

export class InertiaMultithreadedShareController extends ApplicationController {
  static {
    this.inertiaShare({ name: "Michael" });
    this.inertiaShare({ has_goat_status: true });
  }

  async shareMultithreaded(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await this.render({ inertia: "ShareTestComponent" });
  }

  shareMultithreadedError(): void {
    throw new StandardError();
  }
}
