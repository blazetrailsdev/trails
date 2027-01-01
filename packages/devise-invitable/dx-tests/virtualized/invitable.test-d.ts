import { Base, type Relation } from "@blazetrails/activerecord";
import type { DeviseInvitable } from "@blazetrails/devise-invitable";
import { describe, expectTypeOf, it } from "vitest";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
interface Admin extends DeviseInvitable.Inviter {}

class Admin extends Base {
  declare email: string | null;
}

class User extends Base {
  static {
    this.devise("databaseAuthenticatable", "recoverable", "invitable", { invitationLimit: 5 });
  }
}

class Member extends Base {
  static {
    this.devise("databaseAuthenticatable");
  }
}

describe("a model that is invitable", () => {
  it("has the members of Devise::Models::Invitable", () => {
    const user = new User();
    expectTypeOf(user.acceptInvitationBang()).toEqualTypeOf<Promise<boolean | null>>();
    expectTypeOf(user.hasInvitationsLeft()).toEqualTypeOf<Promise<boolean>>();
    expectTypeOf(user.rawInvitationToken).toEqualTypeOf<string | null>();
    expectTypeOf(user.inviteBang).toBeCallableWith(new Admin(), { validate: false });
    expectTypeOf(user.password).toEqualTypeOf<string | null>();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'accept_invitation!'
    void new Member().acceptInvitationBang();
  });

  it("has its class methods and scopes", () => {
    expectTypeOf(User.inviteBang({ email: "a@b.c" }, new Admin())).toEqualTypeOf<Promise<User>>();
    expectTypeOf(User.findByInvitationToken("t", true)).toEqualTypeOf<Promise<User | null>>();
    expectTypeOf(User.invitationAccepted()).toEqualTypeOf<Relation<User>>();
    expectTypeOf(User.invitationLimit).toEqualTypeOf<number | null>();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'invite!' for class Member
    void Member.inviteBang({ email: "a@b.c" });
  });
});
