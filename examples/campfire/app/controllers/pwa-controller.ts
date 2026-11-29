import { ApplicationController } from "./application-controller.ts";

export class PwaController extends ApplicationController {
  static {
    this.allowUnauthenticatedAccess();
    this.skipForgeryProtection();
  }

  async serviceWorker(): Promise<void> {}

  async manifest(): Promise<void> {}
}
