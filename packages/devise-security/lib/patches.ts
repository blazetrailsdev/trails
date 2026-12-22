import { Autoload, extend, type Extended } from "@blazetrails/activesupport";
import { Devise } from "@blazetrails/devise";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import { rbAutoloadLoad } from "@blazetrails/ruby-compat/variable";
import { DeviseSecurity } from "./namespaces.js";
import { ControllerCaptcha } from "./patches/controller-captcha.js";
import { ControllerSecurityQuestion } from "./patches/controller-security-question.js";

/** @inventedArm rbAutoloadLoad — PERMANENT */
export async function apply(): Promise<void> {
  if (Devise.captchaForRecover || Devise.securityQuestionForRecover) {
    await rbAutoloadLoad(Devise, "PasswordsController");
    include(Devise.PasswordsController!, ControllerCaptcha);
  }
  if (Devise.captchaForUnlock || Devise.securityQuestionForUnlock) {
    await rbAutoloadLoad(Devise, "UnlocksController");
    include(Devise.UnlocksController!, ControllerCaptcha);
  }
  if (Devise.captchaForConfirmation) {
    await rbAutoloadLoad(Devise, "ConfirmationsController");
    include(Devise.ConfirmationsController!, ControllerCaptcha);
  }

  if (Devise.securityQuestionForRecover) {
    await rbAutoloadLoad(Devise, "PasswordsController");
    include(Devise.PasswordsController!, ControllerSecurityQuestion);
  }
  if (Devise.securityQuestionForUnlock) {
    await rbAutoloadLoad(Devise, "UnlocksController");
    include(Devise.UnlocksController!, ControllerSecurityQuestion);
  }
  if (Devise.securityQuestionForConfirmation) {
    await rbAutoloadLoad(Devise, "ConfirmationsController");
    include(Devise.ConfirmationsController!, ControllerSecurityQuestion);
  }

  if (Devise.captchaForSignUp) {
    await rbAutoloadLoad(Devise, "RegistrationsController");
    include(Devise.RegistrationsController!, ControllerCaptcha);
  }
  if (Devise.captchaForSignIn) {
    await rbAutoloadLoad(Devise, "SessionsController");
    include(Devise.SessionsController!, ControllerCaptcha);
  }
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
