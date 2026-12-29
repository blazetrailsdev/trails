import type { AuthHash } from "@blazetrails/omniauth/auth-hash";
import { GitHub } from "@blazetrails/omniauth-github";
import { describe, expectTypeOf, it } from "vitest";

describe("GitHub", () => {
  it("is a strategy, which takes its credentials and options", () => {
    const strategy = new GitHub(async () => [200, {}, []], "key", "secret", { scope: "email" });
    expectTypeOf(strategy.callbackUrl()).toEqualTypeOf<string>();
    expectTypeOf(strategy.requestPhase()).toEqualTypeOf<Promise<unknown>>();
    expectTypeOf(strategy.authHash()).toEqualTypeOf<Promise<AuthHash>>();
  });

  it("needs an app", () => {
    // @ts-expect-error Ruby raises ArgumentError: wrong number of arguments (given 0, expected 1+)
    new GitHub();
  });
});
