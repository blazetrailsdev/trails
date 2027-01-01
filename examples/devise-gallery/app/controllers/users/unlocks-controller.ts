import { UnlocksController as DeviseUnlocksController } from "@blazetrails/devise/app/controllers/devise/unlocks-controller.js";

/**
 * Devise's own controller, for `User` and `TwoFactorUser`, which have no security answer. It skips
 * the checks that `securityQuestionForUnlock` adds for every account type.
 */
export class UnlocksController extends DeviseUnlocksController {
  static {
    this.skipBeforeAction(":checkCaptcha", ":checkSecurityQuestion");
  }
}
