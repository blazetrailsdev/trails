import { Base, type Relation } from "@blazetrails/activerecord";
import { describe, expectTypeOf, it } from "vitest";

class User extends Base {
  static {
    this.devise(
      "databaseAuthenticatable",
      "passwordExpirable",
      "secureValidatable",
      "passwordArchivable",
      "sessionLimitable",
      "expirable",
      "securityQuestionable",
      "paranoidVerification",
      { passwordArchivingCount: 3 },
    );
  }
}

class Member extends Base {
  static {
    this.devise("databaseAuthenticatable", "expirable");
  }
}

describe("a model with the modules of devise-security", () => {
  it("has the members of each", () => {
    const user = new User();
    expectTypeOf(user.needChangePasswordBang()).toEqualTypeOf<
      Promise<boolean | null | undefined>
    >();
    expectTypeOf(user.updateUniqueSessionIdBang("id")).toEqualTypeOf<Promise<boolean>>();
    expectTypeOf(user.generateParanoidCode()).toEqualTypeOf<Promise<boolean | undefined>>();
    expectTypeOf(user.verifyCode("code")).toEqualTypeOf<Promise<boolean | undefined>>();
    expectTypeOf(user.password).toEqualTypeOf<string | null>();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'need_change_password!'
    void new Member().needChangePasswordBang();
  });

  it("has the class methods and scopes of each", () => {
    expectTypeOf(User.withExpiredPassword()).toEqualTypeOf<Relation<User>>();
    expectTypeOf(User.expiredFor()).toEqualTypeOf<Relation<User>>();
    expectTypeOf(Member.deleteAllExpired()).toEqualTypeOf<Promise<number>>();
    expectTypeOf(User.passwordArchivingCount).toEqualTypeOf<number>();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'password_archiving_count'
    void Member.passwordArchivingCount;
  });
});
