import { Base } from "@blazetrails/activerecord";
import type { TwoFactorAuthenticatable } from "@blazetrails/devise-two-factor";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";

export interface ApplicationRecord extends Pick<
  TwoFactorAuthenticatable,
  "otp" | "currentOtp" | "otpAttempt" | "legacyOtpSecret" | "otpProvisioningUri"
> {
  email: string;
  password: string | null;
  otp_secret: string | null;
  consumed_timestep: number | null;
  otp_required_for_login: boolean | null;
  failed_attempts: number;
  validateAndConsumeOtpBang(
    code: string | null,
    options?: { otpSecret?: string | null },
  ): Promise<boolean>;
  cleanUpPasswords(): void;
  isAccessLocked(): boolean;
}

export class ApplicationRecord extends Base {
  declare static devise: (...modules: (string | Record<string, unknown>)[]) => void;
  declare static otpSecretLength: number;
  declare static otpAllowedDrift: number;
  declare static generateOtpSecret: (otpSecretLength?: number) => string;

  static {
    this.primaryAbstractClass();
  }
}

constSet(TopLevel, "ApplicationRecord", ApplicationRecord);
