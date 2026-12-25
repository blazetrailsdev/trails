import type { TwoFactorBackupable } from "@blazetrails/devise-two-factor";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { isPostgres } from "../../config/database.js";
import { ApplicationRecord } from "./application-record.js";

export interface User extends Pick<TwoFactorBackupable, "generateOtpBackupCodesBang"> {
  otp_backup_codes: string[] | null;
  invalidateOtpBackupCodeBang(code: string | null): Promise<boolean>;
}

export class User extends ApplicationRecord {
  declare static otpBackupCodeLength: number;
  declare static otpNumberOfBackupCodes: number;

  static {
    this.devise("twoFactorAuthenticatable", "twoFactorBackupable", "lockable", "validatable", {
      otpNumberOfBackupCodes: 3,
    });
    if (!isPostgres) this.serialize("otp_backup_codes", { type: Array, coder: JSON });
  }
}

constSet(TopLevel, "User", User);
