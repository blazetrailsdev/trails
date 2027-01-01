import { Base } from "@blazetrails/activerecord";
import type { TOTP } from "@blazetrails/rotp";
import { describe, expectTypeOf, it } from "vitest";

class User extends Base {
  static {
    this.devise("twoFactorAuthenticatable", "twoFactorBackupable", { otpNumberOfBackupCodes: 3 });
    this.serialize("otp_backup_codes", { type: Array, coder: JSON });
  }
}

class Member extends Base {
  static {
    this.devise("twoFactorAuthenticatable", "recoverable");
  }
}

describe("a model with the modules of devise-two-factor", () => {
  it("has the members of each", () => {
    const user = new User();
    user.otp_secret = User.generateOtpSecret();
    expectTypeOf(new User().otp_secret).toEqualTypeOf<string | null>();
    expectTypeOf(user.otp()).toEqualTypeOf<TOTP>();
    expectTypeOf(user.validateAndConsumeOtpBang("123456")).toEqualTypeOf<Promise<boolean>>();
    expectTypeOf(user.otpProvisioningUri("a@b.c", { issuer: "Trails" })).toEqualTypeOf<string>();
    expectTypeOf(user.generateOtpBackupCodesBang()).toEqualTypeOf<string[]>();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'generate_otp_backup_codes!'
    void new Member().generateOtpBackupCodesBang();
  });

  it("has what TwoFactorAuthenticatable includes from DatabaseAuthenticatable", () => {
    expectTypeOf(new User().password).toEqualTypeOf<string | null>();
    expectTypeOf(User.stretches).toEqualTypeOf<number>();
  });

  it("has the class methods and config accessors of each", () => {
    expectTypeOf(User.generateOtpSecret(32)).toEqualTypeOf<string>();
    expectTypeOf(Member.otpAllowedDrift).toEqualTypeOf<number>();
    expectTypeOf(User.otpNumberOfBackupCodes).toEqualTypeOf<number>();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'otp_number_of_backup_codes'
    void Member.otpNumberOfBackupCodes;
  });
});
