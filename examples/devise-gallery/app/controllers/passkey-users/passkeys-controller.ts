import { PasskeysController as DevisePasskeysController } from "@blazetrails/devise-webauthn/app/controllers/devise/passkeys-controller.js";

/** The gem's own controller, which goes to the page that lists the passkeys once it has changed them. */
export class PasskeysController extends DevisePasskeysController {
  protected override afterUpdatePath(): string {
    return this.passkeyUserRootPath();
  }
}
