import type { ActionController } from "@blazetrails/actionpack";
import {
  Concern,
  I18n,
  Tryable,
  camelize,
  extend,
  isPresent,
  type Extended,
} from "@blazetrails/activesupport";
import { Devise } from "@blazetrails/devise";
import { flatten } from "@blazetrails/ruby-compat/array";
import { hashAref, hashAset } from "@blazetrails/ruby-compat/hash";
import { classModule, include, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbFSend, rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";
import { DeviseSecurity } from "../namespaces.js";

type SecurityQuestionable = { security_question_answer: string | null };

declare module "@blazetrails/actionpack" {
  namespace ActionController {
    interface Base {
      /** @returnsUnknown PERMANENT */
      isValidCaptchaOrSecurityQuestion(
        resource: SecurityQuestionable,
        params: Record<string, unknown>,
      ): Promise<unknown>;
      /** @returnsUnknown PERMANENT */
      isValidCaptchaIfDefined(captcha: unknown): Promise<unknown>;
      isValidSecurityQuestionAnswer(resource: SecurityQuestionable, answer: unknown): boolean;
      changePasswordRequiredPathFor(resourceOrScope?: unknown): string;
      paranoidVerificationCodePathFor(resourceOrScope?: unknown): string;
      isIgnorePasswordExpire(): boolean;
      isIgnoreParanoidVerificationCode(): boolean;
    }

    namespace Base {
      const initRecoverPasswordCaptcha: Extended<typeof ClassMethods>["initRecoverPasswordCaptcha"];
    }
  }
}

type Host = ActionController.Base &
  Helpers & {
    isDeviseController(): boolean;
    storeLocationFor(resourceOrScope: unknown, location: string | null): Promise<void>;
    _deviseRouteContext(): unknown;
    verifyRecaptcha?(): unknown;
    isValidCaptcha?(captcha: unknown): unknown;
  };

export class RecoverPasswordCaptcha {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  new(): unknown {
    return rbCallSuper(this, RecoverPasswordCaptcha.prototype.new);
  }
}

export const ClassMethods = {
  initRecoverPasswordCaptcha(this: object): void {
    include(this, RecoverPasswordCaptcha);
  },
};

export class Helpers {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  declare static ClassMethods: typeof ClassMethods;
  static RecoverPasswordCaptcha = RecoverPasswordCaptcha;

  /** @returnsUnknown PERMANENT */
  async isValidCaptchaOrSecurityQuestion(
    this: Host,
    resource: SecurityQuestionable,
    params: Record<string, unknown>,
  ): Promise<unknown> {
    const captcha = await this.isValidCaptchaIfDefined(hashAref(params, "captcha"));
    return rtest(captcha)
      ? captcha
      : this.isValidSecurityQuestionAnswer(resource, hashAref(params, "security_question_answer"));
  }

  /** @returnsUnknown PERMANENT */
  async isValidCaptchaIfDefined(this: Host, captcha: unknown): Promise<unknown> {
    const recaptcha = rbObjRespondTo(this, "verifyRecaptcha") && (await this.verifyRecaptcha!());
    return rtest(recaptcha)
      ? recaptcha
      : rbObjRespondTo(this, "isValidCaptcha") && (await this.isValidCaptcha!(captcha));
  }

  isValidSecurityQuestionAnswer(resource: SecurityQuestionable, answer: unknown): boolean {
    return (
      isPresent(resource.security_question_answer) && resource.security_question_answer === answer
    );
  }

  /**
   * @internal
   * @inventedArm loop — PERMANENT
   */
  async handlePasswordChange(this: Host): Promise<void> {
    if (this.warden == null) return;

    if (
      !this.isDeviseController() &&
      !this.isIgnorePasswordExpire() &&
      this.request.format() != null &&
      this.request.format().isHtml!()
    ) {
      for (const scope of flatten(Object.keys(Devise.mappings)) as string[]) {
        if (
          (await this.isSignedIn(scope)) &&
          hashAref(await this.warden.session(scope), "password_expired") === true
        ) {
          if (
            rtest(
              Tryable.try(await rbFSend(this, `current${camelize(scope)}`), "isNeedChangePassword"),
            )
          ) {
            if (this.request.isGet()) {
              await this.storeLocationFor(scope, this.request.originalFullpath);
            }
            await this.redirectForPasswordChange(scope);
            break;
          } else {
            hashAset(await this.warden.session(scope), "password_expired", false);
          }
        }
      }
    }
  }

  /**
   * @internal
   * @inventedArm loop — PERMANENT
   */
  async handleParanoidVerification(this: Host): Promise<void> {
    if (this.warden == null) return;

    if (
      !this.isDeviseController() &&
      !this.isIgnoreParanoidVerificationCode() &&
      this.request.format() != null &&
      this.request.format().isHtml!()
    ) {
      for (const scope of flatten(Object.keys(Devise.mappings)) as string[]) {
        if (
          (await this.isSignedIn(scope)) &&
          hashAref(await this.warden.session(scope), "paranoid_verify") === true
        ) {
          if (
            rtest(
              Tryable.try(
                await rbFSend(this, `current${camelize(scope)}`),
                "isNeedParanoidVerification",
              ),
            )
          ) {
            if (this.request.isGet()) {
              await this.storeLocationFor(scope, this.request.originalFullpath);
            }
            await this.redirectForParanoidVerification(scope);
            break;
          } else {
            hashAset(await this.warden.session(scope), "paranoid_verify", false);
          }
        }
      }
    }
  }

  /** @internal */
  async redirectForPasswordChange(this: Host, scope: string): Promise<unknown> {
    return await this.redirectTo(this.changePasswordRequiredPathFor(scope), {
      alert: I18n.t("change_required", { scope: "devise.password_expired" }) as string,
    });
  }

  /** @internal */
  async redirectForParanoidVerification(this: Host, scope: string): Promise<unknown> {
    return await this.redirectTo(this.paranoidVerificationCodePathFor(scope), {
      alert: I18n.t("code_required", { scope: "devise.paranoid_verify" }) as string,
    });
  }

  /** @internal */
  changePasswordRequiredPathFor(this: Host, resourceOrScope: unknown = null): string {
    const scope = Devise.Mapping!.findScopeBang(resourceOrScope);
    const routerName = Devise.mappings[scope].routerName;
    const context = routerName ? rbFSend(this, routerName) : this._deviseRouteContext();
    return rbFSend(context, camelize(`${scope}_password_expired_path`, "lower")) as string;
  }

  /** @internal */
  paranoidVerificationCodePathFor(this: Host, resourceOrScope: unknown = null): string {
    const scope = Devise.Mapping!.findScopeBang(resourceOrScope);
    const routerName = Devise.mappings[scope].routerName;
    const context = routerName ? rbFSend(this, routerName) : this._deviseRouteContext();
    return rbFSend(
      context,
      camelize(`${scope}_paranoid_verification_code_path`, "lower"),
    ) as string;
  }

  /** @internal */
  isIgnorePasswordExpire(): boolean {
    return false;
  }

  /** @internal */
  isIgnoreParanoidVerificationCode(): boolean {
    return false;
  }
}

extend(Helpers, Concern);
Object.defineProperty(Helpers, "ClassMethods", { value: ClassMethods });
Concern.included.call(Helpers, null, function (this: typeof ActionController.Base) {
  this.beforeAction(":handlePasswordChange");
  this.beforeAction(":handleParanoidVerification");
});

DeviseSecurity.Controllers.Helpers = Helpers;
