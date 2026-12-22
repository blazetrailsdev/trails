import { ActionController } from "@blazetrails/actionpack";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel, rbFSend } from "@blazetrails/ruby-compat/object";
import { Admin } from "../models/admin.js";

export class ApplicationController extends ActionController.Base {
  static {
    this.protectFromForgery();
    this.beforeAction(":configurePermittedParameters", { if: ":isDeviseController" });
  }

  override async afterSignInPathFor(resource: unknown): Promise<string> {
    if (resource instanceof Admin) {
      return rbFSend(this, "editAdminRegistrationPath", resource) as string;
    } else {
      return await super.afterSignInPathFor(resource);
    }
  }

  protected configurePermittedParameters(): void {
    this.deviseParameterSanitizer().permit("signUp", { keys: ["email", "password", "bio"] });
  }
}

constSet(TopLevel, "ApplicationController", ApplicationController);
