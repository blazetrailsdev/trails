import { OmniauthCallbacksController as DeviseOmniauthCallbacksController } from "@blazetrails/devise/app/controllers/devise/omniauth-callbacks-controller.js";
import { Everything } from "../../models/everything.ts";

/** Signs in an account that is linked already. `config/routes.ts` says why its route is written out. */
export class OmniauthCallbacksController extends DeviseOmniauthCallbacksController {
  async everything_developer(): Promise<void> {
    const { provider, uid } = this.request.env["omniauth.auth"] as Record<string, string>;
    const everything = await Everything.findBy({ provider, uid });
    if (everything == null) return void (await this.redirectTo(this.newEverythingSessionPath()));
    await this.signInAndRedirect(everything, { event: "authentication" });
  }
}
