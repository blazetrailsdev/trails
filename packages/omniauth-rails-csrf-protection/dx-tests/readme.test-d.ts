import { TokenVerifier } from "@blazetrails/omniauth-rails-csrf-protection";
import { describe, expectTypeOf, it } from "vitest";

describe("TokenVerifier", () => {
  it("verifies the env of a request", () => {
    expectTypeOf(new TokenVerifier().call({})).toEqualTypeOf<Promise<void>>();
    // @ts-expect-error Ruby raises ArgumentError: wrong number of arguments (given 0, expected 1)
    void new TokenVerifier().call();
  });
});
