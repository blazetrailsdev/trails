import { minutes, type Duration } from "@blazetrails/activesupport";
import { Devise } from "@blazetrails/devise";
import type {} from "@blazetrails/devise-passwordless";
import { describe, expectTypeOf, it } from "vitest";

describe("Devise.setup", () => {
  it("takes the options of devise-passwordless", () => {
    Devise.setup((config) => {
      config.passwordlessTokenizer = "SignedGlobalIDTokenizer";
      config.passwordlessLoginWithin = minutes(20);
      config.passwordlessSecretKey = "secret";
      config.passwordlessExpireOldTokensOnSignIn = true;
      // @ts-expect-error a Duration, as 20.minutes is
      config.passwordlessLoginWithin = "20 minutes";
    });
    expectTypeOf(Devise.passwordlessLoginWithin).toEqualTypeOf<Duration>();
  });
});
