import { Rollback } from "@blazetrails/activerecord";
import { Devise } from "@blazetrails/devise";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { everythingProviders } from "../../config/everything-providers.ts";
import { ApplicationRecord } from "./application-record.ts";
import { Identity } from "./identity.ts";
import type { Login } from "./pending-login.ts";

const EACH_KIND = "aA1-";

/**
 * A module from every plugin. `config/initializers/everything.ts` refuses the ways in that skip the
 * second factor, which the gems do not do. Never add `databaseAuthenticatable` or `validatable`:
 * `twoFactorAuthenticatable` and `secureValidatable` take their places.
 */
export class Everything extends ApplicationRecord {
  /** Set on a sign-in that was refused, so that signing it out again leaves "Remember me" alone. */
  isRefused = false;

  static {
    this.devise(
      "twoFactorAuthenticatable",
      "twoFactorBackupable",
      "secureValidatable",
      "invitable",
      "magicLinkAuthenticatable",
      "passkeyAuthenticatable",
      "webauthnTwoFactorAuthenticatable",
      "rememberable",
      "omniauthable",
      "recoverable",
      "registerable",
      "confirmable",
      "lockable",
      "timeoutable",
      "trackable",
      "passwordExpirable",
      "passwordArchivable",
      "sessionLimitable",
      "expirable",
      "securityQuestionable",
      "paranoidVerification",
      {
        maximumAttempts: 10,
        signInAfterResetPassword: false,
      },
    );
    this.hasMany("identities", { dependent: "destroy" });
    this.serialize("otp_backup_codes", { type: Array, coder: JSON });
    this.beforeUpdate(":endRememberMe", { if: ":isTurningCodesOn" });
    this.beforeUpdate(":noteChosenPassword", { if: ":isWillSaveChangeToEncrypted_password" });
  }

  /** The providers that are set up for this account type, in `config/initializers/omniauth.ts`. */
  static get omniauthProviders(): string[] {
    return everythingProviders();
  }

  /**
   * A new account that signs in with this login, and has a password nobody knows. It can sign in at once
   * only if the provider checked the email. Otherwise Devise sends a confirmation message first.
   */
  static fromLogin({ provider, uid, email, isEmailVerified }: Login): Everything {
    const everything = new Everything({
      email,
      password: `${Devise.friendlyToken()}${EACH_KIND}`,
      has_generated_password: true,
    });
    everything.identities.build({ provider, uid, email });
    if (isEmailVerified) everything.skipConfirmationBang();
    return everything;
  }

  /**
   * Saves a new account for this login, in place of one it left that nobody could confirm. The caller reads
   * the result's `errors` if it is not saved.
   */
  static async signUp(login: Login): Promise<Everything> {
    const { provider, uid } = login;
    const everything = this.fromLogin(login);
    await this.transaction(async () => {
      const earlier = await (await Identity.findBy({ provider, uid }))?.everything;
      if (earlier?.isNeverUsed()) await earlier.destroyBang();
      if (!(await everything.save())) throw new Rollback();
    });
    return everything;
  }

  /** Magic links make this false for every account, which switches the password rules off. */
  isPasswordRequired(): boolean {
    return (
      this.isNewRecord() ||
      this.password != null ||
      this.passwordConfirmation != null ||
      this.isAcceptingInvitation()
    );
  }

  /** Whether the password step asks for a key. With codes on, it has asked for one of those. */
  async isSecondFactorEnabled(): Promise<boolean> {
    return !this.otp_required_for_login && (await this.webauthnCredentials.isAny());
  }

  async hasSecondFactor(): Promise<boolean> {
    return !!this.otp_required_for_login || (await this.webauthnCredentials.isAny());
  }

  async forgetMeBang(): Promise<boolean | null | undefined> {
    if (this.isRefused) return null;
    return (await rbCallSuper(this, Everything.prototype.forgetMeBang)) as boolean | null;
  }

  /** Every remember-me cookie made so far stops working. */
  endRememberMe(): void {
    this.remember_created_at = null;
  }

  isTurningCodesOn(): boolean {
    return this.isWillSaveChangeToAttribute("otp_required_for_login", { to: true });
  }

  /** Whether nobody has ever been able to sign in, as when the email typed at sign-up was wrong. */
  isNeverUsed(): boolean {
    return this.has_generated_password && !this.isConfirmed();
  }

  /**
   * Whoever resets the password of an unconfirmed account has read its mail. The login that made the account
   * never proved that, and may be somebody else's, so it is unlinked. Accepting an invitation confirms the
   * account in the same save, hence the saved value.
   */
  async noteChosenPassword(): Promise<void> {
    this.has_generated_password = false;
    if (this.attributeInDatabase("confirmed_at") == null) await this.identities.destroyAll();
  }

  /** The form for a new password asks for the current one, which nobody knows if it was generated. */
  isNeedChangePassword(): boolean {
    return (
      !this.has_generated_password &&
      (rbCallSuper(this, Everything.prototype.isNeedChangePassword) as boolean)
    );
  }

  /**
   * Whether the account could still sign in with this login, or this passkey, gone. A linked login is no way
   * in while a second factor is on, since `config/initializers/everything.ts` refuses it.
   */
  async hasAnotherWayIn({
    identityId = 0,
    passkeyId = 0,
  }: {
    identityId?: number;
    passkeyId?: number;
  }): Promise<boolean> {
    if (!this.has_generated_password) return true;
    if (await this.passkeys.where().not({ id: passkeyId }).isAny()) return true;
    if (this.otp_required_for_login) return false;
    if (await this.webauthnCredentials.where().not({ id: passkeyId }).isAny()) return false;
    const provider = Everything.omniauthProviders;
    return await this.identities.where({ provider }).where().not({ id: identityId }).isAny();
  }
}
