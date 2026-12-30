import { Base } from "@blazetrails/activerecord";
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
  override isPasswordRequired(): boolean {
    return false;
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
    expectTypeOf(user.password).toEqualTypeOf<string | null>();
  });

  it("answers the class methods with the model they are called on", () => {
    expectTypeOf(User.confirmByToken("token")).toEqualTypeOf<Promise<User>>();
    expectTypeOf(Admin.confirmByToken("token")).toEqualTypeOf<Promise<Admin>>();
    expectTypeOf(User.findForDatabaseAuthentication({ email: "a@b.c" })).toEqualTypeOf<
      Promise<User | null>
    >();
    expectTypeOf(User.maximumAttempts).toEqualTypeOf<number>();
  });
});
