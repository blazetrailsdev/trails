import { describe, expect, it } from "vitest";
import { AuthHash } from "../../lib/auth-hash.js";
import { StrategyMacros } from "../../lib/test/strategy-macros.js";

describe("OmniAuth::Test::StrategyMacros (trails)", () => {
  it("compares a Hash-valued user_info with == against an AuthHash", () => {
    const examples: Array<() => unknown> = [];
    const auth = new AuthHash({ user_info: { name: "Ada" } });
    const g = {
      ...StrategyMacros,
      it: (_description: string, block: () => unknown) => examples.push(block),
      lastRequest: () => ({ env: { "omniauth.auth": auth } }),
    };
    g.setsUserInfoTo({ name: "Ada" });
    expect(() => examples[0]()).not.toThrow();
  });
});
