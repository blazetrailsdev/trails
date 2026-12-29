import type { AuthHash } from "@blazetrails/omniauth/auth-hash";
import { OpenIDConnect } from "@blazetrails/omniauth-openid-connect";
import { describe, expectTypeOf, it } from "vitest";

describe("OpenIDConnect", () => {
  it("is a strategy, which takes its credentials and options", () => {
    const strategy = new OpenIDConnect(async () => [200, {}, []], { name: "x" });
    expectTypeOf(strategy.callbackUrl()).toEqualTypeOf<string>();
    expectTypeOf(strategy.requestPhase()).toEqualTypeOf<Promise<unknown>>();
    expectTypeOf(strategy.authHash()).toEqualTypeOf<Promise<AuthHash>>();
  });

  it("needs an app", () => {
    // @ts-expect-error Ruby raises ArgumentError: wrong number of arguments (given 0, expected 1+)
    new OpenIDConnect();
  });
});
