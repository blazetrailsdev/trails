import { Base } from "@blazetrails/activerecord";
import type { Devise } from "@blazetrails/devise";
import type {} from "@blazetrails/devise-two-factor";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";

export interface ApplicationRecord
  extends
    Devise.Models.TwoFactorAuthenticatable,
    Devise.Models.Lockable,
    Devise.Models.Validatable {
  email: string;
  consumed_timestep: number | null;
  otp_required_for_login: boolean | null;
  failed_attempts: number;
}

export class ApplicationRecord extends Base {
  declare static otpSecretLength: Devise.Models.TwoFactorAuthenticatable.ClassMethods["otpSecretLength"];
  declare static otpAllowedDrift: Devise.Models.TwoFactorAuthenticatable.ClassMethods["otpAllowedDrift"];
  declare static generateOtpSecret: Devise.Models.TwoFactorAuthenticatable.ClassMethods["generateOtpSecret"];

  static {
    this.primaryAbstractClass();
  }
}

constSet(TopLevel, "ApplicationRecord", ApplicationRecord);
