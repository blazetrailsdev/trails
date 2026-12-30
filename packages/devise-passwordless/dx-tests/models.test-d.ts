import type { Base as ViewBase } from "@blazetrails/actionview";
import { ActionController } from "@blazetrails/actionpack";
import { Base } from "@blazetrails/activerecord";
import type { Duration, Included } from "@blazetrails/activesupport";
import type { Devise } from "@blazetrails/devise";
import type {} from "@blazetrails/devise-passwordless";
import type { MagicLinkAuthenticatable } from "@blazetrails/devise-passwordless/models/magic-link-authenticatable.js";
import type { MessageEncryptorTokenizer } from "@blazetrails/devise-passwordless/passwordless/tokenizers/message-encryptor-tokenizer.js";
import type { SignedGlobalIDTokenizer } from "@blazetrails/devise-passwordless/passwordless/tokenizers/signed-global-id-tokenizer.js";
import { describe, expectTypeOf, it } from "vitest";

interface Member
  extends
    Devise.Models.Authenticatable,
    Devise.Models.Rememberable,
    Devise.Models.Validatable,
    Devise.Models.MagicLinkAuthenticatable {}

class Member extends Base {
  declare static decodePasswordlessToken: Devise.Models.MagicLinkAuthenticatable.ClassMethods["decodePasswordlessToken"];
  declare static findForMagicLinkAuthentication: Devise.Models.MagicLinkAuthenticatable.ClassMethods["findForMagicLinkAuthentication"];

  static {
    this.devise("magicLinkAuthenticatable", "rememberable");
  }

  async afterMagicLinkAuthentication(): Promise<void> {}
}

interface CombinedUser
  extends Devise.Models.DatabaseAuthenticatable, Devise.Models.MagicLinkAuthenticatable {
  password: string | null;
}
class CombinedUser extends Base {}

abstract class KeyedTokenizer {
  constructor(readonly key: string) {}

  static encode(_resource: unknown): string {
    return "token";
  }

  static async decode(_token: string): Promise<[unknown, Record<string, unknown>]> {
    return [null, {}];
  }
}

class ApplicationController extends ActionController.Base {
  override afterMagicLinkSentPathFor(_resourceOrScope: unknown): string {
    return "/sent";
  }
}

describe("Devise::Models::MagicLinkAuthenticatable", () => {
  it("types the members it adds to a model", () => {
    const member = new Member();
    expectTypeOf(member.sendMagicLink({ rememberMe: true })).toEqualTypeOf<Promise<void>>();
    expectTypeOf(member.encodePasswordlessToken()).toEqualTypeOf<string>();
    expectTypeOf(member.isActiveForMagicLinkAuthentication()).toEqualTypeOf<boolean>();
    expectTypeOf(new CombinedUser().password).toEqualTypeOf<string | null>();
    // @ts-expect-error a model without databaseAuthenticatable has no password=
    member.password = "password";
  });

  it("answers the class methods with the model they are called on", () => {
    expectTypeOf(Member.decodePasswordlessToken("token", Member)).resolves.toEqualTypeOf<
      [Member | null, Record<string, unknown>]
    >();
    expectTypeOf(Member.findForMagicLinkAuthentication({ email: "a@b.c" })).toEqualTypeOf<
      Promise<Member | null>
    >();
  });

  it("types every instance method of the module", () => {
    type Differing<M extends object, Interface> = {
      [K in Exclude<keyof Included<M>, keyof Base | `_${string}`>]: K extends keyof Interface
        ? Pick<Included<M>, K> extends Pick<Interface, K>
          ? never
          : K
        : K;
    }[Exclude<keyof Included<M>, keyof Base | `_${string}`>];

    expectTypeOf<
      Differing<MagicLinkAuthenticatable, Devise.Models.MagicLinkAuthenticatable>
    >().toBeNever();
  });

  it("types every class method and config accessor of the module", () => {
    type ClassMethods = Devise.Models.MagicLinkAuthenticatable.ClassMethods;
    expectTypeOf<
      Exclude<keyof (typeof MagicLinkAuthenticatable)["ClassMethods"], keyof ClassMethods>
    >().toBeNever();
    expectTypeOf<string>().toExtend<ClassMethods["passwordlessTokenizer"]>();
    expectTypeOf<typeof MessageEncryptorTokenizer>().toExtend<
      ClassMethods["passwordlessTokenizer"]
    >();
    expectTypeOf<typeof SignedGlobalIDTokenizer>().toExtend<
      ClassMethods["passwordlessTokenizer"]
    >();
    expectTypeOf(KeyedTokenizer).toExtend<ClassMethods["passwordlessTokenizer"]>();
    expectTypeOf<typeof Member>().not.toExtend<ClassMethods["passwordlessTokenizer"]>();
    expectTypeOf<ClassMethods["passwordlessLoginWithin"]>().toEqualTypeOf<Duration>();
    expectTypeOf<ClassMethods["passwordlessExpireOldTokensOnSignIn"]>().toEqualTypeOf<boolean>();
  });
});

describe("Devise::Controllers::Helpers", () => {
  it("types the helpers of controllers and views", () => {
    expectTypeOf<
      ApplicationController["afterMagicLinkSentPathFor"]
    >().returns.toEqualTypeOf<string>();
    expectTypeOf<ActionController.Base["magicLinkPath"]>().returns.toEqualTypeOf<string>();
    expectTypeOf<ActionController.Base["magicLinkUrl"]>().returns.toEqualTypeOf<string>();
    expectTypeOf<ViewBase["magicLinkUrl"]>().returns.toEqualTypeOf<string>();
  });
});
