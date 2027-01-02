import { PasskeysController as DevisePasskeysController } from "@blazetrails/devise-webauthn/app/controllers/devise/passkeys-controller.js";
import type { Everything } from "../../models/everything.ts";

/** The gem's own controller, which here keeps a passkey that is the last way in. */
export class PasskeysController extends DevisePasskeysController {
  override async destroy(): Promise<void> {
    const account = this.resource() as Everything;
    await account.withLock(async () => {
      const passkey = await account.passkeys.find(this.params.get("id"));
      if (await account.hasAnotherWayIn({ passkeyId: passkey.id as number })) {
        return await super.destroy();
      }
      const alert = "That passkey is the only way in to this account. Set a password first.";
      await this.redirectTo(this.everythingRootPath(), { alert, flash: { lang: "en" } });
    });
  }
}
