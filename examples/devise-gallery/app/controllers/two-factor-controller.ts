import { ApplicationController } from "./application-controller.ts";
import { TwoFactorUser } from "../models/two-factor-user.ts";

export class TwoFactorController extends ApplicationController {
  declare account: TwoFactorUser | null;
  declare codes: string[];

  static {
    this.layout("plugin");
    this.beforeAction(":authenticateTwoFactorUserBang", { except: ["show"] });
    this.beforeAction(":noStore");
  }

  async show(): Promise<void> {
    this.account = await this.currentTwoFactorUser();
  }

  /** Saves a new secret for the QR code. Two-factor stays off until `update` accepts a code. */
  async create(): Promise<void> {
    const user = (await this.currentTwoFactorUser())!;
    if (!user.otp_required_for_login) {
      user.otp_secret = TwoFactorUser.generateOtpSecret();
      await user.saveBang();
    }
    await this.redirectTo(this.twoFactorUserRootPath());
  }

  /** Turns two-factor on, and renders the backup codes, which are saved only as hashes. */
  async update(): Promise<void> {
    const user = (await this.currentTwoFactorUser())!;
    if (user.otp_required_for_login) {
      await this.redirectTo(this.twoFactorUserRootPath(), {
        alert: "Two-factor is already on.",
        flash: { lang: "en" },
      });
      return;
    }
    if (!(await user.validateAndConsumeOtpBang(this.otpAttempt()))) {
      await this.redirectTo(this.twoFactorUserRootPath(), {
        alert: "That code is wrong, so two-factor is still off. Try the one your app shows now.",
        flash: { lang: "en" },
      });
      return;
    }

    this.codes = user.generateOtpBackupCodesBang();
    user.otp_required_for_login = true;
    await user.saveBang();
    await this.render({ action: "update", layout: "application" });
  }

  /** Asks for a code. A wrong one counts twice toward the lock, once per module, as at sign-in. */
  async destroy(): Promise<void> {
    const user = (await this.currentTwoFactorUser())!;
    if (!user.otp_required_for_login) {
      await this.redirectTo(this.twoFactorUserRootPath(), {
        alert: "Two-factor is already off.",
        flash: { lang: "en" },
      });
      return;
    }

    const code = this.otpAttempt();
    const isValid =
      (await user.isValidForAuthentication(() => user.invalidateOtpBackupCodeBang(code))) ||
      (await user.isValidForAuthentication(() => user.validateAndConsumeOtpBang(code)));
    if (!isValid) {
      await this.redirectTo(this.twoFactorUserRootPath(), {
        alert: "That code is wrong or used, so two-factor is still on.",
        flash: { lang: "en" },
      });
      return;
    }

    await user.updateBang({
      otp_required_for_login: false,
      otp_secret: null,
      otp_backup_codes: null,
      failed_attempts: 0,
    });
    await this.redirectTo(this.twoFactorUserRootPath(), {
      notice: "Two-factor is off.",
      flash: { lang: "en" },
    });
  }

  /** The log hides this parameter, since its name contains `otp`. */
  private otpAttempt(): string {
    return String(this.params.get("otpAttempt") ?? "");
  }
}
