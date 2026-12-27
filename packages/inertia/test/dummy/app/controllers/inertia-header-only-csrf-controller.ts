import { ApplicationController } from "./application-controller.js";

export class InertiaHeaderOnlyCsrfController extends ApplicationController {
  get forgeryProtectionVerificationStrategy(): string {
    return "header_only";
  }

  async requestTest(): Promise<void> {
    await this.head(":ok");
  }
}
