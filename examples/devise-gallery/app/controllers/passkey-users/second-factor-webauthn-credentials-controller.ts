import { SecondFactorWebauthnCredentialsController as DeviseSecondFactorWebauthnCredentialsController } from "@blazetrails/devise-webauthn/app/controllers/devise/second-factor-webauthn-credentials-controller.js";

/** The gem's own controller, which goes to the page that lists the keys once it has changed them. */
export class SecondFactorWebauthnCredentialsController extends DeviseSecondFactorWebauthnCredentialsController {
  protected override afterCreatePath(): string {
    return this.passkeyUserRootPath();
  }

  protected override afterUpdatePath(): string {
    return this.passkeyUserRootPath();
  }

  protected override afterDestroyPath(): string {
    return this.passkeyUserRootPath();
  }
}
