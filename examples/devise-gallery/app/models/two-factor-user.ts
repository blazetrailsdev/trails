import { ApplicationRecord } from "./application-record.ts";

/** Never add `databaseAuthenticatable` here: a password alone would then sign in. */
export class TwoFactorUser extends ApplicationRecord {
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
