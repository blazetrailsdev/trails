import { Base } from "@blazetrails/activerecord";
import type { Included } from "@blazetrails/activesupport";
import type { Devise } from "@blazetrails/devise";
import type * as devise from "@blazetrails/devise-two-factor";
import type { TOTP } from "@blazetrails/rotp";
import { describe, expectTypeOf, it } from "vitest";

interface User
  extends
    Devise.Models.Authenticatable,
    Devise.Models.TwoFactorAuthenticatable,
    Devise.Models.TwoFactorBackupable,
    Devise.Models.Lockable,
    Devise.Models.Validatable {}

class User extends Base {
  declare static generateOtpSecret: Devise.Models.TwoFactorAuthenticatable.ClassMethods["generateOtpSecret"];
  declare static otpAllowedDrift: Devise.Models.TwoFactorAuthenticatable.ClassMethods["otpAllowedDrift"];
  declare static otpNumberOfBackupCodes: Devise.Models.TwoFactorBackupable.ClassMethods["otpNumberOfBackupCodes"];

  static {
    this.devise("twoFactorAuthenticatable", "twoFactorBackupable", { otpNumberOfBackupCodes: 3 });
  }

  legacyOtpSecret(): string | null {
    return "secret";
  }
}

class Admin extends User {
  override get otp_secret(): string {
    return "secret";
  }
  override async validateAndConsumeOtpBang(_code: string | null): Promise<boolean> {
    return true;
  }
  override otp(otpSecret?: string | null): TOTP {
    return super.otp(otpSecret);
  }
  override currentOtp(): string {
    return "000000";
  }
  override otpProvisioningUri(account: string): string {
    return super.otpProvisioningUri(account, { issuer: "Trails" });
  }
  override cleanUpPasswords(): void {}
  override generateOtpBackupCodesBang(): string[] {
    return [];
  }
  override async invalidateOtpBackupCodeBang(_code: string | null): Promise<boolean> {
    return false;
  }
}

describe("devise-two-factor's models", () => {
  it("types the members each module adds to a model", () => {
    const user = new User();
    expectTypeOf(user.otp_secret).toEqualTypeOf<string | null>();
    user.otp_secret = User.generateOtpSecret();
    expectTypeOf(user.otpAttempt).toEqualTypeOf<string | null>();
    expectTypeOf(user.otp()).toEqualTypeOf<TOTP>();
    expectTypeOf(user.currentOtp()).toEqualTypeOf<string>();
    expectTypeOf(user.validateAndConsumeOtpBang("123456")).toEqualTypeOf<Promise<boolean>>();
    expectTypeOf(user.validateAndConsumeOtpBang).toBeCallableWith("123456", { otpSecret: "s" });
    expectTypeOf(user.otpProvisioningUri("a@b.c", { issuer: "Trails" })).toEqualTypeOf<string>();
    expectTypeOf(user.generateOtpBackupCodesBang()).toEqualTypeOf<string[]>();
    expectTypeOf(user.invalidateOtpBackupCodeBang("code")).toEqualTypeOf<Promise<boolean>>();
    expectTypeOf(new Admin().otp_secret).toEqualTypeOf<string>();
    // @ts-expect-error a code is a String
    expectTypeOf(user.validateAndConsumeOtpBang).toBeCallableWith(123456);
  });

  it("types the DatabaseAuthenticatable that TwoFactorAuthenticatable includes", () => {
    expectTypeOf<Devise.Models.TwoFactorAuthenticatable>().toExtend<Devise.Models.DatabaseAuthenticatable>();
    expectTypeOf(new User().password).toEqualTypeOf<string | null>();
  });

  it("types the class methods and config accessors", () => {
    expectTypeOf(User.generateOtpSecret()).toEqualTypeOf<string>();
    expectTypeOf(User.generateOtpSecret).toBeCallableWith(32);
    expectTypeOf(User.otpAllowedDrift).toEqualTypeOf<number>();
    expectTypeOf(User.otpNumberOfBackupCodes).toEqualTypeOf<number>();
    expectTypeOf<keyof Devise.Models.TwoFactorAuthenticatable.ClassMethods>().toEqualTypeOf<
      | keyof (typeof devise.TwoFactorAuthenticatable)["ClassMethods"]
      | "otpSecretLength"
      | "otpAllowedDrift"
      | "otpEncryptedAttributeOptions"
      | "otpSecretEncryptionKey"
    >();
    expectTypeOf<keyof Devise.Models.TwoFactorBackupable.ClassMethods>().toEqualTypeOf<
      "otpBackupCodeLength" | "otpNumberOfBackupCodes" | "pepper"
    >();
  });

  it("types every instance method of each module", () => {
    type Differing<M extends object, Interface> = {
      [K in Exclude<keyof Included<M>, keyof Base>]: K extends keyof Interface
        ? Pick<Included<M>, K> extends Pick<Interface, K>
          ? never
          : K
        : K;
    }[Exclude<keyof Included<M>, keyof Base>];

    expectTypeOf<
      Differing<devise.TwoFactorAuthenticatable, Devise.Models.TwoFactorAuthenticatable>
    >().toBeNever();
    expectTypeOf<
      Differing<devise.TwoFactorBackupable, Devise.Models.TwoFactorBackupable>
    >().toBeNever();
  });

  it("types every accessor of each module", () => {
    type Accessors<M extends object, Column extends keyof M> = {
      -readonly [K in Exclude<keyof M, keyof Included<M> | Column>]: M[K];
    };

    expectTypeOf<Accessors<devise.TwoFactorAuthenticatable, "consumed_timestep">>().toEqualTypeOf<
      Pick<Devise.Models.TwoFactorAuthenticatable, "otp_secret" | "otpAttempt">
    >();
    expectTypeOf<keyof Accessors<devise.TwoFactorBackupable, "otp_backup_codes">>().toBeNever();
  });
});
