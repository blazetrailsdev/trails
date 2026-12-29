import { OmniauthCallbacksController as DeviseOmniauthCallbacksController } from "@blazetrails/devise/app/controllers/devise/omniauth-callbacks-controller.js";
import { User } from "../app/models/user.ts";

type Auth = { provider: string; uid: string | null; info: { email: string | null } };

export class OmniauthCallbacksController extends DeviseOmniauthCallbacksController {
  declare signInAndRedirect: (user: User, options: { event: string }) => Promise<void>;

  static {
    this.skipForgeryProtection({ only: ["failure", "saml"] });
  }

  async saml(): Promise<void> {
    const { provider, uid, info } = this.request.env["omniauth.auth"] as Auth;
    if (!uid) return await this.refuse("your provider sent no ID");

    const user =
      (await User.findBy({ provider, uid })) ?? User.fromOmniauth(provider, uid, info.email ?? "");
    if (user.isNewRecord() && !(await user.save())) {
      return await this.refuse(user.errors.fullMessages.join(", "));
    }
    await this.setFlashMessage("notice", "success", { kind: "SAML" });
    await this.signInAndRedirect(user, { event: "authentication" });
  }

  private async refuse(reason: string): Promise<void> {
    await this.setFlashMessage("alert", "failure", { kind: "SAML", reason });
    await this.redirectTo(this.afterOmniauthFailurePathFor(this.resourceName()));
  }
}
