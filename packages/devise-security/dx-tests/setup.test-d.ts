import { days, months } from "@blazetrails/activesupport";
import { Devise } from "@blazetrails/devise";
import type {} from "@blazetrails/devise-security";
import { describe, expectTypeOf, it } from "vitest";

describe("Devise.setup", () => {
  it("takes the options of devise-security", () => {
    Devise.setup((config) => {
      config.expirePasswordAfter = months(3);
      config.passwordComplexity = { digit: 1, lower: 1, symbol: 1, upper: 1 };
      config.passwordComplexityValidator = "devise_security/password_complexity_validator";
      config.passwordArchivingCount = 5;
      config.denyOldPasswords = true;
      config.emailValidation = { mode: "strict" };
      config.captchaForRecover = true;
      config.captchaForSignUp = true;
      config.captchaForSignIn = true;
      config.captchaForUnlock = true;
      config.captchaForConfirmation = true;
      config.securityQuestionForRecover = true;
      config.securityQuestionForUnlock = true;
      config.securityQuestionForConfirmation = true;
      config.verificationCodeGenerator = () => "12345";
      config.expireAfter = days(90);
      config.deleteExpiredAfter = days(90);
      config.paranoidCodeRegenerateAfterAttempt = 10;
      config.allowPasswordsEqualToEmail = false;
      // @ts-expect-error each kind of character takes a count
      config.passwordComplexity = { digit: true };
    });
    expectTypeOf(Devise.passwordArchivingCount).toEqualTypeOf<number>();
  });
});
