import { Devise } from "@blazetrails/devise";
import type {} from "@blazetrails/devise-two-factor";
import { describe, expectTypeOf, it } from "vitest";

describe("Devise.setup", () => {
  it("takes the options of devise-two-factor", () => {
    Devise.setup((config) => {
      config.otpSecretLength = 20;
      config.otpAllowedDrift = 30;
      config.otpEncryptedAttributeOptions = { deterministic: false };
      config.otpBackupCodeLength = 16;
      config.otpNumberOfBackupCodes = 5;
      config.otpSecretEncryptionKey = null;
      // @ts-expect-error a drift is a number of seconds
      config.otpAllowedDrift = "30";
    });
    expectTypeOf(Devise.otpSecretLength).toEqualTypeOf<number>();
  });
});
