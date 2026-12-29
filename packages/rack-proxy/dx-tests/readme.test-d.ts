import type { RackResponse } from "@blazetrails/rack";
import { Proxy } from "@blazetrails/rack-proxy";
import { describe, expectTypeOf, it } from "vitest";

describe("Proxy", () => {
  it("is subclassed to rewrite the environment and the response", () => {
    class ForwardHost extends Proxy {
      override rewriteEnv(env: Record<string, unknown>): Record<string, unknown> {
        env["HTTP_HOST"] = "example.com";
        return env;
      }
    }
    const proxy = new ForwardHost({ streaming: false });
    expectTypeOf(proxy.call({})).toEqualTypeOf<Promise<RackResponse>>();
    // @ts-expect-error Ruby raises ArgumentError: wrong number of arguments (given 0, expected 1)
    proxy.call();
  });
});
