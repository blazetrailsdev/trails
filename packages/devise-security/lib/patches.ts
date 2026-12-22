import { Autoload, extend, type Extended } from "@blazetrails/activesupport";
import { Devise } from "@blazetrails/devise";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import { DeviseSecurity } from "./namespaces.js";
import { ControllerCaptcha } from "./patches/controller-captcha.js";
import { ControllerSecurityQuestion } from "./patches/controller-security-question.js";

export function apply(): void {
  if (Devise.captchaForRecover || Devise.securityQuestionForRecover) {
    include(Devise.PasswordsController!, ControllerCaptcha);
  }
  if (Devise.captchaForUnlock || Devise.securityQuestionForUnlock) {
    include(Devise.UnlocksController!, ControllerCaptcha);
  }
  if (Devise.captchaForConfirmation) include(Devise.ConfirmationsController!, ControllerCaptcha);

  if (Devise.securityQuestionForRecover) {
    include(Devise.PasswordsController!, ControllerSecurityQuestion);
  }
  if (Devise.securityQuestionForUnlock) {
    include(Devise.UnlocksController!, ControllerSecurityQuestion);
  }
  if (Devise.securityQuestionForConfirmation) {
    include(Devise.ConfirmationsController!, ControllerSecurityQuestion);
  }

  if (Devise.captchaForSignUp) include(Devise.RegistrationsController!, ControllerCaptcha);
  if (Devise.captchaForSignIn) include(Devise.SessionsController!, ControllerCaptcha);
}

export const Patches = extend(
  {
    name: "DeviseSecurity::Patches",
    /** @noRailsEquivalent PERMANENT */
    loadPath: {},
    apply,
  },
  Autoload,
) as Autoload.Autoload &
  Extended<typeof Autoload> & {
    apply: typeof apply;
    ControllerCaptcha: typeof ControllerCaptcha;
    ControllerSecurityQuestion: typeof ControllerSecurityQuestion;
  };

Patches.autoload("ControllerCaptcha", "devise-security/patches/controller_captcha");
Patches.ControllerCaptcha = ControllerCaptcha;
Patches.autoload(
  "ControllerSecurityQuestion",
  "devise-security/patches/controller_security_question",
);
Patches.ControllerSecurityQuestion = ControllerSecurityQuestion;

constSet(DeviseSecurity, "Patches", Patches);
