import { ActionController } from "@blazetrails/actionpack";

export class ApplicationController extends ActionController.Base {
  /**
   * An expired password, or a code to enter, holds back the strict account's page and no
   * other. devise-security checks every signed-in account on every page otherwise.
   */
  protected isIgnorePasswordExpire(): boolean {
    return true;
  }

  protected isIgnoreParanoidVerificationCode(): boolean {
    return true;
  }
}
