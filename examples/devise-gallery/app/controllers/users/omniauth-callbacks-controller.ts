import { I18n } from "@blazetrails/activesupport";
import { OmniauthCallbacksController as DeviseOmniauthCallbacksController } from "@blazetrails/devise/app/controllers/devise/omniauth-callbacks-controller.js";
import { User } from "../../models/user.ts";

/** Has a method for each provider, which OmniAuth calls once the visitor is back. */
export class OmniauthCallbacksController extends DeviseOmniauthCallbacksController {
  declare currentUser: () => Promise<User | null>;
  declare signInAndRedirect: (user: User, options: { event: string }) => Promise<void>;

  static {
    this.skipForgeryProtection({ only: ["failure"] });
  }

  async developer(): Promise<void> {
    const auth = this.request.env["omniauth.auth"] as { provider: string; uid: string | null };
    const { provider } = auth;
    const email = (auth.uid ?? "").trim().toLowerCase();
    if (email === "")
      return await this.refuse(I18n.t("devise.omniauth_callbacks.no_email") as string);

    const account = await this.currentUser();
    const linked = await User.findBy({ provider, uid: email });
    if (account != null) {
      if (linked != null && !linked.equals(account)) {
        return await this.refuse(
          I18n.t("devise.omniauth_callbacks.already_linked", { email }) as string,
        );
      }
      await account.updateBang({ provider, uid: email });
      const notice = I18n.t("devise.omniauth_callbacks.now_linked", { email }) as string;
      return void (await this.redirectTo(this.developerSignInPath(), { notice }));
    }

    const user = linked ?? User.fromOmniauth(provider, email, email);
    if (user.isNewRecord() && !(await user.save())) {
      return await this.refuse(user.errors.fullMessages.join(", "));
    }
    await this.setFlashMessage("notice", "success", { kind: "Developer" });
    await this.signInAndRedirect(user, { event: "authentication" });
  }

  override async afterSignInPathFor(_resource: unknown): Promise<string> {
    return this.developerSignInPath();
  }

  protected override afterOmniauthFailurePathFor(_scope: string): string {
    return this.developerSignInPath();
  }

  private async refuse(reason: string): Promise<void> {
    await this.setFlashMessage("alert", "failure", { kind: "Developer", reason });
    await this.redirectTo(this.afterOmniauthFailurePathFor(this.resourceName()));
  }
}
