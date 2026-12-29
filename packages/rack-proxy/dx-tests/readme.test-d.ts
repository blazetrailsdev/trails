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
    expectTypeOf(proxy.call({})).resolves.not.toBeAny();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'has_key?' for a String
    proxy.call("env");
  });
});
