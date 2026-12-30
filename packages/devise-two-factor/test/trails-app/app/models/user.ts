import type { Devise } from "@blazetrails/devise";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { isPostgres } from "../../config/database.js";
import { ApplicationRecord } from "./application-record.js";

export interface User extends Devise.Models.TwoFactorBackupable {
  otp_backup_codes: string[] | null;
}

export class User extends ApplicationRecord {
  declare static otpBackupCodeLength: Devise.Models.TwoFactorBackupable.ClassMethods["otpBackupCodeLength"];
  declare static otpNumberOfBackupCodes: Devise.Models.TwoFactorBackupable.ClassMethods["otpNumberOfBackupCodes"];

  static {
    this.devise("twoFactorAuthenticatable", "twoFactorBackupable", "lockable", "validatable", {
      otpNumberOfBackupCodes: 3,
    });
    if (!isPostgres) this.serialize("otp_backup_codes", { type: Array, coder: JSON });
  }
}

constSet(TopLevel, "User", User);
