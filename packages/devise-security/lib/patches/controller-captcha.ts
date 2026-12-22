import type { ActionController } from "@blazetrails/actionpack";
import { Concern, extend } from "@blazetrails/activesupport";
import { classModule } from "@blazetrails/ruby-compat/include";
import { rtest } from "@blazetrails/ruby-compat/object";

type Host = ActionController.Base & {
  isValidCaptchaIfDefined(captcha: unknown): Promise<unknown>;
};

export class ControllerCaptcha {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  /** @internal */
  async checkCaptcha(this: Host): Promise<void> {
    if (rtest(await this.isValidCaptchaIfDefined(this.params.get("captcha")))) return;

    if (this.isNavigationalFormat()) {
      (await this.flash).set("alert", this.t("devise.invalid_captcha"));
    }
    await this.respondWith({}, { location: this.urlFor({ action: "new" }) });
  }
}

extend(ControllerCaptcha, Concern);
Concern.included.call(ControllerCaptcha, null, function (this: typeof ActionController.Base) {
  this.prependBeforeAction(":checkCaptcha", { only: ["create"] });
});
