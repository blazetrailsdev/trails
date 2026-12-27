import { UnlocksController as DeviseUnlocksController } from "@blazetrails/devise/app/controllers/devise/unlocks-controller.js";

/**
 * Devise's own controller, without the checks that `securityQuestionForUnlock` adds to it for every
 * account type. They are replaced, not skipped, since devise-security adds them after this file loads.
 */
export class UnlocksController extends DeviseUnlocksController {
  protected async checkCaptcha(): Promise<void> {}

  protected async checkSecurityQuestion(): Promise<void> {}
}
