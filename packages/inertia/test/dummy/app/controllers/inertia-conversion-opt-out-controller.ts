import { ApplicationController } from "./application-controller.js";

export class InertiaConversionOptOutController extends ApplicationController {
  static {
    this.inertiaConfig({ convertExternalRedirects: false });
  }

  async externalRedirectTest(): Promise<void> {
    await this.redirectTo("http://external-website.com/some_path", { allowOtherHost: true });
  }
}
