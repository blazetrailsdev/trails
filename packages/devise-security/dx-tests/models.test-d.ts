import { ActionController } from "@blazetrails/actionpack";
import { Base, type Relation } from "@blazetrails/activerecord";
import type { Included } from "@blazetrails/activesupport";
import type { Devise } from "@blazetrails/devise";
import type * as devise from "@blazetrails/devise-security";
import { describe, expectTypeOf, it } from "vitest";

interface Admin
  extends
    Devise.Models.Authenticatable,
    Devise.Models.DatabaseAuthenticatable,
    Devise.Models.Lockable,
    Devise.Models.Validatable,
    Devise.Models.SecureValidatable,
    Devise.Models.PasswordExpirable,
    Devise.Models.PasswordArchivable,
    Devise.Models.SessionLimitable,
    Devise.Models.Expirable,
    Devise.Models.SecurityQuestionable,
    Devise.Models.ParanoidVerification {}

class Admin extends Base {
  declare static deleteAllExpired: Devise.Models.Expirable.ClassMethods["deleteAllExpired"];
  declare static expiredFor: Devise.Models.Expirable.ClassMethods["expiredFor"];
  declare static withExpiredPassword: Devise.Models.PasswordExpirable.ClassMethods["withExpiredPassword"];
  declare static passwordArchivingCount: Devise.Models.PasswordArchivable.ClassMethods["passwordArchivingCount"];

  static {
    this.devise("databaseAuthenticatable", "expirable", "sessionLimitable");
  }

  isSkipSessionLimitable(): boolean {
    return true;
  }
}

class ApplicationController extends ActionController.Base {
  override isIgnorePasswordExpire(): boolean {
    return true;
  }
}

describe("devise-security's models", () => {
  it("types the members each module adds to a model", () => {
    const admin = new Admin();
    expectTypeOf(admin.needChangePasswordBang()).toEqualTypeOf<
      Promise<boolean | null | undefined>
    >();
    expectTypeOf(admin.expirePasswordBang).toEqualTypeOf(admin.needChangePasswordBang);
    expectTypeOf(admin.updateUniqueSessionIdBang("id")).toEqualTypeOf<Promise<boolean>>();
    expectTypeOf(admin.generateParanoidCode()).toEqualTypeOf<Promise<boolean | undefined>>();
    expectTypeOf(admin.verifyCode).toBeCallableWith("code");
    // @ts-expect-error a session is named by a String
    expectTypeOf(admin.updateUniqueSessionIdBang).toBeCallableWith(1);
  });

  it("answers the scopes with the model they are called on", () => {
    expectTypeOf(Admin.expiredFor()).toEqualTypeOf<Relation<Admin>>();
    expectTypeOf(Admin.withExpiredPassword()).toEqualTypeOf<Relation<Admin>>();
    expectTypeOf(Admin.deleteAllExpired()).toEqualTypeOf<Promise<number>>();
    expectTypeOf(Admin.passwordArchivingCount).toEqualTypeOf<number>();
  });

  it("types every instance method of each module", () => {
    type Differing<M extends object, Interface> = {
      [K in Exclude<keyof Included<M>, keyof Base | `_${string}`>]: K extends keyof Interface
        ? Pick<Included<M>, K> extends Pick<Interface, K>
          ? never
          : K
        : K;
    }[Exclude<keyof Included<M>, keyof Base | `_${string}`>];

    expectTypeOf<Differing<devise.Compatibility, Devise.Models.Compatibility>>().toBeNever();
    expectTypeOf<Differing<devise.ActiveRecordPatch, Devise.Models.Compatibility>>().toBeNever();
    expectTypeOf<
      Differing<devise.DatabaseAuthenticatablePatch, Devise.Models.DatabaseAuthenticatablePatch>
    >().toBeNever();
    expectTypeOf<Differing<devise.Expirable, Devise.Models.Expirable>>().toBeNever();
    expectTypeOf<
      Differing<devise.ParanoidVerification, Devise.Models.ParanoidVerification>
    >().toBeNever();
    expectTypeOf<
      Differing<devise.PasswordArchivable, Devise.Models.PasswordArchivable>
    >().toBeNever();
    expectTypeOf<
      Differing<devise.PasswordExpirable, Devise.Models.PasswordExpirable>
    >().toBeNever();
    expectTypeOf<
      Differing<devise.SecureValidatable, Devise.Models.SecureValidatable>
    >().toBeNever();
    expectTypeOf<Differing<devise.SessionLimitable, Devise.Models.SessionLimitable>>().toBeNever();
  });

  it("types every class method of each module", () => {
    type Missing<M extends { ClassMethods: object }, Interface> = Exclude<
      | keyof M["ClassMethods"]
      | Exclude<keyof M & string, "ClassMethods" | "prototype" | "assertSecureValidationsApiBang">,
      keyof Interface
    >;
    expectTypeOf<
      Missing<typeof devise.Expirable, Devise.Models.Expirable.ClassMethods>
    >().toBeNever();
    expectTypeOf<
      Missing<typeof devise.PasswordArchivable, Devise.Models.PasswordArchivable.ClassMethods>
    >().toBeNever();
    expectTypeOf<
      Missing<typeof devise.PasswordExpirable, Devise.Models.PasswordExpirable.ClassMethods>
    >().toBeNever();
    expectTypeOf<
      Missing<typeof devise.SecureValidatable, Devise.Models.SecureValidatable.ClassMethods>
    >().toBeNever();
  });
});

describe("DeviseSecurity::Controllers::Helpers", () => {
  it("types the helpers of every controller", () => {
    expectTypeOf<
      ApplicationController["isIgnorePasswordExpire"]
    >().returns.toEqualTypeOf<boolean>();
    expectTypeOf<
      ActionController.Base["changePasswordRequiredPathFor"]
    >().returns.toEqualTypeOf<string>();
    expectTypeOf<ActionController.Base["isValidSecurityQuestionAnswer"]>().toBeCallableWith(
      { security_question_answer: null },
      "answer",
    );
    expectTypeOf(ActionController.Base.initRecoverPasswordCaptcha).returns.toEqualTypeOf<void>();
  });
});
