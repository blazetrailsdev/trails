import type { Devise } from "@blazetrails/devise";
import type {} from "@blazetrails/devise-two-factor";
import { ApplicationRecord } from "./application-record.ts";

export interface TwoFactorUser
  extends
    Devise.Models.TwoFactorAuthenticatable,
    Devise.Models.TwoFactorBackupable,
    Devise.Models.Lockable {}

/** Never add `databaseAuthenticatable` here: a password alone would then sign in. */
export class TwoFactorUser extends ApplicationRecord {
  declare static generateOtpSecret: Devise.Models.TwoFactorAuthenticatable.ClassMethods["generateOtpSecret"];
  declare static maximumAttempts: Devise.Models.Lockable.ClassMethods["maximumAttempts"];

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
