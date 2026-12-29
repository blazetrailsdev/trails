import type { AuthHash } from "@blazetrails/omniauth/auth-hash";
import { Auth0 } from "@blazetrails/omniauth-auth0";
import { describe, expectTypeOf, it } from "vitest";

describe("Auth0", () => {
  it("is a strategy, which takes its credentials and options", () => {
    const strategy = new Auth0(async () => [200, {}, []], "key", "secret", { scope: "email" });
    expectTypeOf(strategy.callbackUrl()).toEqualTypeOf<string>();
    expectTypeOf(strategy.requestPhase()).toEqualTypeOf<Promise<unknown>>();
    expectTypeOf(strategy.authHash()).toEqualTypeOf<Promise<AuthHash>>();
  });

  it("needs an app", () => {
    // @ts-expect-error Ruby raises ArgumentError: wrong number of arguments (given 0, expected 1+)
    new Auth0();
  });
});
