import type { AuthHash } from "@blazetrails/omniauth/auth-hash";
import { EntraId } from "@blazetrails/omniauth-entra-id";
import { describe, expectTypeOf, it } from "vitest";

describe("EntraId", () => {
  it("is a strategy, which takes its credentials and options", () => {
    const strategy = new EntraId(async () => [200, {}, []], "key", "secret", { scope: "email" });
    expectTypeOf(strategy.callbackUrl()).toEqualTypeOf<string>();
    expectTypeOf(strategy.requestPhase()).toEqualTypeOf<Promise<unknown>>();
    expectTypeOf(strategy.authHash()).toEqualTypeOf<Promise<AuthHash>>();
  });

  it("needs an app", () => {
    // @ts-expect-error Ruby raises ArgumentError: wrong number of arguments (given 0, expected 1+)
    new EntraId();
  });
});
