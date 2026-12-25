import { seconds } from "@blazetrails/activesupport";
import { travelBack, travelTo } from "@blazetrails/activesupport/testing/time-helpers";
import { Time } from "@blazetrails/date";
import { ROTP, type TOTP } from "@blazetrails/rotp";
import { CGI } from "@blazetrails/ruby-compat/cgi";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TwoFactorAuthenticatable } from "../models/two-factor-authenticatable.js";

type Columns = {
  -readonly [K in "otp_secret" | "consumed_timestep"]: TwoFactorAuthenticatable[K];
};

/** @noRailsEquivalent PERMANENT */
export interface TwoFactorAuthenticatableSubject extends Columns {
  otp(): TOTP;
  validateAndConsumeOtpBang(code: string | null): Promise<boolean>;
  otpProvisioningUri(account: string, options?: { issuer?: string }): string;
}

interface SubjectClass {
  otpSecretLength: number;
  otpAllowedDrift: number;
  generateOtpSecret(): string;
}

/** @noRailsEquivalent PERMANENT */
export function twoFactorAuthenticatable(
  newSubject: () => TwoFactorAuthenticatableSubject | Promise<TwoFactorAuthenticatableSubject>,
): void {
  let subject: TwoFactorAuthenticatableSubject;
  let subjectClass: SubjectClass;

  beforeEach(async () => {
    subject = await newSubject();
    subjectClass = subject.constructor as unknown as SubjectClass;
    subject.otp_secret = subjectClass.generateOtpSecret();
    subject.consumed_timestep = null;
  });

  describe("required_fields", () => {
    it("should have the attr_encrypted fields for otp_secret", () => {
      expect(TwoFactorAuthenticatable.requiredFields(subjectClass).sort()).toEqual([
        "consumed_timestep",
        "otp_secret",
      ]);
    });
  });

  describe("#otp_secret", () => {
    it("should be of the expected length", () => {
      expect(subject.otp_secret!.length).toEqual(
        Math.floor((subjectClass.otpSecretLength * 8) / 5),
      );
    });
  });

  describe("#validate_and_consume_otp!", () => {
    const otpSecret = "2z6hxkdwi3uvrnpn";

    beforeEach(() => {
      travelTo(Time.now());
      subject.otp_secret = otpSecret;
    });

    afterEach(() => {
      travelBack();
    });

    describe("with a stored consumed_timestep", () => {
      let consumedOtp: string;

      describe("given a precisely correct OTP", () => {
        beforeEach(async () => {
          consumedOtp = new ROTP.TOTP(otpSecret).at(Time.now());
          await subject.validateAndConsumeOtpBang(consumedOtp);
        });

        it("fails to validate", async () => {
          expect(await subject.validateAndConsumeOtpBang(consumedOtp)).toBe(false);
        });
      });

      describe("given a previously valid OTP within the allowed drift", () => {
        beforeEach(async () => {
          consumedOtp = new ROTP.TOTP(otpSecret).at(Time.now().plus(subjectClass.otpAllowedDrift));
          await subject.validateAndConsumeOtpBang(consumedOtp);
        });

        it("fails to validate", async () => {
          expect(await subject.validateAndConsumeOtpBang(consumedOtp)).toBe(false);
        });
      });

      describe("given a valid OTP used multiple times within the allowed drift", () => {
        beforeEach(async () => {
          consumedOtp = new ROTP.TOTP(otpSecret).at(Time.now());
          await subject.validateAndConsumeOtpBang(consumedOtp);
        });

        describe("after the otp interval", () => {
          beforeEach(() => {
            travelTo(seconds(subject.otp().interval).fromNow());
          });

          it("fails to validate", async () => {
            expect(await subject.validateAndConsumeOtpBang(consumedOtp)).toBe(false);
          });
        });
      });

      describe("given a valid OTP used multiple times within the allowed drift after a subsequent login", () => {
        beforeEach(async () => {
          consumedOtp = new ROTP.TOTP(otpSecret).at(Time.now().minus(subjectClass.otpAllowedDrift));
          travelTo(seconds(subjectClass.otpAllowedDrift).ago());
          await subject.validateAndConsumeOtpBang(consumedOtp);
        });

        describe("after the otp interval", () => {
          it("fails to validate", async () => {
            travelTo(seconds(subjectClass.otpAllowedDrift).fromNow());
            const nextOtp = new ROTP.TOTP(otpSecret).at(Time.now());
            expect(await subject.validateAndConsumeOtpBang(nextOtp)).toBe(true);
            expect(await subject.validateAndConsumeOtpBang(consumedOtp)).toBe(false);
          });
        });
      });
    });

    it("validates a precisely correct OTP", async () => {
      const otp = new ROTP.TOTP(otpSecret).at(Time.now());
      expect(await subject.validateAndConsumeOtpBang(otp)).toBe(true);
    });

    it("validates a precisely correct OTP with whitespace", async () => {
      const otp = new ROTP.TOTP(otpSecret).at(Time.now());
      expect(await subject.validateAndConsumeOtpBang(otp.split("").join(" "))).toBe(true);
    });

    it("fails a nil OTP value", async () => {
      const otp = null;
      expect(await subject.validateAndConsumeOtpBang(otp)).toBe(false);
    });

    it("validates an OTP within the allowed drift", async () => {
      const otp = new ROTP.TOTP(otpSecret).at(Time.now().plus(subjectClass.otpAllowedDrift));
      expect(await subject.validateAndConsumeOtpBang(otp)).toBe(true);
    });

    it("does not validate an OTP above the allowed drift", async () => {
      const otp = new ROTP.TOTP(otpSecret).at(Time.now().plus(subjectClass.otpAllowedDrift * 2));
      expect(await subject.validateAndConsumeOtpBang(otp)).toBe(false);
    });

    it("does not validate an OTP below the allowed drift", async () => {
      const otp = new ROTP.TOTP(otpSecret).at(Time.now().minus(subjectClass.otpAllowedDrift * 2));
      expect(await subject.validateAndConsumeOtpBang(otp)).toBe(false);
    });
  });

  describe("#otp_provisioning_uri", () => {
    const account = "user@host.example";
    const issuer = "Tinfoil";
    let secret: string;

    beforeEach(() => {
      secret = `\\w{${Math.floor((subjectClass.otpSecretLength * 8) / 5)}}`;
    });

    it("should return uri with specified account", () => {
      expect(subject.otpProvisioningUri(account)).toMatch(
        new RegExp(`otpauth://totp/${CGI.escape(account)}\\?secret=${secret}`),
      );
    });

    it("should return uri with issuer option", () => {
      expect(subject.otpProvisioningUri(account, { issuer })).toMatch(
        new RegExp(`otpauth://totp/${issuer}:${CGI.escape(account)}\\?.*secret=${secret}(&|$)`),
      );
      expect(subject.otpProvisioningUri(account, { issuer })).toMatch(
        new RegExp(`otpauth://totp/${issuer}:${CGI.escape(account)}\\?.*issuer=${issuer}(&|$)`),
      );
    });
  });
}
