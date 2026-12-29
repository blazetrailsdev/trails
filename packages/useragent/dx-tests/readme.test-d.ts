import { UserAgent } from "@blazetrails/useragent";
import { describe, expectTypeOf, it } from "vitest";

describe("UserAgent.parse", () => {
  it("answers the browser, its version and platform", () => {
    const agent = UserAgent.parse("Mozilla/5.0 (Macintosh) Safari/605.1.15");
    expectTypeOf(agent.browser()).toEqualTypeOf<string | null>();
    expectTypeOf(agent.platform()).toEqualTypeOf<string | null>();
    expectTypeOf(agent.isMobile()).toEqualTypeOf<boolean>();
    expectTypeOf(agent.isBot()).toEqualTypeOf<boolean>();
  });

  it("takes nil, and rejects a number", () => {
    expectTypeOf(UserAgent.parse(null)).toEqualTypeOf(UserAgent.parse(""));
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'strip' for an Integer
    UserAgent.parse(1);
  });
});
