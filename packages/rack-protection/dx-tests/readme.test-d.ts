import type { RackApp } from "@blazetrails/rack";
import { FrameOptions, Protection } from "@blazetrails/rack-protection";
import type { RackResponse } from "@blazetrails/rack";
import { describe, expectTypeOf, it } from "vitest";

describe("Protection", () => {
  it("wraps an app", () => {
    const app = async (): Promise<RackResponse> => [200, {}, []];
    const middleware = new FrameOptions(app, { frameOptions: "DENY" });
    expectTypeOf(middleware.call({})).toEqualTypeOf<Promise<RackResponse>>();
    expectTypeOf(middleware.isSafe({})).toEqualTypeOf<boolean>();
    expectTypeOf(Protection.new).returns.toEqualTypeOf<RackApp>();
    // @ts-expect-error Ruby raises TypeError: no implicit conversion of String into Hash
    new FrameOptions(app, "DENY");
  });
});
