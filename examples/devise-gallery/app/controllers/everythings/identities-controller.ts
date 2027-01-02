import { Identity } from "../../models/identity.ts";
import { PendingLogin, type Login } from "../../models/pending-login.ts";
import { EverythingAccountController } from "../everything-account-controller.ts";

const flash = { lang: "en" };

/** Links the login that waits in the session, once the account's password has been given, and unlinks. */
export class IdentitiesController extends EverythingAccountController {
  declare login: Login;

  static {
    this.prependBeforeAction(":authenticateEverythingBang");
    this.beforeAction(":setLogin", { only: ["new", "create"] });
  }

  async new(): Promise<void> {
    await this.render({ layout: "application" });
  }

  /** A wrong password counts towards the lock, as it does at sign-in. */
  async create(): Promise<void> {
    const account = this.account!;
    const password = String(this.params.get("currentPassword") ?? "");
    const isConfirmed =
      !account.has_generated_password &&
      (await account.isValidForAuthentication(() => account.isValidPassword(password)));
    if (!isConfirmed) {
      const alert = "That password is wrong, so nothing was linked.";
      return void (await this.redirectTo(this.newEverythingsIdentityPath(), { alert, flash }));
    }
    await account.resetFailedAttemptsBang();
    await PendingLogin.clear(this.session);

    const { provider, uid, email } = this.login;
    const identity = new Identity({ everything: account, provider, uid, email });
    if (await identity.save()) {
      const notice = `${identity.label()} is now linked to this account.`;
      await this.redirectTo(this.everythingRootPath(), { notice, flash });
    } else {
      const alert = `Nothing was linked: ${identity.errors.fullMessages.join(", ")}.`;
      await this.redirectTo(this.everythingRootPath(), { alert, flash });
    }
  }

  /** The lock keeps two requests at once from removing the last two. */
  async destroy(): Promise<void> {
    const account = (await this.currentEverything())!;
    const isRemoved = await account.withLock(async () => {
      const identity = await account.identities.find(this.params.get("id"));
      if (!(await account.hasAnotherWayIn({ identityId: identity.id }))) return false;
      await identity.destroyBang();
      return true;
    });
    const message = isRemoved
      ? { notice: "That login no longer signs in to this account." }
      : {
          alert:
            "Nothing was unlinked: no other way in to this account would be left. Set a password first.",
        };
    await this.redirectTo(this.everythingRootPath(), { ...message, flash });
  }

  async setLogin(): Promise<void> {
    this.account = (await this.currentEverything())!;
    const login = await PendingLogin.find(this.session, this.account.id);
    if (login == null) {
      const alert = "There is no login to link. Start again from here.";
      return void (await this.redirectTo(this.everythingRootPath(), { alert, flash }));
    }
    this.login = login;
  }
}
