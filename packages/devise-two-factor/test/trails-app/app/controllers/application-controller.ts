import { ActionController } from "@blazetrails/actionpack";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";

export class ApplicationController extends ActionController.Base {
  static {
    this.beforeAction(":configurePermittedParameters", { if: ":isDeviseController" });
  }

  protected configurePermittedParameters(): void {
    this.deviseParameterSanitizer().permit("signIn", { keys: ["otpAttempt"] });
  }
}

constSet(TopLevel, "ApplicationController", ApplicationController);
