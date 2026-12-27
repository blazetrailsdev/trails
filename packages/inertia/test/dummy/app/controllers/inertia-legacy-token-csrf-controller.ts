import { ApplicationController } from "./application-controller.js";

export class InertiaLegacyTokenCsrfController extends ApplicationController {
  get forgeryProtectionVerificationStrategy(): string {
    return "header_or_legacy_token";
  }

  async requestTest(): Promise<void> {
    await this.head(":ok");
  }
}
