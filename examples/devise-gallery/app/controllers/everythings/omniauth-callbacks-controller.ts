import { I18n } from "@blazetrails/activesupport";
import { OmniauthCallbacksController as DeviseOmniauthCallbacksController } from "@blazetrails/devise/app/controllers/devise/omniauth-callbacks-controller.js";
import { OmniAuth } from "@blazetrails/omniauth";
import { Everything } from "../../models/everything.ts";
import { Identity } from "../../models/identity.ts";
import { PendingLogin, type Login } from "../../models/pending-login.ts";

interface Auth {
  provider: string;
  uid: string | null;
  info: { email?: string | null };
  extra?: {
    allEmails?: { email: string; verified: boolean }[] | null;
    rawInfo?: { confirmed_at?: string | null } | null;
  } | null;
}

/**
 * Has a method for each provider, which says whether that provider checked the email. `complete` does the
 * rest, the same for all. The README says why the routes are written out.
 */
export class OmniauthCallbacksController extends DeviseOmniauthCallbacksController {
  static {
    this.skipForgeryProtection({ only: ["failure"] });
  }

  /** A form that anybody can fill in, so its email proves nothing. */
  async everything_developer(): Promise<void> {
    const email = this.auth().uid?.trim().toLowerCase() ?? "";
    if (email === "") return await this.refuse("no_email");
    await this.complete(email, email, false);
  }

  /** GitHub lists the account's addresses, and says which of them it has checked. */
  async github(): Promise<void> {
    const { uid, info, extra } = this.auth();
    const isVerified = (extra?.allEmails ?? []).some(
      ({ email, verified }) => email === info.email && verified === true,
    );
    await this.complete(uid, info.email, isVerified);
  }

  /** GitLab sends the time at which the account's address was confirmed. */
  async gitlab(): Promise<void> {
    const { uid, info, extra } = this.auth();
    await this.complete(uid, info.email, extra?.rawInfo?.confirmed_at != null);
  }

  /** Facebook does not say whether it checked the address. */
  async facebook(): Promise<void> {
    const { uid, info } = this.auth();
    await this.complete(uid, info.email, false);
  }

  protected override afterOmniauthFailurePathFor(_scope: string): string {
    return this.everythingRootPath();
  }

  private auth(): Auth {
    return this.request.env["omniauth.auth"] as Auth;
  }

  private async complete(
    uid: string | null,
    sentEmail: string | null | undefined,
    isEmailVerified: boolean,
  ): Promise<void> {
    if (!uid) return await this.refuse("no_id");
    const { provider } = this.auth();
    const email = sentEmail?.trim().toLowerCase() ?? "";
    const login: Login = { provider, uid, email, isEmailVerified };

    const account = await this.currentEverything();
    const identity = await Identity.findBy({ provider, uid });
    if (account != null) return await this.link(login, account, identity);
    const linked = await identity?.everything;
    const isReplaceable = linked?.isNeverUsed() && (isEmailVerified || email !== linked.email);
    if (linked != null && !isReplaceable) return await this.signInWith(linked);

    if (email === "") {
      await PendingLogin.save(this.session, login, null);
      return void (await this.redirectTo(this.newEverythingsProviderSignUpPath()));
    }
    const owner = await Everything.findBy({ email });
    if (owner != null && owner.id !== linked?.id) return await this.refuse("email_taken");

    const everything = await Everything.signUp(login);
    if (!everything.isPersisted()) {
      return await this.refuseBecause(everything.errors.fullMessages.join(", "));
    }
    if (isEmailVerified) return await this.signInWith(everything);
    const notice = I18n.t("devise.registrations.signed_up_but_unconfirmed") as string;
    await this.redirectTo(this.everythingRootPath(), { notice });
  }

  private async link(login: Login, account: Everything, identity: Identity | null): Promise<void> {
    if (identity == null) {
      await PendingLogin.save(this.session, login, account.id);
      return void (await this.redirectTo(this.newEverythingsIdentityPath()));
    }
    const email = identity.label();
    if (identity.everything_id !== account.id) return await this.refuse("already_linked", email);
    const notice = I18n.t("devise.omniauth_callbacks.now_linked", { email }) as string;
    await this.redirectTo(this.everythingRootPath(), { notice });
  }

  private async signInWith(everything: Everything): Promise<void> {
    await this.signInAndRedirect(everything, { event: "authentication" });
    await this.setFlashMessage("notice", "success", { kind: this.kind() });
  }

  private async refuse(reason: string, email = ""): Promise<void> {
    await this.refuseBecause(I18n.t(`devise.omniauth_callbacks.${reason}`, { email }) as string);
  }

  private async refuseBecause(reason: string): Promise<void> {
    await this.setFlashMessage("alert", "failure", { kind: this.kind(), reason });
    await this.redirectTo(this.afterOmniauthFailurePathFor(this.resourceName()));
  }

  private kind(): string {
    return OmniAuth.Utils.camelize(this.auth().provider);
  }
}
