import { I18n } from "@blazetrails/activesupport";
import { OmniauthCallbacksController as DeviseOmniauthCallbacksController } from "@blazetrails/devise/app/controllers/devise/omniauth-callbacks-controller.js";
import { Everything } from "../../models/everything.ts";

/** Signs in an account that is linked already. The README says why its route is written out. */
export class OmniauthCallbacksController extends DeviseOmniauthCallbacksController {
  static {
    this.skipForgeryProtection({ only: ["failure"] });
  }

  async everything_developer(): Promise<void> {
    const auth = this.request.env["omniauth.auth"] as { provider: string; uid: string | null };
    const uid = (auth.uid ?? "").trim().toLowerCase();
    const everything = await Everything.findBy({ provider: auth.provider, uid });
    if (everything == null) {
      const reason = I18n.t("devise.omniauth_callbacks.not_linked") as string;
      await this.setFlashMessage("alert", "failure", { kind: "EverythingDeveloper", reason });
      return void (await this.redirectTo(this.afterOmniauthFailurePathFor(this.resourceName())));
    }
    await this.signInAndRedirect(everything, { event: "authentication" });
  }
}
