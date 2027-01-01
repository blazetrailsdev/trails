import { Devise } from "@blazetrails/devise";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { ApplicationRecord } from "./application-record.ts";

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
    this.serialize("otp_backup_codes", { type: Array, coder: JSON });
    this.beforeUpdate(":endRememberMe", { if: ":isTurningCodesOn" });
  }

  /** The provider of its own, which production does not have. */
  static get omniauthProviders(): string[] {
    return Devise.omniauthProviders.filter((name) => name === "everything_developer");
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
}
