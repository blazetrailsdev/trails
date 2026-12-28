import type { ActionController } from "@blazetrails/actionpack";
import { ApplicationController } from "./application-controller.js";

export class InertiaEncryptHistoryController extends ApplicationController {
  static {
    this.inertiaConfig({
      encryptHistory(this: ActionController.Base) {
        return this.actionName !== "defaultConfig";
      },
    });
  }

  async defaultConfig(): Promise<void> {
    await this.render({ inertia: "TestComponent" });
  }

  async encryptHistory(): Promise<void> {
    await this.render({ inertia: "TestComponent" });
  }

  async overrideConfig(): Promise<void> {
    await this.render({ inertia: "TestComponent", encryptHistory: false });
  }

  async clearHistory(): Promise<void> {
    await this.render({ inertia: "TestComponent", clearHistory: true });
  }

  async clearHistoryAfterRedirect(): Promise<void> {
    await this.redirectTo(Symbol.for("empty_test"), { inertia: { clearHistory: true } });
  }

  async clearHistoryAfterSeeOtherRedirect(): Promise<void> {
    await this.redirectTo(Symbol.for("empty_test"), {
      status: ":see_other",
      inertia: { clearHistory: true },
    });
  }

  async preserveFragment(): Promise<void> {
    await this.render({ inertia: "TestComponent", preserveFragment: true });
  }

  async preserveFragmentAfterRedirect(): Promise<void> {
    await this.redirectTo(Symbol.for("empty_test"), { inertia: { preserveFragment: true } });
  }
}
