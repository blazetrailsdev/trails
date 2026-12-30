import { Base } from "@blazetrails/activerecord";
import type { Included } from "@blazetrails/activesupport";
import type * as devise from "@blazetrails/devise";
import type { Devise } from "@blazetrails/devise";
import "@blazetrails/devise/orm/active-record";
import { describe, expectTypeOf, it } from "vitest";

interface User
  extends
    Devise.Models.Authenticatable,
    Devise.Models.DatabaseAuthenticatable,
    Devise.Models.Confirmable,
    Devise.Models.Lockable,
    Devise.Models.Recoverable,
    Devise.Models.Registerable,
    Devise.Models.Rememberable,
    Devise.Models.Timeoutable,
    Devise.Models.Trackable,
    Devise.Models.Validatable,
    Devise.Models.Omniauthable {}

class User extends Base {
  declare static confirmByToken: Devise.Models.Confirmable.ClassMethods["confirmByToken"];
  declare static findForDatabaseAuthentication: Devise.Models.DatabaseAuthenticatable.ClassMethods["findForDatabaseAuthentication"];
  declare static unlockAccessByToken: Devise.Models.Lockable.ClassMethods["unlockAccessByToken"];
  declare static withResetPasswordToken: Devise.Models.Recoverable.ClassMethods["withResetPasswordToken"];
  declare static maximumAttempts: Devise.Models.Lockable.ClassMethods["maximumAttempts"];

  static {
    this.devise("databaseAuthenticatable", "confirmable", "lockable", { maximumAttempts: 5 });
  }

  isActiveForAuthentication(): boolean {
    return true;
  }
}

class Admin extends User {
  override async afterConfirmation(): Promise<void> {}
  override inactiveMessage(): string {
    return ":suspended";
  }
  override async isPasswordRequired(): Promise<boolean> {
    return false;
  }
  override rememberableValue(): string {
    return "value";
  }
  override authenticatableSalt(): string | null {
    return null;
  }
  override async isValidPassword(_password: string | null): Promise<boolean> {
    return true;
  }
  override deviseMailer(): typeof Admin {
    return Admin;
  }
  override async sendResetPasswordInstructions(): Promise<string> {
    return "token";
  }
  override get timeoutIn(): null {
    return null;
  }
}

describe("Devise::Models", () => {
  it("types the class macro on ActiveRecord::Base", () => {
    expectTypeOf(Base.devise).returns.toEqualTypeOf<void>();
    // @ts-expect-error a module is named by a String
    expectTypeOf(Base.devise).toBeCallableWith(1);
  });

  it("types the members each module adds to a model", () => {
    const user = new User();
    expectTypeOf(user.skipConfirmationBang()).toEqualTypeOf<void>();
    expectTypeOf(user.isAccessLocked()).toEqualTypeOf<boolean>();
    expectTypeOf(user.lockAccessBang).toBeCallableWith({ sendInstructions: false });
    expectTypeOf(user.sendResetPasswordInstructions()).toEqualTypeOf<Promise<string>>();
    expectTypeOf(user.deviseModules).toEqualTypeOf<string[]>();
    expectTypeOf(user.ifAccessLocked(() => "token")).toEqualTypeOf<Promise<string | false>>();
    expectTypeOf(user.password).toEqualTypeOf<string | null>();
  });

  it("answers the class methods with the model they are called on", () => {
    expectTypeOf(User.confirmByToken("token")).toEqualTypeOf<Promise<User>>();
    expectTypeOf(Admin.confirmByToken("token")).toEqualTypeOf<Promise<Admin>>();
    expectTypeOf(User.findForDatabaseAuthentication({ email: "a@b.c" })).toEqualTypeOf<
      Promise<User | null>
    >();
    expectTypeOf(User.unlockAccessByToken(null)).toEqualTypeOf<Promise<User>>();
    expectTypeOf(User.withResetPasswordToken(null)).toEqualTypeOf<Promise<User | null>>();
    expectTypeOf(User.maximumAttempts).toEqualTypeOf<number>();
  });

  it("types every instance method of each module", () => {
    type Methods<M extends object, Interface> =
      Pick<Included<M>, Exclude<keyof Included<M>, keyof Base> & keyof Included<M>> extends Pick<
        Interface,
        Extract<Exclude<keyof Included<M>, keyof Base>, keyof Interface>
      >
        ? Exclude<keyof Included<M>, keyof Interface | keyof Base>
        : "a signature differs";

    expectTypeOf<
      Methods<devise.DatabaseAuthenticatable, Devise.Models.DatabaseAuthenticatable>
    >().toBeNever();
    expectTypeOf<
      Methods<Omit<devise.Confirmable, "pendingAnyConfirmation">, Devise.Models.Confirmable>
    >().toBeNever();
    expectTypeOf<
      Methods<Omit<devise.Lockable, "ifAccessLocked">, Devise.Models.Lockable>
    >().toBeNever();
    expectTypeOf<Methods<devise.Recoverable, Devise.Models.Recoverable>>().toBeNever();
    expectTypeOf<Methods<devise.Rememberable, Devise.Models.Rememberable>>().toBeNever();
    expectTypeOf<Methods<devise.Timeoutable, Devise.Models.Timeoutable>>().toBeNever();
    expectTypeOf<Methods<devise.Trackable, Devise.Models.Trackable>>().toBeNever();
    expectTypeOf<Methods<devise.Validatable, Devise.Models.Validatable>>().toBeNever();
    expectTypeOf<Methods<devise.Authenticatable, Devise.Models.Authenticatable>>().toBeNever();
  });
});
