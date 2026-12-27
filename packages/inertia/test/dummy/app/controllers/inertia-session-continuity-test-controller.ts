import { ApplicationController, type UrlHelpers } from "./application-controller.js";

export class InertiaSessionContinuityTestController extends ApplicationController {
  async initializeSession(): Promise<void> {
    await this.render({ inertia: "TestNewSessionComponent" });
  }

  async submitFormToTestCsrf(): Promise<void> {
    await this.render({ inertia: "TestComponent" });
  }

  async clearSession(): Promise<void> {
    await this.session.clear();
    await this.redirectTo((this as unknown as UrlHelpers).initializeSessionPath());
  }
}
