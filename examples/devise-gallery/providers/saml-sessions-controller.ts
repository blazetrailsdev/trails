import { Devise } from "@blazetrails/devise";
import { SessionsController as DeviseSessionsController } from "@blazetrails/devise/app/controllers/devise/sessions-controller.js";

export class SessionsController extends DeviseSessionsController {
  declare samlUid: unknown;
  declare samlSessionIndex: unknown;

  override async destroy(): Promise<void> {
    this.samlUid = await this.session.get("saml_uid");
    this.samlSessionIndex = await this.session.get("saml_session_index");
    await super.destroy(async () => {
      await this.session.set("saml_uid", this.samlUid);
      await this.session.set("saml_session_index", this.samlSessionIndex);
    });
  }

  override afterSignOutPathFor(scope: unknown): string {
    const { options } = Devise.omniauthConfigs.saml as { options: { idpSloServiceUrl?: string } };
    if (this.samlUid && this.samlSessionIndex && options.idpSloServiceUrl) {
      return "/users/auth/saml/spslo";
    }
    return super.afterSignOutPathFor(scope);
  }
}
