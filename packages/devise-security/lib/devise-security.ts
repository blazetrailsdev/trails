import { days, mattrAccessor, months, type Duration } from "@blazetrails/activesupport";
import { Devise as DeviseModule } from "@blazetrails/devise";
import type { DeviseNamespace } from "@blazetrails/devise/namespaces";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { DeviseSecurity } from "./namespaces.js";

type Validator = new (options: never) => object;

declare module "@blazetrails/devise/namespaces" {
  interface DeviseNamespace {
    expirePasswordAfter: Duration | number | boolean;
    passwordComplexity: Record<string, number>;
    passwordComplexityValidator: string | Validator;
    passwordArchivingCount: number;
    denyOldPasswords: boolean | number | string | null;
    emailValidation: boolean | Record<string, unknown>;
    captchaForRecover: boolean;
    captchaForSignUp: boolean;
    captchaForSignIn: boolean;
    captchaForUnlock: boolean;
    securityQuestionForRecover: boolean;
    securityQuestionForUnlock: boolean;
    securityQuestionForConfirmation: boolean;
    captchaForConfirmation: boolean;
    verificationCodeGenerator: () => string;
    expireAfter: Duration;
    deleteExpiredAfter: Duration | number;
    paranoidCodeRegenerateAfterAttempt: number;
    allowPasswordsEqualToEmail: boolean;
  }
}

export const Devise: DeviseNamespace = DeviseModule;

mattrAccessor.call(Devise, "expirePasswordAfter");
Devise.expirePasswordAfter = months(3);

mattrAccessor.call(Devise, "passwordComplexity");
Devise.passwordComplexity = { digit: 1, lower: 1, symbol: 1, upper: 1 };

mattrAccessor.call(Devise, "passwordComplexityValidator");
Devise.passwordComplexityValidator = "devise_security/password_complexity_validator";

mattrAccessor.call(Devise, "passwordArchivingCount");
Devise.passwordArchivingCount = 5;

mattrAccessor.call(Devise, "denyOldPasswords");
Devise.denyOldPasswords = true;

mattrAccessor.call(Devise, "emailValidation");
Devise.emailValidation = true;

mattrAccessor.call(Devise, "captchaForRecover");
Devise.captchaForRecover = false;

mattrAccessor.call(Devise, "captchaForSignUp");
Devise.captchaForSignUp = false;

mattrAccessor.call(Devise, "captchaForSignIn");
Devise.captchaForSignIn = false;

mattrAccessor.call(Devise, "captchaForUnlock");
Devise.captchaForUnlock = false;

mattrAccessor.call(Devise, "securityQuestionForRecover");
Devise.securityQuestionForRecover = false;

mattrAccessor.call(Devise, "securityQuestionForUnlock");
Devise.securityQuestionForUnlock = false;

mattrAccessor.call(Devise, "securityQuestionForConfirmation");
Devise.securityQuestionForConfirmation = false;

mattrAccessor.call(Devise, "captchaForConfirmation");
Devise.captchaForConfirmation = false;

mattrAccessor.call(Devise, "verificationCodeGenerator");
Devise.verificationCodeGenerator = () => SecureRandom.hex().slice(0, 5);

mattrAccessor.call(Devise, "expireAfter");
Devise.expireAfter = days(90);
mattrAccessor.call(Devise, "deleteExpiredAfter");
Devise.deleteExpiredAfter = days(90);

mattrAccessor.call(Devise, "paranoidCodeRegenerateAfterAttempt");
Devise.paranoidCodeRegenerateAfterAttempt = 10;

mattrAccessor.call(Devise, "allowPasswordsEqualToEmail");
Devise.allowPasswordsEqualToEmail = false;

DeviseSecurity.autoload("Patches", "devise-security/patches");
DeviseSecurity.Controllers.autoload("Helpers", "devise-security/controllers/helpers");

Devise.addModule("passwordExpirable", {
  controller: "passwordExpirable",
  model: "devise-security/models/password_expirable",
  route: "passwordExpired",
});
Devise.addModule("secureValidatable", { model: "devise-security/models/secure_validatable" });
Devise.addModule("passwordArchivable", { model: "devise-security/models/password_archivable" });
Devise.addModule("sessionLimitable", { model: "devise-security/models/session_limitable" });
/** @missingRailsCall add_module — PERMANENT */
Devise.addModule("expirable", { model: "devise-security/models/expirable" });
Devise.addModule("securityQuestionable", { model: "devise-security/models/security_questionable" });
Devise.addModule("paranoidVerification", {
  controller: "paranoidVerificationCode",
  model: "devise-security/models/paranoid_verification",
  route: "verificationCode",
});

export { DeviseSecurity };
