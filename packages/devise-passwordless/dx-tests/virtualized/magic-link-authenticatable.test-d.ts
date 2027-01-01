import { Base } from "@blazetrails/activerecord";
import type { Duration } from "@blazetrails/activesupport";
import { describe, expectTypeOf, it } from "vitest";

class Member extends Base {
  static {
    this.devise("magicLinkAuthenticatable", "rememberable");
  }
}

class CombinedUser extends Base {
  static {
    this.devise("databaseAuthenticatable", "magicLinkAuthenticatable");
  }
}

describe("a model that is magicLinkAuthenticatable", () => {
  it("has the members of Devise::Models::MagicLinkAuthenticatable", () => {
    const member = new Member();
    expectTypeOf(member.sendMagicLink({ rememberMe: true })).toEqualTypeOf<Promise<void>>();
    expectTypeOf(member.encodePasswordlessToken()).toEqualTypeOf<string>();
    expectTypeOf(member.isActiveForMagicLinkAuthentication()).toEqualTypeOf<boolean>();
    // @ts-expect-error a model without databaseAuthenticatable has no password=
    member.password = "password";
  });

  it("keeps the password of a model that is databaseAuthenticatable too", () => {
    const user = new CombinedUser();
    user.password = "password";
    expectTypeOf(new CombinedUser().password).toEqualTypeOf<string | null>();
    expectTypeOf(user.sendMagicLink()).toEqualTypeOf<Promise<void>>();
  });

  it("has its class methods and config accessors", () => {
    expectTypeOf(Member.findForMagicLinkAuthentication({ email: "a@b.c" })).toEqualTypeOf<
      Promise<Member | null>
    >();
    expectTypeOf(Member.decodePasswordlessToken("token", Member)).resolves.toEqualTypeOf<
      [Member | null, Record<string, unknown>]
    >();
    expectTypeOf(Member.passwordlessLoginWithin).toEqualTypeOf<Duration>();
    expectTypeOf(Member.passwordlessExpireOldTokensOnSignIn).toEqualTypeOf<boolean>();
  });
});
