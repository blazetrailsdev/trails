import { SessionsController as DeviseSessionsController } from "@blazetrails/devise/app/controllers/devise/sessions-controller.js";

/** Devise's own controller, which also permits the code. */
export class SessionsController extends DeviseSessionsController {
  static {
    this.beforeAction(":configureSignInParams", { only: ["new", "create"] });
  }

  protected configureSignInParams(): void {
    this.deviseParameterSanitizer().permit("signIn", { keys: ["otpAttempt"] });
  }
}
