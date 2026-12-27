import { UnlocksController as DeviseUnlocksController } from "@blazetrails/devise/app/controllers/devise/unlocks-controller.js";

/**
 * Devise's own controller, for `User` and `TwoFactorUser`, which have no security answer. It leaves out
 * the checks that `securityQuestionForUnlock` adds for every account type. They are replaced, not
 * skipped, since devise-security adds them after this file loads.
 */
export class UnlocksController extends DeviseUnlocksController {
  protected async checkCaptcha(): Promise<void> {}

  protected async checkSecurityQuestion(): Promise<void> {}
}
