import type { Base as ViewBase } from "@blazetrails/actionview";
import { ActionController } from "@blazetrails/actionpack";
import { Base, type Relation } from "@blazetrails/activerecord";
import type { Included } from "@blazetrails/activesupport";
import type { Devise } from "@blazetrails/devise";
import type * as devise from "@blazetrails/devise-invitable";
import type { DeviseInvitable } from "@blazetrails/devise-invitable";
import { InvitationsController } from "@blazetrails/devise-invitable/app/controllers/devise/invitations-controller";
import { describe, expectTypeOf, it } from "vitest";

interface User
  extends
    Devise.Models.Authenticatable,
    Devise.Models.DatabaseAuthenticatable,
    Devise.Models.Confirmable,
    Devise.Models.Recoverable,
    Devise.Models.Validatable,
    Devise.Models.Invitable {}

class User extends Base {
  declare static inviteBang: Devise.Models.Invitable.ClassMethods["inviteBang"];
  declare static acceptInvitationBang: Devise.Models.Invitable.ClassMethods["acceptInvitationBang"];
  declare static findByInvitationToken: Devise.Models.Invitable.ClassMethods["findByInvitationToken"];
  declare static invitationAccepted: Devise.Models.Invitable.ClassMethods["invitationAccepted"];
  declare static invitationLimit: Devise.Models.Invitable.ClassMethods["invitationLimit"];

  static {
    this.devise("databaseAuthenticatable", "invitable", { invitationLimit: 5 });
  }
}

interface Admin extends DeviseInvitable.Inviter {
  email: string | null;
}
class Admin extends Base {}

class ApplicationController extends ActionController.Base {
  override afterInvitePathFor(_inviter: unknown): string {
    return "/invited";
  }
}

class TeammatesController extends InvitationsController {
  override afterAcceptPathFor(_resource: unknown): string {
    return "/welcome";
  }

  override authenticateInviterBang(): boolean {
    return true;
  }
}

describe("Devise::Models::Invitable", () => {
  it("types the members it adds to a model", () => {
    const user = new User();
    expectTypeOf(user.acceptInvitationBang()).toEqualTypeOf<Promise<boolean | null>>();
    expectTypeOf(user.rawInvitationToken).toEqualTypeOf<string | null>();
    expectTypeOf(user.invitationDueAt()).resolves.not.toBeAny();
    expectTypeOf(user.hasInvitationsLeft()).toEqualTypeOf<Promise<boolean>>();
    expectTypeOf(user.inviteBang).toBeCallableWith(new Admin(), { validate: false });
    // @ts-expect-error a String does not invite
    expectTypeOf(user.inviteBang).toBeCallableWith("admin");
  });

  it("answers the class methods with the model they are called on", () => {
    expectTypeOf(User.inviteBang({ email: "a@b.c" }, new Admin())).toEqualTypeOf<Promise<User>>();
    expectTypeOf(User.acceptInvitationBang({ invitationToken: "t" })).toEqualTypeOf<
      Promise<User>
    >();
    expectTypeOf(User.findByInvitationToken("t", true)).toEqualTypeOf<Promise<User | null>>();
    expectTypeOf(User.invitationAccepted()).toEqualTypeOf<Relation<User>>();
    expectTypeOf(User.invitationLimit).toEqualTypeOf<number | null>();
  });

  it("types every instance method of each module", () => {
    type Differing<M extends object, Interface> = {
      [K in Exclude<keyof Included<M>, keyof Base | `_${string}`>]: K extends keyof Interface
        ? Pick<Included<M>, K> extends Pick<Interface, K>
          ? never
          : K
        : K;
    }[Exclude<keyof Included<M>, keyof Base | `_${string}`>];

    expectTypeOf<Differing<devise.Inviter, DeviseInvitable.Inviter>>().toBeNever();
    expectTypeOf<
      Differing<Omit<devise.Invitable, "inviteBang">, Devise.Models.Invitable>
    >().toBeNever();
  });

  it("types every class method of each module", () => {
    type Missing<M extends { ClassMethods: object }, Interface> = Exclude<
      | keyof M["ClassMethods"]
      | Exclude<keyof M & string, "ClassMethods" | "prototype" | "requiredFields">,
      keyof Interface
    >;
    expectTypeOf<
      Missing<typeof devise.Inviter, DeviseInvitable.Inviter.ClassMethods>
    >().toBeNever();
    expectTypeOf<
      Missing<typeof devise.Invitable, Devise.Models.Invitable.ClassMethods>
    >().toBeNever();
  });
});

describe("DeviseInvitable::Controllers::Helpers", () => {
  it("types the helpers of every controller", () => {
    expectTypeOf<ActionController.Base["invalidTokenPathFor"]>().returns.toEqualTypeOf<
      string | Promise<string>
    >();
    expectTypeOf<ApplicationController["afterInvitePathFor"]>().returns.toEqualTypeOf<string>();
    expectTypeOf<TeammatesController["afterInvitePathFor"]>().returns.toEqualTypeOf<
      string | Promise<string>
    >();
  });

  it("types the URL helpers of controllers and views", () => {
    expectTypeOf<ActionController.Base["newInvitationPath"]>().returns.toEqualTypeOf<string>();
    expectTypeOf<ViewBase["acceptInvitationUrl"]>().returns.toEqualTypeOf<string>();
  });
});
