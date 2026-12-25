import {
  MethodOverride,
  MockRequest,
  Request,
  Utils,
  type RackApp,
  type RackEnv,
} from "@blazetrails/rack";
import type {} from "@blazetrails/vitest-matchers";
import { describe, expect, it } from "vitest";
import { NestedParams } from "../lib/contrib/nested-params.js";

describe("Rack::NestedParams", () => {
  let requestObject: Request;
  const App: RackApp = async (env) => {
    requestObject = new Request(env);
    return [200, { "content-type": "text/plain" }, []];
  };

  function envForPostWithHeaders(
    path: string,
    headers: Record<string, string>,
    body: string,
  ): RackEnv {
    return MockRequest.envFor(path, { ":method": "POST", ":input": body, ...headers });
  }

  function formPost(
    params: string | Record<string, string>,
    contentType = "application/x-www-form-urlencoded",
  ): RackEnv {
    if (typeof params !== "string") params = Utils.buildQuery(params);
    return envForPostWithHeaders("/", { CONTENT_TYPE: contentType }, params);
  }

  function middleware(): NestedParams {
    return new NestedParams(App);
  }

  it("should handle requests with POST body content-type of application/x-www-form-urlencoded", async () => {
    await middleware().call(formPost({ "foo[bar][baz]": "nested" }));
    expect(requestObject.POST).toEqualRuby({ foo: { bar: { baz: "nested" } } });
  });

  it("should not parse requests with other content-type", async () => {
    await middleware().call(formPost({ "foo[bar][baz]": "nested" }, "text/plain"));
    expect(requestObject.POST).toEqualRuby({});
  });

  it("should work even after another middleware already parsed the request", async () => {
    const app = new MethodOverride(middleware() as never);
    await app.call(formPost({ _method: "put", "foo[bar]": "nested" }));
    expect(requestObject.POST).toEqualRuby({ _method: "put", foo: { bar: "nested" } });
    expect(requestObject.isPut()).toBe(true);
  });

  it("should make last boolean have precedence even after request already parsed", async () => {
    const app = new MethodOverride(middleware() as never);
    await app.call(formPost("foo=1&foo=0"));
    expect(requestObject.POST).toEqualRuby({ foo: "0" });
  });
});
