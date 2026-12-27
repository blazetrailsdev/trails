import type { TwoFactorAuthenticatable } from "@blazetrails/devise-two-factor";
import { ApplicationRecord } from "./application-record.ts";

/** Never add `databaseAuthenticatable` here: a password alone would then sign in. */
export class TwoFactorUser extends ApplicationRecord {
  declare static devise: (...modules: (string | Record<string, unknown>)[]) => void;
  declare static generateOtpSecret: () => string;
  declare static maximumAttempts: number;

  declare generateOtpBackupCodesBang: () => string[];
  declare invalidateOtpBackupCodeBang: (code: string) => Promise<boolean>;
  declare isAccessLocked: () => boolean;
  declare isValidForAuthentication: (block: () => unknown) => Promise<boolean>;
  declare otp: TwoFactorAuthenticatable["otp"];
  declare otpProvisioningUri: TwoFactorAuthenticatable["otpProvisioningUri"];
  declare validateAndConsumeOtpBang: (code: string) => Promise<boolean>;

  static {
    this.devise(
      "twoFactorAuthenticatable",
      "twoFactorBackupable",
      "registerable",
      "recoverable",
      "validatable",
      "lockable",
      { maximumAttempts: 10, signInAfterResetPassword: false },
    );
    this.serialize("otp_backup_codes", { type: Array, coder: JSON });
  }
}
