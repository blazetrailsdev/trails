import type { AuthHash } from "@blazetrails/omniauth/auth-hash";
import { Facebook } from "@blazetrails/omniauth-facebook";
import { describe, expectTypeOf, it } from "vitest";

describe("Facebook", () => {
  it("is a strategy, which takes its credentials and options", () => {
    const strategy = new Facebook(async () => [200, {}, []], "key", "secret", { scope: "email" });
    expectTypeOf(strategy.callbackUrl()).toEqualTypeOf<string>();
    expectTypeOf(strategy.requestPhase()).toEqualTypeOf<Promise<unknown>>();
    expectTypeOf(strategy.authHash()).toEqualTypeOf<Promise<AuthHash>>();
  });

  it("needs an app", () => {
    // @ts-expect-error Ruby raises ArgumentError: wrong number of arguments (given 0, expected 1+)
    new Facebook();
  });
});
