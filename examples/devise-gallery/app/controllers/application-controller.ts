import { ActionController } from "@blazetrails/actionpack";

export class ApplicationController extends ActionController.Base {
  static {
    this.helperMethod("signedInRootPath");
  }

  /**
   * An expired password or a pending verification code holds back the pages of the strict and the
   * everything account, and no other. devise-security checks every signed-in account on every page otherwise.
   */
  override isIgnorePasswordExpire(): boolean {
    return true;
  }

  override isIgnoreParanoidVerificationCode(): boolean {
    return true;
  }

  /**
   * What devise-security's `checkCaptcha` asks. `CaptchaHelper` puts the answer in the session,
   * and this takes it out, so that the next request needs a new sum.
   */
  protected async isValidCaptcha(captcha: unknown): Promise<boolean> {
    const answer = await this.session.delete("captcha");
    return answer != null && String(captcha).trim() === String(answer);
  }

  /** Where devise-passwordless goes once it has sent a link. Only members sign in with one. */
  override afterMagicLinkSentPathFor(_resourceOrScope: unknown): string {
    return this.memberRootPath();
  }
}
