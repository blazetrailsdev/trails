import { beforeEach, describe, expect, it } from "vitest";
import { Callbacks, ValidationsCallbacks } from "@blazetrails/activemodel";
import { extend, include } from "@blazetrails/activesupport";
import { Devise, type TwoFactorAuthenticatable } from "@blazetrails/devise-two-factor";
import { twoFactorAuthenticatable } from "@blazetrails/devise-two-factor/spec-helpers";
import { constSet } from "@blazetrails/ruby-compat/include";
import { rbModAttrReader, rbModAttrWriter, TopLevel } from "@blazetrails/ruby-compat/object";

interface TwoFactorAuthenticatableDouble extends Omit<TwoFactorAuthenticatable, "otp_secret"> {
  otp_secret: string | null;
  consumed_timestep: number | null;
  passwordConfirmation: string | null;
}

class TwoFactorAuthenticatableDouble {
  declare static defineModelCallbacks: (...callbacks: string[]) => void;
  declare static devise: (...modules: string[]) => void;

  static encrypts(..._attrs: unknown[]): void {}

  static {
    constSet(TopLevel, "TwoFactorAuthenticatableDouble", this);
    extend(this, Callbacks);
    include(this, ValidationsCallbacks);
    extend(this, Devise.Models!);

    rbModAttrReader(this, "otp_secret");
    rbModAttrWriter(this, "otp_secret");

    this.defineModelCallbacks("update");

    this.devise("twoFactorAuthenticatable");

    rbModAttrReader(this, "consumed_timestep");
    rbModAttrWriter(this, "consumed_timestep");
  }

  async saveBang(_: unknown): Promise<boolean> {
    return true;
  }
}

describe("Devise::Models::TwoFactorAuthenticatable", () => {
  it("should be inserted prior to other devise modules", () => {
    expect(Devise.ALL[0]).toEqual("twoFactorAuthenticatable");
  });

  describe("When included in a class", () => {
    twoFactorAuthenticatable(() => new TwoFactorAuthenticatableDouble());
  });
});

describe("Devise::Models::TwoFactorAuthenticatable", () => {
  describe("When clean_up_passwords is called ", () => {
    let subject: TwoFactorAuthenticatableDouble;

    beforeEach(() => {
      subject = new TwoFactorAuthenticatableDouble();
      subject.otpAttempt = "foo";
      subject.passwordConfirmation = "foo";
    });

    it("otp_attempt should be nill", () => {
      subject.cleanUpPasswords();
      expect(subject.otpAttempt).toBeNull();
    });

    it("password_confirmation should be nill", () => {
      subject.cleanUpPasswords();
      expect(subject.passwordConfirmation).toBeNull();
    });
  });
});
