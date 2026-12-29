import type { RackEnv, RackResponse } from "@blazetrails/rack";
import { RequestTimeoutException, Timeout } from "@blazetrails/rack-timeout";
import { describe, expectTypeOf, it } from "vitest";

describe("Timeout", () => {
  it("wraps an app", () => {
    const timeout = new Timeout(async () => [200, {}, []], { serviceTimeout: 15, waitTimeout: 30 });
    expectTypeOf(timeout.call({})).toEqualTypeOf<Promise<RackResponse>>();
    expectTypeOf<InstanceType<typeof RequestTimeoutException>["env"]>().toEqualTypeOf<RackEnv>();
    // @ts-expect-error Ruby raises ArgumentError: unknown keyword: :timeout
    new Timeout(async () => [200, {}, []], { timeout: 15 });
  });
});
